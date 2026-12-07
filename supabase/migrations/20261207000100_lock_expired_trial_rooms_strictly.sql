-- Strictly require a paid entitlement to unlock/enable any paused or locked room.
-- A free 7-day trial user inside a locked room cannot re-enable the room without someone paying.
create or replace function public.sponsor_room(p_room_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_room public.rooms;
  v_count integer;
  v_tier text;
  v_has_paid boolean;
begin
  if auth.uid() is null then raise exception 'UNAUTHENTICATED'; end if;
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text, 31));

  select * into v_room from public.rooms where id = p_room_id for update;
  if not found then raise exception 'ROOM_NOT_FOUND'; end if;
  if not public.is_room_member(p_room_id, auth.uid()) then raise exception 'NOT_ROOM_MEMBER'; end if;
  if v_room.state = 'archived' then raise exception 'ROOM_ARCHIVED'; end if;

  -- A former host retry must not displace a successful takeover.
  if v_room.plan_holder_id <> auth.uid()
     and v_room.state <> 'locked'
     and public.room_is_usable(p_room_id)
     and not exists (
       select 1 from public.room_ownership_transfers t
       where t.room_id = p_room_id and t.to_user_id = auth.uid() and t.status = 'pending'
     ) then
    raise exception 'ROOM_NOT_LOCKED';
  end if;

  v_tier := public.active_room_tier(auth.uid());
  select exists (
    select 1 from public.entitlements e
    where e.user_id = auth.uid()
      and e.status in ('paid', 'grace')
      and (e.period_end is null or e.period_end > now())
  ) into v_has_paid;

  if v_tier = 'free' or not v_has_paid then
    raise exception 'PLAN_REQUIRED';
  end if;

  select count(*) into v_count
  from public.room_members
  where room_id = p_room_id and status in ('active', 'paused', 'locked');

  if v_count > (case when v_tier = 'pro' then 9999 else 5 end) then
    raise exception 'ROOM_FULL';
  end if;

  if v_room.plan_holder_id <> auth.uid() and not public.can_create_room(auth.uid()) then
    raise exception 'HOSTED_ROOM_LIMIT';
  end if;

  update public.room_members
  set role = case when user_id = auth.uid() then 'host' else 'member' end,
      updated_at = now()
  where room_id = p_room_id;

  update public.rooms
  set plan_holder_id = auth.uid(),
      state = case when v_count >= 2 then 'active' else 'dormant' end,
      locked_at = null,
      updated_at = now()
  where id = p_room_id;

  update public.room_ownership_transfers
  set status = case when to_user_id = auth.uid() then 'accepted' else 'cancelled' end,
      responded_at = now()
  where room_id = p_room_id and status = 'pending';

  perform public.recompute_room_state(p_room_id);
  return jsonb_build_object(
    'status', 'sponsored',
    'room_id', p_room_id,
    'plan_holder_id', auth.uid(),
    'member_cap', public.room_cap(p_room_id)
  );
end;
$$;

revoke all on function public.sponsor_room(uuid) from public, anon;
grant execute on function public.sponsor_room(uuid) to authenticated;

notify pgrst, 'reload schema';
