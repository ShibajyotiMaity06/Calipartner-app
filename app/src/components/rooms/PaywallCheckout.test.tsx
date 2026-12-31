import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const billing = vi.hoisted(() => ({
  catalog: vi.fn(),
  prepared: vi.fn(),
  create: vi.fn(),
  navigate: vi.fn(),
  refresh: vi.fn(),
  portal: vi.fn(),
  start: vi.fn(),
  manage: vi.fn(),
  cancel: vi.fn(),
  provider: 'dodo' as 'dodo' | 'razorpay',
  active: false,
  trialEligible: false,
  trial: vi.fn(),
  entitlement: null as Record<string, unknown> | null,
}));
vi.mock('react-native', () => ({
  AccessibilityInfo: {
    isReduceMotionEnabled: async () => true,
    addEventListener: () => ({ remove: () => {} }),
  },
  Alert: { alert: vi.fn() },
  Animated: {
    View: 'AnimatedView',
    Value: class {
      constructor(public value: number) {}
    },
    timing: () => ({ start: (cb?: () => void) => cb?.() }),
    spring: () => ({ start: (cb?: () => void) => cb?.() }),
  },
  AppState: { addEventListener: vi.fn(() => ({ remove: vi.fn() })) },
  Platform: { OS: 'web' },
  NativeModules: {},
  Linking: { openURL: vi.fn() },
  Modal: 'Modal',
  Pressable: 'Pressable',
  SafeAreaView: 'SafeAreaView',
  ScrollView: 'ScrollView',
  TextInput: 'TextInput',
  TouchableOpacity: 'TouchableOpacity',
  View: 'View',
  StyleSheet: { create: (styles: unknown) => styles },
}));
vi.mock('@calipartner/ui', async () => ({
  ...(await import('../../../../packages/ui/src/tokens')),
  Button: (await import('@/test/ButtonStub')).ButtonStub,
  Card: 'Card',
  Text: 'Text',
  Skeleton: 'Skeleton',
  useReducedMotion: () => true,
}));
vi.mock('@/hooks/usePlusTrial', () => ({
  usePlusTrial: () => ({
    offer: { eligible: billing.trialEligible },
    loading: false,
    starting: false,
    error: false,
    start: billing.trial,
  }),
}));
vi.mock('@/hooks/useSubscription', () => ({
  useSubscription: () => ({
    offerings: null,
    entitlement: billing.entitlement,
    loading: false,
    error: null,
    hasActiveAccess: billing.active,
    refresh: billing.refresh,
  }),
}));
vi.mock('@/services/dodoService', () => ({
  fetchDodoCatalog: billing.catalog,
  createDodoCheckout: billing.create,
  navigateToCheckout: billing.navigate,
  openDodoPortal: billing.portal,
}));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ session: { access_token: 'fixture-session' } }),
}));
vi.mock('@/services/webBillingService', () => ({
  getCachedWebCatalog: billing.prepared,
  fetchBillingCountry: async () => 'US',
  saveBillingCountry: async () => undefined,
  fetchWebCatalog: async () => ({ provider: billing.provider, products: await billing.catalog() }),
  startWebCheckout: async (provider: string, tier: string, duration: string, id: string) => {
    if (provider === 'razorpay') return billing.start(provider, tier, duration, id);
    billing.navigate(await billing.create(tier, duration, id));
    return 'redirected';
  },
  fetchRazorpayManagement: billing.manage,
  cancelRazorpayRenewal: billing.cancel,
}));
vi.mock('@/services/foodService', () => ({ generateClientUuid: () => 'request-id' }));
vi.mock('@/lib/sound', () => ({ playClickSound: vi.fn(), playSuccessSound: vi.fn() }));
import { Platform, Linking } from 'react-native';
import { PaywallModal } from './PaywallModal';
import { MeRoomPlanCard } from './MeRoomPlanCard';
let renderer: ReactTestRenderer | undefined;
const products = [
  { key: 'plus_semiannual', currency: 'INR', amount: 999, trialDays: 0 },
  { key: 'plus_quarterly', currency: 'INR', amount: 599, trialDays: 0 },
  { key: 'plus_annual', currency: 'INR', amount: 1499, trialDays: 0 },
  { key: 'pro_semiannual', currency: 'INR', amount: 999, trialDays: 0 },
  { key: 'pro_quarterly', currency: 'INR', amount: 599, trialDays: 0 },
  { key: 'pro_annual', currency: 'INR', amount: 1499, trialDays: 0 },
];
beforeEach(() => {
  (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.clearAllMocks();
  billing.prepared.mockReturnValue(undefined);
  Platform.OS = 'web';
  billing.active = false;
  billing.trialEligible = false;
  billing.trial.mockResolvedValue(true);
  billing.provider = 'dodo';
  billing.start.mockResolvedValue('pending');
  billing.manage.mockResolvedValue({ request_id: 'request-id', cancelled: false });
  billing.cancel.mockResolvedValue(undefined);
  billing.entitlement = null;
  billing.portal.mockResolvedValue(undefined);
  vi.useFakeTimers();
  billing.catalog.mockResolvedValue(products);
  billing.refresh.mockResolvedValue(null);
  billing.create.mockResolvedValue('https://checkout.dodopayments.com/session');
});
afterEach(async () => {
  if (renderer) await act(async () => renderer?.unmount());
  renderer = undefined;
  vi.useRealTimers();
});
async function render(returning = false, cancelled = false, tier: 'plus' | 'pro' = 'pro') {
  await act(async () => {
    renderer = create(
      <PaywallModal
        visible
        onClose={vi.fn()}
        checkoutCancelled={cancelled}
        checkoutReturn={
          returning ? { tier, duration: 'annual', requestId: 'request-id' } : undefined
        }
      />,
    );
  });
}
describe('Chrome payment UI', () => {
  it('opens with prepared INR prices and the matching provider without a loading label', async () => {
    billing.prepared.mockReturnValue({ provider: 'razorpay', products });
    billing.catalog.mockReturnValue(new Promise(() => {}));
    await render();
    expect(JSON.stringify(renderer!.toJSON())).toContain('₹1,499');
    expect(JSON.stringify(renderer!.toJSON())).not.toContain('Loading prices');
    expect(renderer!.root.findAllByProps({ testID: 'paywall-pro-price-placeholder' })).toHaveLength(
      0,
    );
    await act(async () =>
      renderer!.root.findByProps({ testID: 'btn-paywall-cta' }).props.onPress(),
    );
    expect(billing.start).toHaveBeenCalledWith('razorpay', 'pro', 'annual', 'request-id');
  });
  it('keeps purchase disabled with price placeholders while a fresh catalog is pending', async () => {
    billing.catalog.mockReturnValue(new Promise(() => {}));
    await render();
    expect(renderer!.root.findByProps({ testID: 'paywall-pro-price-placeholder' })).toBeDefined();
    expect(renderer!.root.findByProps({ testID: 'btn-paywall-cta' }).props.disabled).toBe(true);
    expect(JSON.stringify(renderer!.toJSON())).toContain('Loading prices');
  });
  it('returns a cancelled checkout to plan selection without polling or showing success', async () => {
    await render(true, true);
    expect(JSON.stringify(renderer!.toJSON())).toContain(
      'Checkout was cancelled. Your plan has not changed.',
    );
    expect(billing.refresh).not.toHaveBeenCalled();
    expect(
      renderer!.root.findAll((node) => String(node.type) === 'Modal' && node.props.visible),
    ).toHaveLength(1);
  });
  it('displays verified prices and opens the selected product without granting access', async () => {
    await render();
    const content = JSON.stringify(renderer!.toJSON());
    expect(content).toContain('₹1,499');
    await act(async () =>
      renderer!.root.findByProps({ testID: 'btn-paywall-cta' }).props.onPress(),
    );
    expect(billing.create).toHaveBeenCalledWith('pro', 'annual', 'request-id');
    expect(billing.navigate).toHaveBeenCalledWith('https://checkout.dodopayments.com/session');
    expect(
      renderer!.root.findAll((node) => String(node.type) === 'Modal' && node.props.visible),
    ).toHaveLength(1);
  });
  it('allows retry after the catalog fails without starting a checkout', async () => {
    billing.catalog.mockRejectedValueOnce(new Error('Unavailable'));
    await render();
    expect(JSON.stringify(renderer!.toJSON())).toContain('Retry loading prices');
    await act(async () =>
      renderer!.root.findByProps({ testID: 'btn-paywall-cta' }).props.onPress(),
    );
    expect(billing.catalog).toHaveBeenCalledTimes(2);
    expect(billing.create).not.toHaveBeenCalled();
  });
  it('never treats a return URL as proof of payment and stops polling when closed', async () => {
    await render(true);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2200);
    });
    expect(billing.refresh).toHaveBeenCalledTimes(2);
    expect(
      renderer!.root.findAll((node) => String(node.type) === 'Modal' && node.props.visible),
    ).toHaveLength(1);
    await act(async () => renderer!.unmount());
    renderer = undefined;
    await vi.advanceTimersByTimeAsync(5000);
    expect(billing.refresh).toHaveBeenCalledTimes(2);
  });
  it('automatically confirms a matching server entitlement after returning', async () => {
    billing.refresh.mockResolvedValue({
      tier: 'pro',
      period: 'annual',
      source: 'dodo',
      status: 'paid',
      period_end: '2099-01-01',
    });
    await render(true);
    expect(
      renderer!.root.findAll((node) => String(node.type) === 'Modal' && node.props.visible),
    ).toHaveLength(2);
    expect(billing.create).not.toHaveBeenCalled();
  });
});

