-- Conversations belong to their two participants. Squad membership is checked live.
create or replace function public.shares_usable_squad(a uuid,b uuid)
returns boolean language sql stable security definer set search_path=public,pg_temp as $$
  select a<>b and exists (
    select 1 from public.room_members m join public.room_members n using(room_id)
    join public.rooms r on r.id=m.room_id
    where m.user_id=a and n.user_id=b and m.status in ('active','paused')
      and n.status in ('active','paused') and r.state not in ('locked','archived')
      and public.room_is_usable(m.room_id)
  )
$$;
revoke all on function public.shares_usable_squad(uuid,uuid) from public,anon,authenticated;

alter table public.direct_threads drop constraint direct_threads_matched_via_check;
update public.direct_threads set matched_via='username' where matched_via='friends';
alter table public.direct_threads add constraint direct_threads_matched_via_check
  check (matched_via in ('squad','username','partner_finder'));

CREATE OR REPLACE FUNCTION public.can_direct_message(p_user_a uuid, p_user_b uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select p_user_a is not null
     and p_user_b is not null
     and p_user_a <> p_user_b
     and exists (select 1 from public.profiles where id=p_user_a)
     and exists (
       select 1 from public.profiles p where p.id=p_user_b and (
         p.discoverable or public.shares_usable_squad(p_user_a,p_user_b)
         or exists (select 1 from public.direct_threads dt join public.direct_messages dm on dm.thread_id=dt.id
           where dt.user_low=least(p_user_a,p_user_b) and dt.user_high=greatest(p_user_a,p_user_b))
       )
     )
     and not exists (
       select 1 from public.blocks b
       where (b.blocker_id = p_user_a and b.blocked_id = p_user_b)
          or (b.blocker_id = p_user_b and b.blocked_id = p_user_a)
     );
$function$;

revoke all on function public.can_direct_message(uuid,uuid) from public,anon,authenticated;

CREATE OR REPLACE FUNCTION public.get_or_create_direct_thread(p_partner_id uuid, p_matched_via text DEFAULT 'partner_finder'::text, p_actor_id uuid DEFAULT auth.uid())
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_low uuid;
  v_high uuid;
  v_thread public.direct_threads;
  v_via text := case when p_matched_via in ('squad','partner_finder') then p_matched_via else 'username' end;
begin
  if v_uid is null then raise exception 'UNAUTHENTICATED'; end if;
  if v_uid is distinct from p_actor_id then raise exception 'NOT_AUTHORIZED'; end if;
  if not public.can_direct_message(v_uid, p_partner_id) then
    raise exception 'DIRECT_MESSAGE_NOT_ALLOWED';
  end if;

  v_low := least(v_uid, p_partner_id);
  v_high := greatest(v_uid, p_partner_id);

  insert into public.direct_threads (user_low, user_high, matched_via)
  values (v_low, v_high, v_via)
  on conflict (user_low, user_high) do update
    set updated_at = public.direct_threads.updated_at
  returning * into v_thread;

  return jsonb_build_object(
    'thread_id', v_thread.id,
    'partner_id', p_partner_id,
    'matched_via', v_thread.matched_via,
    'created_at', v_thread.created_at
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.list_direct_threads(p_actor_id uuid DEFAULT auth.uid())
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_result jsonb;
begin
  if v_uid is null then raise exception 'UNAUTHENTICATED'; end if;
  if v_uid is distinct from p_actor_id then raise exception 'NOT_AUTHORIZED'; end if;

  select coalesce(jsonb_agg(row_json order by sort_at desc), '[]'::jsonb) into v_result
  from (
    select
      coalesce(lm.created_at, dt.updated_at) as sort_at,
      jsonb_build_object(
        'thread_id', dt.id,
        'partner_id', partner.id,
        'partner_name', partner.nickname,
        'partner_username', partner.username,
        'matched_via', dt.matched_via,
        'created_at', dt.created_at,
        'last_message', lm.body,
        'last_message_at', lm.created_at,
        'unread_count', (
          select count(*)::int from public.direct_messages dm
          where dm.thread_id = dt.id
            and dm.sender_id <> v_uid
            and dm.created_at > coalesce(cur.last_read_at, '1970-01-01'::timestamptz)
        )
      ) as row_json
    from public.direct_threads dt
    join public.profiles partner
      on partner.id = case when dt.user_low = v_uid then dt.user_high else dt.user_low end
    left join public.direct_read_cursors cur
      on cur.thread_id = dt.id and cur.user_id = v_uid
    left join lateral (
      select body, created_at from public.direct_messages m
      where m.thread_id = dt.id
      order by m.created_at desc, m.id desc limit 1
    ) lm on true
    where (dt.user_low = v_uid or dt.user_high = v_uid)
      and lm.created_at is not null
      and public.can_direct_message(v_uid, partner.id)
  ) sub;

  return v_result;
end;
$function$;

CREATE OR REPLACE FUNCTION public.mark_direct_thread_read(p_thread_id uuid, p_actor_id uuid DEFAULT auth.uid())
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_thread public.direct_threads;
begin
  if v_uid is null then raise exception 'UNAUTHENTICATED'; end if;
  if v_uid is distinct from p_actor_id then raise exception 'NOT_AUTHORIZED'; end if;
  select * into v_thread from public.direct_threads where id = p_thread_id;
  if not found or (v_thread.user_low <> v_uid and v_thread.user_high <> v_uid) then
    raise exception 'THREAD_NOT_FOUND';
  end if;
  if not public.can_direct_message(v_uid,case when v_uid=v_thread.user_low then v_thread.user_high else v_thread.user_low end) then
    raise exception 'DIRECT_MESSAGE_NOT_ALLOWED';
  end if;
  insert into public.direct_read_cursors (thread_id, user_id, last_read_at)
  values (p_thread_id, v_uid, now())
  on conflict (thread_id, user_id) do update set last_read_at = now();
end;
$function$;

CREATE OR REPLACE FUNCTION public.send_direct_message(p_id uuid, p_thread_id uuid, p_body text, p_actor_id uuid DEFAULT auth.uid())
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_thread public.direct_threads;
  v_partner_id uuid;
  v_clean text := trim(coalesce(p_body, ''));
  v_msg public.direct_messages;
begin
  if v_uid is null then raise exception 'UNAUTHENTICATED'; end if;
  if v_uid is distinct from p_actor_id then raise exception 'NOT_AUTHORIZED'; end if;
  if p_id is null or char_length(v_clean) < 1 or char_length(v_clean) > 2000 then
    raise exception 'INVALID_MESSAGE';
  end if;

  select * into v_thread from public.direct_threads where id = p_thread_id;
  if not found or (v_thread.user_low <> v_uid and v_thread.user_high <> v_uid) then
    raise exception 'THREAD_NOT_FOUND';
  end if;

  v_partner_id := case when v_thread.user_low = v_uid then v_thread.user_high else v_thread.user_low end;
  if not public.can_direct_message(v_uid, v_partner_id) then
    raise exception 'DIRECT_MESSAGE_NOT_ALLOWED';
  end if;

  if not exists(select from public.direct_messages where id=p_id and sender_id=v_uid and thread_id=p_thread_id)
    and not public.check_rate_limit('dm:'||v_uid::text,60,60) then raise exception 'RATE_LIMITED'; end if;
  insert into public.direct_messages (id, thread_id, sender_id, body)
  values (p_id, p_thread_id, v_uid, v_clean)
  on conflict (id) do nothing
  returning * into v_msg;

  if not found then
    select * into v_msg from public.direct_messages where id = p_id and sender_id = v_uid and thread_id=p_thread_id and body=v_clean;
    if not found then raise exception 'INVALID_MESSAGE'; end if;
  else
    update public.direct_threads set updated_at = now() where id = p_thread_id;
    insert into public.direct_read_cursors (thread_id, user_id, last_read_at)
    values (p_thread_id, v_uid, now())
    on conflict (thread_id, user_id) do update set last_read_at = now();
  end if;

  return jsonb_build_object(
    'id', v_msg.id,
    'thread_id', v_msg.thread_id,
    'sender_id', v_msg.sender_id,
    'body', v_msg.body,
    'created_at', v_msg.created_at
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.social_profile_json(p_target uuid, p_viewer uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare p public.profiles; s public.social_profiles; v_visible boolean;
begin
  if p_viewer is null then return null; end if;
  if exists(select 1 from public.blocks where (blocker_id=p_viewer and blocked_id=p_target) or (blocked_id=p_viewer and blocker_id=p_target)) then return null; end if;
  select * into p from public.profiles where id=p_target;
  if not found then return null; end if;
  if not p.discoverable and p_target<>p_viewer and not public.shares_usable_squad(p_target,p_viewer) then return null; end if;
  select * into s from public.social_profiles where user_id=p_target;
  v_visible := p_target=p_viewer or coalesce(s.is_public,true);
  return jsonb_build_object('id',p.id,'username',p.username,'nickname',p.nickname,'avatar_url',p.avatar_url,
    'is_public',coalesce(s.is_public,true),'edited_at',case when p_target=p_viewer then s.edited_at else null end,
    'bio',case when v_visible then coalesce(s.bio,'') else '' end,
    'training_style',case when v_visible then coalesce(s.training_style,'') else '' end,
    'instagram_handle',case when v_visible then coalesce(s.instagram_handle,'') else '' end,
    'website_url',case when v_visible then coalesce(s.website_url,'') else '' end);
end; $function$;

CREATE OR REPLACE FUNCTION public.browse_partner_finder(p_age_min integer DEFAULT 18, p_age_max integer DEFAULT 65, p_training_styles text[] DEFAULT '{}'::text[], p_preferred_time text DEFAULT 'either'::text, p_distance_km integer DEFAULT NULL::integer, p_actor_id uuid DEFAULT auth.uid())
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_tier text;
  v_my_lat double precision;
  v_my_lng double precision;
  v_result jsonb;
begin
  if v_uid is null then raise exception 'UNAUTHENTICATED'; end if;
  if v_uid is distinct from p_actor_id then raise exception 'NOT_AUTHORIZED'; end if;

  v_tier := public.active_room_tier(v_uid);
  if v_tier <> 'pro' then
    raise exception 'UPGRADE_REQUIRED';
  end if;

  select s.latitude, s.longitude into v_my_lat, v_my_lng
  from public.social_profiles s where s.user_id = v_uid;

  select coalesce(jsonb_agg(item), '[]'::jsonb) into v_result
  from (
    select jsonb_build_object(
      'id', p.id,
      'nickname', p.nickname,
      'age', case
        when coalesce((p.partner_finder_visibility->>'age_range')::boolean, true)
          and p.date_of_birth is not null
        then extract(year from age(current_date, p.date_of_birth))::int
        else null
      end,
      'city', case
        when coalesce((p.partner_finder_visibility->>'city')::boolean, true)
        then nullif(trim(coalesce(p.place, '')), '')
        else null
      end,
      'distance_km', case
        when v_my_lat is not null and v_my_lng is not null and s.latitude is not null and s.longitude is not null
        then round((6371.0 * acos(least(1.0, greatest(-1.0,
          cos(radians(v_my_lat)) * cos(radians(s.latitude)) * cos(radians(s.longitude) - radians(v_my_lng)) +
          sin(radians(v_my_lat)) * sin(radians(s.latitude))
        ))))::numeric, 1)
        else null
      end,
      'goal', (
        select g.goal from public.goal_profiles g
        where g.user_id = p.id and g.effective_from <= now()
        order by g.effective_from desc, g.id desc limit 1
      ),
      'training_style', case
        when coalesce((p.partner_finder_visibility->>'training_style')::boolean, true)
        then coalesce(s.training_style, '')
        else ''
      end,
      'preferred_time', case
        when coalesce((p.partner_finder_visibility->>'preferred_time')::boolean, true)
        then coalesce(s.preferred_time, 'either')
        else 'either'
      end,
      'bio', coalesce(s.bio, ''),
      'interests', coalesce(to_jsonb(s.interests), '[]'::jsonb),
      'languages', coalesce(to_jsonb(s.languages), '["English"]'::jsonb),
      'schedule_text', coalesce(s.schedule_text, '')
    ) as item
    from public.profiles p
    left join public.social_profiles s on s.user_id = p.id
    where p.id <> v_uid
      and p.discoverable = true
      and coalesce(s.is_public, true) = true
      and not exists (
        select 1 from public.blocks b
        where (b.blocker_id = v_uid and b.blocked_id = p.id)
           or (b.blocker_id = p.id and b.blocked_id = v_uid)
      )
      and not exists (
        select 1 from public.partner_finder_passes pf
        where pf.user_id = v_uid and pf.target_id = p.id
      )
      and (
        p.date_of_birth is null
        or not coalesce((p.partner_finder_visibility->>'age_range')::boolean, true)
        or extract(year from age(current_date, p.date_of_birth)) between p_age_min and p_age_max
      )
      and (
        coalesce(array_length(p_training_styles, 1), 0) = 0
        or lower(coalesce(s.training_style, '')) = any(
          select lower(x) from unnest(p_training_styles) x
        )
      )
      and (
        p_preferred_time is null
        or p_preferred_time = 'either'
        or coalesce(s.preferred_time, 'either') in (p_preferred_time, 'either')
      )
      and (
        p_distance_km is null
        or v_my_lat is null or v_my_lng is null or s.latitude is null or s.longitude is null
        or (6371.0 * acos(least(1.0, greatest(-1.0,
          cos(radians(v_my_lat)) * cos(radians(s.latitude)) * cos(radians(s.longitude) - radians(v_my_lng)) +
          sin(radians(v_my_lat)) * sin(radians(s.latitude))
        )))) <= p_distance_km
      )
    order by p.updated_at desc, p.id
    limit 40
  ) sub;

  return v_result;
end;
$function$;

-- Search by literal prefix. Never match wildcard characters as a pattern.
CREATE OR REPLACE FUNCTION public.search_users(prefix text)
 RETURNS TABLE(avatar_url text, nickname text, username citext)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_caller_id uuid;
  v_bucket_key text;
  v_clean_prefix text;
begin
  if prefix is null then
    return;
  end if;

  v_clean_prefix := lower(regexp_replace(trim(prefix),'^@',''));
  if auth.uid() is null or v_clean_prefix !~ '^[a-z0-9_.]{3,20}$' then
    return;
  end if;

  v_caller_id := auth.uid();

  -- Rate limit: 30 searches per minute
  v_bucket_key := 'search_users:' || coalesce(v_caller_id::text, 'anon');
  if not public.check_rate_limit(v_bucket_key, 30, 60) then
    raise exception 'Rate limit exceeded for search_users' using errcode = 'P0001';
  end if;

  return query
  select
    p.avatar_url,
    p.nickname,
    p.username
  from public.profiles p
  where p.discoverable = true
    and left(lower(p.username::text),length(v_clean_prefix))=v_clean_prefix
    and (v_caller_id is null or p.id <> v_caller_id)
    and (v_caller_id is null or not exists (
      select 1 from public.blocks b
      where (b.blocker_id = v_caller_id and b.blocked_id = p.id)
         or (b.blocker_id = p.id and b.blocked_id = v_caller_id)
    ))
  order by p.username asc
  limit 10;
end;
$function$;

create or replace function public.squad_contacts()
returns jsonb language sql stable security definer set search_path=public,pg_temp as $$
 select coalesce(jsonb_agg(person order by person->>'username') filter(where person is not null),'[]'::jsonb)
 from (
   select public.social_profile_json(c.user_id,auth.uid()) as person from (
     select distinct n.user_id from public.room_members m join public.room_members n using(room_id)
     where m.user_id=auth.uid() and n.user_id<>m.user_id and public.shares_usable_squad(m.user_id,n.user_id)
   ) c
 ) contacts
$$;
revoke all on function public.squad_contacts() from public,anon;
grant execute on function public.squad_contacts() to authenticated;

CREATE OR REPLACE FUNCTION public.challenge_catalog()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
 if auth.uid() is null then raise exception 'UNAUTHENTICATED'; end if;
 return jsonb_build_object('now',now(),'plan',public.active_room_tier(auth.uid()),'limits',public.challenge_plan_config(auth.uid()),
 'config',(select jsonb_object_agg(key,value) from public.challenge_config),
 'texts',(select jsonb_object_agg(key,jsonb_build_object('en',en,'hi',hi)) from public.challenge_texts where key not like 'template.focus-%'),
 'templates',(select coalesce(jsonb_agg(to_jsonb(t)||jsonb_build_object('joined_count',coalesce(c.joined_count,0),'completed_count',coalesce(c.completed_count,0)) order by t.slug),'[]') from public.challenge_templates t left join public.challenge_counters c on c.template_id=t.id where t.active),
 'seasons',(select coalesce(jsonb_agg(to_jsonb(s) order by sort),'[]') from public.challenge_seasons s where s.visible_from<=now()),
 'forfeits',(select coalesce(jsonb_agg(to_jsonb(f)),'[]') from public.forfeit_cards f where active),
 'badges',(select coalesce(jsonb_agg(to_jsonb(b)||jsonb_build_object('earned',(select count(*) from public.user_badges u where u.user_id=auth.uid() and u.badge_id=b.id))),'[]') from public.badges b),
 'screened',((select coalesce(bool_or(pregnant_or_breastfeeding or has_diabetes_or_medication or has_eating_disorder_history),false) from public.health_screening where user_id=auth.uid()) or not exists(select 1 from public.profiles where id=auth.uid() and date_of_birth<=(now() at time zone timezone)::date-interval '18 years')),
 'partners',public.squad_contacts(),
 'rooms',(select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'name',r.name,'host',m.role='host','member_ids',(select coalesce(jsonb_agg(rm.user_id),'[]') from public.room_members rm where rm.room_id=r.id and rm.status in ('active','paused')),'count',(select count(*) from public.room_members rm where rm.room_id=r.id and rm.status<>'left'))),'[]') from public.rooms r join public.room_members m on m.room_id=r.id and m.user_id=auth.uid() and m.status<>'left' where r.state not in ('archived','locked') and public.room_is_usable(r.id)));
end; $function$;

CREATE OR REPLACE FUNCTION public.challenge_create_server(p_actor uuid, p_id uuid, p_template uuid, p_scope text, p_duration integer, p_partners uuid[], p_targets jsonb, p_room uuid DEFAULT NULL::uuid, p_title text DEFAULT NULL::text, p_forfeit uuid DEFAULT NULL::uuid, p_start date DEFAULT NULL::date, p_options jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare t public.challenge_templates; c public.challenges; cfg jsonb; lim jsonb; rules jsonb; u uuid; task text; target numeric; v_today date; v_limit integer; v_count integer; v_tasks text[]; v_existing uuid[]; v_tz text;
begin
 if p_actor is null then raise exception 'UNAUTHENTICATED'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_actor::text,73));
 select * into c from public.challenges where id=p_id;
 if found then
   select array_agg(user_id order by user_id) into v_existing from public.challenge_participants where challenge_id=p_id and user_id<>p_actor;
   if c.creator_id is distinct from p_actor or c.template_id<>p_template or c.scope<>p_scope or c.duration_days<>p_duration or c.room_id is distinct from p_room or c.forfeit_id is distinct from p_forfeit or coalesce(c.custom_title,'')<>coalesce(nullif(trim(p_title),''),'') or coalesce(v_existing,'{}')<>array(select x from unnest(coalesce(p_partners,'{}')) x order by x) then raise exception 'IDEMPOTENCY_CONFLICT'; end if;
   return jsonb_build_object('id',p_id);
 end if;
 select jsonb_object_agg(key,value) into cfg from public.challenge_config;
 lim:=public.challenge_plan_config(p_actor);
 select * into t from public.challenge_templates where id=p_template and active;
 if not found then raise exception 'TEMPLATE_UNAVAILABLE'; end if;
 if p_scope not in ('solo','pair','room','season','occasion') or (p_scope<>'occasion' and not p_scope=any(t.scope_options)) then raise exception 'INVALID_SCOPE'; end if;
 if p_duration is null or p_duration<=0 or (p_scope<>'occasion' and not p_duration=any(t.duration_options)) or (p_scope='occasion' and p_duration>(cfg->>'occasion_max_days')::integer) then raise exception 'INVALID_DURATION'; end if;
 if p_scope not in ('season','occasion') and p_duration>(lim->>'duration_max')::integer then raise exception 'PLUS_REQUIRED'; end if;
 if p_scope='occasion' and not (lim->>'custom')::boolean then raise exception 'PLUS_REQUIRED'; end if;
 if t.plan_required='pro' and public.active_room_tier(p_actor)<>'pro' then raise exception 'PRO_REQUIRED'; end if;
 if t.plan_required='plus' and public.active_room_tier(p_actor)='free' then raise exception 'PLUS_REQUIRED'; end if;
 if t.season_id is not null and not exists(select 1 from public.challenge_seasons where id=t.season_id and starts_at<=now() and ends_at>now()) then raise exception 'SEASON_NOT_OPEN';end if;
 if p_scope='season' then
   if t.season_id is null or not exists(select 1 from public.challenge_seasons where id=t.season_id and starts_at<=now() and ends_at>now()) then raise exception 'SEASON_NOT_OPEN'; end if;
   if cardinality(p_partners)>0 then raise exception 'INVALID_PARTICIPANTS'; end if;
 end if;
 if p_scope in ('solo','season') and coalesce(cardinality(p_partners),0)<>0 then raise exception 'INVALID_PARTICIPANTS'; end if;
 if p_scope in ('pair','occasion') and coalesce(cardinality(p_partners),0)<>1 then raise exception 'PARTNER_REQUIRED'; end if;
 if p_scope='room' then
   if p_room is null or not exists(select 1 from public.room_members where room_id=p_room and user_id=p_actor and role='host' and status='active') or not public.room_is_usable(p_room) then raise exception 'HOST_REQUIRED'; end if;
   if public.active_room_tier(p_actor)='free' then raise exception 'PLUS_REQUIRED'; end if;
   if coalesce(cardinality(p_partners),0)<2 then raise exception 'ROOM_CHALLENGE_NEEDS_GROUP'; end if;
 end if;
 if cardinality(p_partners)<>(select count(distinct x) from unnest(p_partners) x) or p_actor=any(p_partners) then raise exception 'INVALID_PARTICIPANTS'; end if;
 foreach u in array coalesce(p_partners,'{}') loop
   if p_scope='room' then
     if not public.is_room_member(p_room,u) then raise exception 'NOT_ROOM_MEMBER'; end if;
   elsif not public.shares_usable_squad(p_actor,u) then raise exception 'PARTNER_CONSENT_REQUIRED'; end if;
   if exists(select 1 from public.blocks where (blocker_id=p_actor and blocked_id=u) or (blocked_id=p_actor and blocker_id=u)) then raise exception 'USER_BLOCKED'; end if;
 end loop;
 v_limit:=(lim->>case p_scope when 'pair' then 'pair_limit' when 'season' then 'season_limit' when 'room' then 'room_limit' else 'solo_limit' end)::integer;
 select count(*) into v_count from public.challenges x join public.challenge_participants p on p.challenge_id=x.id where p.user_id=p_actor and p.status in ('invited','joined') and x.status in ('invited','scheduled','active') and x.scope=p_scope;
 if v_count>=v_limit then raise exception 'CHALLENGE_LIMIT'; end if;
 if p_title is not null and length(trim(p_title))>0 then
   if not (lim->>'custom')::boolean then raise exception 'PLUS_REQUIRED'; end if;
   if length(trim(p_title))>(cfg->>'title_max_length')::integer or p_title~*'(weight.?loss|lose.{0,12}(kg|pound)|calorie|fasting|burn.{0,8}cal|\$|₹|cash|money)' then raise exception 'UNSAFE_CHALLENGE'; end if;
 end if;
 if p_forfeit is not null and (t.format<>'duel' or not (lim->>'forfeits')::boolean or not exists(select 1 from public.forfeit_cards where id=p_forfeit and active)) then raise exception 'FORFEIT_UNAVAILABLE'; end if;
 select timezone into v_tz from public.profiles where id=p_actor;
 if v_tz is null then raise exception 'PROFILE_REQUIRED'; end if;
 v_today:=(now() at time zone v_tz)::date;
 if p_start is not null and (p_start<v_today+1 or p_start>v_today+(cfg->>'max_start_delay_days')::integer) then raise exception 'INVALID_START_DATE'; end if;
 v_tasks:=t.tasks;
 if t.format='checklist' and p_options?'tasks' and p_options->'tasks'<>to_jsonb(t.tasks) and not (lim->>'custom')::boolean then raise exception 'PLUS_REQUIRED';end if;
 if t.format='checklist' and p_options?'tasks' then
   select array_agg(value) into v_tasks from jsonb_array_elements_text(p_options->'tasks');
   if cardinality(v_tasks)<(cfg->>'checklist_min')::integer or cardinality(v_tasks)>(cfg->>'checklist_max')::integer or cardinality(v_tasks)<>(select count(distinct x) from unnest(v_tasks) x) then raise exception 'INVALID_TASKS'; end if;
 end if;
 rules:=(cfg->'rules')||t.rule_overrides||jsonb_build_object('format',t.format,'tasks',to_jsonb(v_tasks),'duration_days',p_duration,'pass_days',coalesce((t.rule_overrides->>'pass_days')::integer,p_duration),'weekly_days',coalesce((t.rule_overrides->>'weekly_days')::integer,p_duration),'allow_manual',t.allow_manual,'title_key',t.title_key,'desc_key',t.desc_key,'icon_key',t.icon_key,'chapters',t.chapters,'season_id',t.season_id,'requested_start',coalesce(p_start,v_today+1),'same_target',coalesce((p_options->>'same_target')::boolean,false));
 if coalesce((p_options->>'same_target')::boolean,false) then rules:=rules||jsonb_build_object('same_targets',p_targets);end if;
 if (p_options?'rest_weekdays' or p_options?'allow_manual') and not (lim->>'custom')::boolean then raise exception 'PLUS_REQUIRED';end if;
 if p_options?'rest_weekdays' then
  if exists(select 1 from jsonb_array_elements_text(p_options->'rest_weekdays') d where not (cfg->'rest_weekday_options')?d.value) then raise exception 'INVALID_REST_DAYS';end if;
  rules:=rules||jsonb_build_object('rest_weekdays',p_options->'rest_weekdays');
 end if;
 if p_options?'allow_manual' then rules:=rules||jsonb_build_object('allow_manual',(p_options->>'allow_manual')::boolean);end if;
 foreach task in array v_tasks loop
   if not (rules->'metrics')?task then raise exception 'UNSAFE_CHALLENGE_METRIC'; end if;
   target:=(p_targets->>task)::numeric;
   if target is null or target<(rules->'metrics'->task->>'min')::numeric or target>(rules->'metrics'->task->>'max')::numeric then raise exception 'INVALID_TARGET'; end if;
 end loop;
 if not public.check_rate_limit('challenge_create:'||p_actor::text,(cfg->>'creation_hourly_limit')::integer,3600) then raise exception 'RATE_LIMITED'; end if;
 insert into public.challenges(id,template_id,template_version,rules_snapshot,creator_id,scope,room_id,start_date,end_date,duration_days,status,forfeit_id,custom_title,invite_expires_at)
 values(p_id,t.id,t.version,rules,p_actor,p_scope,p_room,case when cardinality(p_partners)>0 then null else coalesce(p_start,v_today+1) end,case when cardinality(p_partners)>0 then null else coalesce(p_start,v_today+1)+p_duration-1 end,p_duration,case when cardinality(p_partners)>0 then 'invited' else 'scheduled' end,p_forfeit,nullif(trim(p_title),''),now()+make_interval(hours=>(cfg->>'invite_expiry_hours')::integer));
 insert into public.challenge_participants(challenge_id,user_id,status,targets,benefits,tz,start_date,joined_at,board_opt_in)
 values(p_id,p_actor,'joined',p_targets,lim,v_tz,case when cardinality(p_partners)>0 then null else coalesce(p_start,v_today+1) end,now(),coalesce((p_options->>'board_opt_in')::boolean,false));
 foreach u in array coalesce(p_partners,'{}') loop
   insert into public.challenge_participants(challenge_id,user_id,status,benefits,tz) select p_id,u,'invited',public.challenge_plan_config(u),timezone from public.profiles where id=u;
 end loop;
 update public.challenge_counters set joined_count=joined_count+1 where template_id=t.id;
 insert into public.challenge_events(id,challenge_id,actor_id,type) values(p_id,p_id,p_actor,'created');
 insert into public.challenge_dirty_queue(user_id) values(p_actor) on conflict(user_id) do update set updated_at=now();
 return jsonb_build_object('id',p_id);
