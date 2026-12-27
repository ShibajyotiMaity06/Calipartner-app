import { describe, expect, it } from 'vitest';
import {
  BASIC_PRODUCTS,
  compareTiers,
  DEFAULT_REMOTE_CONFIG,
  getNextHigherTier,
  getTierCap,
  getTrialBannerInfo,
  isEventNewer,
  isTierDowngrade,
  isTierUpgrade,
  mapProductIdToTierAndPeriod,
  mapWebhookEventToEntitlementStatus,
  PLUS_PRODUCTS,
  PRO_PRODUCTS,
  reconcileRoomSubscriptions,
  REVENUECAT_PRODUCT_IDS,
  shouldShowPaywallForInvite,
  TIER_RANKS,
  verifyWebhookAuth,
  getPaywallTriggerData,
  PRICING_PLANS,
  isFeatureAllowed,
  getRequiredTierForFeature,
} from './subscriptions';
import type { Entitlement } from './types';

describe('Phase 10 Core: Subscriptions, Offerings, Tiers & Periods', () => {
  it('preserves legacy product IDs and includes both six-month tiers', () => {
    expect(REVENUECAT_PRODUCT_IDS).toHaveLength(11);
    expect(REVENUECAT_PRODUCT_IDS).toContain('basic_monthly');
    expect(REVENUECAT_PRODUCT_IDS).toContain('basic_quarterly');
    expect(REVENUECAT_PRODUCT_IDS).toContain('basic_annual');
    expect(REVENUECAT_PRODUCT_IDS).toContain('plus_monthly');
    expect(REVENUECAT_PRODUCT_IDS).toContain('plus_semiannual');
    expect(REVENUECAT_PRODUCT_IDS).toContain('pro_semiannual');
    expect(REVENUECAT_PRODUCT_IDS).toContain('plus_quarterly');
    expect(REVENUECAT_PRODUCT_IDS).toContain('plus_annual');
    expect(REVENUECAT_PRODUCT_IDS).toContain('pro_monthly');
    expect(REVENUECAT_PRODUCT_IDS).toContain('pro_quarterly');
    expect(REVENUECAT_PRODUCT_IDS).toContain('pro_annual');
  });

  it('correctly parses store product IDs to tier and period', () => {
    expect(mapProductIdToTierAndPeriod(BASIC_PRODUCTS.monthly)).toEqual({
      tier: 'basic',
      period: 'monthly',
    });
    expect(mapProductIdToTierAndPeriod(BASIC_PRODUCTS.quarterly)).toEqual({
      tier: 'basic',
      period: 'quarterly',
    });
    expect(mapProductIdToTierAndPeriod(BASIC_PRODUCTS.annual)).toEqual({
      tier: 'basic',
      period: 'annual',
    });

    expect(mapProductIdToTierAndPeriod(PLUS_PRODUCTS.monthly)).toEqual({
      tier: 'plus',
      period: 'monthly',
    });
    expect(mapProductIdToTierAndPeriod(PLUS_PRODUCTS.quarterly)).toEqual({
      tier: 'plus',
      period: 'quarterly',
    });
    expect(mapProductIdToTierAndPeriod(PLUS_PRODUCTS.annual)).toEqual({
      tier: 'plus',
      period: 'annual',
    });

    expect(mapProductIdToTierAndPeriod(PRO_PRODUCTS.monthly)).toEqual({
      tier: 'pro',
      period: 'monthly',
    });
    expect(mapProductIdToTierAndPeriod(PRO_PRODUCTS.quarterly)).toEqual({
      tier: 'pro',
      period: 'quarterly',
    });
    expect(mapProductIdToTierAndPeriod(PRO_PRODUCTS.annual)).toEqual({
      tier: 'pro',
      period: 'annual',
    });

    // Variations
    expect(mapProductIdToTierAndPeriod('calipartner_pro_annual_store')).toEqual({
      tier: 'pro',
      period: 'annual',
    });
    expect(mapProductIdToTierAndPeriod('plus_three_month')).toEqual({
      tier: 'plus',
      period: 'quarterly',
    });

    // Unknown product id returns null
    expect(mapProductIdToTierAndPeriod('invalid_product')).toBeNull();
  });

  it('ranks tiers Basic < Plus < Pro < Community', () => {
    expect(TIER_RANKS.basic).toBeLessThan(TIER_RANKS.plus);
    expect(TIER_RANKS.plus).toBeLessThan(TIER_RANKS.pro);
    expect(TIER_RANKS.pro).toBeLessThan(TIER_RANKS.community);

    expect(compareTiers('basic', 'plus')).toBeLessThan(0);
    expect(compareTiers('pro', 'plus')).toBeGreaterThan(0);
    expect(compareTiers('pro', 'pro')).toBe(0);

    expect(isTierUpgrade('basic', 'plus')).toBe(true);
    expect(isTierUpgrade('plus', 'pro')).toBe(true);
    expect(isTierUpgrade('pro', 'basic')).toBe(false);

    expect(isTierDowngrade('pro', 'plus')).toBe(true);
    expect(isTierDowngrade('plus', 'basic')).toBe(true);
    expect(isTierDowngrade('basic', 'pro')).toBe(false);

    expect(getNextHigherTier('basic')).toBe('plus');
    expect(getNextHigherTier('plus')).toBe('pro');
    expect(getNextHigherTier('pro')).toBe('community');
  });

  it('reads remote config caps with fallback to defaults (Plus 10, Pro 20)', () => {
    expect(getTierCap('basic')).toBe(2);
    expect(getTierCap('plus')).toBe(5);
    expect(getTierCap('pro')).toBe(9999);

    const customConfig = {
      room_caps: { basic: 6, plus: 25, pro: 60, community: 120 },
    };
    expect(getTierCap('basic', customConfig)).toBe(6);
    expect(getTierCap('plus', customConfig)).toBe(25);
    expect(getTierCap('pro', customConfig)).toBe(60);

    expect(DEFAULT_REMOTE_CONFIG.community_tier_enabled).toBe(false);
    expect(DEFAULT_REMOTE_CONFIG.trial_length_days).toBe(0);
    expect(DEFAULT_REMOTE_CONFIG.trial_cap).toBe(5);
  });
});