it('annual Pro change-plan opens the existing subscription manager without creating another checkout', async () => {
  billing.active = true;
  billing.entitlement = {
    tier: 'pro',
    period: 'annual',
    source: 'dodo',
    status: 'paid',
    period_end: '2099-01-01',
  };
  const change = vi.fn();
  await act(async () => {
    renderer = create(<MeRoomPlanCard onChangePlan={change} />);
  });
  const text = JSON.stringify(renderer!.toJSON());
  expect(text).toContain('Capacity per room');
  expect(text).toContain('Unlimited members');
  expect(text).not.toContain('20 rooms');
  await act(async () =>
    renderer!.root.findByProps({ testID: 'btn-me-change-plan' }).props.onPress(),
  );
  expect(billing.portal).toHaveBeenCalledOnce();
  expect(change).not.toHaveBeenCalled();
  expect(billing.create).not.toHaveBeenCalled();
});
it('never shows the paywall UI or starts checkout for an active Pro subscriber', async () => {
  billing.active = true;
  billing.entitlement = {
    tier: 'pro',
    period: 'annual',
    source: 'dodo',
    status: 'paid',
    period_end: '2099-01-01',
  };
  await render();
  expect(renderer!.toJSON()).toBeNull();
  expect(billing.create).not.toHaveBeenCalled();
  expect(billing.start).not.toHaveBeenCalled();
});
it('confirmed Pro success has only its unlocked title and Done action', async () => {
  billing.refresh.mockResolvedValue({
    tier: 'pro',
    period: 'annual',
    source: 'dodo',
    status: 'paid',
    period_end: '2099-01-01',
  });
  await render(true, false, 'pro');
  const success = renderer!.root.findByProps({ testID: 'modal-purchase-success' });
  const texts = success.findAll((node) => String(node.type) === 'Text');
  expect(texts.map((node) => node.props.children)).toEqual(['CaliPartner Pro unlocked', 'Done']);
  expect(texts[0]!.props.children).toBe('CaliPartner Pro unlocked');
});

