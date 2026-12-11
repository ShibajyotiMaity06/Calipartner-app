-- Fix get_user_navigation_badges() referencing nonexistent public.chat_read_cursors and rooms.host_id.
-- Uses real table public.chat_read_state and host membership / plan_holder_id checks.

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
        left join public.chat_read_state crs on crs.room_id = rm.room_id and crs.user_id = v_user_id
        where cm.room_id = rm.room_id
          and cm.sender_id <> v_user_id
          and cm.deleted_at is null
          and (crs.last_read_message_id is null or cm.created_at > (
            select cm2.created_at from public.chat_messages cm2 where cm2.id = crs.last_read_message_id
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
    where rr.type = 'join_request'
      and rr.status = 'pending'
      and (
        r.plan_holder_id = v_user_id
        or exists (
          select 1 from public.room_members hm
          where hm.room_id = rr.room_id
            and hm.user_id = v_user_id
            and hm.role = 'host'
            and hm.status <> 'left'
        )
      )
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

revoke all on function public.get_user_navigation_badges() from public, anon;
grant execute on function public.get_user_navigation_badges() to authenticated;

notify pgrst, 'reload schema';
