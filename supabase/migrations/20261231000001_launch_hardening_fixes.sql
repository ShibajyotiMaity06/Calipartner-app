-- Launch hardening fixes (2026-12-31)
-- Covers P0/P1/P2/P3 database security, billing integrity, room limits, RLS, search_path, and indexes.

-- 1. P0-1: Lock down remove_invalid_device_tokens to service_role only.
create or replace function public.remove_invalid_device_tokens(p_tokens text[])
returns int
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_count int;
begin
  if coalesce(auth.jwt()->>'role', '') <> 'service_role' then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  if p_tokens is null or array_length(p_tokens, 1) is null then
    return 0;
  end if;

  delete from public.devices
  where fcm_token = any(p_tokens);

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function public.remove_invalid_device_tokens(text[]) from public, anon, authenticated;
grant execute on function public.remove_invalid_device_tokens(text[]) to service_role;

-- 2. P0-2: Lock down check_rate_limit from direct client RPC abuse (internal SECURITY DEFINER callers still work as owner).
create or replace function public.check_rate_limit(
  p_key text,
  p_max_requests integer,
  p_window_seconds integer
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_now timestamptz := clock_timestamp();
  v_bucket record;
begin
  if p_key is null or length(p_key) = 0 or length(p_key) > 256
     or p_max_requests is null or p_max_requests <= 0
     or p_window_seconds is null or p_window_seconds < 1 or p_window_seconds > 86400 then
    return false;
  end if;

  select count, window_start into v_bucket
  from public.rate_limit_buckets
  where bucket_key = p_key
  for update;

  if not found then
    insert into public.rate_limit_buckets (bucket_key, count, window_start)
    values (p_key, 1, v_now)
    on conflict (bucket_key) do update
    set count = case
      when v_now > (public.rate_limit_buckets.window_start + (p_window_seconds || ' seconds')::interval) then 1
      else public.rate_limit_buckets.count + 1
    end,
    window_start = case
      when v_now > (public.rate_limit_buckets.window_start + (p_window_seconds || ' seconds')::interval) then v_now
      else public.rate_limit_buckets.window_start
    end;
    return true;
  end if;

  if v_now > (v_bucket.window_start + (p_window_seconds || ' seconds')::interval) then
    update public.rate_limit_buckets
    set count = 1, window_start = v_now
    where bucket_key = p_key;
    return true;
  else
    if v_bucket.count >= p_max_requests then
      return false;
    else
      update public.rate_limit_buckets
      set count = v_bucket.count + 1
      where bucket_key = p_key;
      return true;
    end if;
  end if;
end;
$$;

revoke all on function public.check_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.check_rate_limit(text, integer, integer) to service_role;

-- 3. P0-3: Lock down process_scheduled_streaks_and_weekly_scores to service_role only.
revoke all on function public.process_scheduled_streaks_and_weekly_scores() from public, anon, authenticated;
grant execute on function public.process_scheduled_streaks_and_weekly_scores() to service_role;

-- 4. P0-6: Prevent clients from inserting/updating source='ai' workout plans directly via PostgREST.
drop policy if exists user_workout_plans_insert on public.user_workout_plans;
create policy user_workout_plans_insert on public.user_workout_plans
  for insert to authenticated
  with check (auth.uid() = user_id and source = 'custom');

drop policy if exists user_workout_plans_update on public.user_workout_plans;
create policy user_workout_plans_update on public.user_workout_plans
  for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id and source = 'custom');

-- 5. P0-7: Enforce companion ownership inside set_room_companion.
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

  if p_companion_id <> 'ember' and not exists (
    select 1 from public.user_companion_unlocks
    where user_id = v_uid and companion_id = p_companion_id and revoked_at is null
  ) then
    raise exception 'COMPANION_LOCKED' using errcode = '42501';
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

