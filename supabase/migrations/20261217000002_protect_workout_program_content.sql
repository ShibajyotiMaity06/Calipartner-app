-- The storefront can read catalog metadata only. Paid routines are returned by
-- start_program_enrollment after it checks the signed-in user's current unlock.
revoke select on public.workout_programs from public,anon,authenticated;
grant select (id,slug,title,subtitle,category,weeks_count,days_per_week,total_workouts,
  price_inr,price_usd,pro_discount_pct,store_product_id,version,accent_grid,is_active,sort_order)
  on public.workout_programs to authenticated;

alter policy user_program_enrollments_select on public.user_program_enrollments
  using (auth.uid() = user_id and exists (
    select from public.user_program_unlocks u
    where u.user_id = auth.uid() and u.program_id = user_program_enrollments.program_id and u.revoked_at is null
  ));

-- Completion returns the pinned content as well. Check access even after a refund.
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

  if not exists (
    select from public.user_program_unlocks
    where user_id = v_actor and program_id = p_program_id and revoked_at is null
  ) then
    raise exception 'PROGRAM_LOCKED' using errcode = '42501';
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
notify pgrst, 'reload schema';
