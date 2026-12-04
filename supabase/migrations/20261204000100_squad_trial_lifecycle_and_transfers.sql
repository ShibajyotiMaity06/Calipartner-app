-- Squad trial-first model (no free rooms), paused takeover, ownership transfer requests, and Day-5 trial reminder emails.
-- New migration only; historical migrations remain immutable.

update public.remote_config
set value = '7'::jsonb,
    description = 'Seven-day no-card squad trial'
where key = 'trial_length_days';

create or replace function public.get_plus_trial_offer(p_device_hash text default null)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  e public.entitlements;
  c public.plus_trial_claims;
  active boolean;
  eligible boolean;
begin
  if auth.uid() is null then raise exception 'UNAUTHENTICATED'; end if;
  select * into e from public.entitlements where user_id = auth.uid();
  select * into c from public.plus_trial_claims where user_id = auth.uid();
  active := coalesce(e.source = 'none' and e.tier = 'plus' and e.status = 'trial' and e.period_end > now(), false);
  eligible := e.trial_started_at is null
    and c.id is null
    and coalesce(e.source, 'none') = 'none'
    and not (coalesce(e.status in ('paid', 'grace'), false) and (e.period_end is null or e.period_end > now()))
    and not exists (select 1 from public.web_billing_checkouts where user_id = auth.uid() and state <> 'closed')
    and (
      nullif(btrim(p_device_hash), '') is null
      or not exists (select 1 from public.device_trials where device_hash = p_device_hash and user_id <> auth.uid())
    );
  return jsonb_build_object(
    'eligible', eligible,
    'active', active,
    'expired', coalesce(c.ends_at <= now(), false) and public.active_room_tier(auth.uid()) = 'free',
    'started_at', coalesce(c.started_at, e.trial_started_at),
    'ends_at', case when active then e.period_end else c.ends_at end,
    'claim_id', c.id,
    'server_now', now()
  );
end;
$$;

create or replace function public.claim_plus_trial(p_client_id uuid, p_device_hash text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  actor uuid := auth.uid();
  c public.plus_trial_claims;
  offer jsonb;
  started timestamptz := now();
begin
  if actor is null then raise exception 'UNAUTHENTICATED'; end if;
  if p_client_id is null or nullif(btrim(p_device_hash), '') is null or length(p_device_hash) > 256 then
    raise exception 'INVALID_TRIAL_REQUEST';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(actor::text, 907));
  perform pg_advisory_xact_lock(hashtextextended(p_device_hash, 908));

  select * into c from public.plus_trial_claims where id = p_client_id;
  if found and c.user_id <> actor then raise exception 'NOT_AUTHORIZED'; end if;
  select * into c from public.plus_trial_claims where user_id = actor;
  if found then return public.get_plus_trial_offer(p_device_hash); end if;

  offer := public.get_plus_trial_offer(p_device_hash);
  if not (offer->>'eligible')::boolean then raise exception 'TRIAL_NOT_ELIGIBLE'; end if;

  insert into public.plus_trial_claims(id, user_id, started_at, ends_at)
  values (p_client_id, actor, started, started + interval '7 days');

  insert into public.device_trials(device_hash, user_id, trial_started_at)
  values (p_device_hash, actor, started)
  on conflict (device_hash) do nothing;

  insert into public.entitlements(user_id, tier, period, source, status, trial_started_at, period_end, cancel_at_period_end, updated_at)
  values (actor, 'plus', 'monthly', 'none', 'trial', started, started + interval '7 days', true, started)
  on conflict (user_id) do update set
    tier = 'plus',
    period = 'monthly',
    source = 'none',
    status = 'trial',
    trial_started_at = excluded.trial_started_at,
    period_end = excluded.period_end,
    cancel_at_period_end = true,
    updated_at = excluded.updated_at;

  perform public.recompute_room_state(id)
  from public.rooms
  where plan_holder_id = actor and state <> 'archived';

  return public.get_plus_trial_offer(p_device_hash);
end;
$$;

revoke all on function public.get_plus_trial_offer(text), public.claim_plus_trial(uuid, text) from public, anon;
grant execute on function public.get_plus_trial_offer(text), public.claim_plus_trial(uuid, text) to authenticated;