describe('Phase 10 Core: Webhook Verification & State Transitions', () => {
  it('verifies webhook authorization header securely', () => {
    const secret = 'rc_webhook_secret_98765';

    expect(verifyWebhookAuth(`Bearer ${secret}`, secret)).toBe(true);
    expect(verifyWebhookAuth(secret, secret)).toBe(true);
    expect(verifyWebhookAuth('Bearer wrong_secret', secret)).toBe(false);
    expect(verifyWebhookAuth(null, secret)).toBe(false);
    expect(verifyWebhookAuth('', secret)).toBe(false);
    expect(verifyWebhookAuth('Bearer ', secret)).toBe(false);
  });

  it('maps webhook event types to correct entitlement statuses', () => {
    expect(mapWebhookEventToEntitlementStatus('INITIAL_PURCHASE')).toBe('paid');
    expect(mapWebhookEventToEntitlementStatus('RENEWAL')).toBe('paid');
    expect(mapWebhookEventToEntitlementStatus('PRODUCT_CHANGE')).toBe('paid');
    expect(mapWebhookEventToEntitlementStatus('UNCANCELLATION')).toBe('paid');
    expect(mapWebhookEventToEntitlementStatus('SUBSCRIPTION_EXTENDED')).toBe('paid');

    // Billing issue maps to grace
    expect(mapWebhookEventToEntitlementStatus('BILLING_ISSUE')).toBe('grace');

    // Cancellation: remains paid until expiration
    expect(mapWebhookEventToEntitlementStatus('CANCELLATION', 'paid')).toBe('paid');
    expect(mapWebhookEventToEntitlementStatus('CANCELLATION', 'grace')).toBe('grace');

    // Expiration and refund (revocation) map to lapsed
    expect(mapWebhookEventToEntitlementStatus('EXPIRATION')).toBe('lapsed');
    expect(mapWebhookEventToEntitlementStatus('REVOCATION')).toBe('lapsed');
  });

  it('handles out-of-order webhook detection using timestamps', () => {
    const t1 = new Date('2026-10-10T10:00:00Z');
    const t2 = new Date('2026-10-10T11:00:00Z');

    expect(isEventNewer(t2, t1)).toBe(true);
    expect(isEventNewer(t1, t2)).toBe(false);
    expect(isEventNewer(t1, null)).toBe(true);
  });
});

