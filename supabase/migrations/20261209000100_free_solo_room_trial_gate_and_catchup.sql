-- Migration: Free onboarding solo room (1 member), 7-day unlimited trial rooms (max 20/room),
-- trial-gated friend invites, Pro unblock by any member (becoming host), and paused-day XP/streak catch-up.

alter table public.rooms
  add column if not exists is_solo_free boolean not null default false;

update public.remote_config
set value = '{"free":1,"basic":2,"plus":20,"pro":20,"community":20}'::jsonb
where key = 'room_caps';

update public.remote_config
set value = '20'::jsonb
where key = 'trial_cap';

update public.room_tier_configs
set member_cap = case
  when tier in ('pro', 'plus', 'community') then 20
  when tier = 'basic' then 2
  else 1
end;

-- Trial ('plus', status='trial') and Pro ('pro') users can host as many rooms as they like (9999),
-- legacy paid Plus retains its 3-room cap, and free users have 0 multi-member hosted room quota.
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
    else 0
  end;
$$;

-- Max 20 members per room during active trial or Pro; legacy paid Plus keeps 5; free solo room allows 1 member until trial/Pro.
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
    when r.is_solo_free then 1
    else 2
  end
  from public.rooms r
  where r.id = p_room_id;
$$;

-- A free solo onboarding room stays usable/dormant with 1 member (host + Ember);
-- multi-member or lapsed trial/Pro rooms lock cleanly when the host tier drops to 'free'.
create or replace function public.room_is_usable(p_room_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce((
    select r.state not in ('locked', 'archived')
      and (
        (r.is_solo_free and not r.requires_host_plan and (
          select count(*) from public.room_members m
          where m.room_id = r.id and m.status in ('active', 'paused', 'locked')
        ) <= 1)
        or (
          public.active_room_tier(r.plan_holder_id) <> 'free'
          and (
            select count(*) from public.room_members m
            where m.room_id = r.id and m.status in ('active', 'paused', 'locked')
          ) <= public.room_cap(r.id)
          and (
            select count(*) from public.rooms other
            where other.plan_holder_id = r.plan_holder_id
              and other.state <> 'archived'
              and not (other.is_solo_free and not other.requires_host_plan)
              and (other.created_at, other.id) <= (r.created_at, r.id)
          ) <= public.hosted_room_limit(r.plan_holder_id)
        )
      )
    from public.rooms r
    where r.id = p_room_id
  ), false);
$$;

create or replace function public.can_create_room(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select p_user_id is not null
    and public.hosted_room_limit(p_user_id) > 0
    and (
      select count(*) from public.rooms
      where plan_holder_id = p_user_id
        and state <> 'archived'
        and not (is_solo_free and not requires_host_plan)
    ) < public.hosted_room_limit(p_user_id);
$$;

-- Backfill XP & streak days accumulated by members while a room was paused/locked.
create or replace function public.backfill_paused_room_xp_and_streak(
  p_room_id uuid,
  p_from_ts timestamptz default null
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_room public.rooms;
  v_from_ts timestamptz;
  v_today date := (now() at time zone 'UTC')::date;
  v_max_member_date date;
  v_day date;
  v_member record;
  v_workout_cnt integer;
  v_meal_cnt integer;
begin
  select * into v_room from public.rooms where id = p_room_id;
  if not found or not public.room_is_usable(p_room_id) then
    return;
  end if;

  v_from_ts := greatest(
    coalesce(p_from_ts, v_room.locked_at, now() - interval '30 days'),
    now() - interval '30 days'
  );

  for v_member in
    select m.user_id, coalesce(nullif(trim(p.timezone), ''), 'UTC') as tz
    from public.room_members m
    left join public.profiles p on p.id = m.user_id
    where m.room_id = p_room_id
      and m.status in ('active', 'paused', 'locked')
  loop
    select (now() at time zone v_member.tz)::date into v_max_member_date;
    if v_max_member_date > v_today then
      v_today := v_max_member_date;
    end if;

    v_day := (v_from_ts at time zone v_member.tz)::date;
    while v_day <= v_max_member_date loop
      select count(*)::integer into v_workout_cnt
      from public.workouts w
      where w.user_id = v_member.user_id
        and w.deleted_at is null
        and w.local_date = to_char(v_day, 'YYYY-MM-DD');

      if v_workout_cnt > 0 then
        insert into public.squad_xp_events (room_id, user_id, event_type, xp_amount, source_key, local_date)
        values (
          p_room_id,
          v_member.user_id,
          'workout',
          5,
          'workout:' || v_member.user_id::text || ':' || to_char(v_day, 'YYYY-MM-DD'),
          to_char(v_day, 'YYYY-MM-DD')
        )
        on conflict (room_id, source_key) do nothing;
      end if;

      select count(*)::integer into v_meal_cnt
      from public.food_entries fe
      where fe.user_id = v_member.user_id
        and fe.deleted_at is null
        and fe.local_date = v_day;

      if v_meal_cnt > 0 then
        insert into public.squad_xp_events (room_id, user_id, event_type, xp_amount, source_key, local_date)
        values (
          p_room_id,
          v_member.user_id,
          'meal',
          3,
          'meal:' || v_member.user_id::text || ':' || to_char(v_day, 'YYYY-MM-DD'),
          to_char(v_day, 'YYYY-MM-DD')
        )
        on conflict (room_id, source_key) do nothing;
      end if;

      perform public.evaluate_member_macro_goal_xp(p_room_id, v_member.user_id, to_char(v_day, 'YYYY-MM-DD'));
      v_day := v_day + 1;
    end loop;
  end loop;

  perform public.recompute_room_xp_totals(p_room_id);
  perform public.recompute_squad_streak_and_xp(p_room_id, to_char(v_today, 'YYYY-MM-DD'));
end;
$$;

-- Recompute keeps frozen rooms locked; transitioning out of locked automatically restores + backfills paused-day XP/streaks.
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
    and not (is_solo_free and not requires_host_plan)
    and (created_at, id) <= (v_room.created_at, v_room.id);

  v_cap := public.room_cap(p_room_id);

  if (
      (not (v_room.is_solo_free and not v_room.requires_host_plan and v_count <= 1))
      and (
        public.active_room_tier(v_room.plan_holder_id) = 'free'
        or v_count > v_cap
        or v_rank > public.hosted_room_limit(v_room.plan_holder_id)
      )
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

-- Every user gets 1 free solo room during onboarding (1 member: host + Ember, cannot invite until trial or Pro).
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
  v_cap integer;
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

  -- Idempotently return any already-created solo room for this user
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
  v_cap := case when v_requires_plan then 20 else 1 end;

  insert into public.rooms(
    id, name, code, state, who_can_invite, created_by, plan_holder_id,
    member_cap, requires_host_plan, is_solo_free, companion_id, companion_name
  )
  values (
    p_room_id, v_clean_name, public.generate_room_code(), 'dormant', 'host_only', v_uid, v_uid,
    v_cap, v_requires_plan, true, 'ember', 'Ember'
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

-- Activating the 7-day trial unlocks existing solo rooms (up to 20 members & invite rights) + unlimited room creation.
create or replace function public.start_trial_and_unlock_rooms(
  p_trial_id uuid,
  p_device_hash text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_offer jsonb;
begin
  if v_uid is null then raise exception 'UNAUTHENTICATED'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text, 31));

  v_offer := public.claim_plus_trial(p_trial_id, p_device_hash);

  update public.rooms
  set requires_host_plan = true,
      member_cap = 20,
      locked_at = null,
      state = case
        when (
          select count(*) from public.room_members m
          where m.room_id = public.rooms.id and m.status in ('active', 'paused', 'locked')
        ) >= 2 then 'active'
        else 'dormant'
      end,
      updated_at = now()
  where plan_holder_id = v_uid
    and is_solo_free = true
    and state <> 'archived';

  return v_offer;
end;
$$;

create or replace function public.create_room_v3(p_client_id uuid, p_name text, p_device_hash text default null)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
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
    else 1
  end;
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

create or replace function public.create_trial_squad(
  p_room_id uuid,
  p_trial_id uuid,
  p_name text,
  p_device_hash text,
  p_friend_ids uuid[] default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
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
    v_offer := public.start_trial_and_unlock_rooms(p_trial_id, p_device_hash);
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

-- Server-side invite/admit gate: solo free room without trial or Pro cannot admit a 2nd member.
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
  if public.active_room_tier(v_room.plan_holder_id) = 'free' then
    raise exception 'PLAN_REQUIRED';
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
  update public.rooms set requires_host_plan = true, updated_at = now() where id = p_room_id;
  perform public.recompute_room_state(p_room_id);
end;
$$;

revoke all on function public.admit_room_member_v3(uuid, uuid) from public, anon, authenticated;

-- Enrich lookup_room_by_code with mascot & level for invite landing (Screenshot 4).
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
    'companion_id', v_room.companion_id,
    'companion_name', coalesce(nullif(trim(v_room.companion_name), ''), initcap(v_room.companion_id)),
    'level', v_room.level,
    'xp_total', v_room.xp_total,
    'is_frozen', v_is_frozen,
    'is_member', v_is_member,
    'can_join', (not v_is_frozen)
      and public.active_room_tier(v_room.plan_holder_id) <> 'free'
      and (coalesce(v_member_count, 0) < public.room_cap(v_room.id) or v_is_member)
  );
end;
$$;

-- Any paid Pro member (or host) can unblock a paused room, become host, and backfill paused-day XP & streaks.
create or replace function public.sponsor_room(p_room_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_room public.rooms;
  v_count integer;
  v_tier text;
  v_has_paid boolean;
  v_was_locked_at timestamptz;
begin
  if auth.uid() is null then raise exception 'UNAUTHENTICATED'; end if;
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text, 31));

  select * into v_room from public.rooms where id = p_room_id for update;
  if not found then raise exception 'ROOM_NOT_FOUND'; end if;
  if not public.is_room_member(p_room_id, auth.uid()) then raise exception 'NOT_ROOM_MEMBER'; end if;
  if v_room.state = 'archived' then raise exception 'ROOM_ARCHIVED'; end if;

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
  select exists (
    select 1 from public.entitlements e
    where e.user_id = auth.uid()
      and e.status in ('paid', 'grace')
      and (e.period_end is null or e.period_end > now())
  ) into v_has_paid;

  if v_tier = 'free' or not v_has_paid then
    raise exception 'PLAN_REQUIRED';
  end if;

  select count(*) into v_count
  from public.room_members
  where room_id = p_room_id and status in ('active', 'paused', 'locked');

  if v_count > (case when v_tier = 'pro' then 20 else 5 end) then
    raise exception 'ROOM_FULL';
  end if;

  if v_room.plan_holder_id <> auth.uid() and not public.can_create_room(auth.uid()) then
    raise exception 'HOSTED_ROOM_LIMIT';
  end if;

  v_was_locked_at := v_room.locked_at;

  update public.room_members
  set role = case when user_id = auth.uid() then 'host' else 'member' end,
      updated_at = now()
  where room_id = p_room_id;

  update public.rooms
  set plan_holder_id = auth.uid(),
      requires_host_plan = true,
      member_cap = 20,
      state = case when v_count >= 2 then 'active' else 'dormant' end,
      locked_at = null,
      updated_at = now()
  where id = p_room_id;

  update public.room_ownership_transfers
  set status = case when to_user_id = auth.uid() then 'accepted' else 'cancelled' end,
      responded_at = now()
  where room_id = p_room_id and status = 'pending';

  perform public.recompute_room_state(p_room_id);
  if v_was_locked_at is not null then
    perform public.backfill_paused_room_xp_and_streak(p_room_id, v_was_locked_at);
  end if;

  return jsonb_build_object(
    'status', 'sponsored',
    'room_id', p_room_id,
    'plan_holder_id', auth.uid(),
    'member_cap', public.room_cap(p_room_id)
  );
end;
$$;

-- Include is_solo_free in get_my_rooms() so client gates invites accurately on solo free rooms.
create or replace function public.get_my_rooms()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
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
      'is_solo_free', r.is_solo_free,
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
      ),
      'companion_id', r.companion_id,
      'companion_name', coalesce(nullif(trim(r.companion_name), ''), initcap(r.companion_id)),
      'xp_total', r.xp_total,
      'level', r.level,
      'squad_streak_days', r.squad_streak_days,
      'is_discoverable', r.is_discoverable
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

revoke all on function
  public.create_free_solo_room(uuid, text),
  public.start_trial_and_unlock_rooms(uuid, text),
  public.lookup_room_by_code(text),
  public.sponsor_room(uuid),
  public.get_my_rooms()
from public, anon;

grant execute on function
  public.create_free_solo_room(uuid, text),
  public.start_trial_and_unlock_rooms(uuid, text),
  public.lookup_room_by_code(text),
  public.sponsor_room(uuid),
  public.get_my_rooms()
to authenticated;

create or replace function public.send_room_invitation(
  p_room_id uuid,
  p_username text
)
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

  if public.active_room_tier(v_room.plan_holder_id) = 'free' then
    raise exception 'PLAN_REQUIRED' using errcode = 'P0001';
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
  where room_id = p_room_id and status = 'active';

  if v_member_count >= v_cap then
    raise exception 'ROOM_FULL' using errcode = 'P0001';
  end if;

  select id, discoverable into v_recipient
  from public.profiles
  where username = lower(trim(p_username))::citext;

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

create or replace function public.create_squad_with_friends(p_client_id uuid, p_name text, p_friend_ids uuid[])
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_room jsonb;
  v_friend uuid;
  v_cap integer;
  v_tier text;
begin
  if auth.uid() is null then raise exception 'UNAUTHENTICATED'; end if;
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text, 31));
  if exists (select 1 from public.rooms where id = p_client_id) then
    return public.create_room_v3(p_client_id, p_name, null);
  end if;
  v_tier := public.active_room_tier(auth.uid());
  v_cap := case
    when v_tier = 'pro' then 20
    when v_tier = 'plus' then
      case
        when exists (
          select 1 from public.entitlements e
          where e.user_id = auth.uid()
            and e.tier = 'plus'
            and e.status in ('paid', 'grace')
            and (e.period_end is null or e.period_end > now())
        ) then 5
        else 20
      end
    else 2
  end;
  if coalesce(cardinality(p_friend_ids), 0) < 1 then raise exception 'FRIEND_REQUIRED'; end if;
  if cardinality(p_friend_ids) > v_cap - 1 then raise exception 'ROOM_FULL'; end if;
  if (select count(distinct id) from unnest(p_friend_ids) id) <> cardinality(p_friend_ids) then
    raise exception 'INVALID_FRIENDS';
  end if;
  foreach v_friend in array p_friend_ids loop
    if not exists (
      select 1 from public.friend_requests
      where pair_low = least(auth.uid(), v_friend)
        and pair_high = greatest(auth.uid(), v_friend)
        and status = 'accepted'
    ) or exists (
      select 1 from public.blocks
      where (blocker_id = auth.uid() and blocked_id = v_friend)
         or (blocked_id = auth.uid() and blocker_id = v_friend)
    ) then
      raise exception 'PROFILE_UNAVAILABLE';
    end if;
  end loop;
  if not public.check_rate_limit('squad_invites:' || auth.uid()::text, 10, 3600) then
    raise exception 'RATE_LIMITED';
  end if;
  v_room := public.create_room_v3(p_client_id, p_name, null);
  foreach v_friend in array p_friend_ids loop
    insert into public.room_requests(room_id, sender_id, recipient_id, type, status, expires_at)
    values ((v_room->>'room_id')::uuid, auth.uid(), v_friend, 'invitation', 'pending', now() + interval '14 days');
  end loop;
  return v_room;
