-- 1) Privacy-safe real-time sync signals so partners receive instant step/water/food/workout updates
--    without ever granting direct SELECT on another user's base health tables.
-- 2) Granular 9-switch partner privacy settings stored in room_members.privacy_settings
--    (preserving existing share_height & share_weight_number flags).
-- 3) Secure SECURITY DEFINER RPC get_partner_profile_dashboard() enforcing every switch server-side.

-- =============================================================================
-- 1. partner_sync_signals (zero health values — only user_id, topic, updated_at)
-- =============================================================================
create table if not exists public.partner_sync_signals (
  user_id uuid not null references auth.users(id) on delete cascade,
  topic text not null check (topic in ('steps', 'water', 'food', 'workouts', 'weight')),
  updated_at timestamptz not null default now(),
  primary key (user_id, topic)
);

alter table public.partner_sync_signals enable row level security;

drop policy if exists partner_sync_signals_select on public.partner_sync_signals;
create policy partner_sync_signals_select on public.partner_sync_signals
  for select to authenticated
  using (
    user_id = auth.uid()
    or (
      exists (
        select 1
        from public.room_members me
        join public.room_members them
          on them.room_id = me.room_id
        join public.rooms r
          on r.id = me.room_id
        where me.user_id = auth.uid()
          and them.user_id = partner_sync_signals.user_id
          and me.status = 'active'
          and them.status = 'active'
          and r.state <> 'archived'
          and public.room_is_usable(r.id)
      )
      and not exists (
        select 1 from public.blocks b
        where (b.blocker_id = auth.uid() and b.blocked_id = partner_sync_signals.user_id)
           or (b.blocker_id = partner_sync_signals.user_id and b.blocked_id = auth.uid())
      )
    )
  );

create or replace function public.touch_partner_sync_signal()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := coalesce(new.user_id, old.user_id);
  v_topic text := tg_argv[0];
begin
  if v_user_id is not null and v_topic is not null then
    insert into public.partner_sync_signals(user_id, topic, updated_at)
    values (v_user_id, v_topic, now())
    on conflict (user_id, topic) do update
      set updated_at = excluded.updated_at;
  end if;
  return coalesce(new, old);
end;
$$;

drop trigger if exists trg_sync_signal_steps on public.activity_days;
create trigger trg_sync_signal_steps
  after insert or update on public.activity_days
  for each row execute function public.touch_partner_sync_signal('steps');

drop trigger if exists trg_sync_signal_water on public.water_logs;
create trigger trg_sync_signal_water
  after insert or update on public.water_logs
  for each row execute function public.touch_partner_sync_signal('water');

drop trigger if exists trg_sync_signal_food on public.food_entries;
create trigger trg_sync_signal_food
  after insert or update on public.food_entries
  for each row execute function public.touch_partner_sync_signal('food');

drop trigger if exists trg_sync_signal_workouts on public.workouts;
create trigger trg_sync_signal_workouts
  after insert or update on public.workouts
  for each row execute function public.touch_partner_sync_signal('workouts');

drop trigger if exists trg_sync_signal_weight on public.weight_logs;
create trigger trg_sync_signal_weight
  after insert or update on public.weight_logs
  for each row execute function public.touch_partner_sync_signal('weight');

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'partner_sync_signals'
    ) then
      alter publication supabase_realtime add table public.partner_sync_signals;
    end if;
  end if;
end $$;

-- =============================================================================
-- 2. Granular 9-switch partner privacy settings (stored in room_members.privacy_settings)
-- =============================================================================
create or replace function public.default_privacy_settings()
returns jsonb
language sql
immutable
security definer
set search_path = public, pg_temp
as $$
  select (public.legacy_privacy_defaults() - array['share_focus_status','share_focus_label','focus_status','focus_label'])
    || jsonb_build_object(
      'share_height', false,
      'share_nutrition_macros', true,
      'share_logged_food', true,
      'share_logged_workouts', true,
      'share_nutrition_progress', true,
      'share_workout_progress', true,
      'share_progress_photos', false
    );
$$;