alter table public.plus_trial_claims
  add column if not exists day5_email_sent_at timestamptz;

create table if not exists public.room_ownership_transfers (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  from_user_id uuid not null references auth.users(id) on delete cascade,
  to_user_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'cancelled')),
  created_at timestamptz not null default now(),
  responded_at timestamptz
);

create index if not exists idx_room_ownership_transfers_room_status
  on public.room_ownership_transfers(room_id, status, created_at desc);

alter table public.room_ownership_transfers enable row level security;
revoke all on public.room_ownership_transfers from public, anon, authenticated;
grant select on public.room_ownership_transfers to authenticated;
grant all on public.room_ownership_transfers to service_role;

drop policy if exists room_ownership_transfers_member_read on public.room_ownership_transfers;
create policy room_ownership_transfers_member_read
  on public.room_ownership_transfers
  for select
  to authenticated
  using (public.is_room_member(room_id, auth.uid()));

drop policy if exists room_ownership_transfers_service on public.room_ownership_transfers;
create policy room_ownership_transfers_service
  on public.room_ownership_transfers
  for all
  to service_role
  using (true)
  with check (true);

-- No free rooms at all: only active 7-day trial hosts (1 room) and paid Pro/legacy Plus hosts can create rooms.
create or replace function public.hosted_room_limit(p_user_id uuid)
returns integer language sql stable security definer set search_path = public, pg_temp as $$
  select case public.active_room_tier(p_user_id)
    when 'pro' then 20
    when 'plus' then
      case
        when exists (
          select 1 from public.entitlements e
          where e.user_id = p_user_id
            and e.status in ('paid', 'grace')
            and (e.period_end is null or e.period_end > now())
        ) then 3
        else 1
      end
    else 0
  end;
$$;

