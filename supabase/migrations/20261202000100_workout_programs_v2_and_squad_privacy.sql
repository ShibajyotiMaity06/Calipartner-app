-- 20261202000100_workout_programs_v2_and_squad_privacy.sql
-- 1) Enforce Squad Privacy: only height & weight are private-toggleable; calories, meals & workouts are always shared.
-- 2) Integrate structured workout_programs.json catalog with schema versioning + immutable per-user enrollments.

create or replace function public.get_squad_today(p_room_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_room public.rooms;
  v_latest_msg jsonb;
begin
  perform public.assert_squad_access(p_room_id);
  select * into v_room from public.rooms where id = p_room_id;

  select jsonb_build_object(
    'id', cm.id,
    'sender_name', mp.nickname,
    'text', cm.text,
    'message_type', cm.message_type,
    'created_at', cm.created_at
  )
  into v_latest_msg
  from public.chat_messages cm
  left join public.profiles mp on mp.id = cm.sender_id
  where cm.room_id = p_room_id
    and cm.deleted_at is null
    and (
      cm.sender_id is null
      or (
        not exists (
          select 1 from public.blocks b
          where (b.blocker_id = auth.uid() and b.blocked_id = cm.sender_id)
             or (b.blocked_id = auth.uid() and b.blocker_id = cm.sender_id)
        )
        and not exists (
          select 1 from public.member_mutes mu
          where mu.user_id = auth.uid() and mu.muted_user_id = cm.sender_id
        )
      )
    )
  order by cm.created_at desc, cm.id desc
  limit 1;

  return jsonb_build_object(
    'room_id', p_room_id,
    'pinned_goal', v_room.pinned_goal,
    'latest_message', v_latest_msg,
    'members', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'user_id', p.id,
        'username', p.username,
        'nickname', p.nickname,
        'avatar_url', p.avatar_url,
        'is_self', p.id = auth.uid(),
        'role', m.role,
        'status', m.status,
        'local_date', (now() at time zone p.timezone)::date,
        'goal', g.goal,
        'city', p.place,
        'training_style', nullif(sp.training_style, ''),
        'calories', case when coalesce((tp.enabled->>'calories')::boolean, true) then coalesce(f.calories, 0) else null end,
        'protein', case when coalesce((tp.enabled->>'protein')::boolean, true) then coalesce(f.protein, 0) else null end,
        'carbs', case when coalesce((tp.enabled->>'carbs')::boolean, true) then coalesce(f.carbs, 0) else null end,
        'fat', case when coalesce((tp.enabled->>'fat')::boolean, true) then coalesce(f.fat, 0) else null end,
        'tracking', coalesce(tp.enabled, '{"calories":true,"protein":true,"carbs":true,"fat":true,"steps":true,"water":false}'::jsonb),
        'steps', case when coalesce((tp.enabled->>'steps')::boolean, true) then coalesce(a.steps, 0) else null end,
        'water', case when coalesce((tp.enabled->>'water')::boolean, false) then coalesce(h.water, 0) else null end,
        'targets', case when g.id is null then null else jsonb_build_object(
          'calories', g.daily_calorie_target,
          'protein', g.protein_grams,
          'carbs', g.carb_grams,
          'fat', g.fat_grams,
          'steps', g.step_goal,
          'water', g.water_ml_goal
        ) end,
        'height_cm', case when p.id = auth.uid() or coalesce((m.privacy_settings->>'share_height')::boolean, false) then p.height_cm else null end,
        'weight_kg', case when p.id = auth.uid() or coalesce((m.privacy_settings->>'share_weight_number')::boolean, false) then coalesce(w.weight_kg, g.current_weight_kg) else null end,
        'privacy', m.privacy_settings,
        'rest_day_today', coalesce(pd.is_rest, false),
        'workout_today', case
          when wt.id is not null
          then jsonb_build_object(
            'id', wt.id,
            'name', coalesce(nullif(wt.name, ''), initcap(replace(wt.type, '_', ' '))),
            'type', wt.type,
            'duration_minutes', wt.duration_minutes,
            'exercise_count', wt.exercise_count,
            'occurred_at', wt.occurred_at
          )
          else null
        end,
        'latest_activity', case
          when wt.id is not null
          then jsonb_build_object(
            'kind', 'workout',
            'label', coalesce(nullif(wt.name, ''), initcap(replace(wt.type, '_', ' '))),
            'occurred_at', wt.occurred_at
          )
          when fl.meal_section is not null
          then jsonb_build_object(
            'kind', 'meal',
            'label', fl.meal_section,
            'occurred_at', fl.logged_at
          )
          else null
        end
      ) order by p.id), '[]'::jsonb)
      from public.room_members m
      join public.profiles p on p.id = m.user_id
      left join public.social_profiles sp on sp.user_id = p.id
      left join public.tracking_preferences tp on tp.user_id = p.id
      left join lateral (
        select * from public.goal_profiles
        where user_id = p.id and effective_from <= now()
        order by effective_from desc, created_at desc, id desc limit 1
      ) g on true
      left join lateral (
        select sum(calories) calories, sum(protein) protein, sum(carbs) carbs, sum(fat) fat
        from public.food_entries
        where user_id = p.id and deleted_at is null
          and local_date::text = (now() at time zone p.timezone)::date::text
      ) f on true
      left join lateral (
        select meal_section, logged_at
        from public.food_entries
        where user_id = p.id and deleted_at is null
          and local_date::text = (now() at time zone p.timezone)::date::text
        order by logged_at desc, id desc limit 1
      ) fl on true
      left join lateral (
        select sum(amount_ml) water
        from public.water_logs
        where user_id = p.id and deleted_at is null
          and local_date::text = (now() at time zone p.timezone)::date::text
      ) h on true
      left join public.activity_days a
        on a.user_id = p.id
       and a.local_date::text = (now() at time zone p.timezone)::date::text
       and a.deleted_at is null
      left join lateral (
        select weight_kg
        from public.weight_logs
        where user_id = p.id and deleted_at is null and logged_at <= now()
        order by logged_at desc, id desc limit 1
      ) w on true
      left join lateral (
        select
          wo.id,
          wo.name,
          wo.type,
          wo.duration_minutes,
          coalesce(wo.start_time, wo.created_at) as occurred_at,
          (
            select count(*)::integer
            from public.workout_exercises we
            where we.workout_id = wo.id and we.user_id = p.id and we.deleted_at is null
          ) as exercise_count
        from public.workouts wo
        where wo.user_id = p.id
          and wo.deleted_at is null
          and wo.local_date::text = (now() at time zone p.timezone)::date::text
        order by coalesce(wo.start_time, wo.created_at) desc, wo.id desc
        limit 1
      ) wt on true
      left join lateral (
        select d.is_rest
        from public.user_workout_plans uwp
        join public.plan_days d on d.plan_id = uwp.id and d.user_id = p.id
        where uwp.user_id = p.id and uwp.status = 'active'
          and d.weekday = extract(isodow from (now() at time zone p.timezone)::date)::integer
        order by uwp.updated_at desc limit 1
      ) pd on true
      where m.room_id = p_room_id
        and m.status in ('active', 'paused', 'locked')
        and not exists (
          select 1 from public.blocks b
          where (b.blocker_id = auth.uid() and b.blocked_id = p.id)
             or (b.blocked_id = auth.uid() and b.blocker_id = p.id)
        )
    )
  );
end;
$$;