end; $function$;

drop function public.create_trial_squad(uuid,uuid,text,text,uuid[]);
CREATE OR REPLACE FUNCTION public.create_trial_squad(p_room_id uuid, p_trial_id uuid, p_name text, p_device_hash text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_existing public.rooms;
  v_offer jsonb;
  v_room jsonb;
begin
  if v_uid is null then raise exception 'UNAUTHENTICATED'; end if;
  if p_room_id is null or p_trial_id is null or p_name is null or length(trim(p_name)) not between 1 and 100 then
    raise exception 'INVALID_ROOM_NAME';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text, 31));

  select * into v_existing from public.rooms where id = p_room_id;
  if found then
    if v_existing.created_by <> v_uid then raise exception 'NOT_AUTHORIZED'; end if;
    return jsonb_build_object(
      'room_id', v_existing.id,
      'name', v_existing.name,
      'code', v_existing.code,
      'role', 'host',
      'state', v_existing.state,
      'trial', public.get_plus_trial_offer(p_device_hash)
    );
  end if;

  if public.active_room_tier(v_uid) = 'free' then
    v_offer := public.start_trial_and_unlock_rooms(p_trial_id, p_device_hash);
  else
    v_offer := public.get_plus_trial_offer(p_device_hash);
  end if;

  v_room := public.create_room_v3(p_room_id, p_name, p_device_hash);

  return v_room || jsonb_build_object('trial', v_offer);
