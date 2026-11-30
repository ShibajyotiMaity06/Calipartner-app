-- 20261130000100_workout_programs_rebuilds_and_sets.sql
-- Adds set types on workout_sets, retry/rebuild credits on ai_plan_state,
-- workout programs catalog & user unlocks, and verified server-side commerce orders.

-- 1. Set types on workout_sets (working | warmup | drop | failure)
alter table public.workout_sets
  add column if not exists set_type text not null default 'working'
  check (set_type in ('working', 'warmup', 'drop', 'failure'));

update public.workout_sets
set set_type = 'warmup'
where is_warmup = true and set_type = 'working';

-- 2. AI plan retry & rebuild credits tracking
alter table public.ai_plan_state
  add column if not exists retries_remaining integer not null default 1 check (retries_remaining >= 0),
  add column if not exists rebuild_credits integer not null default 0 check (rebuild_credits >= 0),
  add column if not exists total_weeks integer not null default 12 check (total_weeks between 1 and 52),
  add column if not exists current_week integer not null default 1 check (current_week >= 1);

-- 3. Structured multi-week programs catalogue
create table if not exists public.workout_programs (
  id text primary key,
  slug text unique not null,
  title text not null,
  subtitle text not null,
  category text not null,
  weeks_count integer not null check (weeks_count between 1 and 52),
  days_per_week integer not null check (days_per_week between 1 and 7),
  total_workouts integer not null check (total_workouts >= 1),
  price_inr integer not null check (price_inr > 0),
  price_usd integer not null check (price_usd > 0),
  pro_discount_pct integer not null default 30 check (pro_discount_pct between 0 and 90),
  store_product_id text unique,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  accent_grid jsonb not null default '[]'::jsonb,
  days_payload jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.workout_programs enable row level security;
revoke all on public.workout_programs from public, anon, authenticated;
grant select on public.workout_programs to authenticated;
grant all on public.workout_programs to service_role;

create policy workout_programs_select on public.workout_programs
  for select to authenticated
  using (is_active = true);

-- Seed initial structured programs matching product catalogue
insert into public.workout_programs (
  id,
  slug,
  title,
  subtitle,
  category,
  weeks_count,
  days_per_week,
  total_workouts,
  price_inr,
  price_usd,
  pro_discount_pct,
  store_product_id,
  is_active,
  sort_order,
  accent_grid,
  days_payload
) values
(
  'abs-8w',
  '6-pack-abs-8-weeks',
  '6-pack abs in 8 weeks',
  'Core · 4 days a week',
  'Core',
  8,
  4,
  32,
  19900,
  299,
  30,
  'program_abs_8w',
  true,
  1,
  '[1, 1, 0, 1, 0, 0]'::jsonb,
  '[
    {
      "weekday": 1,
      "is_rest": false,
      "name": "Upper core & anti-extension",
      "about_minutes": 30,
      "exercises": [
        { "id": "ex-plank", "name": "Plank", "primary_muscle": "core", "equipment": "bodyweight", "target_sets": 3, "target_reps": 45, "target_weight_kg": null, "rest_seconds": 60, "is_compound": false },
        { "id": "ex-cable-crunch", "name": "Cable Crunch", "primary_muscle": "core", "equipment": "cable", "target_sets": 3, "target_reps": 15, "target_weight_kg": null, "rest_seconds": 60, "is_compound": false },
        { "id": "ex-hanging-knee-raise", "name": "Hanging Knee Raise", "primary_muscle": "core", "equipment": "bodyweight", "target_sets": 3, "target_reps": 12, "target_weight_kg": null, "rest_seconds": 60, "is_compound": false }
      ]
    },
    {
      "weekday": 3,
      "is_rest": false,
      "name": "Obliques & rotational control",
      "about_minutes": 30,
      "exercises": [
        { "id": "ex-bicycle-crunch", "name": "Bicycle Crunch", "primary_muscle": "core", "equipment": "bodyweight", "target_sets": 3, "target_reps": 20, "target_weight_kg": null, "rest_seconds": 45, "is_compound": false },
        { "id": "ex-pallof-press", "name": "Pallof Press", "primary_muscle": "core", "equipment": "cable", "target_sets": 3, "target_reps": 12, "target_weight_kg": null, "rest_seconds": 60, "is_compound": false },
        { "id": "ex-side-plank", "name": "Side Plank", "primary_muscle": "core", "equipment": "bodyweight", "target_sets": 3, "target_reps": 30, "target_weight_kg": null, "rest_seconds": 45, "is_compound": false }
      ]
    }
  ]'::jsonb
),
(
  'posture-8w',
  'fix-rounded-shoulders',
  'Fix rounded shoulders',
  'Posture · 3 days a week',
  'Posture',
  8,
  3,
  24,
  19900,
  299,
  30,
  'program_posture_8w',
  true,
  2,
  '[1, 0, 1, 1, 0, 1]'::jsonb,
  '[
    {
      "weekday": 1,
      "is_rest": false,
      "name": "Scapular strength & rear delts",
      "about_minutes": 30,
      "exercises": [
        { "id": "ex-face-pull", "name": "Face Pull", "primary_muscle": "shoulders", "equipment": "cable", "target_sets": 3, "target_reps": 15, "target_weight_kg": null, "rest_seconds": 60, "is_compound": false },
        { "id": "ex-lat-pulldown", "name": "Lat Pulldown", "primary_muscle": "back", "equipment": "cable", "target_sets": 3, "target_reps": 12, "target_weight_kg": null, "rest_seconds": 90, "is_compound": true },
        { "id": "ex-dumbbell-row", "name": "One-Arm Dumbbell Row", "primary_muscle": "back", "equipment": "dumbbell", "target_sets": 3, "target_reps": 10, "target_weight_kg": null, "rest_seconds": 90, "is_compound": true }
      ]
    }
  ]'::jsonb
),
(
  'strength-foundations-8w',
  'strength-foundations-8w',
  'Strength foundations',
  'Full body · 3 days a week',
  'Strength',
  8,
  3,
  24,
  24900,
  399,
  30,
  'program_strength_8w',
  true,
  3,
  '[1, 1, 1, 1, 0, 0]'::jsonb,
  '[
    {
      "weekday": 1,
      "is_rest": false,
      "name": "Squat, Push & Pull A",
      "about_minutes": 45,
      "exercises": [
        { "id": "ex-bb-squat", "name": "Barbell Squat", "primary_muscle": "legs", "equipment": "barbell", "target_sets": 3, "target_reps": 8, "target_weight_kg": null, "rest_seconds": 120, "is_compound": true },
        { "id": "ex-bb-bench-press", "name": "Barbell Bench Press", "primary_muscle": "chest", "equipment": "barbell", "target_sets": 3, "target_reps": 8, "target_weight_kg": null, "rest_seconds": 90, "is_compound": true },
        { "id": "ex-barbell-row", "name": "Barbell Row", "primary_muscle": "back", "equipment": "barbell", "target_sets": 3, "target_reps": 8, "target_weight_kg": null, "rest_seconds": 90, "is_compound": true }
      ]
    }
  ]'::jsonb
),
(
  'hypertrophy-upper-6w',
  'upper-body-sculpture-6w',
  'Upper body sculpture',
  'Upper body · 4 days a week',
  'Hypertrophy',
  6,
  4,
  24,
  24900,
  399,
  30,
  'program_upper_6w',
  true,
  4,
  '[0, 1, 1, 0, 1, 1]'::jsonb,
  '[
    {
      "weekday": 1,
      "is_rest": false,
      "name": "Upper chest & shoulders",
      "about_minutes": 45,
      "exercises": [
        { "id": "ex-db-incline-press", "name": "Incline Dumbbell Press", "primary_muscle": "chest", "equipment": "dumbbell", "target_sets": 4, "target_reps": 10, "target_weight_kg": null, "rest_seconds": 90, "is_compound": true },
        { "id": "ex-db-lateral-raise", "name": "Dumbbell Lateral Raise", "primary_muscle": "shoulders", "equipment": "dumbbell", "target_sets": 4, "target_reps": 12, "target_weight_kg": null, "rest_seconds": 60, "is_compound": false },
        { "id": "ex-cable-tricep-pushdown", "name": "Triceps Pushdown", "primary_muscle": "arms", "equipment": "cable", "target_sets": 3, "target_reps": 12, "target_weight_kg": null, "rest_seconds": 60, "is_compound": false }
      ]
    }
  ]'::jsonb
)
on conflict (id) do update set
  title = excluded.title,
  subtitle = excluded.subtitle,
  category = excluded.category,
  weeks_count = excluded.weeks_count,
  days_per_week = excluded.days_per_week,
  total_workouts = excluded.total_workouts,
  price_inr = excluded.price_inr,
  price_usd = excluded.price_usd,
  pro_discount_pct = excluded.pro_discount_pct,
  store_product_id = excluded.store_product_id,
  accent_grid = excluded.accent_grid,
  days_payload = excluded.days_payload,
  updated_at = now();

