-- Each direction belongs to one accepted request. Reconnecting starts private.
create table public.friend_progress_permissions (
  request_id uuid not null references public.friend_requests(id) on delete cascade,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  fields text[] not null default '{}',
  revision uuid not null,
  updated_at timestamptz not null default now(),
  primary key (request_id,owner_id),
  check (fields <@ array['height','weight','goal','nutrition','meals','workouts','steps','water'])
);
alter table public.friend_progress_permissions enable row level security;
create policy friend_permissions_rpc_only on public.friend_progress_permissions
 for all to authenticated using(false) with check(false);
revoke all on public.friend_progress_permissions from public,anon,authenticated;

create function public.friend_progress_request(p_friend uuid)
returns uuid language sql stable security definer set search_path=public,pg_temp as $$
 select id from public.friend_requests where auth.uid() is not null and p_friend<>auth.uid()
   and pair_low=least(auth.uid(),p_friend) and pair_high=greatest(auth.uid(),p_friend)
   and status='accepted' and not exists (
     select 1 from public.blocks where (blocker_id=auth.uid() and blocked_id=p_friend)
       or (blocker_id=p_friend and blocked_id=auth.uid()))
$$;
revoke all on function public.friend_progress_request(uuid) from public,anon,authenticated;

create function public.set_friend_progress(p_friend uuid,p_request uuid,p_fields text[],p_revision uuid,p_previous uuid)
returns uuid language plpgsql security definer set search_path=public,pg_temp as $$
declare current_row public.friend_progress_permissions;
begin
 perform 1 from public.friend_requests where id=p_request for update;
 if p_request is null or public.friend_progress_request(p_friend) is distinct from p_request then
   raise exception 'FRIEND_UNAVAILABLE';
 end if;
 select * into current_row from public.friend_progress_permissions
 where owner_id=auth.uid() and request_id=p_request;
 if current_row.revision=p_revision and current_row.fields=p_fields then return p_revision; end if;
 if current_row.revision is distinct from p_previous or p_revision=p_previous then
   raise exception 'SHARING_CHANGED';
 end if;
 insert into public.friend_progress_permissions(request_id,owner_id,fields,revision)
 values(p_request,auth.uid(),p_fields,p_revision)
 on conflict(request_id,owner_id) do update
 set fields=excluded.fields,revision=excluded.revision,updated_at=now();
 return p_revision;
end;
$$;

create function public.get_friend_progress(p_friend uuid,p_days_ago integer default 0)
returns jsonb language plpgsql stable security definer set search_path=public,pg_temp as $$
declare
 connection uuid:=public.friend_progress_request(p_friend);
 mine public.friend_progress_permissions;
 allowed text[];
 day_key date;
 goal_row public.goal_profiles;
 result jsonb:='{}';
begin
 if connection is null or p_days_ago is null or p_days_ago not between 0 and 29 then
   raise exception 'FRIEND_UNAVAILABLE';
 end if;
 select * into mine from public.friend_progress_permissions where request_id=connection and owner_id=auth.uid();
 select fields into allowed from public.friend_progress_permissions where request_id=connection and owner_id=p_friend;
 select (now() at time zone timezone)::date-p_days_ago into day_key from public.profiles where id=p_friend;
 select * into goal_row from public.goal_profiles where user_id=p_friend and effective_from<=now()
 order by effective_from desc,created_at desc,id desc limit 1;

 if 'height'=any(allowed) then
   result:=result||jsonb_build_object('height',(select height_cm from public.profiles where id=p_friend));
 end if;
 if 'weight'=any(allowed) then
   result:=result||jsonb_build_object('weight',coalesce((select weight_kg from public.weight_logs
     where user_id=p_friend and deleted_at is null and local_date<=day_key::text
     order by local_date desc,logged_at desc,id desc limit 1),case when p_days_ago=0 then goal_row.current_weight_kg end));
 end if;
 if 'goal'=any(allowed) then
   result:=result||jsonb_build_object('goal',goal_row.goal);
 end if;
 if 'nutrition'=any(allowed) then
   result:=result||jsonb_build_object('nutrition',(select jsonb_build_object(
     'protein',sum(protein),'carbs',sum(carbs),'fat',sum(fat),
     'percent',round(100*sum(calories)/nullif(goal_row.daily_calorie_target,0)))
     from public.food_entries where user_id=p_friend and deleted_at is null and local_date=day_key
     having count(*)>0));
 end if;
 if 'meals'=any(allowed) then
   result:=result||jsonb_build_object('meals',(select jsonb_agg(jsonb_build_object(
     'name',food_name,'section',meal_section,'amount',quantity,'unit',unit) order by logged_at,id)
     from public.food_entries where user_id=p_friend and deleted_at is null and local_date=day_key));
 end if;
 if 'workouts'=any(allowed) then
   result:=result||jsonb_build_object('workouts',(select jsonb_agg(jsonb_build_object(
     'name',coalesce(w.name,w.type),'minutes',w.duration_minutes,'sets',(
       select jsonb_agg(jsonb_build_object('name',e.exercise_name,'reps',s.reps,'kg',s.weight_kg)
         order by e.id,s.set_number)
       from public.workout_exercises e join public.workout_sets s on s.workout_exercise_id=e.id
       where s.workout_id=w.id and e.workout_id=w.id and s.user_id=p_friend and e.user_id=p_friend
         and s.completed and e.deleted_at is null and s.deleted_at is null))
       order by w.start_time,w.id)
     from public.workouts w where w.user_id=p_friend and w.local_date=day_key::text and w.deleted_at is null));
 end if;
 if 'steps'=any(allowed) then
   result:=result||jsonb_build_object('steps',(select steps from public.activity_days
     where user_id=p_friend and local_date::text=day_key::text and deleted_at is null));
 end if;
 if 'water'=any(allowed) then
   result:=result||jsonb_build_object('water',(select sum(amount_ml) from public.water_logs
     where user_id=p_friend and local_date=day_key::text and deleted_at is null));
 end if;
 return jsonb_build_object('request',connection,'revision',mine.revision,'fields',coalesce(mine.fields,'{}'),
   'date',case when cardinality(allowed)>0 then day_key end,'progress',result);
end;
$$;
revoke all on function public.get_friend_progress(uuid,integer),public.set_friend_progress(uuid,uuid,text[],uuid,uuid) from public,anon;
grant execute on function public.get_friend_progress(uuid,integer),public.set_friend_progress(uuid,uuid,text[],uuid,uuid) to authenticated;