end;
$function$;

revoke all on function public.create_trial_squad(uuid,uuid,text,text) from public,anon;
grant execute on function public.create_trial_squad(uuid,uuid,text,text) to authenticated;

CREATE OR REPLACE FUNCTION public.get_user_navigation_badges()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_user_id uuid := auth.uid();
  v_chat_unread int := 0;
  v_unread_direct int := 0;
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

  select count(*) into v_unread_direct
  from public.direct_threads dt join public.direct_messages dm on dm.thread_id=dt.id
  left join public.direct_read_cursors c on c.thread_id=dt.id and c.user_id=v_user_id
  where v_user_id in (dt.user_low,dt.user_high) and dm.sender_id<>v_user_id
    and dm.created_at>coalesce(c.last_read_at,'epoch'::timestamptz)
    and public.can_direct_message(v_user_id,dm.sender_id);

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
    'chat', v_chat_unread + v_unread_direct,
    'room', v_incoming_room_requests,
    'feed', v_feed_notifications,
    'today', 0,
    'progress', 0
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.process_inactive_partner_notifications()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_count int := 0;
  v_item record;
  v_active_sender record;
begin
  for v_item in (
    select p.id as user_id, p.timezone
    from public.profiles p
    where public.is_user_inactive_2days(p.id)
      and not exists (
        select 1 from public.push_notification_queue q
        where q.user_id = p.id
          and q.notification_type = 'inactive_partner_catchup'
          and q.created_at >= (now() - interval '24 hours')
      )
  ) loop
    -- Find an active partner who logged recently (last 24 hours)
    select
      sub.partner_id as sender_id,
      pr.nickname as sender_nickname,
      sub.act_type as activity_type
    into v_active_sender
    from (
      -- Food log in last 24h
      select fe.user_id as partner_id, 'meal' as act_type, fe.logged_at
      from public.food_entries fe
      where fe.deleted_at is null and fe.logged_at >= (now() - interval '24 hours')
      union all
      -- Workout in last 24h
      select w.user_id as partner_id, 'workout' as act_type, coalesce(w.created_at, w.start_time, now()) as logged_at
      from public.workouts w
      where w.deleted_at is null and coalesce(w.created_at, w.start_time, now()) >= (now() - interval '24 hours')
    ) sub
    join public.profiles pr on pr.id = sub.partner_id
    where (
      -- Squad mate
      exists (
        select 1 from public.room_members rm1
        join public.room_members rm2 on rm1.room_id = rm2.room_id
        where rm1.user_id = v_item.user_id
          and rm2.user_id = sub.partner_id
          and rm1.status in ('active', 'paused')
          and rm2.status in ('active', 'paused')
          and public.room_is_usable(rm1.room_id)
      )
    )
    and not exists (
      select 1 from public.blocks bl
      where (bl.blocker_id = v_item.user_id and bl.blocked_id = sub.partner_id)
         or (bl.blocker_id = sub.partner_id and bl.blocked_id = v_item.user_id)
    )
    order by sub.logged_at desc
    limit 1;

    if v_active_sender.sender_id is not null then
      perform public.queue_push_notification(
        p_user_id := v_item.user_id,
        p_type := 'inactive_partner_catchup',
        p_title := coalesce(v_active_sender.sender_nickname, 'Your partner') || ' logged ' ||
                   case when v_active_sender.activity_type = 'workout' then 'a workout' else 'their meal' end,
        p_body := coalesce(v_active_sender.sender_nickname, 'Your partner') || ' logged ' ||
                  case when v_active_sender.activity_type = 'workout' then 'a workout' else 'their meal' end ||
                  ' and is ahead of you. Tap to catch up!',
        p_data := jsonb_build_object(
          'type', 'inactive_partner_catchup',
          'activityType', v_active_sender.activity_type,
          'senderId', v_active_sender.sender_id,
          'url', '/today'
        )
      );
      v_count := v_count + 1;
    end if;
  end loop;

  return v_count;