-- 4. User program unlocks (server-managed only)
create table if not exists public.user_program_unlocks (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  program_id text not null references public.workout_programs(id) on delete cascade,
  source text not null check (source in ('pro_free', 'dodo', 'razorpay', 'apple_iap', 'google_play')),
  amount_minor integer not null default 0 check (amount_minor >= 0),
  currency text check (currency is null or currency in ('INR', 'USD')),
  unlocked_at timestamptz not null default now(),
  revoked_at timestamptz,
  unique (user_id, program_id)
);

create index if not exists idx_user_program_unlocks_user
  on public.user_program_unlocks(user_id) where revoked_at is null;

alter table public.user_program_unlocks enable row level security;
revoke all on public.user_program_unlocks from public, anon, authenticated;
grant select on public.user_program_unlocks to authenticated;
grant all on public.user_program_unlocks to service_role;

create policy user_program_unlocks_select on public.user_program_unlocks
  for select to authenticated
  using (auth.uid() = user_id and revoked_at is null);

-- 5. Verified one-time workout commerce orders (rebuild packs + program unlocks)
create table if not exists public.workout_commerce_orders (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('rebuild_pack_3', 'program_unlock')),
  target_id text not null,
  provider text not null check (provider in ('dodo', 'razorpay', 'apple_iap', 'google_play')),
  product_id text,
  currency text not null check (currency in ('INR', 'USD')),
  amount integer not null check (amount > 0),
  provider_ref text unique,
  checkout_url text,
  payment_id text unique,
  state text not null default 'pending' check (state in ('pending', 'ready', 'paid', 'refunded')),
  created_at timestamptz not null default now()
);

