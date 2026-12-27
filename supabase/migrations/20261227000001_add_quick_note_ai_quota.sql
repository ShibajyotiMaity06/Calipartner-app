-- Dedicated 400/month Pro quota for voice transcriptions and quick-note parses.
-- Keeps food_photo at 130/month and coach at 180/month.

alter table public.ai_usage
  drop constraint if exists ai_usage_feature_check;
alter table public.ai_usage
  add constraint ai_usage_feature_check
  check (feature in ('food_photo', 'coach', 'quick_note', 'voice_transcribe'));

alter table public.ai_requests
  drop constraint if exists ai_requests_feature_check;
alter table public.ai_requests
  add constraint ai_requests_feature_check
  check (feature in ('coach', 'food_photo', 'quick_note', 'voice_transcribe'));

create or replace function public.ai_monthly_access(p_user_id uuid, p_feature text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  actor uuid := auth.uid();
  ent public.entitlements;
  budget jsonb;
  spent numeric;
  today date;
  month_start date;
  used bigint;
  allowance integer;
begin
  if p_user_id is null or (actor is null and coalesce(auth.jwt()->>'role', '') <> 'service_role') then
    raise exception 'UNAUTHENTICATED' using errcode = '42501';
  end if;
  if actor is not null and actor <> p_user_id then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if p_feature not in ('coach', 'food_photo', 'quick_note', 'voice_transcribe') then
    raise exception 'INVALID_AI_FEATURE';
  end if;

  select * into ent from public.entitlements where user_id = p_user_id;
  if not found or ent.tier <> 'pro' or ent.status not in ('paid', 'grace') or (ent.period_end is not null and ent.period_end <= now()) then
    return jsonb_build_object('allowed', false, 'code', 'UPGRADE_REQUIRED', 'user_state', 'free_after_trial');
  end if;

  budget := public.get_remote_config('ai_budgets', '{"monthly_budget_usd":100,"ai_disabled":false}'::jsonb);
  if coalesce((budget->>'ai_disabled')::boolean, false) or (p_feature = 'food_photo' and coalesce((budget->>'food_photo_disabled')::boolean, false)) then
    return jsonb_build_object('allowed', false, 'code', 'FEATURE_DISABLED');
  end if;

  select coalesce(sum(estimated_cost), 0)
  into spent
  from public.ai_usage
  where day >= date_trunc('month', now() at time zone 'UTC')::date - 1;

  if coalesce((budget->>'monthly_budget_usd')::numeric, 100) > 0 and spent >= coalesce((budget->>'monthly_budget_usd')::numeric, 100) then
    return jsonb_build_object('allowed', false, 'code', 'BUDGET_EXCEEDED');
  end if;

  if p_feature in ('food_photo', 'quick_note', 'voice_transcribe') and not exists (select 1 from public.consent_records where user_id = p_user_id and consent_type = 'ai_processing') then
    return jsonb_build_object('allowed', false, 'code', 'CONSENT_REQUIRED');
  end if;

  select (now() at time zone coalesce(timezone, 'UTC'))::date into today from public.profiles where id = p_user_id;
  today := coalesce(today, (now() at time zone 'UTC')::date);
  month_start := date_trunc('month', today)::date;
  allowance := case p_feature
    when 'food_photo' then 130
    when 'quick_note' then 400
    when 'voice_transcribe' then 400
    else 180
  end;

  select coalesce(sum(count), 0)
  into used
  from public.ai_usage
  where user_id = p_user_id
    and feature = p_feature
    and day >= month_start
    and day < (month_start + interval '1 month')::date;

  return jsonb_build_object(
    'allowed', used < allowance,
    'code', case when used >= allowance then 'MONTHLY_LIMIT_REACHED' else null end,
    'user_state', 'paid_pro'
  );
end;
$function$;

create or replace function public.begin_ai_request(p_user_id uuid, p_request_id uuid, p_feature text, p_input_hash text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  existing public.ai_requests;
  access jsonb;
  today date;
  month_start date;
  used bigint;
  pending bigint;
  allowance integer;
  lease uuid;
begin
  if coalesce(auth.jwt()->>'role', '') <> 'service_role' then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if p_user_id is null or p_feature is null or p_input_hash is null or p_request_id is null or p_input_hash !~ '^[a-f0-9]{64}$' or p_feature not in ('coach', 'food_photo', 'quick_note', 'voice_transcribe') then
    raise exception 'INVALID_AI_REQUEST';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text || ':ai-requests', 72));
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text || ':' || p_feature, 72));

  access := public.ai_monthly_access(p_user_id, p_feature);
  if not coalesce((access->>'allowed')::boolean, false) and access->>'code' <> 'MONTHLY_LIMIT_REACHED' then
    return access;
  end if;
  if not exists (select 1 from public.consent_records where user_id = p_user_id and consent_type = 'ai_processing') then
    return jsonb_build_object('code', 'CONSENT_REQUIRED');
  end if;

  select * into existing from public.ai_requests where user_id = p_user_id and request_id = p_request_id for update;
  if found then
    if existing.feature <> p_feature or existing.input_hash <> p_input_hash then
      return jsonb_build_object('code', 'REQUEST_CONFLICT');
    end if;
    if existing.state = 'completed' then
      if existing.expires_at > now() and existing.response is not null then
        return jsonb_build_object('replay', existing.response);
      end if;
      return jsonb_build_object('code', 'REQUEST_EXPIRED');
    end if;
    if existing.state = 'pending' and existing.expires_at > now() then
      return jsonb_build_object('code', 'REQUEST_IN_PROGRESS');
    end if;
  end if;

  if not coalesce((access->>'allowed')::boolean, false) then
    return access;
  end if;

  select (now() at time zone coalesce(timezone, 'UTC'))::date into today from public.profiles where id = p_user_id;
  today := coalesce(today, (now() at time zone 'UTC')::date);
  month_start := date_trunc('month', today)::date;
  allowance := case p_feature
    when 'food_photo' then 130
    when 'quick_note' then 400
    when 'voice_transcribe' then 400
    else 180
  end;

  select coalesce(sum(count), 0)
  into used
  from public.ai_usage
  where user_id = p_user_id
    and feature = p_feature
    and day >= month_start
    and day < (month_start + interval '1 month')::date;

  select count(*)
  into pending
  from public.ai_requests
  where user_id = p_user_id
    and feature = p_feature
    and state = 'pending'
    and expires_at > now()
    and local_day >= month_start
    and local_day < (month_start + interval '1 month')::date;

  if used + pending >= allowance then
    return jsonb_build_object('code', 'REQUEST_IN_PROGRESS');
  end if;

  lease := gen_random_uuid();
  insert into public.ai_requests(user_id, request_id, feature, input_hash, local_day, state, lease_id, expires_at)
    values(p_user_id, p_request_id, p_feature, p_input_hash, today, 'pending', lease, now() + interval '5 minutes')
    on conflict(user_id, request_id) do update
      set local_day = excluded.local_day,
          state = 'pending',
          lease_id = excluded.lease_id,
          expires_at = excluded.expires_at,
          response = null;

  update public.ai_requests
  set response = null
  where (user_id, request_id) in (
    select user_id, request_id
    from public.ai_requests
    where response is not null and expires_at <= now()
    order by expires_at
    limit 100
    for update skip locked
  );

  return jsonb_build_object('lease_id', lease);