end;
$function$;

CREATE OR REPLACE FUNCTION public.trg_food_entries_inactive_catchup_push()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_sender_nick text;
  v_inactive_partner record;
begin
  if NEW.deleted_at is not null then
    return NEW;
  end if;

  select nickname into v_sender_nick from public.profiles where id = NEW.user_id;
  v_sender_nick := coalesce(v_sender_nick, 'Your partner');

  -- Find all inactive connected partners
  for v_inactive_partner in (
    with connected_partners as (
      -- Squad members in common usable rooms
      select distinct rm.user_id as partner_id
      from public.room_members rm
      join public.room_members sender_rm on sender_rm.room_id = rm.room_id and sender_rm.user_id = NEW.user_id
      join public.rooms r on r.id = rm.room_id
      where rm.user_id <> NEW.user_id
        and rm.status in ('active', 'paused')
        and sender_rm.status in ('active', 'paused')
        and r.state not in ('locked', 'archived')
        and public.room_is_usable(rm.room_id)

    )
    select cp.partner_id
    from connected_partners cp
    where public.is_user_inactive_2days(cp.partner_id)
      -- Avoid spam: at most one catchup push per 24 hours per recipient
      and not exists (
        select 1 from public.push_notification_queue q
        where q.user_id = cp.partner_id
          and q.notification_type = 'inactive_partner_catchup'
          and q.created_at >= (now() - interval '24 hours')
      )
      -- Blocks & mutes check
      and not exists (
        select 1 from public.blocks bl
        where (bl.blocker_id = cp.partner_id and bl.blocked_id = NEW.user_id)
           or (bl.blocker_id = NEW.user_id and bl.blocked_id = cp.partner_id)
      )
      and not exists (
        select 1 from public.member_mutes mm
        where mm.user_id = cp.partner_id and mm.muted_user_id = NEW.user_id
      )
  ) loop
    perform public.queue_push_notification(
      p_user_id := v_inactive_partner.partner_id,
      p_type := 'inactive_partner_catchup',
      p_title := v_sender_nick || ' logged their meal',
      p_body := v_sender_nick || ' logged their meal and is ahead of you. Tap to catch up!',
      p_data := jsonb_build_object(
        'type', 'inactive_partner_catchup',
        'activityType', 'meal',
        'senderId', NEW.user_id,
        'url', '/today'
      )
    );
  end loop;

  return NEW;