-- 6. P0-8 & Payment #3: Fix apply_revenuecat_event status mapping, product parsing, grace preservation, and original_transaction_id checks.
create or replace function public.apply_revenuecat_event(
  p_event_id text,
  p_event_type text,
  p_user_id uuid,
  p_product_id text,
  p_store text,
  p_period_end timestamptz,
  p_event_timestamp timestamptz,
  p_payload jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_tier text := 'plus';
  v_period text := 'monthly';
  v_status text := 'paid';
  v_source text := 'apple';
  v_current_ent record;
  v_attached_room uuid;
  v_hosted_room uuid;
  v_period_end timestamptz := p_period_end;
  v_trial_start timestamptz;
  v_tx_id text := p_payload->'event'->>'original_transaction_id';
  v_norm_product text := lower(coalesce(p_product_id, ''));
begin
  if p_event_id is null or p_event_type is null or p_user_id is null then
    raise exception 'INVALID_WEBHOOK_PARAMETERS' using errcode = 'P0001';
  end if;

  -- 1. Idempotency check
  if exists (select 1 from public.processed_webhook_events where event_id = p_event_id) then
    return jsonb_build_object('status', 'already_processed', 'event_id', p_event_id);
  end if;

  -- 2. Store mapping
  if p_store ilike '%play%' or p_store ilike '%google%' then
    v_source := 'google';
  elsif p_store ilike '%dodo%' then
    v_source := 'dodo';
  else
    v_source := 'apple';
  end if;

  -- 3. Reject non-subscription products (companions / CaliCash packs)
  if v_norm_product like 'companion_%' or v_norm_product like 'cc_%' then
    raise exception 'INVALID_SUBSCRIPTION_PRODUCT' using errcode = 'P0001';
  end if;

  -- 4. Product ID -> tier & period using token boundaries (prevents 'promo' matching 'pro')
  if v_norm_product <> '' then
    if v_norm_product ~ '(^|[_.:-])community($|[_.:-])' then
      v_tier := 'community';
    elsif v_norm_product ~ '(^|[_.:-])pro($|[_.:-])' then
      v_tier := 'pro';
    elsif v_norm_product ~ '(^|[_.:-])basic($|[_.:-])' then
      v_tier := 'basic';
    elsif v_norm_product ~ '(^|[_.:-])plus($|[_.:-])' then
      v_tier := 'plus';
    else
      raise exception 'UNRECOGNIZED_PRODUCT_ID' using errcode = 'P0001';
    end if;

    if v_norm_product ~ '(^|[_.:-])(annual|yearly)($|[_.:-])' then
      v_period := 'annual';
    elsif v_norm_product ~ '(^|[_.:-])(semiannual|6month|6_month)($|[_.:-])' then
      v_period := 'semiannual';
    elsif v_norm_product ~ '(^|[_.:-])(quarterly|3month|3_month)($|[_.:-])' then
      v_period := 'quarterly';
    else
      v_period := 'monthly';
    end if;
  end if;

  -- 5. Lock existing entitlement row for ordering and grace preservation
  select * into v_current_ent
  from public.entitlements
  where user_id = p_user_id
  for update;

  if found and v_current_ent.last_event_timestamp is not null then
    if p_event_timestamp < v_current_ent.last_event_timestamp then
      insert into public.processed_webhook_events (event_id, event_type, user_id, payload, processed_at)
      values (p_event_id, p_event_type, p_user_id, p_payload, now());

      return jsonb_build_object(
        'status', 'skipped_older_event',
        'event_id', p_event_id,
        'current_timestamp', v_current_ent.last_event_timestamp
      );
    end if;
  end if;

  -- Do not let an expired/revoked old transaction overwrite a different active transaction
  if found and p_event_type in ('EXPIRATION', 'REVOCATION', 'SUBSCRIPTION_PAUSED')
     and v_current_ent.status in ('paid', 'grace')
     and v_current_ent.original_transaction_id is not null
     and v_tx_id is not null
     and v_current_ent.original_transaction_id <> v_tx_id then
    insert into public.processed_webhook_events (event_id, event_type, user_id, payload, processed_at)
    values (p_event_id, p_event_type, p_user_id, p_payload, now());

    return jsonb_build_object(
      'status', 'skipped_different_transaction',
      'event_id', p_event_id
    );
  end if;

  -- 6. Explicit status mapping (fail closed on unknown event types)
  case p_event_type
    when 'INITIAL_PURCHASE' then v_status := 'paid';
    when 'RENEWAL' then v_status := 'paid';
    when 'PRODUCT_CHANGE' then v_status := 'paid';
    when 'UNCANCELLATION' then v_status := 'paid';
    when 'SUBSCRIPTION_EXTENDED' then v_status := 'paid';
    when 'BILLING_ISSUE' then v_status := 'grace';
    when 'CANCELLATION' then
      v_status := case when v_current_ent.status = 'grace' then 'grace' else 'paid' end;
    when 'EXPIRATION' then v_status := 'lapsed';
    when 'REVOCATION' then v_status := 'lapsed';
    when 'SUBSCRIPTION_PAUSED' then v_status := 'lapsed';
    else
      raise exception 'UNSUPPORTED_EVENT_TYPE' using errcode = 'P0001';
  end case;

  -- A store trial is never evidence of a Pro purchase.
  if upper(coalesce(p_payload->'event'->>'period_type', '')) = 'TRIAL' and v_status <> 'lapsed' then
    if v_tier <> 'plus' or v_norm_product !~ 'plus_(monthly|annual|yearly)$' then
      v_status := 'lapsed';
      v_period_end := now();
    else
      v_trial_start := coalesce(to_timestamp((p_payload->'event'->>'purchased_at_ms')::numeric / 1000), p_event_timestamp);
      v_status := 'trial';
      v_period_end := least(coalesce(v_period_end, v_trial_start + interval '7 days'), v_trial_start + interval '7 days');
    end if;
  end if;

  -- Safe fallback: never leave period_end null for active paid/grace subscriptions
  if v_status in ('paid', 'grace') and v_period_end is null then
    v_period_end := now() + case v_period
      when 'annual' then interval '365 days'
      when 'semiannual' then interval '180 days'
      when 'quarterly' then interval '90 days'
      else interval '30 days'
    end;
  end if;

  -- Evaluate old expiration before overwriting with a renewal
  if v_current_ent.period_end is not null and v_current_ent.period_end <= now() then
    perform public.recompute_room_state(id) from public.rooms where plan_holder_id = p_user_id and state <> 'archived';
    select * into v_current_ent from public.entitlements where user_id = p_user_id;
  end if;

  v_attached_room := v_current_ent.attached_room_id;
  if v_attached_room is null and v_status in ('paid', 'grace') then
    select id into v_hosted_room
    from public.rooms
    where plan_holder_id = p_user_id
      and state in ('active', 'dormant', 'over_capacity', 'locked')
    order by created_at asc
    limit 1;
    if found then
      v_attached_room := v_hosted_room;
    end if;
  end if;

  insert into public.entitlements (
    user_id, tier, period, source, status,
    attached_room_id, is_unattached, original_transaction_id,
    store_product_id, cancel_at_period_end, period_end,
    last_event_id, last_event_timestamp, trial_started_at, updated_at
  ) values (
    p_user_id, v_tier, v_period, v_source, v_status,
    v_attached_room, false, v_tx_id,
    p_product_id, (p_event_type = 'CANCELLATION'), v_period_end,
    p_event_id, p_event_timestamp, v_trial_start, now()
  )
  on conflict (user_id) do update set
    tier = excluded.tier,
    period = excluded.period,
    source = excluded.source,
    status = excluded.status,
    attached_room_id = coalesce(public.entitlements.attached_room_id, excluded.attached_room_id),
    is_unattached = false,
    original_transaction_id = coalesce(excluded.original_transaction_id, public.entitlements.original_transaction_id),
    store_product_id = coalesce(nullif(excluded.store_product_id, ''), public.entitlements.store_product_id),
    cancel_at_period_end = excluded.cancel_at_period_end,
    period_end = coalesce(excluded.period_end, public.entitlements.period_end),
    billing_issue_detected_at = case
      when excluded.status = 'grace' then coalesce(public.entitlements.billing_issue_detected_at, now())
      else null
    end,
    last_event_id = excluded.last_event_id,
    last_event_timestamp = excluded.last_event_timestamp,
    trial_started_at = coalesce(public.entitlements.trial_started_at, excluded.trial_started_at),
    updated_at = now();

  insert into public.processed_webhook_events (event_id, event_type, user_id, payload, processed_at)
  values (p_event_id, p_event_type, p_user_id, p_payload, now());

  perform public.recompute_room_state(id) from public.rooms where plan_holder_id = p_user_id and state <> 'archived';

  return jsonb_build_object(
    'status', 'processed',
    'event_id', p_event_id,
    'user_id', p_user_id,
    'tier', v_tier,
    'subscription_status', v_status
  );
end;
$$;

revoke all on function public.apply_revenuecat_event(text, text, uuid, text, text, timestamptz, timestamptz, jsonb) from public, anon, authenticated;
grant execute on function public.apply_revenuecat_event(text, text, uuid, text, text, timestamptz, timestamptz, jsonb) to service_role;

-- 7. P1-1: Enforce Free 1-room limit inside create_free_solo_room.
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

  -- Prevent Free users who already belong to another active/paused/locked room from creating a 2nd room.
  if public.active_room_tier(v_uid) = 'free' and exists (
    select 1
    from public.room_members m
    join public.rooms r on r.id = m.room_id
    where m.user_id = v_uid
      and m.status in ('active', 'paused', 'locked')
      and r.state <> 'archived'
  ) then
    raise exception 'HOSTED_ROOM_LIMIT' using errcode = 'P0001';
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

-- 8. P1-2: Serialize admission per user inside admit_room_member_v3 and route respond_to_squad_join_request through it.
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
  -- Per-user advisory lock taken before room lock (matches create_room_v3 lock order).
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 31));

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

  perform public.admit_room_member_v3(v_req.room_id, v_req.sender_id);

  update public.room_requests
  set status = 'accepted', responded_at = now()
  where id = v_req.id;

  return jsonb_build_object('status', 'accepted', 'room_id', v_req.room_id, 'user_id', v_req.sender_id);