create index if not exists idx_workout_commerce_orders_user
  on public.workout_commerce_orders(user_id, created_at desc);

alter table public.workout_commerce_orders enable row level security;
revoke all on public.workout_commerce_orders from public, anon, authenticated;
grant select on public.workout_commerce_orders to authenticated;
grant all on public.workout_commerce_orders to service_role;

create policy workout_commerce_orders_select on public.workout_commerce_orders
  for select to authenticated
  using (auth.uid() = user_id);

-- 6. Server RPCs for claiming Pro free program & verified commerce settlement
create or replace function public.claim_pro_free_program(
  p_id uuid,
  p_program_id text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_ent public.entitlements;
  v_prog public.workout_programs;
  v_existing public.user_program_unlocks;
begin
  if v_actor is null then
    raise exception 'UNAUTHENTICATED' using errcode = '42501';
  end if;
  if p_id is null or p_program_id is null then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_actor::text, 311));

  select * into v_ent from public.entitlements where user_id = v_actor;
  if not found or v_ent.tier <> 'pro' or v_ent.status not in ('paid', 'grace')
     or (v_ent.period_end is not null and v_ent.period_end <= now()) then
    raise exception 'PRO_REQUIRED' using errcode = '42501';
  end if;

  select * into v_prog from public.workout_programs where id = p_program_id and is_active = true;
  if not found then
    raise exception 'PROGRAM_NOT_FOUND' using errcode = 'P0002';
  end if;

  select * into v_existing
  from public.user_program_unlocks
  where user_id = v_actor and program_id = p_program_id and revoked_at is null;
  if found then
    return jsonb_build_object('unlocked', true, 'already_unlocked', true, 'unlock', to_jsonb(v_existing));
  end if;

  if exists (
    select 1 from public.user_program_unlocks
    where user_id = v_actor and source = 'pro_free' and revoked_at is null
  ) then
    raise exception 'PRO_FREE_PROGRAM_USED' using errcode = 'P0001';
  end if;

  insert into public.user_program_unlocks (id, user_id, program_id, source, amount_minor, currency)
  values (p_id, v_actor, p_program_id, 'pro_free', 0, null)
  on conflict (user_id, program_id) do update set
    source = 'pro_free',
    amount_minor = 0,
    revoked_at = null,
    unlocked_at = now()
  returning * into v_existing;

  return jsonb_build_object('unlocked', true, 'already_unlocked', false, 'unlock', to_jsonb(v_existing));
end;
$$;

revoke all on function public.claim_pro_free_program(uuid, text) from public, anon;
grant execute on function public.claim_pro_free_program(uuid, text) to authenticated;

create or replace function public.reserve_workout_commerce_checkout(
  p_id uuid,
  p_user uuid,
  p_kind text,
  p_target text,
  p_provider text,
  p_product text,
  p_currency text,
  p_amount integer
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  c public.workout_commerce_orders;
begin
  if p_id is null or p_user is null or p_amount is null or p_amount <= 0 then
    raise exception 'INVALID_CHECKOUT' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_id::text, 313));
  select * into c from public.workout_commerce_orders where id = p_id;
  if found then
    if c.user_id <> p_user or c.kind <> p_kind or c.target_id <> p_target then
      raise exception 'CHECKOUT_CONFLICT' using errcode = 'P0001';
    end if;
    return jsonb_build_object('fresh', false, 'order', to_jsonb(c));
  end if;

  insert into public.workout_commerce_orders (
    id, user_id, kind, target_id, provider, product_id, currency, amount
  ) values (
    p_id, p_user, p_kind, p_target, p_provider, p_product, p_currency, p_amount
  )
  returning * into c;

  return jsonb_build_object('fresh', true, 'order', to_jsonb(c));
end;
$$;

revoke all on function public.reserve_workout_commerce_checkout(uuid, uuid, text, text, text, text, text, integer) from public, anon, authenticated;
grant execute on function public.reserve_workout_commerce_checkout(uuid, uuid, text, text, text, text, text, integer) to service_role;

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
        c.id, c.user_id, c.target_id, c.provider, c.amount, c.currency
      )
      on conflict (user_id, program_id) do update
      set revoked_at = null,
          source = excluded.source,
          amount_minor = excluded.amount_minor,
          currency = excluded.currency,
          unlocked_at = now();
    end if;
    update public.workout_commerce_orders
    set state = 'paid', payment_id = p_payment
    where id = c.id;
  end if;
end;
$$;

revoke all on function public.apply_workout_commerce_event(uuid, text, text, text, boolean) from public, anon, authenticated;
grant execute on function public.apply_workout_commerce_event(uuid, text, text, text, boolean) to service_role;

notify pgrst, 'reload schema';
