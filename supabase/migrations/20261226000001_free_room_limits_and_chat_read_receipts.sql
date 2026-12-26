-- 1) Free plan room rules:
--    - Free users can create or join ONLY 1 room total (active/dormant/paused).
--    - Up to 20 members in that room (including host).
--    - Free users can invite members into their permitted room.
--    - Existing Pro/Plus limits, prices, billing, and RLS policies remain preserved.
-- 2) Real-time chat read receipts for both Squad group chat and Partner DMs:
--    - Allow Free room members to call mark_chat_read / get_chat_unread_count.
--    - Add get_chat_read_receipts(p_room_id) for accurate per-member read status.
--    - Return partner_last_read_at from list_direct_messages.
--    - Expose participant-only SELECT on direct_read_cursors + Realtime publication.

update public.remote_config
set value = '{"free":20,"basic":20,"plus":20,"pro":20,"community":20}'::jsonb
where key = 'room_caps';

update public.room_tier_configs
set member_cap = case
  when tier in ('free', 'basic', 'pro', 'plus', 'community') then 20
  else member_cap
end;

-- Free users get 1 hosted room; paid Plus retains 3; Pro and trial Plus get 20.
create or replace function public.hosted_room_limit(p_user_id uuid)
returns integer
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select case public.active_room_tier(p_user_id)
    when 'pro' then 20
    when 'plus' then
      case
        when exists (
          select 1 from public.entitlements e
          where e.user_id = p_user_id
            and e.tier = 'plus'
            and e.status in ('paid', 'grace')
            and (e.period_end is null or e.period_end > now())
        ) then 3
        else 20
      end
    else 1
  end;
$$;

-- Free rooms allow up to 20 members (including host); legacy paid Plus keeps 5; Pro & trial Plus allow 20.
create or replace function public.room_cap(p_room_id uuid)
returns integer
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select case
    when public.active_room_tier(r.plan_holder_id) = 'pro' then 20
    when public.active_room_tier(r.plan_holder_id) = 'plus' then
      case
        when exists (
          select 1 from public.entitlements e
          where e.user_id = r.plan_holder_id
            and e.tier = 'plus'
            and e.status in ('paid', 'grace')
            and (e.period_end is null or e.period_end > now())
        ) then 5
        else 20
      end
    else 20
  end
  from public.rooms r
  where r.id = p_room_id;
$$;

