-- Squad Screen Redesign RPCs (zero duplicate tables, strict backend privacy enforcement)
-- 1) get_squad_daily_matrix(p_room_id, p_local_date): compares all members' daily Steps,
--    Workout variations (completed / planned — NOT duration), Calories, Macros, and Water.
-- 2) get_partner_workout_day(p_room_id, p_member_id, p_local_date): real completed & pending
--    exercise variations with sets, reps, and weights.
-- 3) get_squad_member_history(p_room_id, p_member_id, p_category, p_local_date): date-filtered
--    history for 'steps', 'workout', 'food', or 'water', respecting each privacy switch.

-- =============================================================================
-- 1. get_squad_daily_matrix
-- =============================================================================
create or replace function public.get_squad_daily_matrix(
  p_room_id uuid,
  p_local_date text default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_caller_tz text := 'UTC';
  v_date text;
  v_weekday integer;
  v_members jsonb := '[]'::jsonb;
  v_rec record;
  v_is_self boolean;
  v_priv jsonb;
  v_share_steps boolean;
  v_share_workouts boolean;
  v_share_macros boolean;
  v_share_water boolean;
  v_share_height boolean;
  v_share_weight boolean;
  v_goal public.goal_profiles;
  v_steps integer;
  v_water integer;
  v_cal numeric;
  v_prot numeric;
  v_carbs numeric;
  v_fat numeric;
  v_fiber numeric;
  v_completed_var integer;
  v_planned_var integer;
  v_total_var integer;
begin
  if v_uid is null then raise exception 'UNAUTHENTICATED'; end if;
  perform public.assert_squad_access(p_room_id);

  select coalesce(nullif(trim(timezone), ''), 'UTC') into v_caller_tz
  from public.profiles where id = v_uid;

  v_date := coalesce(nullif(trim(p_local_date), ''), to_char(now() at time zone v_caller_tz, 'YYYY-MM-DD'));
  if v_date !~ '^\d{4}-\d{2}-\d{2}$' then
    raise exception 'INVALID_DATE';
  end if;
  v_weekday := extract(isodow from v_date::date)::integer;

  for v_rec in
    select
      m.user_id,
      m.role,
      m.privacy_settings,
      p.username,
      coalesce(nullif(trim(p.nickname), ''), p.username) as display_name,
      p.height_cm,
      p.avatar_url
    from public.room_members m
    join public.profiles p on p.id = m.user_id
    where m.room_id = p_room_id
      and m.status in ('active', 'paused', 'locked')
      and (
        m.user_id = v_uid
        or not exists (
          select 1 from public.blocks b
          where (b.blocker_id = v_uid and b.blocked_id = m.user_id)
             or (b.blocker_id = m.user_id and b.blocked_id = v_uid)
        )
      )
    order by (m.user_id = v_uid) desc, lower(coalesce(nullif(trim(p.nickname), ''), p.username)) asc
  loop
    v_is_self := (v_rec.user_id = v_uid);
    v_priv := coalesce(v_rec.privacy_settings, '{}'::jsonb);
    v_share_steps := v_is_self or coalesce((v_priv->>'share_steps')::boolean, true);
    v_share_workouts := v_is_self or coalesce((v_priv->>'share_logged_workouts')::boolean, true);
    v_share_macros := v_is_self or coalesce((v_priv->>'share_nutrition_macros')::boolean, true);
    v_share_water := v_is_self or coalesce((v_priv->>'share_water')::boolean, true);
    v_share_height := v_is_self or coalesce((v_priv->>'share_height')::boolean, false);
    v_share_weight := v_is_self or coalesce((v_priv->>'share_weight_number')::boolean, false);

    select * into v_goal
    from public.goal_profiles
    where user_id = v_rec.user_id
    order by effective_from desc, created_at desc
    limit 1;

    v_steps := null;
    if v_share_steps then
      select coalesce(steps, 0)::integer into v_steps
      from public.activity_days
      where user_id = v_rec.user_id and local_date = v_date and deleted_at is null
      limit 1;
      v_steps := coalesce(v_steps, 0);
    end if;

    v_water := null;
    if v_share_water then
      select coalesce(sum(amount_ml), 0)::integer into v_water
      from public.water_logs
      where user_id = v_rec.user_id and local_date = v_date and deleted_at is null;
      v_water := coalesce(v_water, 0);
    end if;

    v_cal := null; v_prot := null; v_carbs := null; v_fat := null; v_fiber := null;
    if v_share_macros then
      select
        round(coalesce(sum(calories), 0)::numeric, 0),
        round(coalesce(sum(protein), 0)::numeric, 0),
        round(coalesce(sum(carbs), 0)::numeric, 0),
        round(coalesce(sum(fat), 0)::numeric, 0),
        round(coalesce(sum(fiber), 0)::numeric, 1)
      into v_cal, v_prot, v_carbs, v_fat, v_fiber
      from public.food_entries
      where user_id = v_rec.user_id and local_date = v_date::date and deleted_at is null;
    end if;

    v_completed_var := null;
    v_total_var := null;
    if v_share_workouts then
      -- Count distinct exercise variations completed on v_date
      select count(distinct lower(trim(we.exercise_name)))::integer into v_completed_var
      from public.workout_exercises we
      join public.workouts w on w.id = we.workout_id and w.deleted_at is null
      where w.user_id = v_rec.user_id
        and w.local_date = v_date
        and we.deleted_at is null
        and (
          exists (
            select 1 from public.workout_sets ws
            where ws.workout_exercise_id = we.id
              and ws.deleted_at is null
              and ws.completed = true
          )
          or w.type in ('cardio', 'walk_run')
        );

      -- Count planned exercise variations from active plan for that weekday
      select count(distinct lower(trim(ex.name)))::integer into v_planned_var
      from public.user_workout_plans up
      join public.plan_days pd on pd.plan_id = up.id and pd.weekday = v_weekday and not pd.is_rest
      join public.plan_exercises pe on pe.plan_day_id = pd.id
      join public.exercises ex on ex.id = pe.exercise_id
      where up.user_id = v_rec.user_id
        and up.status = 'active';

      -- Union of logged + planned exercise variations gives the real denominator
      select count(*)::integer into v_total_var
      from (
        select distinct lower(trim(we.exercise_name)) as ename
        from public.workout_exercises we
        join public.workouts w on w.id = we.workout_id and w.deleted_at is null
        where w.user_id = v_rec.user_id and w.local_date = v_date and we.deleted_at is null
        union
        select distinct lower(trim(ex.name)) as ename
        from public.user_workout_plans up
        join public.plan_days pd on pd.plan_id = up.id and pd.weekday = v_weekday and not pd.is_rest
        join public.plan_exercises pe on pe.plan_day_id = pd.id
        join public.exercises ex on ex.id = pe.exercise_id
        where up.user_id = v_rec.user_id and up.status = 'active'
      ) u;

      v_completed_var := coalesce(v_completed_var, 0);
      v_total_var := greatest(coalesce(v_total_var, 0), coalesce(v_planned_var, 0), v_completed_var);
    end if;

    v_members := v_members || jsonb_build_object(
      'user_id', v_rec.user_id,
      'username', v_rec.username,
      'display_name', v_rec.display_name,
      'role', v_rec.role,
      'is_self', v_is_self,
      'avatar_url', v_rec.avatar_url,
      'goal', v_goal.goal,
      'weekly_rate_kg', v_goal.weekly_rate_kg,
      'height_cm', case when v_share_height then v_rec.height_cm else null end,
      'weight_kg', case when v_share_weight then v_goal.current_weight_kg else null end,
      'steps', case when v_share_steps then jsonb_build_object('value', v_steps, 'target', coalesce(v_goal.step_goal, 8000)) else null end,
      'workout', case when v_share_workouts then jsonb_build_object('completed', v_completed_var, 'total', v_total_var) else null end,
      'nutrition', case when v_share_macros then jsonb_build_object(
        'calories', v_cal,
        'calorie_target', coalesce(v_goal.daily_calorie_target, 0),
        'protein', v_prot,
        'protein_target', coalesce(v_goal.protein_grams, 0),
        'carbs', v_carbs,
        'carbs_target', coalesce(v_goal.carb_grams, 0),
        'fat', v_fat,
        'fat_target', coalesce(v_goal.fat_grams, 0),
        'fiber', v_fiber
      ) else null end,
      'water', case when v_share_water then jsonb_build_object('ml', v_water, 'target_ml', coalesce(v_goal.water_ml_goal, 2500)) else null end
    );
  end loop;

  return jsonb_build_object(
    'room_id', p_room_id,
    'local_date', v_date,
    'members', v_members
  );
end;
$$;

revoke all on function public.get_squad_daily_matrix(uuid, text) from public, anon;
grant execute on function public.get_squad_daily_matrix(uuid, text) to authenticated;

-- =============================================================================
-- 2. get_partner_workout_day (real completed & pending exercise variations)
-- =============================================================================
create or replace function public.get_partner_workout_day(
  p_room_id uuid,
  p_member_id uuid,
  p_local_date text default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_member public.room_members;
  v_profile public.profiles;
  v_tz text := 'UTC';
  v_date text;
  v_weekday integer;
  v_is_self boolean;
  v_share boolean;
  v_completed jsonb := '[]'::jsonb;
  v_pending jsonb := '[]'::jsonb;
  v_done_count integer := 0;
  v_pend_count integer := 0;
begin
  if v_uid is null then raise exception 'UNAUTHENTICATED'; end if;
  perform public.assert_squad_access(p_room_id);

  select * into v_member
  from public.room_members
  where room_id = p_room_id and user_id = p_member_id and status in ('active', 'paused', 'locked');
  if not found then raise exception 'MEMBER_NOT_FOUND'; end if;

  v_is_self := (v_uid = p_member_id);
  if not v_is_self and exists (
    select 1 from public.blocks b
    where (b.blocker_id = v_uid and b.blocked_id = p_member_id)
       or (b.blocker_id = p_member_id and b.blocked_id = v_uid)
  ) then
    raise exception 'MEMBER_NOT_FOUND';
  end if;

  select * into v_profile from public.profiles where id = p_member_id;
  v_tz := coalesce(nullif(trim(v_profile.timezone), ''), 'UTC');
  v_date := coalesce(nullif(trim(p_local_date), ''), to_char(now() at time zone v_tz, 'YYYY-MM-DD'));
  if v_date !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'INVALID_DATE'; end if;
  v_weekday := extract(isodow from v_date::date)::integer;

  v_share := v_is_self or coalesce((v_member.privacy_settings->>'share_logged_workouts')::boolean, true);
  if not v_share then
    return jsonb_build_object(
      'hidden', true,
      'local_date', v_date,
      'member_name', coalesce(nullif(trim(v_profile.nickname), ''), v_profile.username),
      'completed_count', 0,
      'total_count', 0,
      'completed', '[]'::jsonb,
      'pending', '[]'::jsonb
    );
  end if;

  -- Completed logged exercise variations with per-set breakdown
  select coalesce(jsonb_agg(item order by item->>'exercise_name' asc), '[]'::jsonb)
  into v_completed
  from (
    select jsonb_build_object(
      'exercise_name', we.exercise_name,
      'workout_id', w.id,
      'workout_type', w.type,
      'sets_count', (
        select count(*)::integer from public.workout_sets ws
        where ws.workout_exercise_id = we.id and ws.deleted_at is null and ws.completed = true
      ),
      'reps_sample', (
        select ws.reps from public.workout_sets ws
        where ws.workout_exercise_id = we.id and ws.deleted_at is null and ws.completed = true and not ws.is_warmup
        order by ws.set_number asc limit 1
      ),
      'weight_kg_sample', (
        select ws.weight_kg from public.workout_sets ws
        where ws.workout_exercise_id = we.id and ws.deleted_at is null and ws.completed = true and not ws.is_warmup
        order by ws.set_number asc limit 1
      ),
      'sets', coalesce((
        select jsonb_agg(jsonb_build_object(
          'set_number', ws.set_number,
          'reps', ws.reps,
          'weight_kg', ws.weight_kg,
          'is_warmup', ws.is_warmup,
          'completed', ws.completed
        ) order by ws.set_number asc)
        from public.workout_sets ws
        where ws.workout_exercise_id = we.id and ws.deleted_at is null
      ), '[]'::jsonb)
    ) as item
    from public.workout_exercises we
    join public.workouts w on w.id = we.workout_id and w.deleted_at is null
    where w.user_id = p_member_id
      and w.local_date = v_date
      and we.deleted_at is null
      and (
        exists (
          select 1 from public.workout_sets ws
          where ws.workout_exercise_id = we.id and ws.deleted_at is null and ws.completed = true
        )
        or w.type in ('cardio', 'walk_run')
      )
  ) c;

  -- Pending = incomplete logged exercises on v_date + planned exercises not yet completed
  select coalesce(jsonb_agg(pitem order by pitem->>'exercise_name' asc), '[]'::jsonb)
  into v_pending
  from (
    select distinct on (lower(trim(ename)))
      jsonb_build_object(
        'exercise_name', ename,
        'target_sets', t_sets,
        'target_reps', t_reps,
        'target_weight_kg', t_weight
      ) as pitem
    from (
      select
        we.exercise_name as ename,
        we.target_sets as t_sets,
        we.target_reps as t_reps,
        we.target_weight_kg as t_weight
      from public.workout_exercises we
      join public.workouts w on w.id = we.workout_id and w.deleted_at is null
      where w.user_id = p_member_id
        and w.local_date = v_date
        and we.deleted_at is null
        and w.type not in ('cardio', 'walk_run')
        and not exists (
          select 1 from public.workout_sets ws
          where ws.workout_exercise_id = we.id and ws.deleted_at is null and ws.completed = true
        )
      union all
      select
        ex.name as ename,
        pe.target_sets as t_sets,
        pe.target_reps as t_reps,
        pe.target_weight_kg as t_weight
      from public.user_workout_plans up
      join public.plan_days pd on pd.plan_id = up.id and pd.weekday = v_weekday and not pd.is_rest
      join public.plan_exercises pe on pe.plan_day_id = pd.id
      join public.exercises ex on ex.id = pe.exercise_id
      where up.user_id = p_member_id
        and up.status = 'active'
        and not exists (
          select 1
          from public.workout_exercises we2
          join public.workouts w2 on w2.id = we2.workout_id and w2.deleted_at is null
          join public.workout_sets ws2 on ws2.workout_exercise_id = we2.id and ws2.deleted_at is null and ws2.completed = true
          where w2.user_id = p_member_id
            and w2.local_date = v_date
            and we2.deleted_at is null
            and lower(trim(we2.exercise_name)) = lower(trim(ex.name))
        )
    ) raw_pending
  ) p;

  v_done_count := jsonb_array_length(v_completed);
  v_pend_count := jsonb_array_length(v_pending);

  return jsonb_build_object(
    'hidden', false,
    'local_date', v_date,
    'member_name', coalesce(nullif(trim(v_profile.nickname), ''), v_profile.username),
    'completed_count', v_done_count,
    'total_count', v_done_count + v_pend_count,
    'completed', v_completed,
    'pending', v_pending
  );
end;
$$;

revoke all on function public.get_partner_workout_day(uuid, uuid, text) from public, anon;
grant execute on function public.get_partner_workout_day(uuid, uuid, text) to authenticated;

-- =============================================================================
-- 3. get_squad_member_history (strict per-category privacy enforcement)
-- =============================================================================
create or replace function public.get_squad_member_history(
  p_room_id uuid,
  p_member_id uuid,
  p_category text,
  p_local_date text default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_member public.room_members;
  v_profile public.profiles;
  v_goal public.goal_profiles;
  v_tz text := 'UTC';
  v_date text;
  v_is_self boolean;
  v_priv jsonb;
  v_steps integer := 0;
  v_recent_steps jsonb := '[]'::jsonb;
  v_cal numeric := 0;
  v_prot numeric := 0;
  v_carbs numeric := 0;
  v_fat numeric := 0;
  v_fiber numeric := 0;
  v_food_items jsonb := '[]'::jsonb;
  v_water_total integer := 0;
  v_water_entries jsonb := '[]'::jsonb;
begin
  if v_uid is null then raise exception 'UNAUTHENTICATED'; end if;
  if p_category not in ('steps', 'workout', 'food', 'water') then
    raise exception 'INVALID_CATEGORY';
  end if;
  perform public.assert_squad_access(p_room_id);

  select * into v_member
  from public.room_members
  where room_id = p_room_id and user_id = p_member_id and status in ('active', 'paused', 'locked');
  if not found then raise exception 'MEMBER_NOT_FOUND'; end if;

  v_is_self := (v_uid = p_member_id);
  if not v_is_self and exists (
    select 1 from public.blocks b
    where (b.blocker_id = v_uid and b.blocked_id = p_member_id)
       or (b.blocker_id = p_member_id and b.blocked_id = v_uid)
  ) then
    raise exception 'MEMBER_NOT_FOUND';
  end if;

  select * into v_profile from public.profiles where id = p_member_id;
  v_tz := coalesce(nullif(trim(v_profile.timezone), ''), 'UTC');
  v_date := coalesce(nullif(trim(p_local_date), ''), to_char(now() at time zone v_tz, 'YYYY-MM-DD'));
  if v_date !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'INVALID_DATE'; end if;

  v_priv := coalesce(v_member.privacy_settings, '{}'::jsonb);

  select * into v_goal
  from public.goal_profiles
  where user_id = p_member_id
  order by effective_from desc, created_at desc
  limit 1;

  if p_category = 'workout' then
    return public.get_partner_workout_day(p_room_id, p_member_id, v_date);
  end if;

  if p_category = 'steps' then
    if not (v_is_self or coalesce((v_priv->>'share_steps')::boolean, true)) then
      return jsonb_build_object('hidden', true, 'category', 'steps', 'local_date', v_date);
    end if;
    select coalesce(steps, 0)::integer into v_steps
    from public.activity_days
    where user_id = p_member_id and local_date = v_date and deleted_at is null
    limit 1;

    select coalesce(jsonb_agg(jsonb_build_object(
      'local_date', d.local_date,
      'steps', d.steps,
      'target', coalesce(v_goal.step_goal, 8000)
    ) order by d.local_date desc), '[]'::jsonb)
    into v_recent_steps
    from (
      select local_date, steps
      from public.activity_days
      where user_id = p_member_id
        and deleted_at is null
        and local_date <= v_date
      order by local_date desc
      limit 14
    ) d;

    return jsonb_build_object(
      'hidden', false,
      'category', 'steps',
      'local_date', v_date,
      'steps', coalesce(v_steps, 0),
      'target', coalesce(v_goal.step_goal, 8000),
      'recent_days', v_recent_steps
    );
  end if;

  if p_category = 'food' then
    if not (v_is_self or coalesce((v_priv->>'share_logged_food')::boolean, true)) then
      return jsonb_build_object('hidden', true, 'category', 'food', 'local_date', v_date);
    end if;
    select
      round(coalesce(sum(calories), 0)::numeric, 0),
      round(coalesce(sum(protein), 0)::numeric, 1),
      round(coalesce(sum(carbs), 0)::numeric, 1),
      round(coalesce(sum(fat), 0)::numeric, 1),
      round(coalesce(sum(fiber), 0)::numeric, 1)
    into v_cal, v_prot, v_carbs, v_fat, v_fiber
    from public.food_entries
    where user_id = p_member_id and local_date = v_date::date and deleted_at is null;

    select coalesce(jsonb_agg(jsonb_build_object(
      'id', fe.id,
      'food_name', fe.food_name,
      'brand_name', fe.brand_name,
      'meal_section', fe.meal_section,
      'quantity', fe.quantity,
      'unit', fe.unit,
      'calories', round(coalesce(fe.calories, 0)::numeric, 0),
      'protein', round(coalesce(fe.protein, 0)::numeric, 1),
      'carbs', round(coalesce(fe.carbs, 0)::numeric, 1),
      'fat', round(coalesce(fe.fat, 0)::numeric, 1),
      'fiber', round(coalesce(fe.fiber, 0)::numeric, 1),
      'logged_at', fe.logged_at
    ) order by fe.logged_at asc), '[]'::jsonb)
    into v_food_items
    from public.food_entries fe
    where fe.user_id = p_member_id and fe.local_date = v_date::date and fe.deleted_at is null;

    return jsonb_build_object(
      'hidden', false,
      'category', 'food',
      'local_date', v_date,
      'calories', coalesce(v_cal, 0),
      'calorie_target', coalesce(v_goal.daily_calorie_target, 0),
      'protein', coalesce(v_prot, 0),
      'protein_target', coalesce(v_goal.protein_grams, 0),
      'carbs', coalesce(v_carbs, 0),
      'carbs_target', coalesce(v_goal.carb_grams, 0),
      'fat', coalesce(v_fat, 0),
      'fat_target', coalesce(v_goal.fat_grams, 0),
      'fiber', coalesce(v_fiber, 0),
      'items', v_food_items
    );
  end if;

  -- p_category = 'water'
  if not (v_is_self or coalesce((v_priv->>'share_water')::boolean, true)) then
    return jsonb_build_object('hidden', true, 'category', 'water', 'local_date', v_date);
  end if;

  select coalesce(sum(amount_ml), 0)::integer into v_water_total
  from public.water_logs
  where user_id = p_member_id and local_date = v_date and deleted_at is null;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', wl.id,
    'amount_ml', wl.amount_ml,
    'logged_at', wl.logged_at
  ) order by wl.logged_at asc), '[]'::jsonb)
  into v_water_entries
  from public.water_logs wl
  where wl.user_id = p_member_id and wl.local_date = v_date and wl.deleted_at is null;

  return jsonb_build_object(
    'hidden', false,
    'category', 'water',
    'local_date', v_date,
    'total_ml', coalesce(v_water_total, 0),
    'target_ml', coalesce(v_goal.water_ml_goal, 2500),
    'entries', v_water_entries
  );