end;
$function$;

CREATE OR REPLACE FUNCTION public.trg_workouts_inactive_catchup_push()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_sender_nick text;
  v_inactive_partner record;
begin
  if NEW.deleted_at is not null then
    return NEW;
  end if;

  select nickname into v_sender_nick from public.profiles where id = NEW.user_id;
  v_sender_nick := coalesce(v_sender_nick, 'Your partner');

  -- Find all inactive connected partners
  for v_inactive_partner in (
    with connected_partners as (
      -- Squad members in common usable rooms
      select distinct rm.user_id as partner_id
      from public.room_members rm
      join public.room_members sender_rm on sender_rm.room_id = rm.room_id and sender_rm.user_id = NEW.user_id
      join public.rooms r on r.id = rm.room_id
      where rm.user_id <> NEW.user_id
        and rm.status in ('active', 'paused')
        and sender_rm.status in ('active', 'paused')
        and r.state not in ('locked', 'archived')
        and public.room_is_usable(rm.room_id)

    )
    select cp.partner_id
    from connected_partners cp
    where public.is_user_inactive_2days(cp.partner_id)
      -- Avoid spam: at most one catchup push per 24 hours per recipient
      and not exists (
        select 1 from public.push_notification_queue q
        where q.user_id = cp.partner_id
          and q.notification_type = 'inactive_partner_catchup'
          and q.created_at >= (now() - interval '24 hours')
      )
      -- Blocks & mutes check
      and not exists (
        select 1 from public.blocks bl
        where (bl.blocker_id = cp.partner_id and bl.blocked_id = NEW.user_id)
           or (bl.blocker_id = NEW.user_id and bl.blocked_id = cp.partner_id)
      )
      and not exists (
        select 1 from public.member_mutes mm
        where mm.user_id = cp.partner_id and mm.muted_user_id = NEW.user_id
      )
  ) loop
    perform public.queue_push_notification(
      p_user_id := v_inactive_partner.partner_id,
      p_type := 'inactive_partner_catchup',
      p_title := v_sender_nick || ' logged a workout',
      p_body := v_sender_nick || ' logged a workout and is ahead of you. Tap to catch up!',
      p_data := jsonb_build_object(
        'type', 'inactive_partner_catchup',
        'activityType', 'workout',
        'senderId', NEW.user_id,
        'url', '/today'
      )
    );
  end loop;

  return NEW;