-- A Free host's single room (not requires_host_plan, <= 20 members, rank <= 1) stays usable and open to invites.
-- Paid/trial rooms (requires_host_plan = true) still freeze/lock cleanly when the host lapses to Free.
create or replace function public.room_is_usable(p_room_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce((
    select r.state not in ('locked', 'archived')
      and (not r.requires_host_plan or public.active_room_tier(r.plan_holder_id) <> 'free')
      and (
        select count(*) from public.room_members m
        where m.room_id = r.id and m.status in ('active', 'paused', 'locked')
      ) <= public.room_cap(r.id)
      and (
        select count(*) from public.rooms other
        where other.plan_holder_id = r.plan_holder_id
          and other.state <> 'archived'
          and (other.created_at, other.id) <= (r.created_at, r.id)
      ) <= public.hosted_room_limit(r.plan_holder_id)
    from public.rooms r
    where r.id = p_room_id
  ), false);
$$;

create or replace function public.recompute_room_state(p_room_id uuid)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_room public.rooms;
  v_count integer;
  v_cap integer;
  v_rank integer;
  v_freeze timestamptz;
  v_state text;
  v_was_locked_at timestamptz;
begin
  select * into v_room from public.rooms where id = p_room_id for update;
  if not found then return null; end if;
  if v_room.state = 'archived' then return 'archived'; end if;

  v_was_locked_at := v_room.locked_at;

  select count(*) into v_count
  from public.room_members
  where room_id = p_room_id and status in ('active', 'paused', 'locked');

  select count(*) into v_rank
  from public.rooms
  where plan_holder_id = v_room.plan_holder_id
    and state <> 'archived'
    and (created_at, id) <= (v_room.created_at, v_room.id);

  v_cap := public.room_cap(p_room_id);

  if (
    (v_room.requires_host_plan and public.active_room_tier(v_room.plan_holder_id) = 'free')
    or v_count > v_cap
    or v_rank > public.hosted_room_limit(v_room.plan_holder_id)
  ) then
    select least(now(), coalesce(period_end, now()))
    into v_freeze
    from public.entitlements
    where user_id = v_room.plan_holder_id;
    v_freeze := coalesce(v_room.locked_at, v_freeze, now());
    update public.rooms
    set state = 'locked', locked_at = v_freeze, updated_at = now()
    where id = p_room_id
      and (state is distinct from 'locked' or locked_at is distinct from v_freeze);
    return 'locked';
  end if;

  v_state := case when v_count >= 2 then 'active' else 'dormant' end;
  update public.rooms
  set state = v_state,
      member_cap = v_cap,
      locked_at = null,
      over_capacity_at = null,
      dormant_at = case when v_state = 'dormant' then coalesce(dormant_at, now()) else null end,
      updated_at = now()
  where id = p_room_id
    and (
      state is distinct from v_state
      or member_cap is distinct from v_cap
      or locked_at is not null
      or over_capacity_at is not null
    );

  if v_was_locked_at is not null then
    perform public.backfill_paused_room_xp_and_streak(p_room_id, v_was_locked_at);
  end if;

  return v_state;
end;
$$;

-- Free users may create 1 room only if they are not already in any active/dormant/paused room.
create or replace function public.can_create_room(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select p_user_id is not null
    and (
      case
        when public.active_room_tier(p_user_id) = 'free' then
          not exists (
            select 1
            from public.room_members m
            join public.rooms r on r.id = m.room_id
            where m.user_id = p_user_id
              and m.status in ('active', 'paused', 'locked')
              and r.state <> 'archived'
          )
        else
          (
            select count(*) from public.rooms
            where plan_holder_id = p_user_id
              and state <> 'archived'
          ) < public.hosted_room_limit(p_user_id)
      end
    );
$$;

create or replace function public.create_room_v3(p_client_id uuid, p_name text, p_device_hash text default null)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_room public.rooms;
  v_cap integer;
  v_is_free boolean;
begin
  if v_uid is null then raise exception 'UNAUTHENTICATED'; end if;
  if p_client_id is null or p_name is null or length(trim(p_name)) not between 1 and 100 then
    raise exception 'INVALID_ROOM_NAME';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text, 31));
  select * into v_room from public.rooms where id = p_client_id;
  if found then
    if v_room.created_by <> v_uid then raise exception 'NOT_AUTHORIZED'; end if;
    return jsonb_build_object(
      'room_id', v_room.id,
      'name', v_room.name,
      'code', v_room.code,
      'role', 'host',
      'state', v_room.state
    );
  end if;
  if not public.can_create_room(v_uid) then raise exception 'HOSTED_ROOM_LIMIT'; end if;
  v_is_free := (public.active_room_tier(v_uid) = 'free');
  v_cap := case
    when public.active_room_tier(v_uid) = 'pro' then 20
    when public.active_room_tier(v_uid) = 'plus' then
      case
        when exists (
          select 1 from public.entitlements e
          where e.user_id = v_uid
            and e.tier = 'plus'
            and e.status in ('paid', 'grace')
            and (e.period_end is null or e.period_end > now())
        ) then 5
        else 20
      end
    else 20
  end;
  insert into public.rooms(
    id, name, code, state, who_can_invite, created_by, plan_holder_id,
    member_cap, requires_host_plan, is_solo_free
  )
  values (
    p_client_id, trim(p_name), public.generate_room_code(), 'dormant', 'host_only', v_uid, v_uid,
    v_cap, not v_is_free, v_is_free
  )
  returning * into v_room;
  insert into public.room_members(room_id, user_id, role, status)
  values (v_room.id, v_uid, 'host', 'active');
  return jsonb_build_object(
    'room_id', v_room.id,
    'name', v_room.name,
    'code', v_room.code,
    'role', 'host',
    'state', v_room.state
  );