end;
$$;

-- 9. P1-5: Restore usable-room and bidirectional block guards on chat_read_state.
drop policy if exists chat_read_state_member_select on public.chat_read_state;
create policy chat_read_state_member_select on public.chat_read_state
  for select to authenticated
  using (
    public.is_room_member(room_id, auth.uid())
    and public.room_is_usable(room_id)
    and not exists (
      select 1 from public.blocks b
      where (b.blocker_id = auth.uid() and b.blocked_id = chat_read_state.user_id)
         or (b.blocker_id = chat_read_state.user_id and b.blocked_id = auth.uid())
    )
  );

-- 10. P1-7: Scope commerce refund revocations by order_id / store_transaction_id so refunding an older order cannot revoke a newer valid unlock.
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
        where user_id = c.user_id
          and program_id = c.target_id
          and (source = c.provider);
      elsif c.kind = 'companion_unlock' then
        update public.user_companion_unlocks
        set revoked_at = now()
        where user_id = c.user_id
          and companion_id = c.target_id
          and order_id = c.id;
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

revoke all on function public.apply_workout_commerce_event(uuid, text, text, text, boolean) from public, anon, authenticated;
grant execute on function public.apply_workout_commerce_event(uuid, text, text, text, boolean) to service_role;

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
    where user_id = p_user_id
      and companion_id = p_companion_id
      and (store_transaction_id is null or store_transaction_id = p_tx_id);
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