end;
$function$;

-- Old private feed audiences stay inaccessible. No feed grants are restored.
CREATE OR REPLACE FUNCTION public.feed_can_read(p_post feed_posts, p_viewer uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select public.feed_ready(p_viewer) and p_post.state='published'
    and public.feed_unblocked(p_viewer,p_post.author_id)
    and (p_viewer=p_post.author_id or case p_post.audience

      when 'squads' then public.feed_room_connection(p_viewer,p_post.author_id)
      when 'community' then exists(select 1 from public.profiles p
        left join public.social_profiles s on s.user_id=p.id
        where p.id=p_post.author_id and p.discoverable and coalesce(s.is_public,true))
      else false end);
$function$;

CREATE OR REPLACE FUNCTION public.feed_share_targets(p_post uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare post public.feed_posts; actor uuid:=auth.uid();
begin
  select * into post from public.feed_posts where id=p_post;
  if not coalesce(public.feed_can_read(post,actor),false) then raise exception 'FEED_UNAVAILABLE'; end if;
  return jsonb_build_object('people',(
    select coalesce(jsonb_agg(public.feed_person(p.id) order by coalesce(p.nickname,p.username),p.id),'[]'::jsonb)
    from public.profiles p where p.id in (
      select other.user_id from public.room_members own join public.room_members other using(room_id)
        where own.user_id=actor and own.status in ('active','paused') and other.status in ('active','paused')
          and other.user_id<>actor and public.room_is_usable(own.room_id)
    ) and public.feed_unblocked(actor,p.id) and public.feed_can_read(post,p.id)
  ),'squads',(
    select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'name',r.name) order by r.name,r.id),'[]'::jsonb)
    from public.rooms r join public.room_members m on m.room_id=r.id
    where m.user_id=actor and m.status in ('active','paused') and public.room_is_usable(r.id)
      and exists(select 1 from public.room_members other where other.room_id=r.id and other.user_id<>actor and other.status in ('active','paused'))
      and not exists(select 1 from public.room_members other where other.room_id=r.id and other.user_id<>actor
        and other.status in ('active','paused') and not (public.feed_unblocked(actor,other.user_id) and public.feed_can_read(post,other.user_id)))
  ));
