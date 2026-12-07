-- Migration: Ensure squad ownership transfers & nudges notify reliably via
-- in-app badges, inbox RPCs, immediate push/email dispatch, and fallback email delivery.

create or replace function public.request_ownership_transfer(p_room_id uuid, p_target_user_id uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := auth.uid();
  v_room public.rooms;
  v_host_name text;
  v_notification_id uuid;
begin
  if v_uid is null then raise exception 'UNAUTHENTICATED'; end if;
  if p_target_user_id is null or p_target_user_id = v_uid then
    raise exception 'INVALID_TARGET';
  end if;

  select * into v_room from public.rooms where id = p_room_id for update;
  if not found then raise exception 'ROOM_NOT_FOUND'; end if;
  if v_room.state = 'archived' then raise exception 'ROOM_ARCHIVED'; end if;
  if v_room.plan_holder_id <> v_uid then raise exception 'NOT_AUTHORIZED'; end if;
  if not public.is_room_member(p_room_id, p_target_user_id) then
    raise exception 'NOT_ROOM_MEMBER';
  end if;

  update public.room_ownership_transfers
  set status = 'cancelled', responded_at = now()
  where room_id = p_room_id and status = 'pending';

  insert into public.room_ownership_transfers(room_id, from_user_id, to_user_id, status)
  values (p_room_id, v_uid, p_target_user_id, 'pending');

  select coalesce(nullif(trim(nickname), ''), username, 'The squad owner')
  into v_host_name
  from public.profiles
  where id = v_uid;

  insert into public.push_notification_queue(user_id, notification_type, title, body, data)
  values (
    p_target_user_id,
    'room_state_change',
    'Squad ownership request',
    coalesce(v_host_name, 'The squad owner') || ' asked you to take over ' || v_room.name || '.',
    jsonb_build_object(
      'room_id', p_room_id,
      'action', 'take_over',
      'from_user_id', v_uid,
      'from_name', coalesce(v_host_name, 'The squad owner'),
      'room_name', v_room.name
    )
  )
  returning id into v_notification_id;

  return jsonb_build_object(
    'status', 'requested',
    'room_id', p_room_id,
    'to_user_id', p_target_user_id,
    'notification_id', v_notification_id
  );
end;
$$;

create or replace function public.nudge_host_to_resume(p_room_id uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := auth.uid();
  v_room public.rooms;
  v_sender_name text;
  v_notification_id uuid;
begin
  if v_uid is null then raise exception 'UNAUTHENTICATED'; end if;
  select * into v_room from public.rooms where id = p_room_id;
  if not found then raise exception 'ROOM_NOT_FOUND'; end if;
  if not public.is_room_member(p_room_id, v_uid) then raise exception 'NOT_ROOM_MEMBER'; end if;
  if v_room.plan_holder_id = v_uid then raise exception 'NOT_AUTHORIZED'; end if;
  if not public.check_rate_limit('nudge_resume:' || v_uid::text || ':' || p_room_id::text, 1, 86400) then
    raise exception 'RATE_LIMITED';
  end if;

  select coalesce(nullif(trim(nickname), ''), username, 'A squad member')
  into v_sender_name
  from public.profiles
  where id = v_uid;

  insert into public.push_notification_queue(user_id, notification_type, title, body, data)
  values (
    v_room.plan_holder_id,
    'nudge',
    v_room.name || ' is paused',
    coalesce(v_sender_name, 'A squad member') || ' asked to resume ' || v_room.name || '.',
    jsonb_build_object(
      'room_id', p_room_id,
      'action', 'resume',
      'from_user_id', v_uid,
      'from_name', coalesce(v_sender_name, 'A squad member'),
      'room_name', v_room.name
    )
  )
  returning id into v_notification_id;

  return jsonb_build_object(
    'sent', true,
    'room_id', p_room_id,
    'notification_id', v_notification_id
  );
end;
$$;

create or replace function public.get_pending_ownership_transfers()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'UNAUTHENTICATED';
  end if;

  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', ot.id,
      'room_id', ot.room_id,
      'room_name', r.name,
      'from_user_id', ot.from_user_id,
      'from_name', coalesce(nullif(trim(fp.nickname), ''), fp.username, 'A member'),
      'to_user_id', ot.to_user_id,
      'to_name', coalesce(nullif(trim(tp.nickname), ''), tp.username, 'A member'),
      'direction', case when ot.to_user_id = v_uid then 'incoming' else 'outgoing' end,
      'status', ot.status,
      'created_at', ot.created_at
    ) order by ot.created_at desc)
    from public.room_ownership_transfers ot
    join public.rooms r on r.id = ot.room_id
    left join public.profiles fp on fp.id = ot.from_user_id
    left join public.profiles tp on tp.id = ot.to_user_id
    where ot.status = 'pending'
      and r.state <> 'archived'
      and (ot.to_user_id = v_uid or ot.from_user_id = v_uid)
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.get_pending_ownership_transfers() from public, anon;
grant execute on function public.get_pending_ownership_transfers() to authenticated;

