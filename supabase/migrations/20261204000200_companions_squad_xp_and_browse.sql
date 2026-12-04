-- Migration: Animated Companions (Ember/Marlo/Bean), Squad XP & Levels,
-- Discoverable Squad Browse & Join Requests, and Companion Commerce Unlocks.

-- -----------------------------------------------------------------------------
-- 1. User companion preferences & paid unlocks (INR 199 / USD 4 one-time)
-- -----------------------------------------------------------------------------
alter table public.profiles
  add column if not exists selected_companion text not null default 'ember'
    check (selected_companion in ('ember', 'marlo', 'bean')),
  add column if not exists show_companion boolean not null default true;

create table if not exists public.user_companion_unlocks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  companion_id text not null check (companion_id in ('marlo', 'bean')),
  source text not null check (source in ('dodo', 'razorpay', 'apple_iap', 'google_play')),
  order_id uuid,
  store_transaction_id text,
  amount_minor integer,
  currency text,
  unlocked_at timestamptz not null default now(),
  revoked_at timestamptz,
  unique (user_id, companion_id)
);

alter table public.user_companion_unlocks enable row level security;
revoke all on public.user_companion_unlocks from public, anon, authenticated;
grant select on public.user_companion_unlocks to authenticated;
grant all on public.user_companion_unlocks to service_role;

drop policy if exists user_companion_unlocks_select_own on public.user_companion_unlocks;
create policy user_companion_unlocks_select_own on public.user_companion_unlocks
  for select to authenticated
  using (auth.uid() = user_id);

create table if not exists public.companion_previews (
  user_id uuid not null references auth.users(id) on delete cascade,
  companion_id text not null check (companion_id in ('marlo', 'bean')),
  previewed_at timestamptz not null default now(),
  primary key (user_id, companion_id)
);

alter table public.companion_previews enable row level security;
revoke all on public.companion_previews from public, anon, authenticated;
grant all on public.companion_previews to service_role;

-- Extend workout_commerce_orders to settle one-time companion unlocks cleanly.
alter table public.workout_commerce_orders
  drop constraint if exists workout_commerce_orders_kind_check;

alter table public.workout_commerce_orders
  add constraint workout_commerce_orders_kind_check
  check (kind in ('rebuild_pack_3', 'program_unlock', 'companion_unlock'));

create or replace function public.apply_workout_commerce_event(
  p_id uuid,
  p_provider text,
  p_ref text,
  p_payment text,
  p_refund boolean
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  c public.workout_commerce_orders;
begin
  select * into c from public.workout_commerce_orders where id = p_id for update;
  if not found or c.provider <> p_provider or c.provider_ref is distinct from p_ref or
     p_payment is null or length(p_payment) not between 1 and 200 or
     (c.payment_id is not null and c.payment_id <> p_payment) then
    raise exception 'INVALID_WORKOUT_RECEIPT' using errcode = 'P0001';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(c.user_id::text, 315));

  if p_refund then
    if c.state = 'paid' then
      if c.kind = 'rebuild_pack_3' then
        update public.ai_plan_state
        set rebuild_credits = greatest(0, rebuild_credits - 3), updated_at = now()
        where user_id = c.user_id;
      elsif c.kind = 'program_unlock' then
        update public.user_program_unlocks
        set revoked_at = now()
        where user_id = c.user_id and program_id = c.target_id;
      elsif c.kind = 'companion_unlock' then
        update public.user_companion_unlocks
        set revoked_at = now()
        where user_id = c.user_id and companion_id = c.target_id;
      end if;
    end if;
    update public.workout_commerce_orders
    set state = 'refunded', payment_id = p_payment
    where id = c.id;
  elsif c.state not in ('paid', 'refunded') then
    if c.kind = 'rebuild_pack_3' then
      insert into public.ai_plan_state (user_id, rebuild_credits, updated_at)
      values (c.user_id, 3, now())
      on conflict (user_id) do update
      set rebuild_credits = public.ai_plan_state.rebuild_credits + 3,
          updated_at = now();
    elsif c.kind = 'program_unlock' then
      insert into public.user_program_unlocks (
        id, user_id, program_id, source, amount_minor, currency
      ) values (
        gen_random_uuid(), c.user_id, c.target_id, c.provider, c.amount, c.currency
      )
      on conflict (user_id, program_id) do update set
        source = excluded.source,
        amount_minor = excluded.amount_minor,
        currency = excluded.currency,
        revoked_at = null,
        unlocked_at = now();
    elsif c.kind = 'companion_unlock' then
      insert into public.user_companion_unlocks (
        id, user_id, companion_id, source, order_id, amount_minor, currency
      ) values (
        gen_random_uuid(), c.user_id, c.target_id, c.provider, c.id, c.amount, c.currency
      )
      on conflict (user_id, companion_id) do update set
        source = excluded.source,
        order_id = excluded.order_id,
        amount_minor = excluded.amount_minor,
        currency = excluded.currency,
        revoked_at = null,
        unlocked_at = now();
    end if;
    update public.workout_commerce_orders
    set state = 'paid', payment_id = p_payment
    where id = c.id;
  end if;