create or replace function public.sanitize_privacy_settings(p_settings jsonb)
returns jsonb
language sql
immutable
security definer
set search_path = public, pg_temp
as $$
  select (public.legacy_privacy_sanitize(p_settings) - array['share_focus_status','share_focus_label','focus_status','focus_label'])
    || jsonb_build_object(
      'share_height', case when p_settings is not null and jsonb_typeof(p_settings->'share_height') = 'boolean' then (p_settings->>'share_height')::boolean else false end,
      'share_nutrition_macros', case when p_settings is not null and jsonb_typeof(p_settings->'share_nutrition_macros') = 'boolean' then (p_settings->>'share_nutrition_macros')::boolean else true end,
      'share_logged_food', case when p_settings is not null and jsonb_typeof(p_settings->'share_logged_food') = 'boolean' then (p_settings->>'share_logged_food')::boolean else true end,
      'share_logged_workouts', case when p_settings is not null and jsonb_typeof(p_settings->'share_logged_workouts') = 'boolean' then (p_settings->>'share_logged_workouts')::boolean else true end,
      'share_nutrition_progress', case when p_settings is not null and jsonb_typeof(p_settings->'share_nutrition_progress') = 'boolean' then (p_settings->>'share_nutrition_progress')::boolean else true end,
      'share_workout_progress', case when p_settings is not null and jsonb_typeof(p_settings->'share_workout_progress') = 'boolean' then (p_settings->>'share_workout_progress')::boolean else true end,
      'share_progress_photos', case when p_settings is not null and jsonb_typeof(p_settings->'share_progress_photos') = 'boolean' then (p_settings->>'share_progress_photos')::boolean else false end
    );
$$;

create or replace function public.get_partner_privacy_settings(p_room_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_raw jsonb;
begin
  perform public.assert_squad_access(p_room_id);
  select privacy_settings into v_raw
  from public.room_members
  where room_id = p_room_id and user_id = auth.uid();
  return jsonb_build_object(
    'share_weight', coalesce((v_raw->>'share_weight_number')::boolean, true),
    'share_height', coalesce((v_raw->>'share_height')::boolean, false),
    'share_nutrition_macros', coalesce((v_raw->>'share_nutrition_macros')::boolean, true),
    'share_steps', coalesce((v_raw->>'share_steps')::boolean, true),
    'share_water', coalesce((v_raw->>'share_water')::boolean, true),
    'share_logged_food', coalesce((v_raw->>'share_logged_food')::boolean, true),
    'share_logged_workouts', coalesce((v_raw->>'share_logged_workouts')::boolean, true),
    'share_weight_progress', coalesce((v_raw->>'share_weight_progress')::boolean, false),
    'share_nutrition_progress', coalesce((v_raw->>'share_nutrition_progress')::boolean, true),
    'share_workout_progress', coalesce((v_raw->>'share_workout_progress')::boolean, true),
    'share_progress_photos', coalesce((v_raw->>'share_progress_photos')::boolean, false)
  );
end;
$$;

create or replace function public.set_partner_privacy_settings(p_room_id uuid, p_settings jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_patch jsonb := '{}'::jsonb;
  v_key text;
  v_allowed text[] := array[
    'share_weight', 'share_height',
    'share_nutrition_macros', 'share_steps', 'share_water',
    'share_logged_food', 'share_logged_workouts',
    'share_weight_progress', 'share_nutrition_progress',
    'share_workout_progress', 'share_progress_photos'
  ];
begin
  perform public.assert_squad_access(p_room_id);
  if p_settings is null or jsonb_typeof(p_settings) <> 'object' then
    raise exception 'INVALID_INPUT';
  end if;
  foreach v_key in array v_allowed loop
    if p_settings ? v_key then
      if jsonb_typeof(p_settings->v_key) <> 'boolean' then
        raise exception 'INVALID_INPUT';
      end if;
      if v_key = 'share_weight' then
        v_patch := v_patch || jsonb_build_object('share_weight_number', (p_settings->>v_key)::boolean);
      else
        v_patch := v_patch || jsonb_build_object(v_key, (p_settings->>v_key)::boolean);
      end if;
    end if;
  end loop;
  update public.room_members
  set privacy_settings = coalesce(privacy_settings, '{}'::jsonb) || v_patch,
      updated_at = now()
  where room_id = p_room_id and user_id = auth.uid();
  return public.get_partner_privacy_settings(p_room_id);
end;
$$;

revoke all on function public.get_partner_privacy_settings(uuid) from public, anon;
grant execute on function public.get_partner_privacy_settings(uuid) to authenticated;
revoke all on function public.set_partner_privacy_settings(uuid, jsonb) from public, anon;
grant execute on function public.set_partner_privacy_settings(uuid, jsonb) to authenticated;

-- =============================================================================
-- 3. Secure RPC: get_partner_profile_dashboard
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
  v_share_weight := v_is_self or coalesce((v_priv->>'share_weight_number')::boolean, true);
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
    where user_id = p_member_id and local_date = v_date and deleted_at is null;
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
      'local_date', fe.local_date,
      'logged_at', fe.logged_at
    ) order by fe.logged_at desc), '[]'::jsonb)
    into v_food_items
    from (
      select * from public.food_entries
      where user_id = p_member_id and local_date = v_date and deleted_at is null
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
      'local_date', d.local_date,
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
        and local_date >= to_char((v_date::date - 13), 'YYYY-MM-DD')
        and local_date <= v_date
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