create or replace function public.get_user_navigation_badges()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_chat_unread int := 0;
  v_incoming_friends int := 0;
  v_incoming_room_requests int := 0;
  v_feed_notifications int := 0;
begin
  if v_user_id is null then
    return jsonb_build_object('chat', 0, 'room', 0, 'feed', 0, 'today', 0, 'progress', 0);
  end if;

  -- 1. Unread chat messages across user's active/paused rooms
  select coalesce(sum(
    case
      when r.id is null then 0
      else (
        select count(*)
        from public.chat_messages cm
        left join public.chat_read_cursors crc on crc.room_id = rm.room_id and crc.user_id = v_user_id
        where cm.room_id = rm.room_id
          and cm.sender_id <> v_user_id
          and cm.deleted_at is null
          and (crc.last_read_message_id is null or cm.created_at > (
            select cm2.created_at from public.chat_messages cm2 where cm2.id = crc.last_read_message_id
          ))
      )
    end
  ), 0)
  into v_chat_unread
  from public.room_members rm
  join public.rooms r on r.id = rm.room_id
  where rm.user_id = v_user_id
    and rm.status in ('active', 'paused')
    and r.state not in ('locked', 'archived');

  -- 2. Incoming friend requests
  select count(*)
  into v_incoming_friends
  from public.friend_requests
  where recipient_id = v_user_id
    and status = 'pending';

  -- 3. Incoming room join requests, room invitations, and pending ownership transfers
  select count(*)
  into v_incoming_room_requests
  from (
    -- Room invitations for current user
    select id from public.room_requests
    where recipient_id = v_user_id
      and type = 'invitation'
      and status = 'pending'
    union all
    -- Join requests for rooms hosted by current user
    select rr.id
    from public.room_requests rr
    join public.rooms r on r.id = rr.room_id
    where r.host_id = v_user_id
      and rr.type = 'join_request'
      and rr.status = 'pending'
    union all
    -- Pending squad ownership transfers addressed to current user
    select ot.id
    from public.room_ownership_transfers ot
    join public.rooms r on r.id = ot.room_id
    where ot.to_user_id = v_user_id
      and ot.status = 'pending'
      and r.state <> 'archived'
  ) reqs;

  -- 4. Feed interactions: likes and comments on user's posts in the last 7 days
  select count(*)
  into v_feed_notifications
  from (
    select fl.post_id
    from public.feed_likes fl
    join public.feed_posts fp on fp.id = fl.post_id
    where fp.author_id = v_user_id
      and fl.user_id <> v_user_id
    union all
    select fc.id
    from public.feed_comments fc
    join public.feed_posts fp on fp.id = fc.post_id
    where fp.author_id = v_user_id
      and fc.author_id <> v_user_id
      and fc.deleted_at is null
      and fc.created_at >= (now() - interval '7 days')
  ) feed_activity;

  return jsonb_build_object(
    'chat', v_chat_unread + v_incoming_friends,
    'room', v_incoming_room_requests,
    'feed', v_feed_notifications,
    'today', 0,
    'progress', 0
  );
end;
$$;

grant execute on function public.get_user_navigation_badges() to authenticated;

-- Email lookup helper for transactional push-email fallback (service_role only).
create or replace function public.get_notification_email_target(p_user_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if coalesce(auth.jwt()->>'role', '') <> 'service_role' then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  return (
    select jsonb_build_object(
      'user_id', u.id,
      'email', u.email,
      'nickname', coalesce(nullif(trim(p.nickname), ''), p.username, 'there'),
      'pause_all', coalesce(ns.pause_all, false),
      'room_requests_enabled', coalesce(ns.room_requests_enabled, true),
      'nudge_enabled', coalesce(ns.nudge_enabled, true)
    )
    from auth.users u
    left join public.profiles p on p.id = u.id
    left join public.notification_settings ns on ns.user_id = u.id
    where u.id = p_user_id
      and u.email is not null
  );
end;
$$;

revoke all on function public.get_notification_email_target(uuid) from public, anon, authenticated;
grant execute on function public.get_notification_email_target(uuid) to service_role;

-- Re-queue any recent ownership transfer notification that was skipped solely
-- because the recipient had no mobile FCM device registered yet, so email fallback delivers it.
update public.push_notification_queue q
set status = 'pending',
    skip_reason = null
from public.room_ownership_transfers ot
where q.notification_type = 'room_state_change'
  and q.user_id = ot.to_user_id
  and (q.data->>'room_id') = ot.room_id::text
  and (q.data->>'action') = 'take_over'
  and ot.status = 'pending'
  and q.status = 'skipped'
  and q.skip_reason = 'no_devices'
  and q.created_at >= now() - interval '7 days';

notify pgrst, 'reload schema';