describe('Phase 10 Core: Two Subscriptions for One Room (PRD 7.11)', () => {
  it('resolves two subscriptions on the same room: higher tier counts, other flagged unattached', () => {
    const now = Date.now();
    const future = new Date(now + 30 * 24 * 60 * 60 * 1000).toISOString();

    const subAlex: Entitlement = {
      user_id: 'user-alex',
      tier: 'plus', // cap 20
      period: 'monthly',
      source: 'apple',
      status: 'paid',
      attached_room_id: 'room-1',
      period_end: future,
      created_at: new Date(now - 1000).toISOString(),
    };

    const subBob: Entitlement = {
      user_id: 'user-bob',
      tier: 'pro', // cap 50 (higher!)
      period: 'monthly',
      source: 'google',
      status: 'paid',
      attached_room_id: 'room-1',
      period_end: future,
      created_at: new Date(now).toISOString(),
    };

    const result = reconcileRoomSubscriptions([subAlex, subBob]);

    expect(result.active).not.toBeNull();
    expect(result.active?.user_id).toBe('user-bob'); // Pro won
    expect(result.active?.tier).toBe('pro');
    expect(result.active?.is_unattached).toBe(false);

    expect(result.unattached).toHaveLength(1);
    expect(result.unattached[0]!.user_id).toBe('user-alex');
    expect(result.unattached[0]!.is_unattached).toBe(true);
  });

  it('resolves equal tier subscriptions by later period_end', () => {
    const now = Date.now();
    const endSoon = new Date(now + 10 * 24 * 60 * 60 * 1000).toISOString();
    const endLater = new Date(now + 60 * 24 * 60 * 60 * 1000).toISOString();

    const sub1: Entitlement = {
      user_id: 'user-1',
      tier: 'basic',
      period: 'monthly',
      source: 'apple',
      status: 'paid',
      attached_room_id: 'room-1',
      period_end: endSoon,
    };

    const sub2: Entitlement = {
      user_id: 'user-2',
      tier: 'basic',
      period: 'quarterly',
      source: 'google',
      status: 'paid',
      attached_room_id: 'room-1',
      period_end: endLater,
    };

    const result = reconcileRoomSubscriptions([sub1, sub2]);
    expect(result.active?.user_id).toBe('user-2');
    expect(result.active?.is_unattached).toBe(false);
    expect(result.unattached[0]!.user_id).toBe('user-1');
    expect(result.unattached[0]!.is_unattached).toBe(true);
  });
});

