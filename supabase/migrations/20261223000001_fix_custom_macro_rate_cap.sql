-- Match guard_custom_macros() weekly rate cap with CaliPartner's preset onboarding paces
-- (0.25, 0.5, 0.75, 1.0 kg/week) so lighter adults (e.g. 51.5 kg bulk at +0.75 kg/week)
-- are not falsely rejected by the 0.01 * weight cap while preserving calorie floors,
-- underweight-cut protection, and direction checks.

create or replace function public.guard_custom_macros()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare v_sex text; v_previous public.goal_profiles; v_floor integer;
  v_protein numeric; v_fat numeric; v_carbs numeric;
begin
  -- Trusted imports/backfills have no user JWT; owner RLS still rejects anonymous writes.
  if auth.uid() is null then return new; end if;
  select * into v_previous from public.goal_profiles
    where user_id=new.user_id order by effective_from desc limit 1;
  if not new.custom_macros then
    if (v_previous.daily_calorie_target,v_previous.protein_grams,v_previous.fat_grams,v_previous.carb_grams)
      is not distinct from (new.daily_calorie_target,new.protein_grams,new.fat_grams,new.carb_grams)
    then
      new.custom_macros:=v_previous.custom_macros;
      if not new.custom_macros then return new; end if;
    else
      if new.gym_days is not null then
        v_protein:=round(new.current_weight_kg*2.2);
        v_fat:=round(new.current_weight_kg*1.2);
        v_carbs:=greatest(0,round((new.daily_calorie_target-new.current_weight_kg*19.6)/4));
      else
        v_protein:=round(new.current_weight_kg*case new.goal when 'cut' then 2.0 when 'bulk' then 1.8 else 1.6 end);
        v_fat:=greatest(round(new.daily_calorie_target*0.25/9),round(new.current_weight_kg*0.6));
        v_carbs:=greatest(0,round((new.daily_calorie_target-v_protein*4-round(new.daily_calorie_target*0.25))/4));
      end if;
      if new.protein_grams=v_protein and new.fat_grams=v_fat and abs(new.carb_grams-v_carbs)<=1 then
        return new;
      end if;
      new.custom_macros:=true;
    end if;
  end if;
  if not coalesce((v_previous.id is null and new.recompute_reason='initial_onboarding'),false)
    and public.active_room_tier(new.user_id) not in ('plus','pro')
    and not coalesce((
      v_previous.custom_macros and
      (v_previous.daily_calorie_target,v_previous.protein_grams,v_previous.fat_grams,v_previous.carb_grams)
        is not distinct from (new.daily_calorie_target,new.protein_grams,new.fat_grams,new.carb_grams)
    ),false)
  then raise exception 'PLUS_REQUIRED'; end if;
  select sex into v_sex from public.profiles where id=new.user_id;
  v_floor:=case v_sex when 'male' then 1500 when 'female' then 1200 else 1350 end;
  if new.daily_calorie_target < v_floor or new.daily_calorie_target > 10000
    or abs(new.daily_calorie_target-new.tdee)/1100.0 > greatest(1.0, new.current_weight_kg*0.01)
    or (new.goal='cut' and new.input_height_cm is not null and new.current_weight_kg/power(new.input_height_cm/100,2)<18.5)
    or abs(new.weekly_rate_kg-round(abs(new.daily_calorie_target-new.tdee)/1100.0,2))>0.001
    or (new.goal='maintain' and new.daily_calorie_target<>new.tdee)
    or (new.goal='cut' and new.daily_calorie_target>new.tdee)
    or (new.goal='bulk' and new.daily_calorie_target<new.tdee)
  then raise exception 'UNSAFE_MACROS'; end if;
  return new;
end; $function$;
revoke all on function public.guard_custom_macros() from public,anon,authenticated;