end;
$$;

create or replace function public.sync_companion_store_purchase(
  p_user_id uuid,
  p_companion_id text,
  p_source text,
  p_tx_id text,
  p_refund boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if coalesce(auth.jwt()->>'role', '') <> 'service_role' then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if p_companion_id not in ('marlo', 'bean') or p_source not in ('apple_iap', 'google_play') then
    raise exception 'INVALID_COMPANION_PURCHASE' using errcode = '22023';
  end if;

  if p_refund then
    update public.user_companion_unlocks
    set revoked_at = now()
    where user_id = p_user_id and companion_id = p_companion_id;
  else
    insert into public.user_companion_unlocks (
      id, user_id, companion_id, source, store_transaction_id, unlocked_at, revoked_at
    ) values (
      gen_random_uuid(), p_user_id, p_companion_id, p_source, p_tx_id, now(), null
    )
    on conflict (user_id, companion_id) do update set
      source = excluded.source,
      store_transaction_id = excluded.store_transaction_id,
      unlocked_at = now(),
      revoked_at = null;
  end if;

  return jsonb_build_object('synced', true, 'companion_id', p_companion_id, 'refund', p_refund);
end;
$$;

create or replace function public.get_my_companion_state()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_selected text;
  v_show boolean;
  v_unlocked text[];
begin
  if v_uid is null then raise exception 'UNAUTHENTICATED' using errcode = '42501'; end if;

  select p.selected_companion, p.show_companion
  into v_selected, v_show
  from public.profiles p
  where p.id = v_uid;

  select array_cat(
    array['ember']::text[],
    coalesce(
      array(
        select u.companion_id
        from public.user_companion_unlocks u
        where u.user_id = v_uid and u.revoked_at is null
        order by u.unlocked_at
      ),
      '{}'::text[]
    )
  ) into v_unlocked;

  if v_selected is null or not (v_selected = any(v_unlocked)) then
    v_selected := 'ember';
  end if;

  return jsonb_build_object(
    'selected_companion', v_selected,
    'show_companion', coalesce(v_show, true),
    'unlocked_companions', to_jsonb(v_unlocked)
  );
end;
$$;

create or replace function public.set_my_companion_preferences(
  p_selected_companion text default null,
  p_show_companion boolean default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'UNAUTHENTICATED' using errcode = '42501'; end if;

  if p_selected_companion is not null then
    if p_selected_companion not in ('ember', 'marlo', 'bean') then
      raise exception 'INVALID_COMPANION' using errcode = '22023';
    end if;
    if p_selected_companion <> 'ember' and not exists (
      select 1 from public.user_companion_unlocks u
      where u.user_id = v_uid and u.companion_id = p_selected_companion and u.revoked_at is null
    ) then
      raise exception 'COMPANION_LOCKED' using errcode = '42501';
    end if;
  end if;

  update public.profiles
  set
    selected_companion = coalesce(p_selected_companion, selected_companion),
    show_companion = coalesce(p_show_companion, show_companion),
    updated_at = now()
  where id = v_uid;

  return public.get_my_companion_state();
end;
$$;

-- -----------------------------------------------------------------------------
-- 2. Squad Character, Discoverable Metadata, XP & Levels
-- -----------------------------------------------------------------------------
alter table public.rooms
  add column if not exists companion_id text not null default 'ember'
    check (companion_id in ('ember', 'marlo', 'bean')),
  add column if not exists companion_name text,
  add column if not exists xp_total integer not null default 0,
  add column if not exists level integer not null default 1,
  add column if not exists squad_streak_days integer not null default 0,
  add column if not exists is_discoverable boolean not null default false,
  add column if not exists browse_goal text
    check (browse_goal in ('cut', 'maintain', 'bulk', 'build', 'run')),
  add column if not exists browse_time text not null default 'either'
    check (browse_time in ('morning', 'evening', 'weekends', 'either')),
  add column if not exists browse_languages text[] not null default '{English}',
  add column if not exists browse_bio text not null default ''
    check (char_length(browse_bio) <= 240);

create table if not exists public.squad_xp_events (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  event_type text not null check (event_type in ('workout', 'meal', 'macro_goal', 'streak_7d', 'streak_30d')),
  xp_amount integer not null check (xp_amount > 0),
  source_key text not null,
  local_date text not null check (length(local_date) = 10),
  created_at timestamptz not null default now(),
  unique (room_id, source_key)
);

create index if not exists idx_squad_xp_events_room_date
  on public.squad_xp_events (room_id, created_at desc);

alter table public.squad_xp_events enable row level security;
revoke all on public.squad_xp_events from public, anon, authenticated;
grant all on public.squad_xp_events to service_role;

drop policy if exists squad_xp_events_select_member on public.squad_xp_events;
create policy squad_xp_events_select_member on public.squad_xp_events
  for select to authenticated
  using (
    exists (
      select 1 from public.room_members rm
      where rm.room_id = squad_xp_events.room_id
        and rm.user_id = auth.uid()
        and rm.status in ('active', 'paused', 'locked')
    )
  );

create or replace function public.set_room_companion(
  p_room_id uuid,
  p_companion_id text,
  p_companion_name text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_clean_name text := nullif(left(trim(coalesce(p_companion_name, '')), 40), '');
begin
  if v_uid is null then raise exception 'UNAUTHENTICATED' using errcode = '42501'; end if;
  if p_companion_id not in ('ember', 'marlo', 'bean') then
    raise exception 'INVALID_COMPANION' using errcode = '22023';
  end if;

  if not exists (
    select 1 from public.room_members
    where room_id = p_room_id and user_id = v_uid and role = 'host' and status in ('active', 'paused')
  ) then
    raise exception 'NOT_AUTHORIZED' using errcode = '42501';
  end if;

  update public.rooms
  set
    companion_id = p_companion_id,
    companion_name = coalesce(v_clean_name, initcap(p_companion_id)),
    updated_at = now()
  where id = p_room_id;

  return jsonb_build_object(
    'room_id', p_room_id,
    'companion_id', p_companion_id,
    'companion_name', coalesce(v_clean_name, initcap(p_companion_id))
  );
end;
$$;

create or replace function public.recompute_room_xp_totals(p_room_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_xp integer;
  v_level integer;
begin
  select coalesce(sum(xp_amount), 0)::integer into v_xp
  from public.squad_xp_events
  where room_id = p_room_id;

  v_level := floor(v_xp / 100.0)::integer + 1;

  update public.rooms
  set xp_total = v_xp,
      level = v_level,
      updated_at = now()
  where id = p_room_id;
end;
$$;

create or replace function public.recompute_squad_streak_and_xp(
  p_room_id uuid,
  p_local_date text
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_member_count integer;
  v_streak integer := 0;
  v_day date := p_local_date::date;
  v_i integer;
  v_logged_count integer;
begin
  if not public.room_is_usable(p_room_id) then
    return;
  end if;

  select count(*) into v_member_count
  from public.room_members
  where room_id = p_room_id and status = 'active';

  if v_member_count <= 0 then
    return;
  end if;

  for v_i in 0..364 loop
    select count(distinct rm.user_id) into v_logged_count
    from public.room_members rm
    where rm.room_id = p_room_id
      and rm.status = 'active'
      and (
        exists (
          select 1 from public.food_entries fe
          where fe.user_id = rm.user_id
            and fe.local_date = (v_day - v_i)
            and fe.deleted_at is null
        )
        or exists (
          select 1 from public.workouts w
          where w.user_id = rm.user_id
            and w.local_date = to_char(v_day - v_i, 'YYYY-MM-DD')
            and w.deleted_at is null
        )
        or exists (
          select 1 from public.daily_summaries ds
          where ds.user_id = rm.user_id
            and ds.local_date = to_char(v_day - v_i, 'YYYY-MM-DD')
            and ds.logged_day = true
        )
      );

    if v_logged_count = v_member_count then
      v_streak := v_streak + 1;
    else
      exit;
    end if;
  end loop;

  update public.rooms
  set squad_streak_days = greatest(squad_streak_days, v_streak),
      updated_at = now()
  where id = p_room_id;

  if v_streak >= 7 and (v_streak % 7) = 0 then
    insert into public.squad_xp_events (
      room_id, user_id, event_type, xp_amount, source_key, local_date
    ) values (
      p_room_id, null, 'streak_7d', 7, 'streak7:' || v_streak::text || ':' || p_local_date, p_local_date
    ) on conflict (room_id, source_key) do nothing;
  end if;

  if v_streak >= 30 and (v_streak % 30) = 0 then
    insert into public.squad_xp_events (
      room_id, user_id, event_type, xp_amount, source_key, local_date
    ) values (
      p_room_id, null, 'streak_30d', 30, 'streak30:' || v_streak::text || ':' || p_local_date, p_local_date
    ) on conflict (room_id, source_key) do nothing;
  end if;

  perform public.recompute_room_xp_totals(p_room_id);
end;
$$;

create or replace function public.evaluate_member_macro_goal_xp(
  p_room_id uuid,
  p_user_id uuid,
  p_local_date text
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_gp public.goal_profiles;
  v_p numeric := 0;
  v_c numeric := 0;
  v_f numeric := 0;
  v_hit boolean := false;
begin
  select * into v_gp
  from public.goal_profiles gp
  where gp.user_id = p_user_id
    and gp.effective_from <= ((p_local_date::date + interval '1 day')::timestamptz)
  order by gp.effective_from desc
  limit 1;

  if not found or v_gp.protein_grams <= 0 then
    return;
  end if;

  select
    coalesce(sum(fe.protein), 0),
    coalesce(sum(fe.carbs), 0),
    coalesce(sum(fe.fat), 0)
  into v_p, v_c, v_f
  from public.food_entries fe
  where fe.user_id = p_user_id
    and fe.local_date = p_local_date::date
    and fe.deleted_at is null;

  -- User hits daily macros goal when protein reaches >=90% and carbs & fat stay within 10% of target
  v_hit := (
    v_p >= (v_gp.protein_grams * 0.9)
    and v_c >= (v_gp.carb_grams * 0.85)
    and v_c <= (v_gp.carb_grams * 1.15)
    and v_f >= (v_gp.fat_grams * 0.85)
    and v_f <= (v_gp.fat_grams * 1.15)
  );

  if v_hit then
    insert into public.squad_xp_events (
      room_id, user_id, event_type, xp_amount, source_key, local_date
    ) values (
      p_room_id, p_user_id, 'macro_goal', 10, 'macro:' || p_user_id::text || ':' || p_local_date, p_local_date
    ) on conflict (room_id, source_key) do nothing;
  else
    delete from public.squad_xp_events
    where room_id = p_room_id
      and source_key = 'macro:' || p_user_id::text || ':' || p_local_date;
  end if;
end;
$$;

create or replace function public.trg_sync_workout_squad_xp()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_rm record;
begin
  for v_rm in
    select rm.room_id
    from public.room_members rm
    join public.rooms r on r.id = rm.room_id
    where rm.user_id = new.user_id
      and rm.status = 'active'
      and r.state not in ('locked', 'archived')
      and public.room_is_usable(r.id)
  loop
    if new.deleted_at is null then
      insert into public.squad_xp_events (
        room_id, user_id, event_type, xp_amount, source_key, local_date
      ) values (
        v_rm.room_id, new.user_id, 'workout', 5, 'workout:' || new.id::text, new.local_date
      ) on conflict (room_id, source_key) do nothing;
      perform public.recompute_squad_streak_and_xp(v_rm.room_id, new.local_date);
    else
      delete from public.squad_xp_events
      where room_id = v_rm.room_id and source_key = 'workout:' || new.id::text;
      perform public.recompute_room_xp_totals(v_rm.room_id);
    end if;
  end loop;
  return new;
end;
$$;

drop trigger if exists trg_workouts_squad_xp on public.workouts;
create trigger trg_workouts_squad_xp
  after insert or update of deleted_at, local_date on public.workouts
  for each row execute function public.trg_sync_workout_squad_xp();

create or replace function public.trg_sync_food_squad_xp()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_rm record;
begin
  for v_rm in
    select rm.room_id
    from public.room_members rm
    join public.rooms r on r.id = rm.room_id
    where rm.user_id = new.user_id
      and rm.status = 'active'
      and r.state not in ('locked', 'archived')
      and public.room_is_usable(r.id)
  loop
    if new.deleted_at is null then
      insert into public.squad_xp_events (
        room_id, user_id, event_type, xp_amount, source_key, local_date
      ) values (
        v_rm.room_id, new.user_id, 'meal', 3, 'meal:' || new.id::text, new.local_date::text
      ) on conflict (room_id, source_key) do nothing;
    else
      delete from public.squad_xp_events
      where room_id = v_rm.room_id and source_key = 'meal:' || new.id::text;
    end if;

    perform public.evaluate_member_macro_goal_xp(v_rm.room_id, new.user_id, new.local_date::text);
    perform public.recompute_squad_streak_and_xp(v_rm.room_id, new.local_date::text);
  end loop;
  return new;
end;
$$;

drop trigger if exists trg_food_entries_squad_xp on public.food_entries;
create trigger trg_food_entries_squad_xp
  after insert or update of deleted_at, protein, carbs, fat, local_date on public.food_entries
  for each row execute function public.trg_sync_food_squad_xp();

create or replace function public.get_squad_character_state(p_room_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_room public.rooms;
  v_role text;
  v_member_count integer;
  v_week_start timestamptz := now() - interval '7 days';
  v_board jsonb;
begin
  if v_uid is null then raise exception 'UNAUTHENTICATED' using errcode = '42501'; end if;

  select rm.role into v_role
  from public.room_members rm
  where rm.room_id = p_room_id and rm.user_id = v_uid and rm.status in ('active', 'paused', 'locked');
  if not found then raise exception 'NOT_ROOM_MEMBER' using errcode = '42501'; end if;

  select * into v_room from public.rooms where id = p_room_id;
  select count(*) into v_member_count
  from public.room_members where room_id = p_room_id and status in ('active', 'paused', 'locked');

  select coalesce(jsonb_agg(jsonb_build_object(
    'user_id', m.user_id,
    'nickname', p.nickname,
    'username', p.username,
    'is_self', m.user_id = v_uid,
    'xp_total', coalesce((
      select sum(e.xp_amount) from public.squad_xp_events e
      where e.room_id = p_room_id and e.user_id = m.user_id
    ), 0),
    'xp_week', coalesce((
      select sum(e.xp_amount) from public.squad_xp_events e
      where e.room_id = p_room_id and e.user_id = m.user_id and e.created_at >= v_week_start
    ), 0)
  ) order by coalesce((
    select sum(e.xp_amount) from public.squad_xp_events e
    where e.room_id = p_room_id and e.user_id = m.user_id and e.created_at >= v_week_start
  ), 0) desc, p.nickname asc), '[]'::jsonb)
  into v_board
  from public.room_members m
  join public.profiles p on p.id = m.user_id
  where m.room_id = p_room_id and m.status in ('active', 'paused', 'locked');

  return jsonb_build_object(
    'room_id', v_room.id,
    'room_name', v_room.name,
    'companion_id', v_room.companion_id,
    'companion_name', coalesce(nullif(trim(v_room.companion_name), ''), initcap(v_room.companion_id)),
    'is_host', v_role = 'host',
    'member_count', v_member_count,
    'xp_total', v_room.xp_total,
    'level', v_room.level,
    'xp_in_level', (v_room.xp_total % 100),
    'xp_to_next_level', (100 - (v_room.xp_total % 100)),
    'squad_streak_days', v_room.squad_streak_days,
    'member_xp_leaderboard', v_board
  );
end;
$$;

create or replace function public.get_global_squad_xp_leaderboard(p_limit integer default 25)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_lim integer := greatest(1, least(coalesce(p_limit, 25), 50));
begin
  if v_uid is null then raise exception 'UNAUTHENTICATED' using errcode = '42501'; end if;

  return coalesce((
    select jsonb_agg(row_to_json(t))
    from (
      select
        r.id as room_id,
        r.name as room_name,
        r.companion_id,
        coalesce(nullif(trim(r.companion_name), ''), initcap(r.companion_id)) as companion_name,
        r.xp_total,
        r.level,
        r.squad_streak_days,
        (
          select count(*)::integer from public.room_members rm
          where rm.room_id = r.id and rm.status = 'active'
        ) as member_count,
        exists (
          select 1 from public.room_members rm
          where rm.room_id = r.id and rm.user_id = v_uid and rm.status = 'active'
        ) as is_my_squad
      from public.rooms r
      where r.state not in ('locked', 'archived')
        and public.room_is_usable(r.id)
        and (
          r.is_discoverable = true
          or exists (
            select 1 from public.room_members rm
            where rm.room_id = r.id and rm.user_id = v_uid and rm.status in ('active', 'paused', 'locked')
          )
        )
      order by r.xp_total desc, r.level desc, r.created_at asc
      limit v_lim
    ) t
  ), '[]'::jsonb);
end;
$$;

-- -----------------------------------------------------------------------------
-- 3. Browse Squads, Join Requests & Owner Approval (149, 150, 151)
-- -----------------------------------------------------------------------------
create or replace function public.set_room_discoverability(
  p_room_id uuid,
  p_is_discoverable boolean,
  p_goal text default null,
  p_preferred_time text default null,
  p_languages text[] default null,
  p_bio text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'UNAUTHENTICATED' using errcode = '42501'; end if;
  if not exists (
    select 1 from public.room_members
    where room_id = p_room_id and user_id = v_uid and role = 'host' and status in ('active', 'paused')
  ) then
    raise exception 'NOT_AUTHORIZED' using errcode = '42501';
  end if;

  if p_goal is not null and p_goal not in ('cut', 'maintain', 'bulk', 'build', 'run') then
    raise exception 'INVALID_GOAL' using errcode = '22023';
  end if;
  if p_preferred_time is not null and p_preferred_time not in ('morning', 'evening', 'weekends', 'either') then
    raise exception 'INVALID_PREFERRED_TIME' using errcode = '22023';
  end if;

  update public.rooms
  set
    is_discoverable = coalesce(p_is_discoverable, is_discoverable),
    browse_goal = coalesce(p_goal, browse_goal),
    browse_time = coalesce(p_preferred_time, browse_time),
    browse_languages = case
      when p_languages is not null and array_length(p_languages, 1) > 0 then p_languages
      else browse_languages
    end,
    browse_bio = case
      when p_bio is not null then left(trim(p_bio), 240)
      else browse_bio
    end,
    updated_at = now()
  where id = p_room_id;

  return jsonb_build_object(
    'room_id', p_room_id,
    'is_discoverable', p_is_discoverable
  );
end;
$$;

create or replace function public.browse_discoverable_squads(
  p_goal text default null,
  p_preferred_time text default null,
  p_language text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'UNAUTHENTICATED' using errcode = '42501'; end if;

  return coalesce((
    select jsonb_agg(row_to_json(t))
    from (
      select
        r.id,
        r.name,
        r.companion_id,
        coalesce(nullif(trim(r.companion_name), ''), initcap(r.companion_id)) as companion_name,
        r.level,
        r.xp_total,
        r.created_at,
        r.browse_goal,
        r.browse_time,
        r.browse_languages,
        r.browse_bio,
        (
          select count(*)::integer from public.room_members rm
          where rm.room_id = r.id and rm.status = 'active'
        ) as member_count,
        public.room_cap(r.id) as member_cap,
        case
          when (
            select count(*) from public.squad_xp_events e
            where e.room_id = r.id and e.created_at >= now() - interval '7 days'
          ) >= 10 then 'Very active'
          when (
            select count(*) from public.squad_xp_events e
            where e.room_id = r.id and e.created_at >= now() - interval '7 days'
          ) >= 3 then 'Active'
          else 'Steady'
        end as activity_label,
        exists (
          select 1 from public.room_requests rr
          where rr.room_id = r.id
            and rr.sender_id = v_uid
            and rr.type = 'join_request'
            and rr.status = 'pending'
            and rr.expires_at > now()
        ) as has_pending_request
      from public.rooms r
      where r.state not in ('locked', 'archived')
        and r.is_discoverable = true
        and public.room_is_usable(r.id)
        and (
          select count(*) from public.room_members rm
          where rm.room_id = r.id and rm.status = 'active'
        ) < public.room_cap(r.id)
        and not exists (
          select 1 from public.room_members rm
          where rm.room_id = r.id and rm.user_id = v_uid and rm.status in ('active', 'paused', 'locked')
        )
        and (p_goal is null or p_goal = '' or r.browse_goal = p_goal)
        and (p_preferred_time is null or p_preferred_time = '' or p_preferred_time = 'either' or r.browse_time = p_preferred_time or r.browse_time = 'either')
        and (p_language is null or p_language = '' or p_language = any(r.browse_languages))
      order by r.xp_total desc, r.created_at desc
      limit 30
    ) t
  ), '[]'::jsonb);
end;
$$;

create or replace function public.request_to_join_squad(p_room_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_room public.rooms;
  v_host_id uuid;
  v_existing uuid;
  v_req_id uuid;
begin
  if v_uid is null then raise exception 'UNAUTHENTICATED' using errcode = '42501'; end if;

  if not public.check_rate_limit('squad_join_req:' || v_uid::text, 20, 3600) then
    raise exception 'RATE_LIMITED' using errcode = 'P0001';
  end if;

  select * into v_room from public.rooms where id = p_room_id;
  if not found or not v_room.is_discoverable or v_room.state in ('locked', 'archived') or not public.room_is_usable(v_room.id) then
    raise exception 'ROOM_NOT_FOUND' using errcode = 'P0002';
  end if;

  if exists (
    select 1 from public.room_members
    where room_id = p_room_id and user_id = v_uid and status = 'active'
  ) then
    raise exception 'ALREADY_MEMBER' using errcode = 'P0001';
  end if;

  select user_id into v_host_id
  from public.room_members
  where room_id = p_room_id and role = 'host' and status = 'active'
  limit 1;
  if v_host_id is null then
    raise exception 'ROOM_LOCKED' using errcode = 'P0001';
  end if;

  select id into v_existing
  from public.room_requests
  where room_id = p_room_id
    and sender_id = v_uid
    and type = 'join_request'
    and status = 'pending'
    and expires_at > now()
  limit 1;
  if found then
    return jsonb_build_object('status', 'pending', 'request_id', v_existing);
  end if;

  insert into public.room_requests (
    room_id, sender_id, recipient_id, type, status, expires_at
  ) values (
    p_room_id, v_uid, v_host_id, 'join_request', 'pending', now() + interval '14 days'
  ) returning id into v_req_id;

  return jsonb_build_object('status', 'pending', 'request_id', v_req_id);
end;
$$;

create or replace function public.get_squad_join_requests(p_room_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_room public.rooms;
  v_requests jsonb;
begin
  if v_uid is null then raise exception 'UNAUTHENTICATED' using errcode = '42501'; end if;
  if not exists (
    select 1 from public.room_members
    where room_id = p_room_id and user_id = v_uid and role = 'host' and status in ('active', 'paused')
  ) then
    raise exception 'NOT_AUTHORIZED' using errcode = '42501';
  end if;

  select * into v_room from public.rooms where id = p_room_id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', rr.id,
    'user_id', rr.sender_id,
    'nickname', coalesce(nullif(trim(p.nickname), ''), p.username, 'Member'),
    'goal_band', coalesce(gp.goal, 'maintain'),
    'preferred_time', coalesce(sp.preferred_time, 'either'),
    'age_band', case
      when extract(year from age(p.date_of_birth)) between 18 and 24 then '18-24'
      when extract(year from age(p.date_of_birth)) between 25 and 30 then '25-30'
      when extract(year from age(p.date_of_birth)) between 31 and 35 then '31-35'
      when extract(year from age(p.date_of_birth)) between 36 and 45 then '36-45'
      else '45+'
    end,
    'created_at', rr.created_at
  ) order by rr.created_at asc), '[]'::jsonb)
  into v_requests
  from public.room_requests rr
  join public.profiles p on p.id = rr.sender_id
  left join public.social_profiles sp on sp.user_id = rr.sender_id
  left join lateral (
    select goal from public.goal_profiles gp2
    where gp2.user_id = rr.sender_id
    order by gp2.effective_from desc limit 1
  ) gp on true
  where rr.room_id = p_room_id
    and rr.type = 'join_request'
    and rr.status = 'pending'
    and rr.expires_at > now();

  return jsonb_build_object(
    'room_id', v_room.id,
    'is_discoverable', v_room.is_discoverable,
    'browse_goal', v_room.browse_goal,
    'browse_time', v_room.browse_time,
    'browse_languages', v_room.browse_languages,
    'browse_bio', v_room.browse_bio,
    'requests', v_requests
  );
end;
$$;

create or replace function public.respond_to_squad_join_request(
  p_request_id uuid,
  p_accept boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_req public.room_requests;
  v_room public.rooms;
  v_cap integer;
  v_count integer;
begin
  if v_uid is null then raise exception 'UNAUTHENTICATED' using errcode = '42501'; end if;

  select * into v_req from public.room_requests where id = p_request_id for update;
  if not found or v_req.type <> 'join_request' or v_req.status <> 'pending' then
    raise exception 'REQUEST_NOT_FOUND' using errcode = 'P0002';
  end if;

  if not exists (
    select 1 from public.room_members
    where room_id = v_req.room_id and user_id = v_uid and role = 'host' and status in ('active', 'paused')
  ) then
    raise exception 'NOT_AUTHORIZED' using errcode = '42501';
  end if;

  if not p_accept then
    update public.room_requests
    set status = 'declined', responded_at = now()
    where id = v_req.id;
    return jsonb_build_object('status', 'declined', 'room_id', v_req.room_id);
  end if;

  select * into v_room from public.rooms where id = v_req.room_id for update;
  if not public.room_is_usable(v_room.id) then
    raise exception 'ROOM_LOCKED' using errcode = 'P0001';
  end if;

  v_cap := public.room_cap(v_room.id);
  select count(*) into v_count
  from public.room_members
  where room_id = v_room.id and status = 'active';
  if v_count >= v_cap then
    raise exception 'ROOM_FULL' using errcode = 'P0001';
  end if;

  insert into public.room_members (
    room_id, user_id, role, status
  ) values (
    v_room.id,
    v_req.sender_id,
    'member',
    'active'
  )
  on conflict (room_id, user_id) do update set
    status = 'active',
    joined_at = now(),
    updated_at = now();

  update public.room_requests
  set status = 'accepted', responded_at = now()
  where id = v_req.id;

  perform public.recompute_room_state(v_room.id);

  return jsonb_build_object('status', 'accepted', 'room_id', v_room.id, 'user_id', v_req.sender_id);
end;
$$;

-- Enrich get_my_rooms() preserving all existing keys plus companion/XP/discoverability metadata.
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
  public.get_my_companion_state(),
  public.set_my_companion_preferences(text, boolean),
  public.set_room_companion(uuid, text, text),
  public.get_squad_character_state(uuid),
  public.get_global_squad_xp_leaderboard(integer),
  public.set_room_discoverability(uuid, boolean, text, text, text[], text),
  public.browse_discoverable_squads(text, text, text),
  public.request_to_join_squad(uuid),
  public.get_squad_join_requests(uuid),
  public.respond_to_squad_join_request(uuid, boolean)
from public, anon;

grant execute on function
  public.get_my_companion_state(),
  public.set_my_companion_preferences(text, boolean),
  public.set_room_companion(uuid, text, text),
  public.get_squad_character_state(uuid),
  public.get_global_squad_xp_leaderboard(integer),
  public.set_room_discoverability(uuid, boolean, text, text, text[], text),
  public.browse_discoverable_squads(text, text, text),
  public.request_to_join_squad(uuid),
  public.get_squad_join_requests(uuid),
  public.respond_to_squad_join_request(uuid, boolean)
to authenticated;

revoke all on function
  public.sync_companion_store_purchase(uuid, text, text, text, boolean),
  public.recompute_room_xp_totals(uuid),
  public.recompute_squad_streak_and_xp(uuid, text),
  public.evaluate_member_macro_goal_xp(uuid, uuid, text)
from public, anon, authenticated;

grant execute on function
  public.sync_companion_store_purchase(uuid, text, text, text, boolean)
to service_role;

notify pgrst, 'reload schema';