revoke all on function public.sync_companion_store_purchase(uuid, text, text, text, boolean) from public, anon, authenticated;
grant execute on function public.sync_companion_store_purchase(uuid, text, text, text, boolean) to service_role;

-- 11. P2-1: Pin search_path on SECURITY DEFINER trigger functions.
alter function public.tr_food_entries_sync_summary() set search_path = public, pg_temp;
alter function public.tr_water_logs_sync_summary() set search_path = public, pg_temp;
alter function public.tr_activity_days_sync_summary() set search_path = public, pg_temp;
alter function public.tr_weight_logs_sync_summary() set search_path = public, pg_temp;
alter function public.tr_workouts_sync_summary() set search_path = public, pg_temp;
alter function public.tr_workouts_room_event() set search_path = public, pg_temp;

-- 12. P3-7: Missing high-scale indexes for 100k users.
create index if not exists idx_blocks_blocked_blocker
  on public.blocks (blocked_id, blocker_id);
create index if not exists idx_direct_threads_user_high
  on public.direct_threads (user_high);
create index if not exists idx_push_queue_user_type_created
  on public.push_notification_queue (user_id, notification_type, created_at desc);
create index if not exists idx_food_entries_logged_at_active
  on public.food_entries (logged_at) where deleted_at is null;
create index if not exists idx_workouts_created_at_active
  on public.workouts (created_at) where deleted_at is null;
create index if not exists idx_member_mutes_muted_user
  on public.member_mutes (muted_user_id);
create index if not exists idx_direct_messages_sender
  on public.direct_messages (sender_id);
create index if not exists idx_rate_limit_buckets_window_start
  on public.rate_limit_buckets (window_start);

-- Helper for RevenueCat TRANSFER webhook to recompute rooms owned by the departing user.
create or replace function public.recompute_room_state_for_owner(p_owner_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if coalesce(auth.jwt()->>'role', '') <> 'service_role' then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  perform public.recompute_room_state(id)
  from public.rooms
  where plan_holder_id = p_owner_id and state <> 'archived';
end;
$$;

revoke all on function public.recompute_room_state_for_owner(uuid) from public, anon, authenticated;
grant execute on function public.recompute_room_state_for_owner(uuid) to service_role;