end;
$$;

-- Allow Free hosts to invite into their permitted room (still enforces room cap 20, blocks, and rate limits).
create or replace function public.send_room_invitation(p_room_id uuid, p_username text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_caller_member record;
  v_room record;
  v_recipient record;
  v_member_count integer;
  v_cap integer;
  v_pending_count integer;
  v_req_id uuid;
begin
  if v_uid is null then
    raise exception 'UNAUTHENTICATED' using errcode = 'P0001';
  end if;

  select * into v_caller_member
  from public.room_members
  where room_id = p_room_id and user_id = v_uid and status = 'active';

  if not found then
    raise exception 'NOT_ROOM_MEMBER' using errcode = 'P0001';
  end if;

  select * into v_room
  from public.rooms
  where id = p_room_id
  for update;

  if not found or v_room.state = 'archived' then
    raise exception 'ROOM_NOT_FOUND' using errcode = 'P0001';
  end if;

  if not public.room_is_usable(p_room_id) or v_room.state = 'locked' then
    raise exception 'ROOM_LOCKED' using errcode = 'P0001';
  end if;

  if v_room.who_can_invite = 'host_only' and v_caller_member.role <> 'host' then
    raise exception 'HOST_ONLY_INVITE' using errcode = 'P0001';
  end if;

  if v_room.state = 'over_capacity' then
    raise exception 'ROOM_FULL' using errcode = 'P0001';
  end if;

  v_cap := public.room_cap(p_room_id);
  select count(*) into v_member_count
  from public.room_members
  where room_id = p_room_id and status in ('active', 'paused', 'locked');

  if v_member_count >= v_cap then
    raise exception 'ROOM_FULL' using errcode = 'P0001';
  end if;

  select id, discoverable into v_recipient
  from public.profiles
  where username = lower(regexp_replace(trim(p_username),'^@',''))::citext;

  if not found or not v_recipient.discoverable then
    raise exception 'USER_NOT_FOUND' using errcode = 'P0001';
  end if;

  if v_recipient.id = v_uid then
    raise exception 'CANNOT_INVITE_SELF' using errcode = 'P0001';
  end if;

  if exists (
    select 1 from public.blocks
    where (blocker_id = v_uid and blocked_id = v_recipient.id)
       or (blocker_id = v_recipient.id and blocked_id = v_uid)
  ) then
    raise exception 'USER_BLOCKED' using errcode = 'P0001';
  end if;

  if exists (
    select 1 from public.room_members
    where room_id = p_room_id and user_id = v_recipient.id and status in ('active', 'paused')
  ) then
    raise exception 'ALREADY_MEMBER' using errcode = 'P0001';
  end if;

  select id into v_req_id from public.room_requests
  where room_id = p_room_id and sender_id = v_uid and recipient_id = v_recipient.id
    and type = 'invitation' and status = 'pending' and expires_at > now() limit 1;
  if found then
    return jsonb_build_object('request_id', v_req_id, 'room_id', p_room_id, 'recipient_id', v_recipient.id, 'status', 'pending');
  end if;

  if not public.check_rate_limit('req_hour:' || v_uid::text, 10, 3600) then
    raise exception 'HOURLY_REQUEST_LIMIT_REACHED' using errcode = 'P0001';
  end if;

  select count(*) into v_pending_count
  from public.room_requests
  where (sender_id = v_uid or recipient_id = v_uid)
    and status = 'pending' and expires_at > now();

  if v_pending_count >= 20 then
    raise exception 'REQUEST_LIMIT_REACHED' using errcode = 'P0001';
  end if;

  insert into public.room_requests (
    room_id, sender_id, recipient_id, type, status, expires_at
  ) values (
    p_room_id, v_uid, v_recipient.id, 'invitation', 'pending', now() + interval '14 days'
  )
  returning id into v_req_id;

  return jsonb_build_object(
    'request_id', v_req_id,
    'room_id', p_room_id,
    'recipient_id', v_recipient.id,
    'status', 'pending'
  );
end;
$$;

-- Admit invited/joining members into Free host's 1 room up to 20 members;
-- prevent Free users from joining a 2nd room.
create or replace function public.admit_room_member_v3(p_room_id uuid, p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_room public.rooms;
  v_count integer;
begin
  select * into v_room from public.rooms where id = p_room_id for update;
  if not found then raise exception 'ROOM_NOT_FOUND'; end if;
  if exists (
    select 1 from public.room_members
    where room_id = p_room_id and user_id = p_user_id and status in ('active', 'paused', 'locked')
  ) then
    return;
  end if;
  if not public.room_is_usable(p_room_id) then raise exception 'ROOM_LOCKED'; end if;
  if public.active_room_tier(p_user_id) = 'free' and exists (
    select 1
    from public.room_members m
    join public.rooms r on r.id = m.room_id
    where m.user_id = p_user_id
      and m.room_id <> p_room_id
      and m.status in ('active', 'paused', 'locked')
      and r.state <> 'archived'
  ) then
    raise exception 'HOSTED_ROOM_LIMIT';
  end if;
  if exists (
    select 1 from public.blocks b
    join public.room_members m on m.room_id = p_room_id and m.status <> 'left'
    where (b.blocker_id = p_user_id and b.blocked_id = m.user_id)
       or (b.blocked_id = p_user_id and b.blocker_id = m.user_id)
  ) then
    raise exception 'USER_BLOCKED';
  end if;
  select count(*) into v_count
  from public.room_members
  where room_id = p_room_id and status in ('active', 'paused', 'locked');
  if v_count >= public.room_cap(p_room_id) then raise exception 'ROOM_FULL'; end if;
  insert into public.room_members(room_id, user_id, role, status)
  values (p_room_id, p_user_id, 'member', 'active')
  on conflict (room_id, user_id) do update set status = 'active', joined_at = now(), updated_at = now();
  perform public.recompute_room_state(p_room_id);
end;
$$;

revoke all on function public.admit_room_member_v3(uuid, uuid) from public, anon, authenticated;

-- Allow Free solo rooms to hold up to 20 members as well.
create or replace function public.create_free_solo_room(
  p_room_id uuid,
  p_name text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_existing public.rooms;
  v_clean_name text := left(trim(coalesce(p_name, '')), 100);
  v_requires_plan boolean;
begin
  if v_uid is null then raise exception 'UNAUTHENTICATED'; end if;
  if p_room_id is null or length(v_clean_name) < 1 then
    raise exception 'INVALID_ROOM_NAME';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_uid::text, 31));

  select * into v_existing from public.rooms where id = p_room_id;
  if found then
    if v_existing.created_by <> v_uid then raise exception 'NOT_AUTHORIZED'; end if;
    return jsonb_build_object(
      'room_id', v_existing.id,
      'name', v_existing.name,
      'code', v_existing.code,
      'role', 'host',
      'state', v_existing.state,
      'is_solo_free', v_existing.is_solo_free
    );
  end if;

  select * into v_existing
  from public.rooms r
  where r.plan_holder_id = v_uid
    and r.is_solo_free = true
    and r.state <> 'archived'
  order by r.created_at asc
  limit 1;

  if found then
    if v_existing.name <> v_clean_name then
      update public.rooms set name = v_clean_name, updated_at = now() where id = v_existing.id;
      v_existing.name := v_clean_name;
    end if;
    return jsonb_build_object(
      'room_id', v_existing.id,
      'name', v_existing.name,
      'code', v_existing.code,
      'role', 'host',
      'state', v_existing.state,
      'is_solo_free', v_existing.is_solo_free
    );
  end if;

  v_requires_plan := public.active_room_tier(v_uid) <> 'free';

  insert into public.rooms(
    id, name, code, state, who_can_invite, created_by, plan_holder_id,
    member_cap, requires_host_plan, is_solo_free, companion_id, companion_name
  )
  values (
    p_room_id, v_clean_name, public.generate_room_code(), 'dormant', 'host_only', v_uid, v_uid,
    20, v_requires_plan, true, 'ember', 'Ember'
  )
  returning * into v_existing;

  insert into public.room_members(room_id, user_id, role, status)
  values (v_existing.id, v_uid, 'host', 'active')
  on conflict (room_id, user_id) do update set status = 'active', role = 'host', updated_at = now();

  return jsonb_build_object(
    'room_id', v_existing.id,
    'name', v_existing.name,
    'code', v_existing.code,
    'role', 'host',
    'state', v_existing.state,
    'is_solo_free', true
  );
end;
$$;

revoke all on function public.create_free_solo_room(uuid, text) from public, anon;
grant execute on function public.create_free_solo_room(uuid, text) to authenticated;

-- Allow lookup_room_by_code to mark a usable Free room as joinable (up to 20 members).
create or replace function public.lookup_room_by_code(p_code text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_room public.rooms;
  v_owner_name text;
  v_member_count integer;
  v_is_frozen boolean;
  v_is_member boolean;
  v_is_blocked boolean;
  v_free_in_other_room boolean;
begin
  if v_uid is null then raise exception 'UNAUTHENTICATED'; end if;
  if p_code is null or length(trim(p_code)) < 4 then
    return jsonb_build_object('found', false);
  end if;

  select * into v_room
  from public.rooms
  where code = upper(trim(p_code))
    and state <> 'archived';
  if not found then
    return jsonb_build_object('found', false);
  end if;

  select exists (
    select 1 from public.blocks b
    join public.room_members m on m.room_id = v_room.id and m.status <> 'left'
    where (b.blocker_id = v_uid and b.blocked_id = m.user_id)
       or (b.blocked_id = v_uid and b.blocker_id = m.user_id)
  ) into v_is_blocked;

  if v_is_blocked then
    return jsonb_build_object('found', false);
  end if;

  select coalesce(nullif(trim(p.nickname), ''), p.username, 'Owner')
  into v_owner_name
  from public.profiles p
  where p.id = v_room.plan_holder_id;

  select count(*)::integer into v_member_count
  from public.room_members m
  where m.room_id = v_room.id and m.status in ('active', 'paused', 'locked');

  select exists (
    select 1 from public.room_members m
    where m.room_id = v_room.id and m.user_id = v_uid and m.status in ('active', 'paused', 'locked')
  ) into v_is_member;

  v_free_in_other_room := (
    public.active_room_tier(v_uid) = 'free'
    and exists (
      select 1
      from public.room_members m
      join public.rooms r on r.id = m.room_id
      where m.user_id = v_uid
        and m.room_id <> v_room.id
        and m.status in ('active', 'paused', 'locked')
        and r.state <> 'archived'
    )
  );

  v_is_frozen := not public.room_is_usable(v_room.id);

  return jsonb_build_object(
    'found', true,
    'room_id', v_room.id,
    'name', v_room.name,
    'state', case when v_is_frozen then 'locked' else v_room.state end,
    'member_count', coalesce(v_member_count, 0),
    'owner_name', coalesce(v_owner_name, 'Owner'),
    'companion_id', v_room.companion_id,
    'companion_name', coalesce(nullif(trim(v_room.companion_name), ''), initcap(v_room.companion_id)),
    'level', v_room.level,
    'xp_total', v_room.xp_total,
    'is_frozen', v_is_frozen,
    'is_member', v_is_member,
    'can_join', (not v_is_frozen)
      and (not v_free_in_other_room)
      and (coalesce(v_member_count, 0) < public.room_cap(v_room.id) or v_is_member)
  );
end;
$$;

revoke all on function public.lookup_room_by_code(text) from public, anon;
grant execute on function public.lookup_room_by_code(text) to authenticated;

-- 2) Chat read receipts: Free & paid room members can mark messages read and inspect read status.
create or replace function public.mark_chat_read(p_room_id uuid, p_message_id uuid default null)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_id uuid;
  v_time timestamptz;
begin
  if auth.uid() is null then raise exception 'UNAUTHENTICATED'; end if;
  if not public.is_room_member(p_room_id, auth.uid()) or not public.room_is_usable(p_room_id) then
    raise exception 'NOT_ROOM_MEMBER';
  end if;
  select id, created_at into v_id, v_time
  from public.chat_messages
  where room_id = p_room_id and (p_message_id is null or id = p_message_id)
  order by created_at desc, id desc
  limit 1;
  if v_id is null then
    if p_message_id is not null then raise exception 'MESSAGE_NOT_FOUND'; end if;
    return;
  end if;
  insert into public.chat_read_state(room_id, user_id, last_read_message_id, last_read_at)
  values (p_room_id, auth.uid(), v_id, v_time)
  on conflict (room_id, user_id) do update
  set last_read_message_id = excluded.last_read_message_id,
      last_read_at = excluded.last_read_at
  where (excluded.last_read_at, excluded.last_read_message_id)
      > (public.chat_read_state.last_read_at, coalesce(public.chat_read_state.last_read_message_id, '00000000-0000-0000-0000-000000000000'::uuid));
end;
$$;

create or replace function public.get_chat_unread_count(p_room_id uuid)
returns integer
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_time timestamptz;
  v_id uuid;
begin
  if auth.uid() is null or not public.is_room_member(p_room_id, auth.uid()) or not public.room_is_usable(p_room_id) then
    return 0;
  end if;
  select coalesce(m.created_at, r.last_read_at), r.last_read_message_id
  into v_time, v_id
  from public.chat_read_state r
  left join public.chat_messages m on m.id = r.last_read_message_id
  where r.room_id = p_room_id and r.user_id = auth.uid();
  return (
    select count(*)::integer
    from public.chat_messages m
    where m.room_id = p_room_id
      and m.sender_id is distinct from auth.uid()
      and m.deleted_at is null
      and (
        v_time is null
        or (m.created_at, m.id) > (v_time, coalesce(v_id, '00000000-0000-0000-0000-000000000000'::uuid))
      )
      and not exists (
        select 1 from public.blocks b
        where (b.blocker_id = auth.uid() and b.blocked_id = m.sender_id)
           or (b.blocked_id = auth.uid() and b.blocker_id = m.sender_id)
      )
      and not exists (
        select 1 from public.member_mutes mu
        where mu.user_id = auth.uid() and mu.muted_user_id = m.sender_id
      )
      and (
        m.message_type <> 'system'
        or not exists (
          select 1 from public.chat_room_settings s
          where s.room_id = m.room_id and s.user_id = auth.uid() and s.mute_system_messages
        )
      )
  );
end;
$$;

create or replace function public.get_chat_read_receipts(p_room_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_total integer;
  v_readers jsonb;
begin
  if v_uid is null then raise exception 'UNAUTHENTICATED'; end if;
  if not public.is_room_member(p_room_id, v_uid) then raise exception 'NOT_ROOM_MEMBER'; end if;
  if not public.room_is_usable(p_room_id) then raise exception 'ROOM_LOCKED'; end if;

  select count(*)::integer into v_total
  from public.room_members m
  where m.room_id = p_room_id
    and m.user_id <> v_uid
    and m.status in ('active', 'paused', 'locked')
    and not exists (
      select 1 from public.blocks b
      where (b.blocker_id = v_uid and b.blocked_id = m.user_id)
         or (b.blocked_id = v_uid and b.blocker_id = m.user_id)
    );

  select coalesce(jsonb_agg(jsonb_build_object(
    'user_id', r.user_id,
    'nickname', coalesce(nullif(trim(p.nickname), ''), p.username),
    'last_read_at', coalesce(cm.created_at, r.last_read_at),
    'last_read_message_id', r.last_read_message_id
  )), '[]'::jsonb)
  into v_readers
  from public.chat_read_state r
  join public.room_members m on m.room_id = r.room_id and m.user_id = r.user_id and m.status in ('active', 'paused', 'locked')
  join public.profiles p on p.id = r.user_id
  left join public.chat_messages cm on cm.id = r.last_read_message_id
  where r.room_id = p_room_id
    and r.user_id <> v_uid
    and not exists (
      select 1 from public.blocks b
      where (b.blocker_id = v_uid and b.blocked_id = r.user_id)
         or (b.blocked_id = v_uid and b.blocker_id = r.user_id)
    );

  return jsonb_build_object(
    'total_other_members', coalesce(v_total, 0),
    'readers', v_readers
  );
end;
$$;

revoke all on function public.get_chat_read_receipts(uuid) from public, anon;
grant execute on function public.get_chat_read_receipts(uuid) to authenticated;
revoke all on function public.mark_chat_read(uuid, uuid), public.get_chat_unread_count(uuid) from public, anon;
grant execute on function public.mark_chat_read(uuid, uuid), public.get_chat_unread_count(uuid) to authenticated;

-- Allow chat_read_state visibility for active room members (including Free) for realtime read receipts.
drop policy if exists paid_chat_read on public.chat_read_state;
create policy chat_read_state_member_select on public.chat_read_state
  for select to authenticated
  using (public.is_room_member(room_id, auth.uid()));

-- Include partner_last_read_at in list_direct_messages for real-time DM read receipts.
create or replace function public.list_direct_messages(
  p_thread_id uuid,
  p_limit integer default 60,
  p_actor_id uuid default auth.uid()
) returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_thread public.direct_threads;
  v_partner_id uuid;
  v_partner public.profiles;
  v_partner_last_read_at timestamptz;
  v_messages jsonb;
begin
  if v_uid is null then raise exception 'UNAUTHENTICATED'; end if;
  if v_uid is distinct from p_actor_id then raise exception 'NOT_AUTHORIZED'; end if;
  select * into v_thread from public.direct_threads where id = p_thread_id;
  if not found or (v_thread.user_low <> v_uid and v_thread.user_high <> v_uid) then
    raise exception 'THREAD_NOT_FOUND';
  end if;

  v_partner_id := case when v_thread.user_low = v_uid then v_thread.user_high else v_thread.user_low end;
  if not public.can_direct_message(v_uid, v_partner_id) then
    raise exception 'DIRECT_MESSAGE_NOT_ALLOWED';
  end if;

  select * into v_partner from public.profiles where id = v_partner_id;
  select last_read_at into v_partner_last_read_at
  from public.direct_read_cursors
  where thread_id = p_thread_id and user_id = v_partner_id;

  select coalesce(jsonb_agg(m_json order by created_at asc), '[]'::jsonb) into v_messages
  from (
    select
      m.created_at,
      jsonb_build_object(
        'id', m.id,
        'thread_id', m.thread_id,
        'sender_id', m.sender_id,
        'body', m.body,
        'created_at', m.created_at
      ) as m_json
    from public.direct_messages m
    where m.thread_id = p_thread_id
    order by m.created_at desc, m.id desc
    limit greatest(1, least(200, coalesce(p_limit, 60)))
  ) sub;

  return jsonb_build_object(
    'thread_id', v_thread.id,
    'matched_via', v_thread.matched_via,
    'created_at', v_thread.created_at,
    'partner_last_read_at', v_partner_last_read_at,
    'partner', jsonb_build_object(
      'id', v_partner.id,
      'nickname', v_partner.nickname,
      'username', v_partner.username
    ),
    'messages', v_messages
  );
end;
$$;
revoke all on function public.list_direct_messages(uuid, integer, uuid) from public, anon;
grant execute on function public.list_direct_messages(uuid, integer, uuid) to authenticated;

-- Participant-only read policy on direct_read_cursors + Realtime publication for DM live updates.
drop policy if exists direct_read_cursors_participants on public.direct_read_cursors;
create policy direct_read_cursors_participants on public.direct_read_cursors
  for select to authenticated
  using (
    exists (
      select 1 from public.direct_threads dt
      where dt.id = thread_id
        and (dt.user_low = auth.uid() or dt.user_high = auth.uid())
    )
  );

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'direct_messages'
    ) then
      alter publication supabase_realtime add table public.direct_messages;
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'direct_read_cursors'
    ) then
      alter publication supabase_realtime add table public.direct_read_cursors;
    end if;
  end if;
end $$;

notify pgrst, 'reload schema';