describe('Phase 10 Core: Paywall Triggers & Trial Banners (CaliPartner Pricing Plan v2)', () => {
  it('provides structured data for paywall triggers with Plus and Pro tiers', () => {
    const t1 = getPaywallTriggerData('create_room_after_trial');
    expect(t1.suggestedTier).toBe('plus');
    expect(t1.allowsTrial).toBe(false);

    const t2 = getPaywallTriggerData('add_member_beyond_cap', 'plus');
    expect(t2.suggestedTier).toBe('pro'); // suggests Pro for up to 20 members!

    const t3 = getPaywallTriggerData('sponsor_locked_room');
    expect(t3.suggestedTier).toBe('plus');

    const t4 = getPaywallTriggerData('open_ai_coach');
    expect(t4.suggestedTier).toBe('pro');

    const t5 = getPaywallTriggerData('open_partner_finder');
    expect(t5.suggestedTier).toBe('plus');

    const t6 = getPaywallTriggerData('accept_room_invite');
    expect(t6.suggestedTier).toBe('plus');
    expect(t6.allowsTrial).toBe(true);

    const t7 = getPaywallTriggerData('ai_photo_scan');
    expect(t7.suggestedTier).toBe('pro');
  });

  it('never paywalls a recipient for joining a host-funded room', () => {
    expect(shouldShowPaywallForInvite(true, false)).toBe(false);
    expect(shouldShowPaywallForInvite(true, true)).toBe(false);
    expect(shouldShowPaywallForInvite(false, false)).toBe(false);
    expect(shouldShowPaywallForInvite(false, true)).toBe(false);
  });

  it('shows soft trial banner on days 2 and 3 for 3-day legacy trial, and <=3 days left for 7-day trial', () => {
    const base = new Date('2026-10-10T12:00:00Z');

    // 3-day trial legacy
    const day1 = new Date('2026-10-10T18:00:00Z');
    expect(getTrialBannerInfo(base, day1, 3)).toEqual({
      showBanner: false,
      daysRemaining: 3,
    });

    const day2 = new Date('2026-10-11T18:00:00Z');
    expect(getTrialBannerInfo(base, day2, 3)).toEqual({
      showBanner: true,
      daysRemaining: 2,
    });

    // 7-day trial
    const day5 = new Date('2026-10-15T18:00:00Z'); // 5 days elapsed, 2 days remaining
    expect(getTrialBannerInfo(base, day5, 7)).toEqual({
      showBanner: true,
      daysRemaining: 2,
    });
  });

  it('validates October 2026 pricing and capacities', () => {
    expect(PRICING_PLANS.plus.roomCap).toBe(5);
    expect(PRICING_PLANS.plus.rawMonthly).toBe(249);
    expect(PRICING_PLANS.plus.rawAnnual).toBe(1499);
    expect(PRICING_PLANS.plus.usd.rawMonthly).toBe(4.99);
    expect(PRICING_PLANS.plus.usd.rawAnnual).toBe(29.99);
    expect(PRICING_PLANS.plus.trialDays).toBe(0);

    expect(PRICING_PLANS.pro.roomCap).toBe(9999);
    expect(PRICING_PLANS.pro.rawMonthly).toBe(249);
    expect(PRICING_PLANS.pro.rawAnnual).toBe(1499);
    expect(PRICING_PLANS.pro.usd.rawMonthly).toBe(10.99);
    expect(PRICING_PLANS.pro.usd.rawAnnual).toBe(56.99);
    expect(PRICING_PLANS.pro.trialDays).toBe(0);
    expect(PRICING_PLANS.pro.aiScansPerMonth).toBe(130);
    expect(PRICING_PLANS.pro.aiCoachMessagesPerMonth).toBe(180);
    expect(PRICING_PLANS.pro.voiceNotesPerMonth).toBe(1000);
  });

  it('enforces feature permissions matrix across Free, Plus, and Pro', () => {
    for (const tier of ['free', 'basic', 'plus', 'pro'] as const)
      expect(isFeatureAllowed('room_chat', tier)).toBe(true);
    expect(getRequiredTierForFeature('room_chat')).toBe('free');
    // Free features
    expect(isFeatureAllowed('food_search', 'free')).toBe(true);
    expect(isFeatureAllowed('gps_tracking', 'free')).toBe(true);
    expect(isFeatureAllowed('water_tracking', 'free')).toBe(true);
    expect(isFeatureAllowed('steps_distance', 'free')).toBe(true);
    expect(isFeatureAllowed('open_to_partner', 'free')).toBe(true);
    expect(getRequiredTierForFeature('food_search')).toBe('free');

    // Squad creation requires trial or paid Plus/Pro (Free can only join active squads by code)
    expect(isFeatureAllowed('create_room', 'free')).toBe(false);
    expect(isFeatureAllowed('create_room', 'free', { hasActiveTrial: true })).toBe(true);
    expect(isFeatureAllowed('create_room', 'plus')).toBe(true);
    expect(isFeatureAllowed('create_room', 'pro')).toBe(true);
    expect(isFeatureAllowed('join_room', 'free')).toBe(true);
    expect(isFeatureAllowed('fasting_tracker', 'free')).toBe(false);
    expect(isFeatureAllowed('fasting_tracker', 'plus')).toBe(true);
    expect(isFeatureAllowed('partner_finder_browse', 'free')).toBe(false);
    expect(isFeatureAllowed('partner_finder_browse', 'plus')).toBe(true);

    // Pro features
    expect(isFeatureAllowed('ai_coach', 'free')).toBe(false);
    expect(isFeatureAllowed('ai_coach', 'plus')).toBe(false);
    expect(isFeatureAllowed('ai_coach', 'pro')).toBe(true);
    expect(isFeatureAllowed('chat_to_log', 'plus')).toBe(false);
    expect(isFeatureAllowed('chat_to_log', 'pro')).toBe(true);

    // Legacy starter balances cannot unlock AI.
    expect(isFeatureAllowed('ai_photo_logging', 'free', { freeScansRemaining: 3 })).toBe(false);
    expect(isFeatureAllowed('ai_photo_logging', 'free', { freeScansRemaining: 0 })).toBe(false);
  });
});

it('Plus and Plus trials cannot borrow the Free photo taste allowance', () => {
  expect(
    isFeatureAllowed('ai_photo_logging', 'plus', { freeScansRemaining: 3, hasActiveTrial: true }),
  ).toBe(false);
  expect(isFeatureAllowed('ai_coach', 'plus', { hasActiveTrial: true })).toBe(false);
  expect(isFeatureAllowed('fasting_tracker', 'plus', { hasActiveTrial: true })).toBe(true);
});

it('never unlocks any Pro AI feature through a trial flag or legacy scan balance', () => {
  for (const feature of ['ai_photo_logging', 'ai_coach', 'chat_to_log'] as const) {
    for (const tier of ['free', 'plus', 'pro'] as const) {
      expect(
        isFeatureAllowed(feature, tier, { hasActiveTrial: true, freeScansRemaining: 999 }),
      ).toBe(false);
    }
  }
});