create or replace function public.get_squad_activity(
  p_room_id uuid,
  p_limit integer default 25
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_lim integer := greatest(1, least(coalesce(p_limit, 25), 50));
begin
  perform public.assert_squad_access(p_room_id);

  return (
    select coalesce(jsonb_agg(item order by occurred_at desc), '[]'::jsonb)
    from (
      select occurred_at, item from (
        -- 1. Recent workouts (always visible inside a squad)
        select
          coalesce(wo.start_time, wo.created_at) as occurred_at,
          jsonb_build_object(
            'id', 'wo:' || wo.id::text,
            'user_id', p.id,
            'nickname', p.nickname,
            'kind', 'workout',
            'label', coalesce(nullif(wo.name, ''), initcap(replace(wo.type, '_', ' '))),
            'occurred_at', coalesce(wo.start_time, wo.created_at)
          ) as item
        from public.room_members m
        join public.profiles p on p.id = m.user_id
        join public.workouts wo on wo.user_id = p.id and wo.deleted_at is null
        where m.room_id = p_room_id
          and m.status in ('active', 'paused', 'locked')
          and coalesce(wo.start_time, wo.created_at) >= now() - interval '14 days'
          and not exists (
            select 1 from public.blocks b
            where (b.blocker_id = auth.uid() and b.blocked_id = p.id)
               or (b.blocked_id = auth.uid() and b.blocker_id = p.id)
          )

        union all

        -- 2. Water goal hit today
        select
          wl.last_logged_at as occurred_at,
          jsonb_build_object(
            'id', 'water:' || p.id::text || ':' || ((now() at time zone p.timezone)::date)::text,
            'user_id', p.id,
            'nickname', p.nickname,
            'kind', 'water_goal',
            'label', 'water goal',
            'occurred_at', wl.last_logged_at
          ) as item
        from public.room_members m
        join public.profiles p on p.id = m.user_id
        left join public.tracking_preferences tp on tp.user_id = p.id
        join lateral (
          select water_ml_goal
          from public.goal_profiles
          where user_id = p.id and effective_from <= now()
          order by effective_from desc, created_at desc, id desc limit 1
        ) g on true
        join lateral (
          select sum(amount_ml) as total_ml, max(logged_at) as last_logged_at
          from public.water_logs
          where user_id = p.id and deleted_at is null
            and local_date::text = (now() at time zone p.timezone)::date::text
        ) wl on true
        where m.room_id = p_room_id
          and m.status in ('active', 'paused', 'locked')
          and coalesce((tp.enabled->>'water')::boolean, false) = true
          and coalesce(g.water_ml_goal, 0) > 0
          and coalesce(wl.total_ml, 0) >= g.water_ml_goal
          and (p.id = auth.uid() or coalesce((m.privacy_settings->>'share_water')::boolean, true))
          and not exists (
            select 1 from public.blocks b
            where (b.blocker_id = auth.uid() and b.blocked_id = p.id)
               or (b.blocked_id = auth.uid() and b.blocker_id = p.id)
          )

        union all

        -- 3. Member joins
        select
          m.joined_at as occurred_at,
          jsonb_build_object(
            'id', 'join:' || m.id::text,
            'user_id', p.id,
            'nickname', p.nickname,
            'kind', 'member_joined',
            'label', 'joined',
            'occurred_at', m.joined_at
          ) as item
        from public.room_members m
        join public.profiles p on p.id = m.user_id
        where m.room_id = p_room_id
          and m.status in ('active', 'paused', 'locked')
          and not exists (
            select 1 from public.blocks b
            where (b.blocker_id = auth.uid() and b.blocked_id = p.id)
               or (b.blocked_id = auth.uid() and b.blocker_id = p.id)
          )
      ) events
      order by occurred_at desc
      limit v_lim
    ) ranked
  );
end;
$$;

create or replace function public.get_squad_compare(
  p_room_id uuid,
  p_left_id uuid,
  p_right_id uuid,
  p_range text default '7d'
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_is_pro boolean;
  v_days integer;
  v_left_profile public.profiles;
  v_right_profile public.profiles;
  v_left_member public.room_members;
  v_right_member public.room_members;
  v_left_tp jsonb;
  v_right_tp jsonb;
  v_left_g public.goal_profiles;
  v_right_g public.goal_profiles;
  v_left_today date;
  v_right_today date;
  v_left_start date;
  v_right_start date;
  v_left_end date;
  v_right_end date;
  v_left_join_date date;
  v_right_join_date date;
  v_left_overall integer := 0;
  v_right_overall integer := 0;
  v_in_sync integer := 0;
  v_days_together integer := 0;
  v_shared_workouts integer := 0;
  v_days_strip jsonb := '[]'::jsonb;
  v_head_to_head jsonb := '[]'::jsonb;
  v_macros jsonb := '[]'::jsonb;
  v_today_rows jsonb := '[]'::jsonb;
  v_workouts_detail jsonb := null;
  v_meals_detail jsonb := null;
  v_left_tracker_count integer := 0;
  v_right_tracker_count integer := 0;
  v_left_wo_count integer := 0;
  v_right_wo_count integer := 0;
  v_left_steps_pct integer := 0;
  v_right_steps_pct integer := 0;
  v_left_water_pct integer := 0;
  v_right_water_pct integer := 0;
  v_left_protein_pct integer := 0;
  v_right_protein_pct integer := 0;
  v_left_carbs_pct integer := 0;
  v_right_carbs_pct integer := 0;
  v_left_fat_pct integer := 0;
  v_right_fat_pct integer := 0;
  v_left_wo_shared boolean := true;
  v_right_wo_shared boolean := true;
  v_left_meals_shared boolean := true;
  v_right_meals_shared boolean := true;
  v_left_wo_today record;
  v_right_wo_today record;
  v_left_rest_today boolean := false;
  v_right_rest_today boolean := false;
  v_left_meals_today integer := 0;
  v_right_meals_today integer := 0;
  v_left_cal_today numeric := 0;
  v_right_cal_today numeric := 0;
  v_left_pro_today numeric := 0;
  v_right_pro_today numeric := 0;
  v_left_carb_today numeric := 0;
  v_right_carb_today numeric := 0;
  v_left_fat_today numeric := 0;
  v_right_fat_today numeric := 0;
  v_left_steps_today numeric := 0;
  v_right_steps_today numeric := 0;
  v_left_water_today numeric := 0;
  v_right_water_today numeric := 0;
  v_default_tp jsonb := '{"calories":true,"protein":true,"carbs":true,"fat":true,"steps":true,"water":false}'::jsonb;
begin
  perform public.assert_squad_access(p_room_id);

  if p_range not in ('today', '7d', '30d') then
    raise exception 'INVALID_RANGE';
  end if;

  if not public.is_room_member(p_room_id, p_left_id) or not public.is_room_member(p_room_id, p_right_id) then
    raise exception 'NOT_ROOM_MEMBER';
  end if;

  if exists (
    select 1 from public.blocks
    where (blocker_id = auth.uid() and blocked_id in (p_left_id, p_right_id))
       or (blocked_id = auth.uid() and blocker_id in (p_left_id, p_right_id))
  ) then
    raise exception 'USER_BLOCKED';
  end if;

  v_is_pro := (public.active_room_tier(auth.uid()) = 'pro');
  v_days := case when p_range = 'today' then 1 when p_range = '30d' then 30 else 7 end;

  select * into v_left_profile from public.profiles where id = p_left_id;
  select * into v_right_profile from public.profiles where id = p_right_id;
  select * into v_left_member from public.room_members where room_id = p_room_id and user_id = p_left_id;
  select * into v_right_member from public.room_members where room_id = p_room_id and user_id = p_right_id;

  select coalesce(tp.enabled, v_default_tp) into v_left_tp from public.tracking_preferences tp where tp.user_id = p_left_id;
  v_left_tp := coalesce(v_left_tp, v_default_tp);

  select coalesce(tp.enabled, v_default_tp) into v_right_tp from public.tracking_preferences tp where tp.user_id = p_right_id;
  v_right_tp := coalesce(v_right_tp, v_default_tp);

  select * into v_left_g from public.goal_profiles where user_id = p_left_id and effective_from <= now() order by effective_from desc, created_at desc, id desc limit 1;
  select * into v_right_g from public.goal_profiles where user_id = p_right_id and effective_from <= now() order by effective_from desc, created_at desc, id desc limit 1;

  v_left_today := (now() at time zone coalesce(v_left_profile.timezone, 'UTC'))::date;
  v_right_today := (now() at time zone coalesce(v_right_profile.timezone, 'UTC'))::date;
  v_left_join_date := (v_left_member.joined_at at time zone coalesce(v_left_profile.timezone, 'UTC'))::date;
  v_right_join_date := (v_right_member.joined_at at time zone coalesce(v_right_profile.timezone, 'UTC'))::date;

  if p_range = 'today' then
    v_left_start := v_left_today;
    v_left_end := v_left_today;
    v_right_start := v_right_today;
    v_right_end := v_right_today;
  else
    v_left_end := v_left_today - 1;
    v_left_start := greatest(v_left_today - v_days, least(v_left_join_date, v_left_end));
    v_right_end := v_right_today - 1;
    v_right_start := greatest(v_right_today - v_days, least(v_right_join_date, v_right_end));
  end if;

  v_left_tracker_count :=
    (case when coalesce((v_left_tp->>'calories')::boolean, true) then 1 else 0 end) +
    (case when coalesce((v_left_tp->>'protein')::boolean, true) then 1 else 0 end) +
    (case when coalesce((v_left_tp->>'carbs')::boolean, true) then 1 else 0 end) +
    (case when coalesce((v_left_tp->>'fat')::boolean, true) then 1 else 0 end) +
    (case when coalesce((v_left_tp->>'steps')::boolean, true) then 1 else 0 end) +
    (case when coalesce((v_left_tp->>'water')::boolean, false) then 1 else 0 end);

  v_right_tracker_count :=
    (case when coalesce((v_right_tp->>'calories')::boolean, true) then 1 else 0 end) +
    (case when coalesce((v_right_tp->>'protein')::boolean, true) then 1 else 0 end) +
    (case when coalesce((v_right_tp->>'carbs')::boolean, true) then 1 else 0 end) +
    (case when coalesce((v_right_tp->>'fat')::boolean, true) then 1 else 0 end) +
    (case when coalesce((v_right_tp->>'steps')::boolean, true) then 1 else 0 end) +
    (case when coalesce((v_right_tp->>'water')::boolean, false) then 1 else 0 end);

  with idx as (
    select generate_series(0, least(v_days - 1, 29)) as off
  ),
  left_daily as (
    select
      idx.off,
      (v_left_end - idx.off) as d,
      coalesce(fe.calories, 0) as calories,
      coalesce(fe.protein, 0) as protein,
      coalesce(fe.carbs, 0) as carbs,
      coalesce(fe.fat, 0) as fat,
      coalesce(ad.steps, 0) as steps,
      coalesce(wl.water, 0) as water,
      coalesce(wo.cnt, 0) as wo_cnt,
      coalesce(pd.is_rest, false) as is_rest,
      ((v_left_end - idx.off) >= v_left_join_date or p_range = 'today') as in_membership
    from idx
    left join lateral (
      select sum(calories) calories, sum(protein) protein, sum(carbs) carbs, sum(fat) fat
      from public.food_entries
      where user_id = p_left_id and deleted_at is null and local_date = (v_left_end - idx.off)
    ) fe on true
    left join public.activity_days ad
      on ad.user_id = p_left_id and ad.deleted_at is null and ad.local_date = (v_left_end - idx.off)::text
    left join lateral (
      select sum(amount_ml) water from public.water_logs
      where user_id = p_left_id and deleted_at is null and local_date = (v_left_end - idx.off)::text
    ) wl on true
    left join lateral (
      select count(*)::integer cnt from public.workouts
      where user_id = p_left_id and deleted_at is null and local_date = (v_left_end - idx.off)::text
    ) wo on true
    left join lateral (
      select d.is_rest from public.user_workout_plans uwp
      join public.plan_days d on d.plan_id = uwp.id and d.user_id = p_left_id
      where uwp.user_id = p_left_id and uwp.status = 'active'
        and d.weekday = extract(isodow from (v_left_end - idx.off))::integer
      order by uwp.updated_at desc limit 1
    ) pd on true
  ),
  right_daily as (
    select
      idx.off,
      (v_right_end - idx.off) as d,
      coalesce(fe.calories, 0) as calories,
      coalesce(fe.protein, 0) as protein,
      coalesce(fe.carbs, 0) as carbs,
      coalesce(fe.fat, 0) as fat,
      coalesce(ad.steps, 0) as steps,
      coalesce(wl.water, 0) as water,
      coalesce(wo.cnt, 0) as wo_cnt,
      coalesce(pd.is_rest, false) as is_rest,
      ((v_right_end - idx.off) >= v_right_join_date or p_range = 'today') as in_membership
    from idx
    left join lateral (
      select sum(calories) calories, sum(protein) protein, sum(carbs) carbs, sum(fat) fat
      from public.food_entries
      where user_id = p_right_id and deleted_at is null and local_date = (v_right_end - idx.off)
    ) fe on true
    left join public.activity_days ad
      on ad.user_id = p_right_id and ad.deleted_at is null and ad.local_date = (v_right_end - idx.off)::text
    left join lateral (
      select sum(amount_ml) water from public.water_logs
      where user_id = p_right_id and deleted_at is null and local_date = (v_right_end - idx.off)::text
    ) wl on true
    left join lateral (
      select count(*)::integer cnt from public.workouts
      where user_id = p_right_id and deleted_at is null and local_date = (v_right_end - idx.off)::text
    ) wo on true
    left join lateral (
      select d.is_rest from public.user_workout_plans uwp
      join public.plan_days d on d.plan_id = uwp.id and d.user_id = p_right_id
      where uwp.user_id = p_right_id and uwp.status = 'active'
        and d.weekday = extract(isodow from (v_right_end - idx.off))::integer
      order by uwp.updated_at desc limit 1
    ) pd on true
  ),
  scored as (
    select
      ld.off,
      ld.d as left_date,
      rd.d as right_date,
      ld.in_membership as left_ok,
      rd.in_membership as right_ok,
      ld.wo_cnt as left_wo,
      rd.wo_cnt as right_wo,
      (
        select round(avg(val))::integer from (
          select case
            when ld.calories <= 0 then 0
            when abs(ld.calories - v_left_g.daily_calorie_target) / nullif(v_left_g.daily_calorie_target, 0) <= 0.10 then 100
            else greatest(0, least(100, (1 - (abs(ld.calories - v_left_g.daily_calorie_target) / nullif(v_left_g.daily_calorie_target, 0) - 0.10) / 0.90) * 100))
          end as val where coalesce((v_left_tp->>'calories')::boolean, true) and coalesce(v_left_g.daily_calorie_target, 0) > 0
          union all
          select least(100, (ld.protein / nullif(v_left_g.protein_grams, 0)) * 100)
          where coalesce((v_left_tp->>'protein')::boolean, true) and coalesce(v_left_g.protein_grams, 0) > 0
          union all
          select case
            when ld.carbs <= 0 then 0
            when abs(ld.carbs - v_left_g.carb_grams) / nullif(v_left_g.carb_grams, 0) <= 0.10 then 100
            else greatest(0, least(100, (1 - (abs(ld.carbs - v_left_g.carb_grams) / nullif(v_left_g.carb_grams, 0) - 0.10) / 0.90) * 100))
          end where coalesce((v_left_tp->>'carbs')::boolean, true) and coalesce(v_left_g.carb_grams, 0) > 0
          union all
          select case
            when ld.fat <= 0 then 0
            when abs(ld.fat - v_left_g.fat_grams) / nullif(v_left_g.fat_grams, 0) <= 0.10 then 100
            else greatest(0, least(100, (1 - (abs(ld.fat - v_left_g.fat_grams) / nullif(v_left_g.fat_grams, 0) - 0.10) / 0.90) * 100))
          end where coalesce((v_left_tp->>'fat')::boolean, true) and coalesce(v_left_g.fat_grams, 0) > 0
          union all
          select least(100, (ld.steps::numeric / nullif(v_left_g.step_goal, 0)) * 100)
          where coalesce((v_left_tp->>'steps')::boolean, true) and coalesce(v_left_g.step_goal, 0) > 0
          union all
          select least(100, (ld.water::numeric / nullif(v_left_g.water_ml_goal, 0)) * 100)
          where coalesce((v_left_tp->>'water')::boolean, false) and coalesce(v_left_g.water_ml_goal, 0) > 0
        ) parts
      ) as left_score,
      (
        select round(avg(val))::integer from (
          select case
            when rd.calories <= 0 then 0
            when abs(rd.calories - v_right_g.daily_calorie_target) / nullif(v_right_g.daily_calorie_target, 0) <= 0.10 then 100
            else greatest(0, least(100, (1 - (abs(rd.calories - v_right_g.daily_calorie_target) / nullif(v_right_g.daily_calorie_target, 0) - 0.10) / 0.90) * 100))
          end as val where coalesce((v_right_tp->>'calories')::boolean, true) and coalesce(v_right_g.daily_calorie_target, 0) > 0
          union all
          select least(100, (rd.protein / nullif(v_right_g.protein_grams, 0)) * 100)
          where coalesce((v_right_tp->>'protein')::boolean, true) and coalesce(v_right_g.protein_grams, 0) > 0
          union all
          select case
            when rd.carbs <= 0 then 0
            when abs(rd.carbs - v_right_g.carb_grams) / nullif(v_right_g.carb_grams, 0) <= 0.10 then 100
            else greatest(0, least(100, (1 - (abs(rd.carbs - v_right_g.carb_grams) / nullif(v_right_g.carb_grams, 0) - 0.10) / 0.90) * 100))
          end where coalesce((v_right_tp->>'carbs')::boolean, true) and coalesce(v_right_g.carb_grams, 0) > 0
          union all
          select case
            when rd.fat <= 0 then 0
            when abs(rd.fat - v_right_g.fat_grams) / nullif(v_right_g.fat_grams, 0) <= 0.10 then 100
            else greatest(0, least(100, (1 - (abs(rd.fat - v_right_g.fat_grams) / nullif(v_right_g.fat_grams, 0) - 0.10) / 0.90) * 100))
          end where coalesce((v_right_tp->>'fat')::boolean, true) and coalesce(v_right_g.fat_grams, 0) > 0
          union all
          select least(100, (rd.steps::numeric / nullif(v_right_g.step_goal, 0)) * 100)
          where coalesce((v_right_tp->>'steps')::boolean, true) and coalesce(v_right_g.step_goal, 0) > 0
          union all
          select least(100, (rd.water::numeric / nullif(v_right_g.water_ml_goal, 0)) * 100)
          where coalesce((v_right_tp->>'water')::boolean, false) and coalesce(v_right_g.water_ml_goal, 0) > 0
        ) parts
      ) as right_score
    from left_daily ld
    join right_daily rd on rd.off = ld.off
  )
  select
    coalesce(round(avg(left_score) filter (where left_ok)), 0)::integer,
    coalesce(round(avg(right_score) filter (where right_ok)), 0)::integer,
    coalesce(round(greatest(0, 100 - avg(abs(left_score - right_score)) filter (where left_ok and right_ok and left_score is not null and right_score is not null))), 0)::integer,
    count(*) filter (where left_ok and right_ok and left_score >= 80 and right_score >= 80)::integer,
    count(*) filter (where left_wo > 0 and right_wo > 0)::integer,
    coalesce((
      select jsonb_agg(jsonb_build_object(
        'date', s.left_date::text,
        'label', left(to_char(s.left_date, 'Dy'), 1),
        'status', case
          when s.left_score >= 80 and s.right_score >= 80 then 'both'
          when s.left_score >= 80 or s.right_score >= 80 then 'one'
          else 'neither'
        end,
        'left_pct', s.left_score,
        'right_pct', s.right_score
      ) order by s.off desc)
      from (select * from scored where off < 7) s
    ), '[]'::jsonb)
  into v_left_overall, v_right_overall, v_in_sync, v_days_together, v_shared_workouts, v_days_strip
  from scored;

  select count(*)::integer into v_left_wo_count
  from public.workouts where user_id = p_left_id and deleted_at is null
    and local_date::date between v_left_start and v_left_end;
  select count(*)::integer into v_right_wo_count
  from public.workouts where user_id = p_right_id and deleted_at is null
    and local_date::date between v_right_start and v_right_end;

  select coalesce(round(avg(least(100, (coalesce(ad.steps, 0)::numeric / nullif(v_left_g.step_goal, 0)) * 100))), 0)::integer
  into v_left_steps_pct
  from generate_series(v_left_start, v_left_end, interval '1 day') g(d)
  left join public.activity_days ad on ad.user_id = p_left_id and ad.deleted_at is null and ad.local_date = g.d::date::text
  where coalesce(v_left_g.step_goal, 0) > 0;

  select coalesce(round(avg(least(100, (coalesce(ad.steps, 0)::numeric / nullif(v_right_g.step_goal, 0)) * 100))), 0)::integer
  into v_right_steps_pct
  from generate_series(v_right_start, v_right_end, interval '1 day') g(d)
  left join public.activity_days ad on ad.user_id = p_right_id and ad.deleted_at is null and ad.local_date = g.d::date::text
  where coalesce(v_right_g.step_goal, 0) > 0;

  select coalesce(round(avg(least(100, (coalesce(wl.tot, 0)::numeric / nullif(v_left_g.water_ml_goal, 0)) * 100))), 0)::integer
  into v_left_water_pct
  from generate_series(v_left_start, v_left_end, interval '1 day') g(d)
  left join lateral (
    select sum(amount_ml) tot from public.water_logs where user_id = p_left_id and deleted_at is null and local_date = g.d::date::text
  ) wl on true
  where coalesce(v_left_g.water_ml_goal, 0) > 0;

  select coalesce(round(avg(least(100, (coalesce(wl.tot, 0)::numeric / nullif(v_right_g.water_ml_goal, 0)) * 100))), 0)::integer
  into v_right_water_pct
  from generate_series(v_right_start, v_right_end, interval '1 day') g(d)
  left join lateral (
    select sum(amount_ml) tot from public.water_logs where user_id = p_right_id and deleted_at is null and local_date = g.d::date::text
  ) wl on true
  where coalesce(v_right_g.water_ml_goal, 0) > 0;

  v_head_to_head := v_head_to_head || jsonb_build_object(
    'key', 'workouts',
    'left_value', v_left_wo_count,
    'right_value', v_right_wo_count,
    'unit', 'count'
  );

  if coalesce((v_left_tp->>'steps')::boolean, true) and coalesce((v_right_tp->>'steps')::boolean, true)
     and (p_left_id = auth.uid() or coalesce((v_left_member.privacy_settings->>'share_steps')::boolean, true))
     and (p_right_id = auth.uid() or coalesce((v_right_member.privacy_settings->>'share_steps')::boolean, true)) then
    v_head_to_head := v_head_to_head || jsonb_build_object(
      'key', 'steps',
      'left_value', v_left_steps_pct,
      'right_value', v_right_steps_pct,
      'unit', 'pct'
    );
  end if;
  if coalesce((v_left_tp->>'water')::boolean, false) and coalesce((v_right_tp->>'water')::boolean, false)
     and (p_left_id = auth.uid() or coalesce((v_left_member.privacy_settings->>'share_water')::boolean, true))
     and (p_right_id = auth.uid() or coalesce((v_right_member.privacy_settings->>'share_water')::boolean, true)) then
    v_head_to_head := v_head_to_head || jsonb_build_object(
      'key', 'water',
      'left_value', v_left_water_pct,
      'right_value', v_right_water_pct,
      'unit', 'pct'
    );
  end if;

  select
    coalesce(round(avg((coalesce(fe.protein, 0) / nullif(v_left_g.protein_grams, 0)) * 100)), 0)::integer,
    coalesce(round(avg((coalesce(fe.carbs, 0) / nullif(v_left_g.carb_grams, 0)) * 100)), 0)::integer,
    coalesce(round(avg((coalesce(fe.fat, 0) / nullif(v_left_g.fat_grams, 0)) * 100)), 0)::integer
  into v_left_protein_pct, v_left_carbs_pct, v_left_fat_pct
  from generate_series(v_left_start, v_left_end, interval '1 day') g(d)
  left join lateral (
    select sum(protein) protein, sum(carbs) carbs, sum(fat) fat
    from public.food_entries where user_id = p_left_id and deleted_at is null and local_date = g.d::date
  ) fe on true;

  select
    coalesce(round(avg((coalesce(fe.protein, 0) / nullif(v_right_g.protein_grams, 0)) * 100)), 0)::integer,
    coalesce(round(avg((coalesce(fe.carbs, 0) / nullif(v_right_g.carb_grams, 0)) * 100)), 0)::integer,
    coalesce(round(avg((coalesce(fe.fat, 0) / nullif(v_right_g.fat_grams, 0)) * 100)), 0)::integer
  into v_right_protein_pct, v_right_carbs_pct, v_right_fat_pct
  from generate_series(v_right_start, v_right_end, interval '1 day') g(d)
  left join lateral (
    select sum(protein) protein, sum(carbs) carbs, sum(fat) fat
    from public.food_entries where user_id = p_right_id and deleted_at is null and local_date = g.d::date
  ) fe on true;

  if coalesce((v_left_tp->>'protein')::boolean, true) and coalesce((v_right_tp->>'protein')::boolean, true) then
    v_macros := v_macros || jsonb_build_object('key', 'protein', 'left_pct', v_left_protein_pct, 'right_pct', v_right_protein_pct);
  end if;
  if coalesce((v_left_tp->>'carbs')::boolean, true) and coalesce((v_right_tp->>'carbs')::boolean, true) then
    v_macros := v_macros || jsonb_build_object('key', 'carbs', 'left_pct', v_left_carbs_pct, 'right_pct', v_right_carbs_pct);
  end if;
  if coalesce((v_left_tp->>'fat')::boolean, true) and coalesce((v_right_tp->>'fat')::boolean, true) then
    v_macros := v_macros || jsonb_build_object('key', 'fat', 'left_pct', v_left_fat_pct, 'right_pct', v_right_fat_pct);
  end if;

  select count(distinct meal_section)::integer, coalesce(sum(calories), 0), coalesce(sum(protein), 0), coalesce(sum(carbs), 0), coalesce(sum(fat), 0)
  into v_left_meals_today, v_left_cal_today, v_left_pro_today, v_left_carb_today, v_left_fat_today
  from public.food_entries where user_id = p_left_id and deleted_at is null and local_date = v_left_today;

  select count(distinct meal_section)::integer, coalesce(sum(calories), 0), coalesce(sum(protein), 0), coalesce(sum(carbs), 0), coalesce(sum(fat), 0)
  into v_right_meals_today, v_right_cal_today, v_right_pro_today, v_right_carb_today, v_right_fat_today
  from public.food_entries where user_id = p_right_id and deleted_at is null and local_date = v_right_today;

  select coalesce(steps, 0) into v_left_steps_today from public.activity_days where user_id = p_left_id and deleted_at is null and local_date = v_left_today::text;
  select coalesce(steps, 0) into v_right_steps_today from public.activity_days where user_id = p_right_id and deleted_at is null and local_date = v_right_today::text;
  select coalesce(sum(amount_ml), 0) into v_left_water_today from public.water_logs where user_id = p_left_id and deleted_at is null and local_date = v_left_today::text;
  select coalesce(sum(amount_ml), 0) into v_right_water_today from public.water_logs where user_id = p_right_id and deleted_at is null and local_date = v_right_today::text;

  select id, coalesce(nullif(name, ''), initcap(replace(type, '_', ' '))) as name, duration_minutes into v_left_wo_today
  from public.workouts where user_id = p_left_id and deleted_at is null and local_date = v_left_today::text
  order by coalesce(start_time, created_at) desc limit 1;

  select id, coalesce(nullif(name, ''), initcap(replace(type, '_', ' '))) as name, duration_minutes into v_right_wo_today
  from public.workouts where user_id = p_right_id and deleted_at is null and local_date = v_right_today::text
  order by coalesce(start_time, created_at) desc limit 1;

  select coalesce(d.is_rest, false) into v_left_rest_today
  from public.user_workout_plans uwp join public.plan_days d on d.plan_id = uwp.id and d.user_id = p_left_id
  where uwp.user_id = p_left_id and uwp.status = 'active' and d.weekday = extract(isodow from v_left_today)::integer
  order by uwp.updated_at desc limit 1;

  select coalesce(d.is_rest, false) into v_right_rest_today
  from public.user_workout_plans uwp join public.plan_days d on d.plan_id = uwp.id and d.user_id = p_right_id
  where uwp.user_id = p_right_id and uwp.status = 'active' and d.weekday = extract(isodow from v_right_today)::integer
  order by uwp.updated_at desc limit 1;

  v_today_rows := v_today_rows || jsonb_build_object(
    'key', 'workout',
    'left_tracks', true,
    'right_tracks', true,
    'left_pct', null,
    'right_pct', null,
    'left_label', case when v_left_wo_today.id is not null then v_left_wo_today.name || case when coalesce(v_left_wo_today.duration_minutes, 0) > 0 then ' · ' || v_left_wo_today.duration_minutes || ' min' else '' end else null end,
    'right_label', case when v_right_wo_today.id is not null then v_right_wo_today.name || case when coalesce(v_right_wo_today.duration_minutes, 0) > 0 then ' · ' || v_right_wo_today.duration_minutes || ' min' else '' end else null end,
    'left_is_rest', coalesce(v_left_rest_today, false),
    'right_is_rest', coalesce(v_right_rest_today, false),
    'left_done', v_left_wo_today.id is not null,
    'right_done', v_right_wo_today.id is not null
  );

  if coalesce((v_left_tp->>'calories')::boolean, true) or coalesce((v_right_tp->>'calories')::boolean, true) then
    v_today_rows := v_today_rows || jsonb_build_object(
      'key', 'meals',
      'left_tracks', coalesce((v_left_tp->>'calories')::boolean, true),
      'right_tracks', coalesce((v_right_tp->>'calories')::boolean, true),
      'left_pct', case when coalesce(v_left_g.daily_calorie_target, 0) > 0 then least(100, round((coalesce(v_left_cal_today, 0) / v_left_g.daily_calorie_target) * 100))::integer else 0 end,
      'right_pct', case when coalesce(v_right_g.daily_calorie_target, 0) > 0 then least(100, round((coalesce(v_right_cal_today, 0) / v_right_g.daily_calorie_target) * 100))::integer else 0 end,
      'left_label', case when coalesce(v_left_meals_today, 0) > 0 then v_left_meals_today::text else null end,
      'right_label', case when coalesce(v_right_meals_today, 0) > 0 then v_right_meals_today::text else null end,
      'left_done', coalesce(v_left_meals_today, 0) > 0,
      'right_done', coalesce(v_right_meals_today, 0) > 0
    );
  end if;

  if coalesce((v_left_tp->>'water')::boolean, false) or coalesce((v_right_tp->>'water')::boolean, false) then
    v_today_rows := v_today_rows || jsonb_build_object(
      'key', 'water',
      'left_tracks', coalesce((v_left_tp->>'water')::boolean, false),
      'right_tracks', coalesce((v_right_tp->>'water')::boolean, false),
      'left_pct', case when coalesce(v_left_g.water_ml_goal, 0) > 0 then least(100, round((coalesce(v_left_water_today, 0) / v_left_g.water_ml_goal) * 100))::integer else 0 end,
      'right_pct', case when coalesce(v_right_g.water_ml_goal, 0) > 0 then least(100, round((coalesce(v_right_water_today, 0) / v_right_g.water_ml_goal) * 100))::integer else 0 end
    );
  end if;

  if coalesce((v_left_tp->>'steps')::boolean, true) or coalesce((v_right_tp->>'steps')::boolean, true) then
    v_today_rows := v_today_rows || jsonb_build_object(
      'key', 'steps',
      'left_tracks', coalesce((v_left_tp->>'steps')::boolean, true),
      'right_tracks', coalesce((v_right_tp->>'steps')::boolean, true),
      'left_pct', case when coalesce(v_left_g.step_goal, 0) > 0 then least(100, round((coalesce(v_left_steps_today, 0) / v_left_g.step_goal) * 100))::integer else 0 end,
      'right_pct', case when coalesce(v_right_g.step_goal, 0) > 0 then least(100, round((coalesce(v_right_steps_today, 0) / v_right_g.step_goal) * 100))::integer else 0 end
    );
  end if;

  if v_is_pro then
    v_workouts_detail := jsonb_build_object(
      'left', (
        select jsonb_build_object(
          'shared', true,
          'count', v_left_wo_count,
          'splits', coalesce((
            select jsonb_agg(jsonb_build_object('label', s.lbl, 'count', s.cnt) order by s.cnt desc, s.lbl)
            from (
              select coalesce(nullif(w.name, ''), initcap(replace(w.type, '_', ' '))) as lbl, count(*)::integer as cnt
              from public.workouts w
              where w.user_id = p_left_id and w.deleted_at is null and w.local_date::date between v_left_start and v_left_end
              group by 1 limit 4
            ) s
          ), '[]'::jsonb),
          'duration_minutes', coalesce((select sum(w.duration_minutes)::integer from public.workouts w where w.user_id = p_left_id and w.deleted_at is null and w.local_date::date between v_left_start and v_left_end), 0),
          'volume_kg', coalesce((
            select round(sum(coalesce(ws.reps, 0) * coalesce(ws.weight_kg, 0)))::numeric
            from public.workouts w
            join public.workout_sets ws on ws.workout_id = w.id and ws.user_id = p_left_id
            where w.user_id = p_left_id and w.deleted_at is null
              and ws.deleted_at is null and ws.completed and not ws.is_warmup
              and w.local_date::date between v_left_start and v_left_end
          ), 0)
        )
      ),
      'right', (
        select jsonb_build_object(
          'shared', true,
          'count', v_right_wo_count,
          'splits', coalesce((
            select jsonb_agg(jsonb_build_object('label', s.lbl, 'count', s.cnt) order by s.cnt desc, s.lbl)
            from (
              select coalesce(nullif(w.name, ''), initcap(replace(w.type, '_', ' '))) as lbl, count(*)::integer as cnt
              from public.workouts w
              where w.user_id = p_right_id and w.deleted_at is null and w.local_date::date between v_right_start and v_right_end
              group by 1 limit 4
            ) s
          ), '[]'::jsonb),
          'duration_minutes', coalesce((select sum(w.duration_minutes)::integer from public.workouts w where w.user_id = p_right_id and w.deleted_at is null and w.local_date::date between v_right_start and v_right_end), 0),
          'volume_kg', coalesce((
            select round(sum(coalesce(ws.reps, 0) * coalesce(ws.weight_kg, 0)))::numeric
            from public.workouts w
            join public.workout_sets ws on ws.workout_id = w.id and ws.user_id = p_right_id
            where w.user_id = p_right_id and w.deleted_at is null
              and ws.deleted_at is null and ws.completed and not ws.is_warmup
              and w.local_date::date between v_right_start and v_right_end
          ), 0)
        )
      )
    );

    v_meals_detail := jsonb_build_object(
      'left', jsonb_build_object(
        'shared', true,
        'top_items', coalesce((
          select jsonb_agg(jsonb_build_object('name', m.food_name, 'count', m.cnt) order by m.cnt desc, m.food_name)
          from (
            select food_name, count(*)::integer as cnt
            from public.food_entries
            where user_id = p_left_id and deleted_at is null and local_date between v_left_start and v_left_end
            group by food_name order by cnt desc, food_name limit 3
          ) m
        ), '[]'::jsonb),
        'meals_per_day', coalesce((
          select round(avg(day_cnt), 1)
          from (
            select local_date, count(distinct meal_section)::numeric as day_cnt
            from public.food_entries
            where user_id = p_left_id and deleted_at is null and local_date between v_left_start and v_left_end
            group by local_date
          ) d
        ), 0)
      ),
      'right', jsonb_build_object(
        'shared', true,
        'top_items', coalesce((
          select jsonb_agg(jsonb_build_object('name', m.food_name, 'count', m.cnt) order by m.cnt desc, m.food_name)
          from (
            select food_name, count(*)::integer as cnt
            from public.food_entries
            where user_id = p_right_id and deleted_at is null and local_date between v_right_start and v_right_end
            group by food_name order by cnt desc, food_name limit 3
          ) m
        ), '[]'::jsonb),
        'meals_per_day', coalesce((
          select round(avg(day_cnt), 1)
          from (
            select local_date, count(distinct meal_section)::numeric as day_cnt
            from public.food_entries
            where user_id = p_right_id and deleted_at is null and local_date between v_right_start and v_right_end
            group by local_date
          ) d
        ), 0)
      )
    );
  end if;

  return jsonb_build_object(
    'room_id', p_room_id,
    'range', p_range,
    'is_pro', v_is_pro,
    'locked', not v_is_pro,
    'left', jsonb_build_object(
      'user_id', v_left_profile.id,
      'name', coalesce(v_left_profile.nickname, v_left_profile.username),
      'overall_pct', v_left_overall,
      'tracker_count', v_left_tracker_count,
      'workouts_shared', v_left_wo_shared,
      'meals_shared', v_left_meals_shared
    ),
    'right', jsonb_build_object(
      'user_id', v_right_profile.id,
      'name', coalesce(v_right_profile.nickname, v_right_profile.username),
      'overall_pct', v_right_overall,
      'tracker_count', v_right_tracker_count,
      'workouts_shared', v_right_wo_shared,
      'meals_shared', v_right_meals_shared
    ),
    'in_sync_pct', v_in_sync,
    'days_together', v_days_together,
    'shared_workouts', v_shared_workouts,
    'days_strip', v_days_strip,
    'head_to_head', v_head_to_head,
    'macros', v_macros,
    'today_rows', v_today_rows,
    'workouts_detail', v_workouts_detail,
    'meals_detail', v_meals_detail
  );
end;
$$;

-- 2) Structured workout_programs.json schema support + version column
alter table public.workout_programs
  add column if not exists version integer not null default 1 check (version >= 1),
  add column if not exists program_payload jsonb not null default '{}'::jsonb;

update public.workout_programs
set is_active = false, updated_at = now()
where id in ('abs-8w', 'posture-8w', 'strength-foundations-8w', 'hypertrophy-upper-6w');

insert into public.workout_programs (
  id, slug, title, subtitle, category, weeks_count, days_per_week, total_workouts,
  price_inr, price_usd, pro_discount_pct, store_product_id, is_active, sort_order,
  version, accent_grid, days_payload, program_payload
) values
(
  $prog_0$abs-8-week$prog_0$,
  $prog_0$abs-8-week$prog_0$,
  $prog_0$6-Pack Abs in 8 Weeks$prog_0$,
  $prog_0$Core · 4 days a week$prog_0$,
  $prog_0$Core$prog_0$,
  8,
  4,
  32,
  19900,
  400,
  30,
  $prog_0$program_abs_8_week$prog_0$,
  true,
  1,
  1,
  $grid_0$[1,1,0,1,1,1]$grid_0$::jsonb,
  $days_0$[{"weekday":1,"is_rest":false,"name":"Day A - Stability","about_minutes":25,"exercises":[{"id":"prog-dead-bug-0","name":"Dead bug","primary_muscle":"core","equipment":"bodyweight","target_sets":3,"target_reps":10,"target_weight_kg":null,"rest_seconds":30,"is_compound":false},{"id":"prog-forearm-plank-1","name":"Forearm plank","primary_muscle":"core","equipment":"bodyweight","target_sets":3,"target_reps":30,"target_weight_kg":null,"rest_seconds":30,"is_compound":false},{"id":"prog-bird-dog-2","name":"Bird dog","primary_muscle":"core","equipment":"bodyweight","target_sets":3,"target_reps":10,"target_weight_kg":null,"rest_seconds":30,"is_compound":false},{"id":"prog-glute-bridge-3","name":"Glute bridge","primary_muscle":"legs","equipment":"bodyweight","target_sets":3,"target_reps":15,"target_weight_kg":null,"rest_seconds":30,"is_compound":false},{"id":"prog-side-plank-4","name":"Side plank","primary_muscle":"core","equipment":"bodyweight","target_sets":2,"target_reps":20,"target_weight_kg":null,"rest_seconds":30,"is_compound":false}]},{"weekday":2,"is_rest":false,"name":"Day B - Flexion and rotation","about_minutes":25,"exercises":[{"id":"prog-crunch-0","name":"Crunch","primary_muscle":"core","equipment":"bodyweight","target_sets":3,"target_reps":15,"target_weight_kg":null,"rest_seconds":30,"is_compound":false},{"id":"prog-reverse-crunch-1","name":"Reverse crunch","primary_muscle":"core","equipment":"bodyweight","target_sets":3,"target_reps":12,"target_weight_kg":null,"rest_seconds":30,"is_compound":false},{"id":"prog-russian-twist-bodyweight--2","name":"Russian twist (bodyweight)","primary_muscle":"core","equipment":"bodyweight","target_sets":3,"target_reps":20,"target_weight_kg":null,"rest_seconds":30,"is_compound":false},{"id":"prog-mountain-climber-3","name":"Mountain climber","primary_muscle":"core","equipment":"bodyweight","target_sets":3,"target_reps":30,"target_weight_kg":null,"rest_seconds":30,"is_compound":false},{"id":"prog-hollow-hold-4","name":"Hollow hold","primary_muscle":"core","equipment":"bodyweight","target_sets":2,"target_reps":15,"target_weight_kg":null,"rest_seconds":30,"is_compound":false}]},{"weekday":3,"is_rest":true,"name":"Rest or light cardio","about_minutes":35,"exercises":[]},{"weekday":4,"is_rest":false,"name":"Day A - Stability","about_minutes":25,"exercises":[{"id":"prog-dead-bug-0","name":"Dead bug","primary_muscle":"core","equipment":"bodyweight","target_sets":3,"target_reps":10,"target_weight_kg":null,"rest_seconds":30,"is_compound":false},{"id":"prog-forearm-plank-1","name":"Forearm plank","primary_muscle":"core","equipment":"bodyweight","target_sets":3,"target_reps":30,"target_weight_kg":null,"rest_seconds":30,"is_compound":false},{"id":"prog-bird-dog-2","name":"Bird dog","primary_muscle":"core","equipment":"bodyweight","target_sets":3,"target_reps":10,"target_weight_kg":null,"rest_seconds":30,"is_compound":false},{"id":"prog-glute-bridge-3","name":"Glute bridge","primary_muscle":"legs","equipment":"bodyweight","target_sets":3,"target_reps":15,"target_weight_kg":null,"rest_seconds":30,"is_compound":false},{"id":"prog-side-plank-4","name":"Side plank","primary_muscle":"core","equipment":"bodyweight","target_sets":2,"target_reps":20,"target_weight_kg":null,"rest_seconds":30,"is_compound":false}]},{"weekday":5,"is_rest":false,"name":"Day B - Flexion and rotation","about_minutes":25,"exercises":[{"id":"prog-crunch-0","name":"Crunch","primary_muscle":"core","equipment":"bodyweight","target_sets":3,"target_reps":15,"target_weight_kg":null,"rest_seconds":30,"is_compound":false},{"id":"prog-reverse-crunch-1","name":"Reverse crunch","primary_muscle":"core","equipment":"bodyweight","target_sets":3,"target_reps":12,"target_weight_kg":null,"rest_seconds":30,"is_compound":false},{"id":"prog-russian-twist-bodyweight--2","name":"Russian twist (bodyweight)","primary_muscle":"core","equipment":"bodyweight","target_sets":3,"target_reps":20,"target_weight_kg":null,"rest_seconds":30,"is_compound":false},{"id":"prog-mountain-climber-3","name":"Mountain climber","primary_muscle":"core","equipment":"bodyweight","target_sets":3,"target_reps":30,"target_weight_kg":null,"rest_seconds":30,"is_compound":false},{"id":"prog-hollow-hold-4","name":"Hollow hold","primary_muscle":"core","equipment":"bodyweight","target_sets":2,"target_reps":15,"target_weight_kg":null,"rest_seconds":30,"is_compound":false}]},{"weekday":6,"is_rest":true,"name":"Rest","about_minutes":35,"exercises":[]},{"weekday":7,"is_rest":true,"name":"Rest","about_minutes":35,"exercises":[]}]$days_0$::jsonb,
  $pay_0${"id":"abs-8-week","version":1,"title":"6-Pack Abs in 8 Weeks","tagline":"Build real core strength and definition with four focused sessions a week.","duration_weeks":8,"days_per_week":4,"level":"Beginner to intermediate","goal_tags":["fat loss","core","definition"],"equipment_options":["bodyweight","home (mat, optional light dumbbells)","gym"],"price_inr":199,"price_usd":4,"weekly_schedule":["Day A","Day B","Rest or light cardio","Day A","Day B","Rest","Rest"],"phases":[{"name":"Foundation","weeks":"1-2","focus":"Learn the core bracing pattern, build base endurance, keep volume moderate so form stays clean.","progression_rule":"Week 2 adds 1 set to every exercise and +5 seconds to every hold versus Week 1.","progression_spec":{"kind":"linear","sets_per_week":1,"hold_sec_per_week":5},"day_templates":[{"day_label":"Day A - Stability","duration_min":25,"exercises":[{"name":"Dead bug","sets":3,"reps":"10 per side","rest_sec":30},{"name":"Forearm plank","sets":3,"duration_sec":30,"rest_sec":30},{"name":"Bird dog","sets":3,"reps":"10 per side","rest_sec":30},{"name":"Glute bridge","sets":3,"reps":15,"rest_sec":30},{"name":"Side plank","sets":2,"duration_sec":20,"side":"per side","rest_sec":30}]},{"day_label":"Day B - Flexion and rotation","duration_min":25,"exercises":[{"name":"Crunch","sets":3,"reps":15,"rest_sec":30},{"name":"Reverse crunch","sets":3,"reps":12,"rest_sec":30},{"name":"Russian twist (bodyweight)","sets":3,"reps":"20 total","rest_sec":30},{"name":"Mountain climber","sets":3,"duration_sec":30,"rest_sec":30},{"name":"Hollow hold","sets":2,"duration_sec":15,"rest_sec":30}]}]},{"name":"Build","weeks":"3-5","focus":"Increase time under tension and introduce light loading to build visible strength.","progression_rule":"Each week add 1 rep (or 3 seconds on holds) to every exercise. In week 5 add one optional weighted exercise per day if a dumbbell or plate is available.","progression_spec":{"kind":"linear","reps_per_week":1,"hold_sec_per_week":3,"optional_weighted_from_week":5},"day_templates":[{"day_label":"Day A - Weighted stability","duration_min":32,"exercises":[{"name":"Weighted dead bug","sets":3,"reps":"12 per side","rest_sec":40,"equipment":"light dumbbell, optional"},{"name":"Plank with shoulder tap","sets":3,"duration_sec":40,"rest_sec":40},{"name":"Pallof press (band or towel)","sets":3,"reps":"12 per side","rest_sec":40},{"name":"Single-leg glute bridge","sets":3,"reps":"12 per side","rest_sec":40},{"name":"Side plank with hip dip","sets":3,"reps":"10 per side","rest_sec":40},{"name":"Hanging knee raise (or lying leg raise)","sets":3,"reps":10,"rest_sec":45}]},{"day_label":"Day B - Loaded flexion and rotation","duration_min":32,"exercises":[{"name":"Cable or band crunch","sets":3,"reps":15,"rest_sec":40},{"name":"Weighted Russian twist","sets":3,"reps":"20 total","rest_sec":40,"equipment":"light dumbbell or plate"},{"name":"V-up","sets":3,"reps":12,"rest_sec":40},{"name":"Mountain climber","sets":3,"duration_sec":40,"rest_sec":30},{"name":"Bicycle crunch","sets":3,"reps":"20 total","rest_sec":30},{"name":"Hollow hold","sets":3,"duration_sec":25,"rest_sec":40}]}]},{"name":"Define","weeks":"6-8","focus":"Higher intensity finishers and shorter rest to bring out definition, paired with your calorie target.","progression_rule":"Rest between sets drops by 5 seconds each week. Week 8 ends every session with the AMRAP finisher below for a final test.","progression_spec":{"kind":"linear","rest_sec_delta":-5,"every_n_weeks":1,"rest_min_sec":15,"finisher_note_week":8},"day_templates":[{"day_label":"Day A - Stability circuit","duration_min":35,"exercises":[{"name":"Plank to push-up","sets":4,"reps":10,"rest_sec":30},{"name":"Weighted bird dog","sets":3,"reps":"12 per side","rest_sec":30},{"name":"Side plank with reach-through","sets":3,"reps":"10 per side","rest_sec":30},{"name":"Hanging knee raise","sets":4,"reps":12,"rest_sec":35},{"name":"Finisher: plank AMRAP","sets":1,"duration_sec":60,"notes":"hold as long as possible, log your time"}]},{"day_label":"Day B - Rotation and finisher","duration_min":35,"exercises":[{"name":"Weighted V-up","sets":4,"reps":12,"rest_sec":30},{"name":"Standing cable woodchop","sets":3,"reps":"12 per side","rest_sec":30},{"name":"Bicycle crunch","sets":4,"reps":"24 total","rest_sec":25},{"name":"Toes to bar (or lying leg raise)","sets":3,"reps":10,"rest_sec":35},{"name":"Finisher: crunch AMRAP","sets":1,"duration_sec":60,"notes":"max reps in 60 seconds, log your score"}]}]}]}$pay_0$::jsonb
),
(
  $prog_1$boulder-shoulders-12-week$prog_1$,
  $prog_1$boulder-shoulders-12-week$prog_1$,
  $prog_1$Boulder Shoulders & Full-Body Mass$prog_1$,
  $prog_1$Hypertrophy · 5 days a week$prog_1$,
  $prog_1$Hypertrophy$prog_1$,
  12,
  5,
  60,
  19900,
  400,
  30,
  $prog_1$program_boulder_shoulders_12_week$prog_1$,
  true,
  2,
  1,
  $grid_1$[1,1,1,0,1,1]$grid_1$::jsonb,
  $days_1$[{"weekday":1,"is_rest":false,"name":"Push","about_minutes":55,"exercises":[{"id":"prog-barbell-bench-press-0","name":"Barbell bench press","primary_muscle":"chest","equipment":"barbell","target_sets":4,"target_reps":6,"target_weight_kg":null,"rest_seconds":120,"is_compound":true},{"id":"prog-seated-overhead-press-1","name":"Seated overhead press","primary_muscle":"shoulders","equipment":"bodyweight","target_sets":4,"target_reps":8,"target_weight_kg":null,"rest_seconds":90,"is_compound":true},{"id":"prog-incline-dumbbell-press-2","name":"Incline dumbbell press","primary_muscle":"core","equipment":"dumbbell","target_sets":3,"target_reps":10,"target_weight_kg":null,"rest_seconds":90,"is_compound":false},{"id":"prog-cable-lateral-raise-3","name":"Cable lateral raise","primary_muscle":"shoulders","equipment":"cable","target_sets":4,"target_reps":15,"target_weight_kg":null,"rest_seconds":60,"is_compound":false},{"id":"prog-triceps-rope-pushdown-4","name":"Triceps rope pushdown","primary_muscle":"arms","equipment":"cable","target_sets":3,"target_reps":12,"target_weight_kg":null,"rest_seconds":60,"is_compound":false}]},{"weekday":2,"is_rest":false,"name":"Pull","about_minutes":55,"exercises":[{"id":"prog-deadlift-0","name":"Deadlift","primary_muscle":"back","equipment":"bodyweight","target_sets":4,"target_reps":5,"target_weight_kg":null,"rest_seconds":150,"is_compound":true},{"id":"prog-weighted-pull-up-or-lat-pulldown-1","name":"Weighted pull-up or lat pulldown","primary_muscle":"back","equipment":"cable","target_sets":4,"target_reps":8,"target_weight_kg":null,"rest_seconds":90,"is_compound":true},{"id":"prog-seated-cable-row-2","name":"Seated cable row","primary_muscle":"back","equipment":"cable","target_sets":3,"target_reps":10,"target_weight_kg":null,"rest_seconds":90,"is_compound":true},{"id":"prog-rear-delt-fly-3","name":"Rear-delt fly","primary_muscle":"shoulders","equipment":"bodyweight","target_sets":3,"target_reps":15,"target_weight_kg":null,"rest_seconds":60,"is_compound":false},{"id":"prog-barbell-curl-4","name":"Barbell curl","primary_muscle":"arms","equipment":"barbell","target_sets":3,"target_reps":12,"target_weight_kg":null,"rest_seconds":60,"is_compound":false}]},{"weekday":3,"is_rest":false,"name":"Legs","about_minutes":55,"exercises":[{"id":"prog-back-squat-0","name":"Back squat","primary_muscle":"legs","equipment":"bodyweight","target_sets":4,"target_reps":6,"target_weight_kg":null,"rest_seconds":150,"is_compound":true},{"id":"prog-romanian-deadlift-1","name":"Romanian deadlift","primary_muscle":"back","equipment":"bodyweight","target_sets":3,"target_reps":10,"target_weight_kg":null,"rest_seconds":90,"is_compound":true},{"id":"prog-leg-press-2","name":"Leg press","primary_muscle":"legs","equipment":"machine","target_sets":3,"target_reps":12,"target_weight_kg":null,"rest_seconds":90,"is_compound":true},{"id":"prog-walking-lunge-3","name":"Walking lunge","primary_muscle":"legs","equipment":"bodyweight","target_sets":3,"target_reps":12,"target_weight_kg":null,"rest_seconds":75,"is_compound":true},{"id":"prog-standing-calf-raise-4","name":"Standing calf raise","primary_muscle":"legs","equipment":"bodyweight","target_sets":4,"target_reps":15,"target_weight_kg":null,"rest_seconds":45,"is_compound":false}]},{"weekday":4,"is_rest":true,"name":"Rest or light cardio","about_minutes":35,"exercises":[]},{"weekday":5,"is_rest":false,"name":"Upper (shoulder focus)","about_minutes":50,"exercises":[{"id":"prog-dumbbell-shoulder-press-0","name":"Dumbbell shoulder press","primary_muscle":"shoulders","equipment":"dumbbell","target_sets":4,"target_reps":8,"target_weight_kg":null,"rest_seconds":90,"is_compound":true},{"id":"prog-cable-lateral-raise-1","name":"Cable lateral raise","primary_muscle":"shoulders","equipment":"cable","target_sets":4,"target_reps":15,"target_weight_kg":null,"rest_seconds":60,"is_compound":false},{"id":"prog-reverse-pec-deck-2","name":"Reverse pec deck","primary_muscle":"shoulders","equipment":"machine","target_sets":4,"target_reps":15,"target_weight_kg":null,"rest_seconds":60,"is_compound":false},{"id":"prog-upright-row-3","name":"Upright row","primary_muscle":"shoulders","equipment":"bodyweight","target_sets":3,"target_reps":12,"target_weight_kg":null,"rest_seconds":60,"is_compound":true},{"id":"prog-face-pull-4","name":"Face pull","primary_muscle":"shoulders","equipment":"bodyweight","target_sets":3,"target_reps":15,"target_weight_kg":null,"rest_seconds":45,"is_compound":false}]},{"weekday":6,"is_rest":false,"name":"Lower (posterior chain)","about_minutes":50,"exercises":[{"id":"prog-hip-thrust-0","name":"Hip thrust","primary_muscle":"legs","equipment":"bodyweight","target_sets":4,"target_reps":8,"target_weight_kg":null,"rest_seconds":90,"is_compound":true},{"id":"prog-bulgarian-split-squat-1","name":"Bulgarian split squat","primary_muscle":"legs","equipment":"bodyweight","target_sets":3,"target_reps":10,"target_weight_kg":null,"rest_seconds":75,"is_compound":true},{"id":"prog-seated-leg-curl-2","name":"Seated leg curl","primary_muscle":"legs","equipment":"bodyweight","target_sets":3,"target_reps":12,"target_weight_kg":null,"rest_seconds":60,"is_compound":false},{"id":"prog-hanging-leg-raise-3","name":"Hanging leg raise","primary_muscle":"core","equipment":"bodyweight","target_sets":3,"target_reps":12,"target_weight_kg":null,"rest_seconds":45,"is_compound":false}]},{"weekday":7,"is_rest":true,"name":"Rest","about_minutes":35,"exercises":[]}]$days_1$::jsonb,
  $pay_1${"id":"boulder-shoulders-12-week","version":1,"title":"Boulder Shoulders & Full-Body Mass","tagline":"A 12-week hypertrophy block built to add size everywhere, with extra shoulder and back volume for that wide, capped look.","duration_weeks":12,"days_per_week":5,"level":"Intermediate","goal_tags":["build muscle","hypertrophy","shoulders","strength"],"equipment_options":["gym (barbell, dumbbell, cable, machines)"],"price_inr":199,"price_usd":4,"weekly_schedule":["Push","Pull","Legs","Rest or light cardio","Upper (shoulder focus)","Lower (posterior chain)","Rest"],"nutrition_note":"Designed to run alongside a calorie surplus of roughly 250 to 350 kcal a day above maintenance. Protein target stays at or above 1.8 g per kg of bodyweight.","phases":[{"name":"Foundation","weeks":"1-3","focus":"Groove the main lifts with moderate volume, 2 reps in reserve on every set, to build the base you will overload later.","progression_rule":"Add 2.5 kg (or the smallest available plate) to the top set of each compound lift every week, keeping reps the same.","progression_spec":{"kind":"linear","compound_weight_step_kg":2.5,"every_n_weeks":1},"day_templates":[{"day_label":"Push","duration_min":55,"exercises":[{"name":"Barbell bench press","sets":4,"reps":"6-8","rest_sec":120},{"name":"Seated overhead press","sets":4,"reps":"8-10","rest_sec":90},{"name":"Incline dumbbell press","sets":3,"reps":"10-12","rest_sec":90},{"name":"Cable lateral raise","sets":4,"reps":15,"rest_sec":60},{"name":"Triceps rope pushdown","sets":3,"reps":12,"rest_sec":60}]},{"day_label":"Pull","duration_min":55,"exercises":[{"name":"Deadlift","sets":4,"reps":"5-6","rest_sec":150},{"name":"Weighted pull-up or lat pulldown","sets":4,"reps":"8-10","rest_sec":90},{"name":"Seated cable row","sets":3,"reps":"10-12","rest_sec":90},{"name":"Rear-delt fly","sets":3,"reps":15,"rest_sec":60},{"name":"Barbell curl","sets":3,"reps":12,"rest_sec":60}]},{"day_label":"Legs","duration_min":55,"exercises":[{"name":"Back squat","sets":4,"reps":"6-8","rest_sec":150},{"name":"Romanian deadlift","sets":3,"reps":10,"rest_sec":90},{"name":"Leg press","sets":3,"reps":12,"rest_sec":90},{"name":"Walking lunge","sets":3,"reps":"12 per leg","rest_sec":75},{"name":"Standing calf raise","sets":4,"reps":15,"rest_sec":45}]},{"day_label":"Upper (shoulder focus)","duration_min":50,"exercises":[{"name":"Dumbbell shoulder press","sets":4,"reps":"8-10","rest_sec":90},{"name":"Cable lateral raise","sets":4,"reps":15,"rest_sec":60},{"name":"Reverse pec deck","sets":4,"reps":15,"rest_sec":60},{"name":"Upright row","sets":3,"reps":12,"rest_sec":60},{"name":"Face pull","sets":3,"reps":15,"rest_sec":45}]},{"day_label":"Lower (posterior chain)","duration_min":50,"exercises":[{"name":"Hip thrust","sets":4,"reps":"8-10","rest_sec":90},{"name":"Bulgarian split squat","sets":3,"reps":"10 per leg","rest_sec":75},{"name":"Seated leg curl","sets":3,"reps":12,"rest_sec":60},{"name":"Hanging leg raise","sets":3,"reps":12,"rest_sec":45}]}]},{"name":"Build","weeks":"4-8","focus":"Volume climbs. Add a second shoulder day's worth of lateral and rear-delt work across the week for width.","progression_rule":"Increase working sets on the main lift of each day by 1 in week 6. Add 2.5 to 5 kg to compounds every 2 weeks. Drop rest on isolation moves to 45 seconds by week 8.","progression_spec":{"kind":"compound_block","main_lift_extra_set_from_week":6,"compound_weight_step_kg":2.5,"every_n_weeks":2,"isolation_rest_target_sec":45},"day_templates":[{"day_label":"Push","duration_min":60,"exercises":[{"name":"Barbell bench press","sets":5,"reps":"5-8","rest_sec":120},{"name":"Seated overhead press","sets":4,"reps":"8-10","rest_sec":90},{"name":"Incline dumbbell press","sets":4,"reps":"10-12","rest_sec":90},{"name":"Cable lateral raise","sets":5,"reps":15,"rest_sec":50},{"name":"Machine chest fly","sets":3,"reps":12,"rest_sec":60},{"name":"Triceps rope pushdown","sets":4,"reps":12,"rest_sec":50}]},{"day_label":"Pull","duration_min":60,"exercises":[{"name":"Deadlift","sets":4,"reps":"4-6","rest_sec":150},{"name":"Weighted pull-up or lat pulldown","sets":5,"reps":"6-10","rest_sec":90},{"name":"T-bar row","sets":4,"reps":10,"rest_sec":90},{"name":"Rear-delt fly","sets":4,"reps":15,"rest_sec":50},{"name":"Hammer curl","sets":3,"reps":12,"rest_sec":50}]},{"day_label":"Legs","duration_min":60,"exercises":[{"name":"Back squat","sets":5,"reps":"5-8","rest_sec":150},{"name":"Romanian deadlift","sets":4,"reps":10,"rest_sec":90},{"name":"Leg press","sets":4,"reps":12,"rest_sec":90},{"name":"Leg extension","sets":3,"reps":15,"rest_sec":60},{"name":"Standing calf raise","sets":5,"reps":15,"rest_sec":45}]},{"day_label":"Upper (shoulder focus)","duration_min":55,"exercises":[{"name":"Standing barbell press","sets":4,"reps":"6-8","rest_sec":100},{"name":"Cable lateral raise","sets":5,"reps":15,"rest_sec":45},{"name":"Reverse pec deck","sets":5,"reps":15,"rest_sec":45},{"name":"Dumbbell shrug","sets":4,"reps":12,"rest_sec":60},{"name":"Face pull","sets":4,"reps":15,"rest_sec":45}]},{"day_label":"Lower (posterior chain)","duration_min":55,"exercises":[{"name":"Hip thrust","sets":4,"reps":"8-10","rest_sec":90},{"name":"Bulgarian split squat","sets":4,"reps":"10 per leg","rest_sec":75},{"name":"Seated leg curl","sets":4,"reps":12,"rest_sec":60},{"name":"Cable pull-through","sets":3,"reps":12,"rest_sec":60},{"name":"Hanging leg raise","sets":4,"reps":12,"rest_sec":45}]}]},{"name":"Peak","weeks":"9-12","focus":"Heaviest, most intense block. Introduce drop sets and shorter rest on isolation work to finish the program at your strongest.","progression_rule":"Compounds aim for a new top-set best by week 11. Add one drop set to the final set of every isolation exercise. Week 12 is a deload: cut all sets by 30 percent and keep weights light.","progression_spec":{"kind":"peak_deload","deload_week":12,"deload_volume_factor":0.7,"drop_set_isolation":true},"day_templates":[{"day_label":"Push","duration_min":60,"exercises":[{"name":"Barbell bench press","sets":5,"reps":"4-6","rest_sec":150},{"name":"Seated overhead press","sets":4,"reps":"6-8","rest_sec":100},{"name":"Incline dumbbell press","sets":4,"reps":"8-10","rest_sec":90},{"name":"Cable lateral raise (with drop set on last set)","sets":5,"reps":15,"rest_sec":45},{"name":"Triceps rope pushdown (with drop set on last set)","sets":4,"reps":12,"rest_sec":45}]},{"day_label":"Pull","duration_min":60,"exercises":[{"name":"Deadlift","sets":4,"reps":"3-5","rest_sec":180},{"name":"Weighted pull-up","sets":5,"reps":"5-8","rest_sec":100},{"name":"T-bar row","sets":4,"reps":"8-10","rest_sec":90},{"name":"Rear-delt fly (with drop set on last set)","sets":4,"reps":15,"rest_sec":45},{"name":"Barbell curl","sets":4,"reps":10,"rest_sec":50}]},{"day_label":"Legs","duration_min":60,"exercises":[{"name":"Back squat","sets":5,"reps":"3-6","rest_sec":180},{"name":"Romanian deadlift","sets":4,"reps":8,"rest_sec":100},{"name":"Leg press (with drop set on last set)","sets":4,"reps":12,"rest_sec":90},{"name":"Standing calf raise (with drop set on last set)","sets":5,"reps":15,"rest_sec":45}]},{"day_label":"Upper (shoulder focus)","duration_min":55,"exercises":[{"name":"Standing barbell press","sets":5,"reps":"5-6","rest_sec":120},{"name":"Cable lateral raise (with drop set on last set)","sets":5,"reps":15,"rest_sec":40},{"name":"Reverse pec deck (with drop set on last set)","sets":5,"reps":15,"rest_sec":40},{"name":"Dumbbell shrug","sets":4,"reps":12,"rest_sec":60}]},{"day_label":"Lower (posterior chain)","duration_min":55,"exercises":[{"name":"Hip thrust","sets":5,"reps":"6-8","rest_sec":100},{"name":"Bulgarian split squat","sets":4,"reps":"8 per leg","rest_sec":90},{"name":"Seated leg curl (with drop set on last set)","sets":4,"reps":12,"rest_sec":60},{"name":"Hanging leg raise","sets":4,"reps":12,"rest_sec":45}]}]}]}$pay_1$::jsonb
),
(
  $prog_2$lean-16-week$prog_2$,
  $prog_2$lean-16-week$prog_2$,
  $prog_2$16 Weeks to Lean$prog_2$,
  $prog_2$Fat loss · 4 days a week$prog_2$,
  $prog_2$Fat loss$prog_2$,
  16,
  4,
  80,
  19900,
  400,
  30,
  $prog_2$program_lean_16_week$prog_2$,
  true,
  3,
  1,
  $grid_2$[1,0,1,1,0,1]$grid_2$::jsonb,
  $days_2$[{"weekday":1,"is_rest":false,"name":"Upper strength","about_minutes":45,"exercises":[{"id":"prog-barbell-bench-press-0","name":"Barbell bench press","primary_muscle":"chest","equipment":"barbell","target_sets":4,"target_reps":6,"target_weight_kg":null,"rest_seconds":100,"is_compound":true},{"id":"prog-seated-cable-row-1","name":"Seated cable row","primary_muscle":"back","equipment":"cable","target_sets":4,"target_reps":8,"target_weight_kg":null,"rest_seconds":90,"is_compound":true},{"id":"prog-dumbbell-shoulder-press-2","name":"Dumbbell shoulder press","primary_muscle":"shoulders","equipment":"dumbbell","target_sets":3,"target_reps":10,"target_weight_kg":null,"rest_seconds":75,"is_compound":true},{"id":"prog-lat-pulldown-3","name":"Lat pulldown","primary_muscle":"back","equipment":"cable","target_sets":3,"target_reps":10,"target_weight_kg":null,"rest_seconds":75,"is_compound":true},{"id":"prog-triceps-pushdown-4","name":"Triceps pushdown","primary_muscle":"arms","equipment":"cable","target_sets":3,"target_reps":12,"target_weight_kg":null,"rest_seconds":45,"is_compound":false}]},{"weekday":2,"is_rest":false,"name":"Lower strength","about_minutes":45,"exercises":[{"id":"prog-back-squat-0","name":"Back squat","primary_muscle":"legs","equipment":"bodyweight","target_sets":4,"target_reps":6,"target_weight_kg":null,"rest_seconds":120,"is_compound":true},{"id":"prog-romanian-deadlift-1","name":"Romanian deadlift","primary_muscle":"back","equipment":"bodyweight","target_sets":3,"target_reps":10,"target_weight_kg":null,"rest_seconds":90,"is_compound":true},{"id":"prog-walking-lunge-2","name":"Walking lunge","primary_muscle":"legs","equipment":"bodyweight","target_sets":3,"target_reps":12,"target_weight_kg":null,"rest_seconds":75,"is_compound":true},{"id":"prog-standing-calf-raise-3","name":"Standing calf raise","primary_muscle":"legs","equipment":"bodyweight","target_sets":3,"target_reps":15,"target_weight_kg":null,"rest_seconds":45,"is_compound":false}]},{"weekday":3,"is_rest":false,"name":"Conditioning intervals","about_minutes":20,"exercises":[{"id":"prog-bike-or-row-intervals-0","name":"Bike or row intervals","primary_muscle":"back","equipment":"bodyweight","target_sets":8,"target_reps":30,"target_weight_kg":null,"rest_seconds":60,"is_compound":true}]},{"weekday":4,"is_rest":true,"name":"Rest","about_minutes":35,"exercises":[]},{"weekday":5,"is_rest":false,"name":"Full-body strength","about_minutes":40,"exercises":[{"id":"prog-deadlift-0","name":"Deadlift","primary_muscle":"back","equipment":"bodyweight","target_sets":3,"target_reps":6,"target_weight_kg":null,"rest_seconds":120,"is_compound":true},{"id":"prog-incline-dumbbell-press-1","name":"Incline dumbbell press","primary_muscle":"core","equipment":"dumbbell","target_sets":3,"target_reps":10,"target_weight_kg":null,"rest_seconds":75,"is_compound":false},{"id":"prog-goblet-squat-2","name":"Goblet squat","primary_muscle":"legs","equipment":"bodyweight","target_sets":3,"target_reps":12,"target_weight_kg":null,"rest_seconds":75,"is_compound":true},{"id":"prog-face-pull-3","name":"Face pull","primary_muscle":"shoulders","equipment":"bodyweight","target_sets":3,"target_reps":15,"target_weight_kg":null,"rest_seconds":45,"is_compound":false}]},{"weekday":6,"is_rest":false,"name":"Steady-state cardio","about_minutes":30,"exercises":[{"id":"prog-walk-jog-or-cycle-0","name":"Walk, jog or cycle","primary_muscle":"core","equipment":"bodyweight","target_sets":1,"target_reps":10,"target_weight_kg":null,"rest_seconds":60,"is_compound":false}]},{"weekday":7,"is_rest":true,"name":"Rest","about_minutes":35,"exercises":[]}]$days_2$::jsonb,
  $pay_2${"id":"lean-16-week","version":1,"title":"16 Weeks to Lean","tagline":"Keep the muscle, lose the fat. A longer cut built to protect strength while conditioning climbs.","duration_weeks":16,"days_per_week":4,"level":"Intermediate","goal_tags":["lose fat","lean out","conditioning"],"equipment_options":["gym (barbell, dumbbell, cable, machines)","home (dumbbells, bands)"],"price_inr":199,"price_usd":4,"weekly_schedule":["Upper strength","Lower strength","Conditioning intervals","Rest","Full-body strength","Steady-state cardio","Rest"],"nutrition_note":"Pairs with a gentle calorie deficit (your plan's Gentle or Steady pace). Protein target stays high, at or above 1.8 g per kg of bodyweight, so strength holds while weight drops.","phases":[{"name":"Base","weeks":"1-4","focus":"Keep lifting heavy enough to hold on to muscle, add two easy cardio sessions to build the habit without burning out.","progression_rule":"Keep strength weights roughly the same each week (small 2.5 kg jumps only if a lift feels easy). Cardio duration adds 5 minutes every 2 weeks.","progression_spec":{"kind":"conditioning","cardio_minutes_step":5,"every_n_weeks":2},"day_templates":[{"day_label":"Upper strength","duration_min":45,"exercises":[{"name":"Barbell bench press","sets":4,"reps":"6-8","rest_sec":100},{"name":"Seated cable row","sets":4,"reps":"8-10","rest_sec":90},{"name":"Dumbbell shoulder press","sets":3,"reps":10,"rest_sec":75},{"name":"Lat pulldown","sets":3,"reps":10,"rest_sec":75},{"name":"Triceps pushdown","sets":3,"reps":12,"rest_sec":45}]},{"day_label":"Lower strength","duration_min":45,"exercises":[{"name":"Back squat","sets":4,"reps":"6-8","rest_sec":120},{"name":"Romanian deadlift","sets":3,"reps":10,"rest_sec":90},{"name":"Walking lunge","sets":3,"reps":"12 per leg","rest_sec":75},{"name":"Standing calf raise","sets":3,"reps":15,"rest_sec":45}]},{"day_label":"Conditioning intervals","duration_min":20,"exercises":[{"name":"Bike or row intervals","sets":8,"work_sec":30,"rest_sec":60,"notes":"hard effort on the work interval, easy on the rest"}]},{"day_label":"Full-body strength","duration_min":40,"exercises":[{"name":"Deadlift","sets":3,"reps":"6-8","rest_sec":120},{"name":"Incline dumbbell press","sets":3,"reps":10,"rest_sec":75},{"name":"Goblet squat","sets":3,"reps":12,"rest_sec":75},{"name":"Face pull","sets":3,"reps":15,"rest_sec":45}]},{"day_label":"Steady-state cardio","duration_min":30,"exercises":[{"name":"Walk, jog or cycle","sets":1,"duration_min":30,"notes":"conversational pace"}]}]},{"name":"Intensify","weeks":"5-10","focus":"Conditioning days become circuits. Strength stays steady so the deficit does the fat-loss work, not muscle loss.","progression_rule":"Add one round to each conditioning circuit every 2 weeks. Keep strength sets and reps the same as Base; only add weight if a set feels easy for 2 sessions in a row.","progression_spec":{"kind":"conditioning","rounds_step":1,"every_n_weeks":2},"day_templates":[{"day_label":"Upper strength","duration_min":45,"exercises":[{"name":"Barbell bench press","sets":4,"reps":"6-8","rest_sec":100},{"name":"Seated cable row","sets":4,"reps":"8-10","rest_sec":90},{"name":"Dumbbell shoulder press","sets":3,"reps":10,"rest_sec":75},{"name":"Lat pulldown","sets":3,"reps":10,"rest_sec":75},{"name":"Triceps pushdown","sets":3,"reps":12,"rest_sec":45}]},{"day_label":"Lower strength","duration_min":45,"exercises":[{"name":"Back squat","sets":4,"reps":"6-8","rest_sec":120},{"name":"Romanian deadlift","sets":3,"reps":10,"rest_sec":90},{"name":"Walking lunge","sets":3,"reps":"12 per leg","rest_sec":75},{"name":"Standing calf raise","sets":3,"reps":15,"rest_sec":45}]},{"day_label":"Conditioning circuit","duration_min":25,"exercises":[{"name":"Circuit: kettlebell swing, box step-up, battle rope, plank","rounds":4,"work_sec":40,"rest_sec":20,"notes":"move between the four stations with minimal rest"}]},{"day_label":"Full-body strength","duration_min":40,"exercises":[{"name":"Deadlift","sets":3,"reps":"6-8","rest_sec":120},{"name":"Incline dumbbell press","sets":3,"reps":10,"rest_sec":75},{"name":"Goblet squat","sets":3,"reps":12,"rest_sec":75},{"name":"Face pull","sets":3,"reps":15,"rest_sec":45}]},{"day_label":"Steady-state cardio","duration_min":35,"exercises":[{"name":"Walk, jog or cycle","sets":1,"duration_min":35,"notes":"conversational pace"}]}]},{"name":"Shred","weeks":"11-16","focus":"Final push. Conditioning volume peaks while strength work holds the line, protecting muscle through to the end.","progression_rule":"Conditioning intervals shorten rest by 5 seconds every 2 weeks. Week 16 is a deload: cut conditioning volume by 40 percent and keep strength light, to finish feeling strong rather than burnt out.","progression_spec":{"kind":"conditioning","rest_sec_delta":-5,"every_n_weeks":2,"rest_min_sec":15,"deload_week":16,"deload_volume_factor":0.6},"day_templates":[{"day_label":"Upper strength","duration_min":40,"exercises":[{"name":"Barbell bench press","sets":3,"reps":"6-8","rest_sec":100},{"name":"Seated cable row","sets":3,"reps":"8-10","rest_sec":90},{"name":"Dumbbell shoulder press","sets":3,"reps":10,"rest_sec":75},{"name":"Lat pulldown","sets":3,"reps":10,"rest_sec":75}]},{"day_label":"Lower strength","duration_min":40,"exercises":[{"name":"Back squat","sets":3,"reps":"6-8","rest_sec":120},{"name":"Romanian deadlift","sets":3,"reps":10,"rest_sec":90},{"name":"Walking lunge","sets":2,"reps":"12 per leg","rest_sec":75}]},{"day_label":"Conditioning finisher","duration_min":25,"exercises":[{"name":"EMOM: 10 burpees + 15 air squats","duration_min":15,"notes":"every minute on the minute, scale reps as needed"},{"name":"Bike or row intervals","sets":10,"work_sec":30,"rest_sec":25}]},{"day_label":"Full-body strength","duration_min":35,"exercises":[{"name":"Deadlift","sets":3,"reps":"6-8","rest_sec":120},{"name":"Goblet squat","sets":3,"reps":12,"rest_sec":75},{"name":"Incline dumbbell press","sets":3,"reps":10,"rest_sec":75}]},{"day_label":"Steady-state cardio","duration_min":40,"exercises":[{"name":"Walk, jog or cycle","sets":1,"duration_min":40,"notes":"conversational pace, or add light hills"}]}]}]}$pay_2$::jsonb
)
on conflict (id) do update set
  slug = excluded.slug,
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
  is_active = true,
  sort_order = excluded.sort_order,
  version = excluded.version,
  accent_grid = excluded.accent_grid,
  days_payload = excluded.days_payload,
  program_payload = excluded.program_payload,
  updated_at = now();

-- 3) Version-pinned user program enrollments & completion tracking
create table if not exists public.user_program_enrollments (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  program_id text not null references public.workout_programs(id) on delete restrict,
  program_version integer not null check (program_version >= 1),
  program_snapshot jsonb not null,
  started_at text not null check (started_at ~ '^\d{4}-\d{2}-\d{2}$'),
  completed_session_keys jsonb not null default '[]'::jsonb,
  current_week integer not null default 1 check (current_week >= 1),
  status text not null default 'active' check (status in ('active', 'completed', 'paused')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, program_id)
);

