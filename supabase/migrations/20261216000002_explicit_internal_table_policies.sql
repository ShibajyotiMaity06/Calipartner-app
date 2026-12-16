-- These RPC-only tables already revoke all client grants and have RLS enabled.
-- Keep direct client access closed even if a permissive policy is added later.
create policy referral_links_no_client_access on public.coin_referral_links
  as restrictive for all to anon, authenticated using (false) with check (false);
create policy referral_claims_no_client_access on public.coin_referral_claims
  as restrictive for all to anon, authenticated using (false) with check (false);
create policy companion_previews_no_client_access on public.companion_previews
  as restrictive for all to anon, authenticated using (false) with check (false);