it.each(['ios', 'android'] as const)(
  'active native %s subscriptions open management on account and hide paywall',
  async (platform) => {
    Platform.OS = platform;
    billing.active = true;
    billing.entitlement = {
      tier: 'pro',
      period: 'annual',
      source: platform === 'ios' ? 'apple' : 'google',
      status: 'paid',
      period_end: '2099-01-01',
    };
    vi.mocked(Linking.openURL).mockResolvedValue(true);
    await render();
    expect(renderer!.toJSON()).toBeNull();

    await act(async () => {
      renderer = create(<MeRoomPlanCard compact onChangePlan={vi.fn()} />);
    });
    await act(async () =>
      renderer!.root.findByProps({ testID: 'btn-me-change-plan' }).props.onPress(),
    );
    expect(Linking.openURL).toHaveBeenCalledWith(
      platform === 'ios'
        ? 'https://apps.apple.com/account/subscriptions'
        : 'https://play.google.com/store/account/subscriptions',
    );
    expect(billing.create).not.toHaveBeenCalled();
  },
);

it('Indian web checkout stays pending until a matching Razorpay webhook entitlement exists', async () => {
  billing.provider = 'razorpay';
  await render();
  await act(async () => renderer!.root.findByProps({ testID: 'btn-paywall-cta' }).props.onPress());
  expect(billing.start).toHaveBeenCalledWith('razorpay', 'pro', 'annual', 'request-id');
  expect(billing.create).not.toHaveBeenCalled();
  expect(JSON.stringify(renderer!.toJSON())).toContain('Check plan status');
  expect(
    renderer!.root.findAll((node) => String(node.type) === 'Modal' && node.props.visible),
  ).toHaveLength(1);
  billing.refresh.mockResolvedValue({
    source: 'razorpay',
    tier: 'pro',
    period: 'annual',
    status: 'paid',
    period_end: '2099-01-01',
  });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(2100);
  });
  expect(
    renderer!.root.findAll((node) => String(node.type) === 'Modal' && node.props.visible),
  ).toHaveLength(2);
});
it('Razorpay management requires explicit confirmation before stopping renewal', async () => {
  billing.active = true;
  billing.provider = 'razorpay';
  billing.entitlement = {
    source: 'razorpay',
    tier: 'plus',
    period: 'annual',
    status: 'paid',
    period_end: '2099-01-01',
  };
  await render();
  await act(async () => renderer!.root.findByProps({ testID: 'btn-paywall-cta' }).props.onPress());
  expect(billing.manage).toHaveBeenCalledOnce();
  expect(billing.cancel).not.toHaveBeenCalled();
  await act(async () =>
    renderer!.root.findByProps({ testID: 'btn-razorpay-cancel' }).props.onPress(),
  );
  expect(billing.cancel).not.toHaveBeenCalled();
  await act(async () =>
    renderer!.root.findByProps({ testID: 'btn-confirm-razorpay-cancel' }).props.onPress(),
  );
  expect(billing.cancel).toHaveBeenCalledWith('request-id');
  expect(JSON.stringify(renderer!.toJSON())).toContain('Renewal stopped.');
  expect(billing.start).not.toHaveBeenCalled();
});