create or replace function public.can_create_room(p_user_id uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select p_user_id is not null
    and public.hosted_room_limit(p_user_id) > 0
    and (
      select count(*) from public.rooms
      where plan_holder_id = p_user_id and state <> 'archived'
    ) < public.hosted_room_limit(p_user_id);
$$;

create or replace function public.room_is_usable(p_room_id uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((
    select r.state not in ('locked', 'archived')
      and public.active_room_tier(r.plan_holder_id) <> 'free'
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

create or replace function public.create_room_v3(p_client_id uuid, p_name text, p_device_hash text default null)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_uid uuid := auth.uid(); v_room public.rooms; v_cap integer;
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
  v_cap := case public.active_room_tier(v_uid) when 'pro' then 9999 when 'plus' then 5 else 2 end;
  insert into public.rooms(id, name, code, state, who_can_invite, created_by, plan_holder_id, member_cap, requires_host_plan)
  values (p_client_id, trim(p_name), public.generate_room_code(), 'dormant', 'host_only', v_uid, v_uid, v_cap, true)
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

-- Recompute keeps frozen/paused rooms locked with all history preserved when the host lapses.
create or replace function public.recompute_room_state(p_room_id uuid)
returns text language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_room public.rooms;
  v_count integer;
  v_cap integer;
  v_rank integer;
  v_freeze timestamptz;
  v_state text;
begin
  select * into v_room from public.rooms where id = p_room_id for update;
  if not found then return null; end if;
  if v_room.state = 'archived' then return 'archived'; end if;

  select count(*) into v_count
  from public.room_members
  where room_id = p_room_id and status in ('active', 'paused', 'locked');

  select count(*) into v_rank
  from public.rooms
  where plan_holder_id = v_room.plan_holder_id
    and state <> 'archived'
    and (created_at, id) <= (v_room.created_at, v_room.id);

  v_cap := public.room_cap(p_room_id);

  if public.active_room_tier(v_room.plan_holder_id) = 'free'
     or v_count > v_cap
     or v_rank > public.hosted_room_limit(v_room.plan_holder_id) then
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
      requires_host_plan = true,
      dormant_at = case when v_state = 'dormant' then coalesce(dormant_at, now()) else null end,
      updated_at = now()
  where id = p_room_id
    and (
      state is distinct from v_state
      or member_cap is distinct from v_cap
      or locked_at is not null
      or over_capacity_at is not null
      or requires_host_plan is distinct from true
    );
  return v_state;
end;
$$;

-- Atomic 7-day no-card trial claim + squad creation (retry-safe by room/trial id).
create or replace function public.create_trial_squad(
  p_room_id uuid,
  p_trial_id uuid,
  p_name text,
  p_device_hash text,
  p_friend_ids uuid[] default null
)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := auth.uid();
  v_existing public.rooms;
  v_offer jsonb;
  v_room jsonb;
begin
  if v_uid is null then raise exception 'UNAUTHENTICATED'; end if;
  if p_room_id is null or p_trial_id is null or p_name is null or length(trim(p_name)) not between 1 and 100 then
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
      'trial', public.get_plus_trial_offer(p_device_hash)
    );
  end if;

  if public.active_room_tier(v_uid) = 'free' then
    v_offer := public.claim_plus_trial(p_trial_id, p_device_hash);
  else
    v_offer := public.get_plus_trial_offer(p_device_hash);
  end if;

  if coalesce(cardinality(p_friend_ids), 0) > 0 then
    v_room := public.create_squad_with_friends(p_room_id, p_name, p_friend_ids);
  else
    v_room := public.create_room_v3(p_room_id, p_name, p_device_hash);
  end if;

  return v_room || jsonb_build_object('trial', v_offer);
end;
$$;

-- Safe room code preview for Join with a code (Screen 132). Never exposes member lists or diaries.
create or replace function public.lookup_room_by_code(p_code text)
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := auth.uid();
  v_room public.rooms;
  v_owner_name text;
  v_member_count integer;
  v_is_frozen boolean;
  v_is_member boolean;
  v_is_blocked boolean;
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

  v_is_frozen := not public.room_is_usable(v_room.id);

  return jsonb_build_object(
    'found', true,
    'room_id', v_room.id,
    'name', v_room.name,
    'state', case when v_is_frozen then 'locked' else v_room.state end,
    'member_count', coalesce(v_member_count, 0),
    'owner_name', coalesce(v_owner_name, 'Owner'),
    'is_frozen', v_is_frozen,
    'is_member', v_is_member,
    'can_join', (not v_is_frozen) and (coalesce(v_member_count, 0) < public.room_cap(v_room.id) or v_is_member)
  );
end;
$$;

-- Allow any existing member or new Pro user with a frozen room's code to take ownership & resume it.
create or replace function public.sponsor_room(p_room_id uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_room public.rooms; v_count integer; v_tier text;
begin
  if auth.uid() is null then raise exception 'UNAUTHENTICATED'; end if;
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text, 31));
  select * into v_room from public.rooms where id = p_room_id for update;
  if not found then raise exception 'ROOM_NOT_FOUND'; end if;
  if not public.is_room_member(p_room_id, auth.uid()) then raise exception 'NOT_ROOM_MEMBER'; end if;
  if v_room.state = 'archived' then raise exception 'ROOM_ARCHIVED'; end if;
  -- A former host retry must not displace a successful takeover.
  if v_room.plan_holder_id <> auth.uid()
     and v_room.state <> 'locked'
     and public.room_is_usable(p_room_id)
     and not exists (
       select 1 from public.room_ownership_transfers t
       where t.room_id = p_room_id and t.to_user_id = auth.uid() and t.status = 'pending'
     ) then
    raise exception 'ROOM_NOT_LOCKED';
  end if;
  v_tier := public.active_room_tier(auth.uid());
  if v_tier = 'free' then raise exception 'PLAN_REQUIRED'; end if;
  select count(*) into v_count
  from public.room_members
  where room_id = p_room_id and status in ('active', 'paused', 'locked');
  if v_count > (case when v_tier = 'pro' then 9999 else 5 end) then raise exception 'ROOM_FULL'; end if;
  if v_room.plan_holder_id <> auth.uid() and not public.can_create_room(auth.uid()) then
    raise exception 'HOSTED_ROOM_LIMIT';
  end if;

  update public.room_members
  set role = case when user_id = auth.uid() then 'host' else 'member' end,
      updated_at = now()
  where room_id = p_room_id;

  update public.rooms
  set plan_holder_id = auth.uid(),
      state = case when v_count >= 2 then 'active' else 'dormant' end,
      locked_at = null,
      updated_at = now()
  where id = p_room_id;

  update public.room_ownership_transfers
  set status = case when to_user_id = auth.uid() then 'accepted' else 'cancelled' end,
      responded_at = now()
  where room_id = p_room_id and status = 'pending';

  perform public.recompute_room_state(p_room_id);
  return jsonb_build_object(
    'status', 'sponsored',
    'room_id', p_room_id,
    'plan_holder_id', auth.uid(),
    'member_cap', public.room_cap(p_room_id)
  );
end;
$$;

create or replace function public.take_ownership_by_code(p_code text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := auth.uid();
  v_room public.rooms;
  v_tier text;
  v_count integer;
begin
  if v_uid is null then raise exception 'UNAUTHENTICATED'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text, 31));
  select * into v_room from public.rooms where code = upper(trim(p_code)) for update;
  if not found then raise exception 'ROOM_NOT_FOUND'; end if;
  if v_room.state = 'archived' then raise exception 'ROOM_ARCHIVED'; end if;
  if public.room_is_usable(v_room.id) and v_room.state <> 'locked' then
    raise exception 'ROOM_NOT_LOCKED';
  end if;
  if exists (
    select 1 from public.blocks b
    join public.room_members m on m.room_id = v_room.id and m.status <> 'left'
    where (b.blocker_id = v_uid and b.blocked_id = m.user_id)
       or (b.blocked_id = v_uid and b.blocker_id = m.user_id)
  ) then
    raise exception 'USER_BLOCKED';
  end if;

  v_tier := public.active_room_tier(v_uid);
  if v_tier <> 'pro' then raise exception 'PLAN_REQUIRED'; end if;
  if not public.can_create_room(v_uid) and v_room.plan_holder_id <> v_uid then
    raise exception 'HOSTED_ROOM_LIMIT';
  end if;

  insert into public.room_members(room_id, user_id, role, status)
  values (v_room.id, v_uid, 'host', 'active')
  on conflict (room_id, user_id) do update
    set role = 'host', status = 'active', updated_at = now();

  update public.room_members
  set role = case when user_id = v_uid then 'host' else 'member' end,
      updated_at = now()
  where room_id = v_room.id;

  select count(*) into v_count
  from public.room_members
  where room_id = v_room.id and status in ('active', 'paused', 'locked');

  update public.rooms
  set plan_holder_id = v_uid,
      state = case when v_count >= 2 then 'active' else 'dormant' end,
      locked_at = null,
      updated_at = now()
  where id = v_room.id;

  update public.room_ownership_transfers
  set status = case when to_user_id = v_uid then 'accepted' else 'cancelled' end,
      responded_at = now()
  where room_id = v_room.id and status = 'pending';

  perform public.recompute_room_state(v_room.id);
  return jsonb_build_object(
    'status', 'taken_over',
    'room_id', v_room.id,
    'name', v_room.name,
    'plan_holder_id', v_uid
  );
end;
$$;

create or replace function public.request_ownership_transfer(p_room_id uuid, p_target_user_id uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := auth.uid();
  v_room public.rooms;
  v_host_name text;
begin
  if v_uid is null then raise exception 'UNAUTHENTICATED'; end if;
  if p_target_user_id is null or p_target_user_id = v_uid then
    raise exception 'INVALID_TARGET';
  end if;

  select * into v_room from public.rooms where id = p_room_id for update;
  if not found then raise exception 'ROOM_NOT_FOUND'; end if;
  if v_room.state = 'archived' then raise exception 'ROOM_ARCHIVED'; end if;
  if v_room.plan_holder_id <> v_uid then raise exception 'NOT_AUTHORIZED'; end if;
  if not public.is_room_member(p_room_id, p_target_user_id) then
    raise exception 'NOT_ROOM_MEMBER';
  end if;

  update public.room_ownership_transfers
  set status = 'cancelled', responded_at = now()
  where room_id = p_room_id and status = 'pending';

  insert into public.room_ownership_transfers(room_id, from_user_id, to_user_id, status)
  values (p_room_id, v_uid, p_target_user_id, 'pending');

  select coalesce(nullif(trim(nickname), ''), username, 'The squad owner')
  into v_host_name
  from public.profiles
  where id = v_uid;

  insert into public.push_notification_queue(user_id, notification_type, title, body, data)
  values (
    p_target_user_id,
    'room_state_change',
    'Squad ownership request',
    coalesce(v_host_name, 'The squad owner') || ' asked you to take over ' || v_room.name || '.',
    jsonb_build_object('room_id', p_room_id, 'action', 'take_over')
  );

  return jsonb_build_object(
    'status', 'requested',
    'room_id', p_room_id,
    'to_user_id', p_target_user_id
  );
end;
$$;

create or replace function public.decline_ownership_transfer(p_room_id uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'UNAUTHENTICATED'; end if;
  update public.room_ownership_transfers
  set status = 'declined', responded_at = now()
  where room_id = p_room_id and to_user_id = v_uid and status = 'pending';
  return jsonb_build_object('status', 'declined', 'room_id', p_room_id);
end;
$$;

create or replace function public.nudge_host_to_resume(p_room_id uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := auth.uid();
  v_room public.rooms;
  v_sender_name text;
begin
  if v_uid is null then raise exception 'UNAUTHENTICATED'; end if;
  select * into v_room from public.rooms where id = p_room_id;
  if not found then raise exception 'ROOM_NOT_FOUND'; end if;
  if not public.is_room_member(p_room_id, v_uid) then raise exception 'NOT_ROOM_MEMBER'; end if;
  if v_room.plan_holder_id = v_uid then raise exception 'NOT_AUTHORIZED'; end if;
  if not public.check_rate_limit('nudge_resume:' || v_uid::text || ':' || p_room_id::text, 1, 86400) then
    raise exception 'RATE_LIMITED';
  end if;

  select coalesce(nullif(trim(nickname), ''), username, 'A squad member')
  into v_sender_name
  from public.profiles
  where id = v_uid;

  insert into public.push_notification_queue(user_id, notification_type, title, body, data)
  values (
    v_room.plan_holder_id,
    'nudge',
    v_room.name || ' is paused',
    coalesce(v_sender_name, 'A squad member') || ' asked to resume ' || v_room.name || '.',
    jsonb_build_object('room_id', p_room_id, 'action', 'resume')
  );

  return jsonb_build_object('sent', true, 'room_id', p_room_id);
end;
$$;

-- Enrich get_my_rooms() preserving all existing keys and adding trial/pause/transfer state.
create or replace function public.get_my_rooms()
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null then raise exception 'UNAUTHENTICATED'; end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', r.id,
      'name', r.name,
      'code', r.code,
      'state', case when not public.room_is_usable(r.id) and r.state <> 'archived' then 'locked' else r.state end,
      'created_at', r.created_at,
      'locked_at', r.locked_at,
      'who_can_invite', r.who_can_invite,
      'plan_holder_id', r.plan_holder_id,
      'plan_holder_name', ph.nickname,
      'pinned_goal', r.pinned_goal,
      'member_cap', public.room_cap(r.id),
      'role', own.role,
      'my_status', own.status,
      'member_count', (
        select count(*)
        from public.room_members m
        where m.room_id = r.id and m.status in ('active', 'paused', 'locked')
      ),
      'host_trial_started_at', pt.started_at,
      'host_trial_ends_at', pt.ends_at,
      'host_on_trial', coalesce(
        phe.source = 'none' and phe.tier = 'plus' and phe.status = 'trial' and phe.period_end > now(),
        false
      ),
      'host_lapsed_reason', case
        when public.active_room_tier(r.plan_holder_id) <> 'free' then null
        when pt.id is not null or phe.source = 'none' then 'trial'
        else 'pro'
      end,
      'pending_transfer_to_me', exists (
        select 1 from public.room_ownership_transfers t
        where t.room_id = r.id and t.to_user_id = auth.uid() and t.status = 'pending'
      ),
      'pending_transfer_from_name', (
        select fp.nickname
        from public.room_ownership_transfers t
        join public.profiles fp on fp.id = t.from_user_id
        where t.room_id = r.id and t.to_user_id = auth.uid() and t.status = 'pending'
        order by t.created_at desc limit 1
      ),
      'pending_transfer_to_name', (
        select tp.nickname
        from public.room_ownership_transfers t
        join public.profiles tp on tp.id = t.to_user_id
        where t.room_id = r.id and t.from_user_id = auth.uid() and t.status = 'pending'
        order by t.created_at desc limit 1
      )
    ) order by r.created_at, r.id), '[]'::jsonb)
    from public.room_members own
    join public.rooms r on r.id = own.room_id
    left join public.profiles ph on ph.id = r.plan_holder_id
    left join public.entitlements phe on phe.user_id = r.plan_holder_id
    left join public.plus_trial_claims pt on pt.user_id = r.plan_holder_id
    where own.user_id = auth.uid()
      and own.status in ('active', 'paused', 'locked')
      and r.state <> 'archived'
  );
