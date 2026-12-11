-- Solo free onboarding rooms that remain usable must never report host_lapsed_reason = 'pro' or 'trial'.

create or replace function public.get_my_rooms()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then raise exception 'UNAUTHENTICATED'; end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', r.id,
      'name', r.name,
      'code', r.code,
      'state', case when not public.room_is_usable(r.id) and r.state <> 'archived' then 'locked' else r.state end,
      'created_at', r.created_at,
      'locked_at', r.locked_at,
      'who_can_invite', r.who_can_invite,
      'plan_holder_id', r.plan_holder_id,
      'plan_holder_name', ph.nickname,
      'pinned_goal', r.pinned_goal,
      'member_cap', public.room_cap(r.id),
      'role', own.role,
      'my_status', own.status,
      'is_solo_free', r.is_solo_free,
      'member_count', (
        select count(*)
        from public.room_members m
        where m.room_id = r.id and m.status in ('active', 'paused', 'locked')
      ),
      'host_trial_started_at', pt.started_at,
      'host_trial_ends_at', pt.ends_at,
      'host_on_trial', coalesce(
        phe.source = 'none' and phe.tier = 'plus' and phe.status = 'trial' and phe.period_end > now(),
        false
      ),
      'host_lapsed_reason', case
        when public.room_is_usable(r.id) then null
        when public.active_room_tier(r.plan_holder_id) <> 'free' then null
        when pt.id is not null or phe.source = 'none' then 'trial'
        else 'pro'
      end,
      'pending_transfer_to_me', exists (
        select 1 from public.room_ownership_transfers t
        where t.room_id = r.id and t.to_user_id = auth.uid() and t.status = 'pending'
      ),
      'pending_transfer_from_name', (
        select fp.nickname
        from public.room_ownership_transfers t
        join public.profiles fp on fp.id = t.from_user_id
        where t.room_id = r.id and t.to_user_id = auth.uid() and t.status = 'pending'
        order by t.created_at desc limit 1
      ),
      'pending_transfer_to_name', (
        select tp.nickname
        from public.room_ownership_transfers t
        join public.profiles tp on tp.id = t.to_user_id
        where t.room_id = r.id and t.from_user_id = auth.uid() and t.status = 'pending'
        order by t.created_at desc limit 1
      ),
      'companion_id', r.companion_id,
      'companion_name', coalesce(nullif(trim(r.companion_name), ''), initcap(r.companion_id)),
      'xp_total', r.xp_total,
      'level', r.level,
      'squad_streak_days', r.squad_streak_days,
      'is_discoverable', r.is_discoverable
    ) order by r.created_at, r.id), '[]'::jsonb)
    from public.room_members own
    join public.rooms r on r.id = own.room_id
    left join public.profiles ph on ph.id = r.plan_holder_id
    left join public.entitlements phe on phe.user_id = r.plan_holder_id
    left join public.plus_trial_claims pt on pt.user_id = r.plan_holder_id
    where own.user_id = auth.uid()
      and own.status in ('active', 'paused', 'locked')
      and r.state <> 'archived'
  );
end;
$$;

revoke all on function public.get_my_rooms() from public, anon;
grant execute on function public.get_my_rooms() to authenticated;

notify pgrst, 'reload schema';