end;
$function$;

CREATE OR REPLACE FUNCTION public.feed_share_visible(p_share feed_shares)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select p_share.recipient_id=auth.uid() and public.feed_unblocked(p_share.sender_id,auth.uid())
    and case when p_share.room_id is null then false
      else public.feed_room_connection(p_share.sender_id,auth.uid(),p_share.room_id) end;
$function$;

CREATE OR REPLACE FUNCTION public.share_feed_post(p_id uuid, p_post uuid, p_target uuid, p_squad boolean)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare post public.feed_posts; actor uuid:=auth.uid(); targets jsonb; recipients integer; linked_room uuid;
begin
  select * into post from public.feed_posts where id=p_post;
  if not coalesce(public.feed_can_read(post,actor),false) then raise exception 'FEED_UNAVAILABLE'; end if;
  perform pg_advisory_xact_lock(hashtextextended(actor::text,502));
  select count(*) into recipients from public.feed_shares where sender_id=actor and id=p_id;
  if recipients>0 then
    if exists(select 1 from public.feed_shares s where s.sender_id=actor and s.id=p_id and
      (s.post_id<>p_post or (p_squad and s.room_id is distinct from p_target) or (not p_squad and s.recipient_id<>p_target)))
    then raise exception 'FEED_UNAVAILABLE'; end if;
    return recipients;
  end if;
  if (select count(distinct id) from public.feed_shares where sender_id=actor and created_at>now()-interval '1 hour')>=30 then raise exception 'FEED_LIMIT'; end if;
  targets:=public.feed_share_targets(p_post);
  if p_id is null or p_target is null or p_squad is null then raise exception 'FEED_UNAVAILABLE'; end if;
  if p_squad then
    if not (targets->'squads' @> jsonb_build_array(jsonb_build_object('id',p_target))) then raise exception 'FEED_UNAVAILABLE'; end if;
    insert into public.feed_shares(id,post_id,sender_id,recipient_id,room_id)
      select p_id,p_post,actor,user_id,p_target from public.room_members
      where room_id=p_target and user_id<>actor and status in ('active','paused');
    get diagnostics recipients=row_count;
    return recipients;
  end if;
  if not (targets->'people' @> jsonb_build_array(jsonb_build_object('id',p_target))) then raise exception 'FEED_UNAVAILABLE'; end if;
    select a.room_id into linked_room from public.room_members a join public.room_members b using(room_id)
      where a.user_id=actor and b.user_id=p_target and a.status in ('active','paused') and b.status in ('active','paused')
        and public.room_is_usable(a.room_id) order by a.room_id limit 1;
    if linked_room is null then raise exception 'FEED_UNAVAILABLE'; end if;
  insert into public.feed_shares(id,post_id,sender_id,recipient_id,room_id) values(p_id,p_post,actor,p_target,linked_room);
  return 1;