it.each(['close', 'back', 'swipe'])(
  'dismisses on %s without initiating checkout',
  async (method) => {
    const close = vi.fn();
    await act(async () => {
      renderer = create(<PaywallModal visible onClose={close} />);
    });
    const root = renderer!.root;
    await act(async () => {
      if (method === 'close') root.findByProps({ testID: 'btn-close-paywall' }).props.onPress();
      if (method === 'back')
        root.find((node) => String(node.type) === 'Modal').props.onRequestClose();
      if (method === 'swipe') {
        const header = root.findByProps({ testID: 'paywall-swipe-header' });
        header.props.onTouchStart({ nativeEvent: { pageX: 10, pageY: 20 } });
        header.props.onTouchEnd({ nativeEvent: { pageX: 10, pageY: 100 } });
      }
    });
    // Exit discount modal is presented on first dismissal; declining it closes the paywall
    const decline = root.findAllByProps({ testID: 'btn-decline-discount' });
    if (decline.length > 0 && decline[0]) {
      await act(async () => decline[0]!.props.onPress());
    }
    expect(close).toHaveBeenCalledOnce();
    expect(billing.create).not.toHaveBeenCalled();
  },
);

it('offers the three-month term via See other plans without an intrusive exit popup', async () => {
  const close = vi.fn();
  await act(async () => {
    renderer = create(<PaywallModal visible onClose={close} />);
  });
  const root = renderer!.root;
  // Default view shows Annual offer card and "See other plans"
  expect(JSON.stringify(renderer!.toJSON())).not.toContain('Your free ');
  expect(JSON.stringify(renderer!.toJSON())).toContain('₹1,499');

  // Switch to All plans and pick 3 months (₹599)
  await act(async () => root.findByProps({ testID: 'btn-see-other-plans' }).props.onPress());
  expect(root.findByProps({ testID: 'plan-option-annual' })).toBeDefined();
  expect(root.findByProps({ testID: 'plan-option-semiannual' })).toBeDefined();
  expect(root.findByProps({ testID: 'plan-option-quarterly' })).toBeDefined();
  expect(root.findAllByProps({ testID: 'plan-option-monthly' })).toHaveLength(0);
  expect(JSON.stringify(renderer!.toJSON())).toContain('₹599');

  await act(async () => root.findByProps({ testID: 'plan-option-quarterly' }).props.onPress());
  await act(async () => root.findByProps({ testID: 'btn-paywall-cta' }).props.onPress());
  expect(billing.create).toHaveBeenCalledWith('pro', 'quarterly', 'request-id');
});

it('lets an expired trial continue on Free even when pricing fails', async () => {
  billing.catalog.mockRejectedValue(new Error('offline'));
  const close = vi.fn();
  await act(async () => {
    renderer = create(<PaywallModal visible trialExpired onClose={close} />);
  });
  expect(JSON.stringify(renderer!.toJSON())).toContain('Your Plus trial has ended');
  await act(async () =>
    renderer!.root.findByProps({ testID: 'continue-free-after-trial' }).props.onPress(),
  );
  expect(close).toHaveBeenCalledOnce();
  expect(billing.create).not.toHaveBeenCalled();
});
it('offers the onboarding Free action on the standard paywall without starting checkout', async () => {
  const home = vi.fn(),
    close = vi.fn();
  await act(async () => {
    renderer = create(<PaywallModal visible onClose={close} onContinueFree={home} />);
  });
  await act(async () =>
    renderer!.root.findByProps({ testID: 'continue-free-onboarding' }).props.onPress(),
  );
  expect(home).toHaveBeenCalledOnce();
  expect(close).not.toHaveBeenCalled();
  expect(billing.create).not.toHaveBeenCalled();
  expect(billing.trial).not.toHaveBeenCalled();
});