end;
$$;

-- Unlock Compare meals & workouts for active 7-day trial hosts (matches Screen 131 & 140), keeping Free locked.
do $$
declare
  body text := pg_get_functiondef('public.get_squad_compare(uuid,uuid,uuid,text)'::regprocedure);
  needle text := 'v_is_pro := (public.active_room_tier(auth.uid()) = ''pro'');';
begin
  if position(needle in body) > 0 then
    execute replace(body, needle, 'v_is_pro := (public.active_room_tier(auth.uid()) in (''plus'', ''pro''));');
  end if;
end;
$$;

-- Day-5 trial reminder email helper RPCs for cron-room-maintenance (service_role only).
create or replace function public.get_trial_day5_email_targets()
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if coalesce(auth.jwt()->>'role', '') <> 'service_role' then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'claim_id', c.id,
      'user_id', c.user_id,
      'email', u.email,
      'nickname', coalesce(nullif(trim(p.nickname), ''), p.username, 'there'),
      'ends_at', c.ends_at,
      'room_id', r.id,
      'room_name', r.name,
      'member_count', coalesce(mc.cnt, 1)
    ))
    from public.plus_trial_claims c
    join auth.users u on u.id = c.user_id
    left join public.profiles p on p.id = c.user_id
    left join public.entitlements e on e.user_id = c.user_id
    left join lateral (
      select rm.id, rm.name
      from public.rooms rm
      where rm.plan_holder_id = c.user_id and rm.state <> 'archived'
      order by rm.created_at asc limit 1
    ) r on true
    left join lateral (
      select count(*)::integer as cnt
      from public.room_members m
      where m.room_id = r.id and m.status in ('active', 'paused', 'locked')
    ) mc on true
    where c.day5_email_sent_at is null
      and u.email is not null
      and c.started_at <= now() - interval '4 days'
      and c.ends_at > now()
      and not (
        e.tier = 'pro'
        and e.status in ('paid', 'grace')
        and (e.period_end is null or e.period_end > now())
      )
  ), '[]'::jsonb);