end;
$$;

create or replace function public.take_ownership_by_code(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_room public.rooms;
  v_tier text;
  v_count integer;
  v_was_locked_at timestamptz;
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

  v_was_locked_at := v_room.locked_at;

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
      requires_host_plan = true,
      member_cap = 20,
      state = case when v_count >= 2 then 'active' else 'dormant' end,
      locked_at = null,
      updated_at = now()
  where id = v_room.id;

  update public.room_ownership_transfers
  set status = case when to_user_id = v_uid then 'accepted' else 'cancelled' end,
      responded_at = now()
  where room_id = v_room.id and status = 'pending';

  perform public.recompute_room_state(v_room.id);
  if v_was_locked_at is not null then
    perform public.backfill_paused_room_xp_and_streak(v_room.id, v_was_locked_at);
  end if;

  return jsonb_build_object(
    'status', 'taken_over',
    'room_id', v_room.id,
    'name', v_room.name,
    'plan_holder_id', v_uid
  );
end;
$$;

revoke all on function
  public.create_free_solo_room(uuid, text),
  public.start_trial_and_unlock_rooms(uuid, text),
  public.lookup_room_by_code(text),
  public.sponsor_room(uuid),
  public.get_my_rooms(),
  public.send_room_invitation(uuid, text),
  public.create_squad_with_friends(uuid, text, uuid[]),
  public.take_ownership_by_code(text)
from public, anon;

grant execute on function
  public.create_free_solo_room(uuid, text),
  public.start_trial_and_unlock_rooms(uuid, text),
  public.lookup_room_by_code(text),
  public.sponsor_room(uuid),
  public.get_my_rooms(),
  public.send_room_invitation(uuid, text),
  public.create_squad_with_friends(uuid, text, uuid[]),
  public.take_ownership_by_code(text)
to authenticated;

revoke all on function
  public.backfill_paused_room_xp_and_streak(uuid, timestamptz)
from public, anon, authenticated;

notify pgrst, 'reload schema';