end;
$$;

revoke all on function public.get_squad_member_history(uuid, uuid, text, text) from public, anon;
grant execute on function public.get_squad_member_history(uuid, uuid, text, text) to authenticated;

-- =============================================================================
-- 4. Fix food_entries.local_date (date vs text) inside get_partner_profile_dashboard
-- =============================================================================
create or replace function public.get_partner_profile_dashboard(
  p_room_id uuid,
  p_member_id uuid,
  p_local_date text default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_is_self boolean;
  v_member public.room_members;
  v_profile public.profiles;
  v_goal public.goal_profiles;
  v_tz text;
  v_date text;
  v_priv jsonb;

  v_share_weight boolean;
  v_share_height boolean;
  v_share_macros boolean;
  v_share_steps boolean;
  v_share_water boolean;
  v_share_food boolean;
  v_share_workouts boolean;
  v_share_weight_prog boolean;
  v_share_nutrition_prog boolean;
  v_share_workout_prog boolean;
  v_share_photos boolean;

  v_cal numeric := 0;
  v_prot numeric := 0;
  v_carbs numeric := 0;
  v_fat numeric := 0;
  v_fiber numeric := 0;
  v_steps integer := 0;
  v_water integer := 0;

  v_food_items jsonb := '[]'::jsonb;
  v_workout_items jsonb := '[]'::jsonb;
  v_weight_history jsonb := '[]'::jsonb;
  v_start_weight numeric := null;
  v_current_weight numeric := null;
  v_nutrition_trend jsonb := '[]'::jsonb;
  v_workout_freq_30d integer := 0;
  v_workout_total integer := 0;
  v_recent_exercises jsonb := '[]'::jsonb;
begin
  if v_uid is null then raise exception 'UNAUTHENTICATED'; end if;
  perform public.assert_squad_access(p_room_id);

  select * into v_member
  from public.room_members
  where room_id = p_room_id
    and user_id = p_member_id
    and status in ('active', 'paused', 'locked');
  if not found then
    raise exception 'MEMBER_NOT_FOUND';
  end if;

  v_is_self := (v_uid = p_member_id);
  if not v_is_self and exists (
    select 1 from public.blocks b
    where (b.blocker_id = v_uid and b.blocked_id = p_member_id)
       or (b.blocker_id = p_member_id and b.blocked_id = v_uid)
  ) then
    raise exception 'MEMBER_NOT_FOUND';
  end if;

  select * into v_profile from public.profiles where id = p_member_id;
  v_tz := coalesce(nullif(trim(v_profile.timezone), ''), 'UTC');
  v_date := coalesce(nullif(trim(p_local_date), ''), to_char(now() at time zone v_tz, 'YYYY-MM-DD'));

  select * into v_goal
  from public.goal_profiles
  where user_id = p_member_id
  order by effective_from desc, created_at desc
  limit 1;

  v_priv := coalesce(v_member.privacy_settings, '{}'::jsonb);
  v_share_weight := v_is_self or coalesce((v_priv->>'share_weight_number')::boolean, false);
  v_share_height := v_is_self or coalesce((v_priv->>'share_height')::boolean, false);
  v_share_macros := v_is_self or coalesce((v_priv->>'share_nutrition_macros')::boolean, true);
  v_share_steps := v_is_self or coalesce((v_priv->>'share_steps')::boolean, true);
  v_share_water := v_is_self or coalesce((v_priv->>'share_water')::boolean, true);
  v_share_food := v_is_self or coalesce((v_priv->>'share_logged_food')::boolean, true);
  v_share_workouts := v_is_self or coalesce((v_priv->>'share_logged_workouts')::boolean, true);
  v_share_weight_prog := v_is_self or coalesce((v_priv->>'share_weight_progress')::boolean, false);
  v_share_nutrition_prog := v_is_self or coalesce((v_priv->>'share_nutrition_progress')::boolean, true);
  v_share_workout_prog := v_is_self or coalesce((v_priv->>'share_workout_progress')::boolean, true);
  v_share_photos := v_is_self or coalesce((v_priv->>'share_progress_photos')::boolean, false);

  if v_share_macros then
    select
      coalesce(sum(calories), 0),
      coalesce(sum(protein), 0),
      coalesce(sum(carbs), 0),
      coalesce(sum(fat), 0),
      coalesce(sum(fiber), 0)
    into v_cal, v_prot, v_carbs, v_fat, v_fiber
    from public.food_entries
    where user_id = p_member_id and local_date = v_date::date and deleted_at is null;
  end if;

  if v_share_steps then
    select coalesce(steps, 0) into v_steps
    from public.activity_days
    where user_id = p_member_id and local_date = v_date and deleted_at is null
    limit 1;
  end if;

  if v_share_water then
    select coalesce(sum(amount_ml), 0)::integer into v_water
    from public.water_logs
    where user_id = p_member_id and local_date = v_date and deleted_at is null;
  end if;

  if v_share_food then
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', fe.id,
      'food_name', fe.food_name,
      'brand_name', fe.brand_name,
      'meal_section', fe.meal_section,
      'quantity', fe.quantity,
      'unit', fe.unit,
      'calories', fe.calories,
      'protein', fe.protein,
      'carbs', fe.carbs,
      'fat', fe.fat,
      'fiber', fe.fiber,
      'local_date', fe.local_date::text,
      'logged_at', fe.logged_at
    ) order by fe.logged_at desc), '[]'::jsonb)
    into v_food_items
    from (
      select * from public.food_entries
      where user_id = p_member_id and local_date = v_date::date and deleted_at is null
      order by logged_at desc
      limit 100
    ) fe;
  end if;

  if v_share_workouts then
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', w.id,
      'name', coalesce(nullif(trim(w.name), ''), initcap(replace(w.type, '_', ' '))),
      'type', w.type,
      'duration_minutes', w.duration_minutes,
      'local_date', w.local_date,
      'created_at', w.created_at,
      'exercises', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', we.id,
          'exercise_name', we.exercise_name,
          'sets', coalesce((
            select jsonb_agg(jsonb_build_object(
              'set_number', ws.set_number,
              'reps', ws.reps,
              'weight_kg', ws.weight_kg,
              'completed', ws.completed,
              'is_warmup', ws.is_warmup
            ) order by ws.set_number asc)
            from public.workout_sets ws
            where ws.workout_exercise_id = we.id and ws.deleted_at is null
          ), '[]'::jsonb)
        ) order by we.order_in_workout asc, we.position asc)
        from public.workout_exercises we
        where we.workout_id = w.id and we.deleted_at is null
      ), '[]'::jsonb)
    ) order by w.local_date desc, w.created_at desc), '[]'::jsonb)
    into v_workout_items
    from (
      select * from public.workouts
      where user_id = p_member_id and deleted_at is null
      order by local_date desc, created_at desc
      limit 20
    ) w;
  end if;

  if v_share_weight_prog then
    select
      coalesce(jsonb_agg(jsonb_build_object(
        'local_date', wl.local_date,
        'weight_kg', wl.weight_kg
      ) order by wl.local_date asc), '[]'::jsonb)
    into v_weight_history
    from (
      select distinct on (local_date) local_date, weight_kg
      from public.weight_logs
      where user_id = p_member_id and deleted_at is null
      order by local_date desc, logged_at desc
      limit 60
    ) wl;

    select weight_kg into v_start_weight
    from public.weight_logs
    where user_id = p_member_id and deleted_at is null
    order by local_date asc, logged_at asc
    limit 1;

    select weight_kg into v_current_weight
    from public.weight_logs
    where user_id = p_member_id and deleted_at is null
    order by local_date desc, logged_at desc
    limit 1;

    v_start_weight := coalesce(v_start_weight, v_goal.current_weight_kg);
    v_current_weight := coalesce(v_current_weight, v_goal.current_weight_kg);
  end if;

  if v_share_nutrition_prog then
    select coalesce(jsonb_agg(jsonb_build_object(
      'local_date', d.local_date::text,
      'calories', d.calories,
      'protein', d.protein,
      'carbs', d.carbs,
      'fat', d.fat
    ) order by d.local_date asc), '[]'::jsonb)
    into v_nutrition_trend
    from (
      select
        local_date,
        round(coalesce(sum(calories), 0)::numeric, 1) as calories,
        round(coalesce(sum(protein), 0)::numeric, 1) as protein,
        round(coalesce(sum(carbs), 0)::numeric, 1) as carbs,
        round(coalesce(sum(fat), 0)::numeric, 1) as fat
      from public.food_entries
      where user_id = p_member_id
        and deleted_at is null
        and local_date >= (v_date::date - 13)
        and local_date <= v_date::date
      group by local_date
      order by local_date asc
    ) d;
  end if;

  if v_share_workout_prog then
    select count(*)::integer into v_workout_total
    from public.workouts
    where user_id = p_member_id and deleted_at is null;

    select count(*)::integer into v_workout_freq_30d
    from public.workouts
    where user_id = p_member_id
      and deleted_at is null
      and local_date >= to_char((v_date::date - 29), 'YYYY-MM-DD')
      and local_date <= v_date;

    select coalesce(jsonb_agg(jsonb_build_object(
      'exercise_name', ex.exercise_name,
      'sessions', ex.sessions,
      'max_weight_kg', ex.max_weight_kg,
      'last_date', ex.last_date
    ) order by ex.last_date desc, ex.sessions desc), '[]'::jsonb)
    into v_recent_exercises
    from (
      select
        we.exercise_name,
        count(distinct we.workout_id)::integer as sessions,
        max(ws.weight_kg) as max_weight_kg,
        max(w.local_date) as last_date
      from public.workout_exercises we
      join public.workouts w on w.id = we.workout_id and w.deleted_at is null
      left join public.workout_sets ws on ws.workout_exercise_id = we.id and ws.deleted_at is null and ws.completed = true
      where we.user_id = p_member_id and we.deleted_at is null
      group by we.exercise_name
      order by max(w.local_date) desc, count(distinct we.workout_id) desc
      limit 12
    ) ex;
  end if;

  return jsonb_build_object(
    'is_self', v_is_self,
    'local_date', v_date,
    'profile', jsonb_build_object(
      'user_id', p_member_id,
      'nickname', coalesce(nullif(trim(v_profile.nickname), ''), v_profile.username),
      'username', v_profile.username,
      'goal', v_goal.goal,
      'weekly_rate_kg', v_goal.weekly_rate_kg,
      'height_cm', case when v_share_height then v_profile.height_cm else null end,
      'current_weight_kg', case when v_share_weight then coalesce(v_current_weight, v_goal.current_weight_kg) else null end
    ),
    'permissions', jsonb_build_object(
      'share_weight', v_share_weight,
      'share_height', v_share_height,
      'share_nutrition_macros', v_share_macros,
      'share_steps', v_share_steps,
      'share_water', v_share_water,
      'share_logged_food', v_share_food,
      'share_logged_workouts', v_share_workouts,
      'share_weight_progress', v_share_weight_prog,
      'share_nutrition_progress', v_share_nutrition_prog,
      'share_workout_progress', v_share_workout_prog,
      'share_progress_photos', v_share_photos
    ),
    'dashboard', jsonb_build_object(
      'nutrition', case when v_share_macros then jsonb_build_object(
        'calories', round(v_cal::numeric, 0),
        'calorie_target', coalesce(v_goal.daily_calorie_target, 0),
        'protein', round(v_prot::numeric, 1),
        'protein_target', coalesce(v_goal.protein_grams, 0),
        'carbs', round(v_carbs::numeric, 1),
        'carbs_target', coalesce(v_goal.carb_grams, 0),
        'fat', round(v_fat::numeric, 1),
        'fat_target', coalesce(v_goal.fat_grams, 0),
        'fiber', round(v_fiber::numeric, 1)
      ) else null end,
      'steps', case when v_share_steps then jsonb_build_object(
        'count', coalesce(v_steps, 0),
        'target', coalesce(v_goal.step_goal, 8000)
      ) else null end,
      'water', case when v_share_water then jsonb_build_object(
        'ml', coalesce(v_water, 0),
        'target_ml', coalesce(v_goal.water_ml_goal, 2500)
      ) else null end
    ),
    'logged_food', case when v_share_food then v_food_items else null end,
    'logged_workouts', case when v_share_workouts then v_workout_items else null end,
    'weight_progress', case when v_share_weight_prog then jsonb_build_object(
      'starting_weight_kg', v_start_weight,
      'current_weight_kg', v_current_weight,
      'goal_weight_kg', v_goal.target_weight_kg,
      'history', v_weight_history
    ) else null end,
    'nutrition_progress', case when v_share_nutrition_prog then v_nutrition_trend else null end,
    'workout_progress', case when v_share_workout_prog then jsonb_build_object(
      'total_workouts', v_workout_total,
      'workouts_last_30d', v_workout_freq_30d,
      'exercises', v_recent_exercises
    ) else null end,
    'progress_photos', case when v_share_photos then jsonb_build_object(
      'cloud_sync_supported', false,
      'items', '[]'::jsonb
    ) else null end
  );
end;
$$;

revoke all on function public.get_partner_profile_dashboard(uuid, uuid, text) from public, anon;
grant execute on function public.get_partner_profile_dashboard(uuid, uuid, text) to authenticated;

notify pgrst, 'reload schema';