create index if not exists idx_user_program_enrollments_user
  on public.user_program_enrollments(user_id, updated_at desc);

alter table public.user_program_enrollments enable row level security;
revoke all on public.user_program_enrollments from public, anon, authenticated;
grant select on public.user_program_enrollments to authenticated;
grant all on public.user_program_enrollments to service_role;

drop policy if exists user_program_enrollments_select on public.user_program_enrollments;
create policy user_program_enrollments_select on public.user_program_enrollments
  for select to authenticated
  using (auth.uid() = user_id);

create or replace function public.start_program_enrollment(
  p_id uuid,
  p_program_id text,
  p_started_at text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_prog public.workout_programs;
  v_existing public.user_program_enrollments;
  v_start_date text;
  v_snapshot jsonb;
begin
  if v_actor is null then
    raise exception 'UNAUTHENTICATED' using errcode = '42501';
  end if;
  if p_id is null or p_program_id is null then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;

  if not exists (
    select 1 from public.user_program_unlocks
    where user_id = v_actor and program_id = p_program_id and revoked_at is null
  ) then
    raise exception 'PROGRAM_LOCKED' using errcode = '42501';
  end if;

  select * into v_existing
  from public.user_program_enrollments
  where user_id = v_actor and program_id = p_program_id;
  if found then
    return to_jsonb(v_existing);
  end if;

  select * into v_prog from public.workout_programs where id = p_program_id and is_active = true;
  if not found then
    raise exception 'PROGRAM_NOT_FOUND' using errcode = 'P0002';
  end if;

  v_start_date := coalesce(
    nullif(trim(coalesce(p_started_at, '')), ''),
    to_char(now() at time zone 'UTC', 'YYYY-MM-DD')
  );
  if v_start_date !~ '^\d{4}-\d{2}-\d{2}$' then
    raise exception 'INVALID_START_DATE' using errcode = '22023';
  end if;

  v_snapshot := case
    when jsonb_typeof(v_prog.program_payload) = 'object' and (v_prog.program_payload ? 'phases')
    then v_prog.program_payload
    else jsonb_build_object(
      'id', v_prog.id,
      'version', v_prog.version,
      'title', v_prog.title,
      'tagline', v_prog.subtitle,
      'duration_weeks', v_prog.weeks_count,
      'days_per_week', v_prog.days_per_week,
      'level', 'Intermediate',
      'goal_tags', jsonb_build_array(lower(v_prog.category)),
      'equipment_options', jsonb_build_array('gym'),
      'price_inr', round(v_prog.price_inr / 100.0),
      'price_usd', round(v_prog.price_usd / 100.0),
      'weekly_schedule', jsonb_build_array('Day 1', 'Rest', 'Day 2', 'Rest', 'Day 3', 'Rest', 'Rest'),
      'phases', '[]'::jsonb
    )
  end;

  insert into public.user_program_enrollments (
    id, user_id, program_id, program_version, program_snapshot, started_at
  ) values (
    p_id, v_actor, v_prog.id, v_prog.version, v_snapshot, v_start_date
  )
  returning * into v_existing;

  return to_jsonb(v_existing);
end;
$$;

create or replace function public.complete_program_session(
  p_program_id text,
  p_session_key text,
  p_current_week integer default 1,
  p_completed boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := auth.uid();
  v_row public.user_program_enrollments;
  v_keys jsonb;
begin
  if v_actor is null then
    raise exception 'UNAUTHENTICATED' using errcode = '42501';
  end if;
  if p_program_id is null or nullif(trim(coalesce(p_session_key, '')), '') is null then
    raise exception 'INVALID_INPUT' using errcode = '22023';
  end if;

  select * into v_row
  from public.user_program_enrollments
  where user_id = v_actor and program_id = p_program_id
  for update;

  if not found then
    raise exception 'ENROLLMENT_NOT_FOUND' using errcode = 'P0002';
  end if;

  if exists (
    select 1 from jsonb_array_elements_text(v_row.completed_session_keys) as elem(k)
    where elem.k = p_session_key
  ) then
    v_keys := v_row.completed_session_keys;
  else
    v_keys := v_row.completed_session_keys || jsonb_build_array(p_session_key);
  end if;

  update public.user_program_enrollments
  set completed_session_keys = v_keys,
      current_week = greatest(current_week, greatest(1, coalesce(p_current_week, 1))),
      status = case when coalesce(p_completed, false) then 'completed' else 'active' end,
      updated_at = now()
  where id = v_row.id
  returning * into v_row;

  return to_jsonb(v_row);
end;
$$;

revoke all on function public.start_program_enrollment(uuid, text, text), public.complete_program_session(text, text, integer, boolean) from public, anon;
grant execute on function public.start_program_enrollment(uuid, text, text), public.complete_program_session(text, text, integer, boolean) to authenticated;

notify pgrst, 'reload schema';