end;
$function$;

drop function public.feed_friends(uuid,uuid);
drop trigger friend_connection_blocked on public.blocks;
drop trigger friend_request_push on public.friend_requests;
update public.push_notification_queue
  set status='skipped',skip_reason='FEATURE_RETIRED'
  where status in ('pending','processing')
    and (data->>'kind' in ('friend_request','friend_accepted') or data->>'url'='/friends');
drop function public.block_friend_connection(),public.friend_request_push(),
  public.get_friend_inbox(uuid),public.get_friend_progress(uuid,integer),
  public.get_friend_request_quota(uuid), public.respond_friend_request(uuid,uuid,text),
  public.send_friend_request(uuid,uuid,uuid), public.set_friend_progress(uuid,uuid,text[],uuid,uuid),
  public.friend_progress_request(uuid),public.create_squad_with_friends(uuid,text,uuid[]);

-- Keep historical records out of the API for rollback. No client or worker gets access.
create schema retired_social_202612;
revoke all on schema retired_social_202612 from public,anon,authenticated,service_role;
alter table public.friend_progress_permissions set schema retired_social_202612;
alter table public.friend_request_sends set schema retired_social_202612;
alter table public.friend_requests set schema retired_social_202612;
revoke all on all tables in schema retired_social_202612 from public,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION public.send_room_invitation(p_room_id uuid, p_username text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_caller_member record;
  v_room record;
  v_recipient record;
  v_member_count integer;
  v_cap integer;
  v_pending_count integer;
  v_req_id uuid;
begin
  if v_uid is null then
    raise exception 'UNAUTHENTICATED' using errcode = 'P0001';
  end if;

  select * into v_caller_member
  from public.room_members
  where room_id = p_room_id and user_id = v_uid and status = 'active';

  if not found then
    raise exception 'NOT_ROOM_MEMBER' using errcode = 'P0001';
  end if;

  select * into v_room
  from public.rooms
  where id = p_room_id
  for update;

  if not found or v_room.state = 'archived' then
    raise exception 'ROOM_NOT_FOUND' using errcode = 'P0001';
  end if;

  if not public.room_is_usable(p_room_id) or v_room.state = 'locked' then
    raise exception 'ROOM_LOCKED' using errcode = 'P0001';
  end if;

  if public.active_room_tier(v_room.plan_holder_id) = 'free' then
    raise exception 'PLAN_REQUIRED' using errcode = 'P0001';
  end if;

  if v_room.who_can_invite = 'host_only' and v_caller_member.role <> 'host' then
    raise exception 'HOST_ONLY_INVITE' using errcode = 'P0001';
  end if;

  if v_room.state = 'over_capacity' then
    raise exception 'ROOM_FULL' using errcode = 'P0001';
  end if;

  v_cap := public.room_cap(p_room_id);
  select count(*) into v_member_count
  from public.room_members
  where room_id = p_room_id and status = 'active';

  if v_member_count >= v_cap then
    raise exception 'ROOM_FULL' using errcode = 'P0001';
  end if;

  select id, discoverable into v_recipient
  from public.profiles
  where username = lower(regexp_replace(trim(p_username),'^@',''))::citext;

  if not found or not v_recipient.discoverable then
    raise exception 'USER_NOT_FOUND' using errcode = 'P0001';
  end if;

  if v_recipient.id = v_uid then
    raise exception 'CANNOT_INVITE_SELF' using errcode = 'P0001';
  end if;

  if exists (
    select 1 from public.blocks
    where (blocker_id = v_uid and blocked_id = v_recipient.id)
       or (blocker_id = v_recipient.id and blocked_id = v_uid)
  ) then
    raise exception 'USER_BLOCKED' using errcode = 'P0001';
  end if;

  if exists (
    select 1 from public.room_members
    where room_id = p_room_id and user_id = v_recipient.id and status in ('active', 'paused')
  ) then
    raise exception 'ALREADY_MEMBER' using errcode = 'P0001';
  end if;

  -- The room lock also serializes retries after an interrupted response.
  select id into v_req_id from public.room_requests
  where room_id=p_room_id and sender_id=v_uid and recipient_id=v_recipient.id
    and type='invitation' and status='pending' and expires_at>now() limit 1;
  if found then
    return jsonb_build_object('request_id',v_req_id,'room_id',p_room_id,'recipient_id',v_recipient.id,'status','pending');
  end if;

  if not public.check_rate_limit('req_hour:' || v_uid::text, 10, 3600) then
    raise exception 'HOURLY_REQUEST_LIMIT_REACHED' using errcode = 'P0001';
  end if;

  select count(*) into v_pending_count
  from public.room_requests
  where (sender_id = v_uid or recipient_id = v_uid)
    and status = 'pending' and expires_at > now();

  if v_pending_count >= 20 then
    raise exception 'REQUEST_LIMIT_REACHED' using errcode = 'P0001';
  end if;

  insert into public.room_requests (
    room_id, sender_id, recipient_id, type, status, expires_at
  ) values (
    p_room_id, v_uid, v_recipient.id, 'invitation', 'pending', now() + interval '14 days'
  )
  returning id into v_req_id;

  return jsonb_build_object(
    'request_id', v_req_id,
    'room_id', p_room_id,
    'recipient_id', v_recipient.id,
    'status', 'pending'
  );
end;
$function$;

notify pgrst,'reload schema';
