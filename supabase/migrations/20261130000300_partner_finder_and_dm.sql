-- Partner Finder discovery filters/passes/match metadata + 1-on-1 Direct Messaging (108-114)

alter table public.social_profiles
  add column if not exists preferred_time text not null default 'either'
    check (preferred_time in ('morning', 'evening', 'either')),
  add column if not exists interests text[] not null default '{}',
  add column if not exists languages text[] not null default '{English}',
  add column if not exists schedule_text text not null default ''
    check (char_length(schedule_text) <= 120),
  add column if not exists latitude double precision,
  add column if not exists longitude double precision;

create table if not exists public.partner_finder_passes (
  user_id uuid not null references public.profiles(id) on delete cascade,
  target_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, target_id),
  check (user_id <> target_id)
);
alter table public.partner_finder_passes enable row level security;
drop policy if exists partner_finder_passes_no_direct on public.partner_finder_passes;
create policy partner_finder_passes_no_direct on public.partner_finder_passes
  for all to authenticated using (false) with check (false);

-- 1-on-1 Direct Messaging threads & messages
create table if not exists public.direct_threads (
  id uuid primary key default gen_random_uuid(),
  user_low uuid not null references public.profiles(id) on delete cascade,
  user_high uuid not null references public.profiles(id) on delete cascade,
  matched_via text not null default 'partner_finder'
    check (matched_via in ('partner_finder', 'friends')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (user_low < user_high),
  unique (user_low, user_high)
);
alter table public.direct_threads enable row level security;
drop policy if exists direct_threads_no_direct on public.direct_threads;
create policy direct_threads_no_direct on public.direct_threads
  for all to authenticated using (false) with check (false);

create table if not exists public.direct_messages (
  id uuid primary key,
  thread_id uuid not null references public.direct_threads(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(trim(body)) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index if not exists direct_messages_thread_created
  on public.direct_messages(thread_id, created_at asc, id asc);
alter table public.direct_messages enable row level security;
drop policy if exists direct_messages_no_direct on public.direct_messages;
create policy direct_messages_no_direct on public.direct_messages
  for all to authenticated using (false) with check (false);

create table if not exists public.direct_read_cursors (
  thread_id uuid not null references public.direct_threads(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  last_read_at timestamptz not null default now(),
  primary key (thread_id, user_id)
);
alter table public.direct_read_cursors enable row level security;
drop policy if exists direct_read_cursors_no_direct on public.direct_read_cursors;
create policy direct_read_cursors_no_direct on public.direct_read_cursors
  for all to authenticated using (false) with check (false);

-- Save Partner Finder profile preferences (banded discovery fields)
create or replace function public.set_partner_finder_profile(
  p_preferred_time text default 'either',
  p_interests text[] default '{}',
  p_languages text[] default '{English}',
  p_schedule_text text default '',
  p_latitude double precision default null,
  p_longitude double precision default null,
  p_actor_id uuid default auth.uid()
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_time text := coalesce(nullif(trim(lower(p_preferred_time)), ''), 'either');
  v_schedule text := left(trim(coalesce(p_schedule_text, '')), 120);
begin
  if v_uid is null then raise exception 'UNAUTHENTICATED'; end if;
  if v_uid is distinct from p_actor_id then raise exception 'NOT_AUTHORIZED'; end if;
  if v_time not in ('morning', 'evening', 'either') then
    raise exception 'INVALID_PREFERRED_TIME';
  end if;

  insert into public.social_profiles (
    user_id, bio, training_style, instagram_handle, website_url, is_public,
    mutation_id, edited_at, preferred_time, interests, languages, schedule_text,
    latitude, longitude
  ) values (
    v_uid, '', '', '', '', false,
    gen_random_uuid(), now(), v_time,
    coalesce(p_interests, '{}'),
    case when coalesce(array_length(p_languages, 1), 0) = 0 then array['English'] else p_languages end,
    v_schedule,
    p_latitude,
    p_longitude
  )
  on conflict (user_id) do update set
    preferred_time = excluded.preferred_time,
    interests = excluded.interests,
    languages = excluded.languages,
    schedule_text = excluded.schedule_text,
    latitude = coalesce(excluded.latitude, public.social_profiles.latitude),
    longitude = coalesce(excluded.longitude, public.social_profiles.longitude),
    updated_at = now();

  return jsonb_build_object('saved', true);
end;
$$;
revoke all on function public.set_partner_finder_profile(text, text[], text[], text, double precision, double precision, uuid) from public, anon;
grant execute on function public.set_partner_finder_profile(text, text[], text[], text, double precision, double precision, uuid) to authenticated;

-- Pass on a Partner Finder candidate
create or replace function public.pass_partner_finder(
  p_target_id uuid,
  p_actor_id uuid default auth.uid()
) returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then raise exception 'UNAUTHENTICATED'; end if;
  if auth.uid() is distinct from p_actor_id then raise exception 'NOT_AUTHORIZED'; end if;
  if p_target_id is null or p_target_id = auth.uid() then raise exception 'INVALID_TARGET'; end if;

  insert into public.partner_finder_passes (user_id, target_id)
  values (auth.uid(), p_target_id)
  on conflict (user_id, target_id) do nothing;
end;
$$;
revoke all on function public.pass_partner_finder(uuid, uuid) from public, anon;
grant execute on function public.pass_partner_finder(uuid, uuid) to authenticated;

-- Privacy-safe Pro-gated Partner Finder browse (full inline banded card, never exposing weight/height/calories/@username before match)
create or replace function public.browse_partner_finder(
  p_age_min integer default 18,
  p_age_max integer default 65,
  p_training_styles text[] default '{}',
  p_preferred_time text default 'either',
  p_distance_km integer default null,
  p_actor_id uuid default auth.uid()
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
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
      'schedule_text', coalesce(s.schedule_text, ''),
      'relationship', case
        when fr.status = 'accepted' then 'friends'
        when fr.sender_id = v_uid then 'outgoing'
        when fr.recipient_id = v_uid then 'incoming'
        else 'none'
      end,
      'request_id', fr.id
    ) as item
    from public.profiles p
    left join public.social_profiles s on s.user_id = p.id
    left join public.friend_requests fr
      on fr.pair_low = least(v_uid, p.id)
     and fr.pair_high = greatest(v_uid, p.id)
     and fr.status in ('pending', 'accepted')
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
      and (fr.status is null or fr.status = 'incoming')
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
$$;
revoke all on function public.browse_partner_finder(integer, integer, text[], text, integer, uuid) from public, anon;
grant execute on function public.browse_partner_finder(integer, integer, text[], text, integer, uuid) to authenticated;

-- Helper: verify direct-messaging eligibility (accepted friends, no block)
create or replace function public.can_direct_message(p_user_a uuid, p_user_b uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select p_user_a is not null
     and p_user_b is not null
     and p_user_a <> p_user_b
     and exists (
       select 1 from public.friend_requests fr
       where fr.pair_low = least(p_user_a, p_user_b)
         and fr.pair_high = greatest(p_user_a, p_user_b)
         and fr.status = 'accepted'
     )
     and not exists (
       select 1 from public.blocks b
       where (b.blocker_id = p_user_a and b.blocked_id = p_user_b)
          or (b.blocker_id = p_user_b and b.blocked_id = p_user_a)
     );
$$;
revoke all on function public.can_direct_message(uuid, uuid) from public, anon;

create or replace function public.get_or_create_direct_thread(
  p_partner_id uuid,
  p_matched_via text default 'partner_finder',
  p_actor_id uuid default auth.uid()
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_low uuid;
  v_high uuid;
  v_thread public.direct_threads;
  v_via text := case when p_matched_via = 'friends' then 'friends' else 'partner_finder' end;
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
$$;
revoke all on function public.get_or_create_direct_thread(uuid, text, uuid) from public, anon;
grant execute on function public.get_or_create_direct_thread(uuid, text, uuid) to authenticated;

create or replace function public.list_direct_threads(p_actor_id uuid default auth.uid())
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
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
      and public.can_direct_message(v_uid, partner.id)
  ) sub;

  return v_result;
end;
$$;
revoke all on function public.list_direct_threads(uuid) from public, anon;
grant execute on function public.list_direct_threads(uuid) to authenticated;

create or replace function public.list_direct_messages(
  p_thread_id uuid,
  p_limit integer default 60,
  p_actor_id uuid default auth.uid()
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_thread public.direct_threads;
  v_partner_id uuid;
  v_partner public.profiles;
  v_messages jsonb;
begin
  if v_uid is null then raise exception 'UNAUTHENTICATED'; end if;
  if v_uid is distinct from p_actor_id then raise exception 'NOT_AUTHORIZED'; end if;

  select * into v_thread from public.direct_threads where id = p_thread_id;
  if not found or (v_thread.user_low <> v_uid and v_thread.user_high <> v_uid) then
    raise exception 'THREAD_NOT_FOUND';
  end if;

  v_partner_id := case when v_thread.user_low = v_uid then v_thread.user_high else v_thread.user_low end;
  if not public.can_direct_message(v_uid, v_partner_id) then
    raise exception 'DIRECT_MESSAGE_NOT_ALLOWED';
  end if;

  select * into v_partner from public.profiles where id = v_partner_id;

  select coalesce(jsonb_agg(m_json order by created_at asc), '[]'::jsonb) into v_messages
  from (
    select
      m.created_at,
      jsonb_build_object(
        'id', m.id,
        'thread_id', m.thread_id,
        'sender_id', m.sender_id,
        'body', m.body,
        'created_at', m.created_at
      ) as m_json
    from public.direct_messages m
    where m.thread_id = p_thread_id
    order by m.created_at desc, m.id desc
    limit greatest(1, least(200, coalesce(p_limit, 60)))
  ) sub;

  return jsonb_build_object(
    'thread_id', v_thread.id,
    'matched_via', v_thread.matched_via,
    'created_at', v_thread.created_at,
    'partner', jsonb_build_object(
      'id', v_partner.id,
      'nickname', v_partner.nickname,
      'username', v_partner.username
    ),
    'messages', v_messages
  );
end;
$$;
revoke all on function public.list_direct_messages(uuid, integer, uuid) from public, anon;
grant execute on function public.list_direct_messages(uuid, integer, uuid) to authenticated;

create or replace function public.send_direct_message(
  p_id uuid,
  p_thread_id uuid,
  p_body text,
  p_actor_id uuid default auth.uid()
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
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

  insert into public.direct_messages (id, thread_id, sender_id, body)
  values (p_id, p_thread_id, v_uid, v_clean)
  on conflict (id) do nothing
  returning * into v_msg;

  if not found then
    select * into v_msg from public.direct_messages where id = p_id and sender_id = v_uid;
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
$$;
revoke all on function public.send_direct_message(uuid, uuid, text, uuid) from public, anon;
grant execute on function public.send_direct_message(uuid, uuid, text, uuid) to authenticated;

create or replace function public.mark_direct_thread_read(
  p_thread_id uuid,
  p_actor_id uuid default auth.uid()
) returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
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
  insert into public.direct_read_cursors (thread_id, user_id, last_read_at)
  values (p_thread_id, v_uid, now())
  on conflict (thread_id, user_id) do update set last_read_at = now();
end;
$$;
revoke all on function public.mark_direct_thread_read(uuid, uuid) from public, anon;
grant execute on function public.mark_direct_thread_read(uuid, uuid) to authenticated;