it('shows the actual payment period and benefits without promising a trial', async () => {
  await render();
  const content = JSON.stringify(renderer!.toJSON());
  expect(content).not.toContain('Day 5: Trial reminder');
  expect(content).not.toContain('A note from the team');
  expect(content).not.toContain('Unlock ');
  expect(content).toContain('CaliPartner');
  expect(content).toContain('AI coach and photo meal scans');
  expect(content).toContain('Adaptive targets');
  expect(content).toContain('Partner Finder');
  expect(content).not.toContain('Free workout program, 30% off more');
  expect(content).not.toContain('All taxes included');
  expect(content).not.toContain('/ week');
  expect(content).not.toContain('Renews yearly');
  expect(content).not.toMatch(/CaliPartner Plus|What's included/);
});

it.each(['dodo', 'razorpay', 'apple', 'google'])(
  'account management follows the %s purchase provider on web',
  async (source) => {
    billing.active = true;
    billing.entitlement = { tier: 'pro', source, status: 'paid', period_end: '2099-01-01' };
    const change = vi.fn();
    vi.mocked(Linking.openURL).mockResolvedValue(true);
    await act(async () => {
      renderer = create(<MeRoomPlanCard compact onChangePlan={change} />);
    });
    const button = renderer!.root.findByProps({ testID: 'btn-me-change-plan' });
    expect(button.props.label).toBe(
      source === 'dodo' || source === 'razorpay'
        ? 'Manage web subscription'
        : 'Manage app subscription',
    );
    await act(async () => button.props.onPress());
    if (source === 'dodo') expect(billing.portal).toHaveBeenCalledOnce();
    else if (source === 'razorpay') expect(change).toHaveBeenCalledOnce();
    else
      expect(Linking.openURL).toHaveBeenCalledWith(
        source === 'apple'
          ? 'https://apps.apple.com/account/subscriptions'
          : 'https://play.google.com/store/account/subscriptions',
      );
    expect(billing.create).not.toHaveBeenCalled();
  },
);

it.each(['paywall', 'account'] as const)(
  'Android %s respects platform URLs and hides paywall for Pro',
  async (surface) => {
    Platform.OS = 'android';
    billing.active = true;
    billing.entitlement = {
      tier: 'pro',
      source: 'apple',
      status: 'paid',
      period_end: '2099-01-01',
    };
    vi.mocked(Linking.openURL).mockResolvedValue(true);
    if (surface === 'paywall') {
      await render();
      expect(renderer!.toJSON()).toBeNull();
      return;
    }
    await act(async () => {
      renderer = create(<MeRoomPlanCard compact onChangePlan={vi.fn()} />);
    });
    await act(async () =>
      renderer!.root.findByProps({ testID: 'btn-me-change-plan' }).props.onPress(),
    );
    // source='apple' must route to the App Store even when opened from an Android device.
    expect(Linking.openURL).toHaveBeenCalledWith('https://apps.apple.com/account/subscriptions');
  },
);

it('direct APK opens a clean website link and waits for server confirmation on return', async () => {
  vi.stubEnv('EXPO_PUBLIC_ANDROID_DISTRIBUTION', 'direct');
  try {
    Platform.OS = 'android';
    vi.mocked(Linking.openURL).mockResolvedValue(true);
    await render();
    expect(renderer!.root.findAllByProps({ testID: 'btn-restore-purchases' })).toHaveLength(0);
    await act(async () => renderer!.root.findByProps({ testID: 'apk-open-plans' }).props.onPress());
    expect(Linking.openURL).toHaveBeenCalledWith('https://app.calipartner.site/paywall');
    expect(billing.create).not.toHaveBeenCalled();
    const { AppState } = await import('react-native');
    const listener = vi.mocked(AppState.addEventListener).mock.calls.at(-1)![1] as (
      s: string,
    ) => void;
    await act(async () => listener('active'));
    expect(billing.refresh).toHaveBeenCalled();
    expect(
      renderer!.root.findByProps({ testID: 'apk-payment-status' }).props.accessibilityRole,
    ).toBe('alert');
  } finally {
    vi.unstubAllEnvs();
  }
});
