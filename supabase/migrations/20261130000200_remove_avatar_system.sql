-- Remove 2D avatar, dress/outfits, accessories, wardrobe, levels, and AI avatar generation.
-- Preserve CaliCash (cc_packs, cc_ledger, cc_purchases, cc_web_orders, cc_web_events).

drop trigger if exists avatar_timezone_guard on public.profiles cascade;
drop trigger if exists avatar_challenge_reward on public.challenge_participants cascade;
drop function if exists public.avatar_timezone_guard() cascade;
drop function if exists public.avatar_challenge_reward() cascade;

drop function if exists public.get_custom_avatar(uuid) cascade;
drop function if exists public.begin_custom_avatar(uuid, uuid, text) cascade;
drop function if exists public.complete_custom_avatar(uuid, uuid, uuid, text) cascade;
drop function if exists public.finish_custom_avatar(uuid, uuid, uuid, text) cascade;
drop function if exists public.fail_custom_avatar(uuid, uuid, uuid) cascade;
drop function if exists public.create_avatar(text, text, uuid) cascade;
drop function if exists public.avatar_create(text, text) cascade;
drop function if exists public.avatar_save(uuid, text, text, jsonb, jsonb) cascade;
drop function if exists public.avatar_purchase(uuid, text, text, int) cascade;
drop function if exists public.save_loadout(jsonb, jsonb, text, uuid) cascade;
drop function if exists public.buy_avatar_product(text, uuid) cascade;
drop function if exists public.buy_avatar_bundle(text, uuid) cascade;
drop function if exists public.get_avatar_public(uuid[]) cascade;
drop function if exists public.get_avatar_state() cascade;
drop function if exists public.claim_daily_drop() cascade;
drop function if exists public.avatar_level_for(uuid) cascade;
drop function if exists public.avatar_snapshot(uuid) cascade;
drop function if exists public.avatar_reconcile_rewards() cascade;
drop function if exists public.avatar_require_actor() cascade;
drop function if exists public.avatar_tier_allows(text, uuid) cascade;
drop function if exists public.avatar_qualifying_days(uuid) cascade;
drop function if exists public.avatar_reward(uuid, text, text) cascade;
drop function if exists public.avatar_starter_reward(uuid, text) cascade;
drop function if exists public.get_avatar_reward_state() cascade;

drop table if exists public.avatar_generation_requests cascade;
drop table if exists public.avatar_wishlist cascade;
drop table if exists public.user_loadouts cascade;
drop table if exists public.user_products cascade;
drop table if exists public.avatar_profiles cascade;
drop table if exists public.avatar_products cascade;
drop table if exists public.avatar_collections cascade;
drop table if exists public.avatar_tints cascade;
drop table if exists public.avatar_levels cascade;
drop table if exists public.starter_path_progress cascade;
drop table if exists public.xp_ledger cascade;
drop table if exists public.avatar_requests cascade;
drop table if exists public.avatar_config cascade;

-- Lightweight wallet summary RPC for CaliCash (without avatar system dependencies)
create or replace function public.get_cc_wallet()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  actor uuid := auth.uid();
  balances jsonb;
  packs_json jsonb;
  ledger_json jsonb;
begin
  if actor is null then
    raise exception 'UNAUTHENTICATED';
  end if;

  select jsonb_build_object(
    'earned', coalesce(sum(delta) filter (where wallet = 'earned'), 0),
    'purchased', coalesce(sum(delta) filter (where wallet = 'purchased'), 0)
  )
  into balances
  from public.cc_ledger
  where user_id = actor;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', id,
    'store_product_id', store_product_id,
    'cc', cc,
    'active', active
  ) order by cc asc), '[]'::jsonb)
  into packs_json
  from public.cc_packs
  where active = true;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', id,
    'wallet', wallet,
    'delta', delta,
    'reason', reason,
    'created_at', created_at
  ) order by created_at desc), '[]'::jsonb)
  into ledger_json
  from (
    select id, wallet, delta, reason, created_at
    from public.cc_ledger
    where user_id = actor
    order by created_at desc
    limit 25
  ) recent;

  return jsonb_build_object(
    'balances', coalesce(balances, jsonb_build_object('earned', 0, 'purchased', 0)),
    'packs', packs_json,
    'ledger', ledger_json
  );
end;
$$;

revoke all on function public.get_cc_wallet() from public, anon;
grant execute on function public.get_cc_wallet() to authenticated;

-- Recreate get_coin_earn_options without avatar_config or create_character
create or replace function public.get_coin_earn_options()
returns table(action text, amount integer)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select items.* from (
    select
      case r.action when 'daily_drop' then 'meal' else r.action end as action,
      r.cc as amount
    from public.cc_earn_rules r
    where r.active and r.cc > 0
    union all
    values
      ('first_log', 10),
      ('first_workout', 10),
      ('three_day_streak', 25),
      ('referral_join', 15),
      ('referral_new_member', 15),
      ('referral_purchase', 100)
  ) items
  where auth.uid() is not null;
$$;

revoke all on function public.get_coin_earn_options() from public, anon;
grant execute on function public.get_coin_earn_options() to authenticated;