end;
$$;

create or replace function public.mark_trial_day5_email_sent(p_claim_id uuid)
returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if coalesce(auth.jwt()->>'role', '') <> 'service_role' then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  update public.plus_trial_claims
  set day5_email_sent_at = now()
  where id = p_claim_id and day5_email_sent_at is null;
  return found;
end;
$$;

revoke all on function
  public.create_trial_squad(uuid, uuid, text, text, uuid[]),
  public.lookup_room_by_code(text),
  public.take_ownership_by_code(text),
  public.request_ownership_transfer(uuid, uuid),
  public.decline_ownership_transfer(uuid),
  public.nudge_host_to_resume(uuid),
  public.get_my_rooms()
from public, anon;

grant execute on function
  public.create_trial_squad(uuid, uuid, text, text, uuid[]),
  public.lookup_room_by_code(text),
  public.take_ownership_by_code(text),
  public.request_ownership_transfer(uuid, uuid),
  public.decline_ownership_transfer(uuid),
  public.nudge_host_to_resume(uuid),
  public.get_my_rooms()
to authenticated;

revoke all on function
  public.get_trial_day5_email_targets(),
  public.mark_trial_day5_email_sent(uuid)
from public, anon, authenticated;

grant execute on function
  public.get_trial_day5_email_targets(),
  public.mark_trial_day5_email_sent(uuid)
to service_role;

notify pgrst, 'reload schema';