end;
$function$;

create or replace function public.finish_ai_request(p_user_id uuid, p_request_id uuid, p_lease_id uuid, p_response jsonb default null::jsonb, p_tokens integer default 0, p_cost numeric default 0)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  item public.ai_requests;
  access jsonb;
  used bigint;
  month_start date;
  allowance integer;
begin
  if coalesce(auth.jwt()->>'role', '') <> 'service_role' then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if p_tokens < 0 or p_cost < 0 or p_cost::text in ('NaN', 'Infinity', '-Infinity') then
    raise exception 'INVALID_AI_USAGE';
  end if;

  select * into item from public.ai_requests where user_id = p_user_id and request_id = p_request_id;
  if not found then
    return jsonb_build_object('code', 'REQUEST_EXPIRED');
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text || ':ai-requests', 72));
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text || ':' || item.feature, 72));

  select * into item from public.ai_requests where user_id = p_user_id and request_id = p_request_id for update;
  if p_lease_id is null or item.lease_id <> p_lease_id or item.state <> 'pending' or item.expires_at <= now() then
    return jsonb_build_object('code', 'REQUEST_EXPIRED');
  end if;

  if p_response is null then
    if p_tokens > 0 or p_cost > 0 then
      insert into public.ai_usage(user_id, day, feature, count, tokens, estimated_cost)
        values(p_user_id, item.local_day, item.feature, 0, p_tokens, p_cost)
        on conflict(user_id, day, feature) do update
          set tokens = public.ai_usage.tokens + excluded.tokens,
              estimated_cost = public.ai_usage.estimated_cost + excluded.estimated_cost,
              updated_at = now();
    end if;
    update public.ai_requests set state = 'failed' where user_id = p_user_id and request_id = p_request_id;
    return jsonb_build_object('released', true);
  end if;

  access := public.ai_monthly_access(p_user_id, item.feature);
  if not coalesce((access->>'allowed')::boolean, false) then
    return access;
  end if;
  if not exists (select 1 from public.consent_records where user_id = p_user_id and consent_type = 'ai_processing') then
    return jsonb_build_object('code', 'CONSENT_REQUIRED');
  end if;

  month_start := date_trunc('month', item.local_day)::date;
  allowance := case item.feature
    when 'food_photo' then 130
    when 'quick_note' then 400
    when 'voice_transcribe' then 400
    else 180
  end;

  select coalesce(sum(count), 0)
  into used
  from public.ai_usage
  where user_id = p_user_id
    and feature = item.feature
    and day >= month_start
    and day < (month_start + interval '1 month')::date;

  if used >= allowance then
    return jsonb_build_object('code', 'MONTHLY_LIMIT_REACHED');
  end if;

  insert into public.ai_usage(user_id, day, feature, count, tokens, estimated_cost)
    values(p_user_id, item.local_day, item.feature, 1, p_tokens, p_cost)
    on conflict(user_id, day, feature) do update
      set count = public.ai_usage.count + 1,
          tokens = public.ai_usage.tokens + excluded.tokens,
          estimated_cost = public.ai_usage.estimated_cost + excluded.estimated_cost,
          updated_at = now();

  update public.ai_requests
  set state = 'completed',
      response = p_response,
      expires_at = now() + interval '24 hours'
  where user_id = p_user_id and request_id = p_request_id;

  return jsonb_build_object('saved', true);
end;
$function$;
