import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/components/rooms/PaywallModal', () => ({ PaywallModal: 'PaywallModal' }));
const mocks = vi.hoisted(() => ({
  routerPush: vi.fn(),
  routerBack: vi.fn(),
  routerReplace: vi.fn(),
  updateProfile: vi.fn().mockResolvedValue({ error: null }),
  restore: vi.fn().mockResolvedValue({ entitlements: { active: { pro: {} } } }),
  openDodoPortal: vi.fn().mockResolvedValue(undefined),
  secureSet: vi.fn().mockResolvedValue(undefined),
  secureGet: vi.fn().mockResolvedValue(null),
  logWater: vi.fn(),
  openWorkouts: vi.fn(),
  openCoach: vi.fn(),
  backHandlerCb: undefined as (() => boolean) | undefined,
  useBrowserModalBack: vi.fn(),
  provider: 'apple',
  profileLoaded: true,
  refreshProfile: vi.fn(),
  platform: 'ios',
  tier: 'free' as 'free' | 'plus' | 'pro',
  periodEnd: '2027-11-12T00:00:00Z' as string | null,
  purchasesRows: [] as Array<Record<string, unknown>>,
}));

vi.mock('react-native', () => ({
  ActivityIndicator: 'ActivityIndicator',
  BackHandler: {
    addEventListener: (_event: string, cb: () => boolean) => {
      mocks.backHandlerCb = cb;
      return { remove: vi.fn() };
    },
  },
  Linking: { openURL: vi.fn().mockResolvedValue(true) },
  Modal: 'Modal',
  KeyboardAvoidingView: 'KeyboardAvoidingView',
  Platform: {
    get OS() {
      return mocks.platform;
    },
  },
  Pressable: 'Pressable',
  ScrollView: 'ScrollView',
  StyleSheet: {
    create: <T,>(styles: T) => styles,
    absoluteFill: {},
  },
  Switch: 'Switch',
  TextInput: 'TextInput',
  View: 'View',
  useWindowDimensions: () => ({ width: 390, height: 844, scale: 2, fontScale: 1 }),
}));

vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: 'SafeAreaView',
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

const authProfile = {
  id: 'u1',
  nickname: 'Priya',
  username: 'priya.fit',
  timezone: 'Europe/London',
  date_of_birth: '1999-05-01',
  discoverable: true,
  partner_finder_visibility: {
    age_range: true,
    training_style: true,
    city: false,
    preferred_time: true,
  },
};
const authUser = { id: 'u1', email: 'priya@email.com' };
const foodLibValue = {
  foods: [{ id: 'f1', name: 'Greek yogurt, plain', calories: 100 }],
  searches: [{ query_text: 'Greek yogurt' }],
};

vi.mock('expo-router', () => ({
  useRouter: () => ({
    push: mocks.routerPush,
    back: mocks.routerBack,
    replace: mocks.routerReplace,
    canGoBack: () => true,
  }),
  useFocusEffect: (cb: () => void | (() => void)) => {
    React.useEffect(() => cb(), [cb]);
  },
}));

vi.mock('expo-secure-store', () => ({
  getItemAsync: mocks.secureGet,
  setItemAsync: mocks.secureSet,
}));

vi.mock('@/hooks/useBrowserModalBack', () => ({
  useBrowserModalBack: mocks.useBrowserModalBack,
  closeBrowserModalsThen: (fn: () => void) => fn(),
}));

vi.mock('@calipartner/ui', () => ({
  getTabBarHeight: () => 84,
  Text: 'Text',
  Button: 'Button',
  type: { body: { fontFamily: 'body' } },
}));

vi.mock('@calipartner/ui/v1', async () => {
  const theme = await import('../../../../packages/ui/src/v1/theme');
  return {
    ...theme,
    AvatarRing: 'AvatarRing',
    Switch: 'Switch',
    Badge: 'Badge',
    CameraIcon: 'CameraIcon',
    Card: ({ children, ...rest }: Record<string, unknown>) =>
      React.createElement('Card', rest, children as React.ReactNode),
    CheckIcon: 'CheckIcon',
    ChevronLeftIcon: 'ChevronLeftIcon',
    ChevronRightIcon: 'ChevronRightIcon',
    CloseIcon: 'CloseIcon',
    CompanionIcon: 'CompanionIcon',
    DropletIcon: 'DropletIcon',
    DumbbellIcon: 'DumbbellIcon',
    EditIcon: 'EditIcon',
    PrimaryButton: 'PrimaryButton',
    ScaleIcon: 'ScaleIcon',
    SearchIcon: 'SearchIcon',
    SecondaryButton: 'SecondaryButton',
    SettingsIcon: 'SettingsIcon',
    SignOutIcon: 'SignOutIcon',
    SlidersIcon: 'SlidersIcon',
    SparkIcon: 'SparkIcon',
    Text: ({ children, ...rest }: Record<string, unknown>) =>
      React.createElement('Text', rest, children as React.ReactNode),
    TimerIcon: 'TimerIcon',
    TrashIcon: 'TrashIcon',
    UsersIcon: 'UsersIcon',
    UtensilsIcon: 'UtensilsIcon',
  };
});

vi.mock('@/theme/useTheme', () => ({ useTheme: () => ({ colors: {} }) }));
vi.mock('@/theme/tokens', () => ({ fontSize: {}, radius: {}, spacing: {} }));
vi.mock('@/hooks/useUsername', () => ({
  useUsername: () => ({ status: 'idle', checkAvailability: vi.fn() }),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    user: authUser,
    profile: mocks.profileLoaded ? authProfile : null,
    refreshProfile: mocks.refreshProfile,
    updateProfile: mocks.updateProfile,
    signOut: vi.fn().mockResolvedValue(undefined),
    deleteAccount: vi.fn().mockResolvedValue({ error: null }),
  }),
}));

vi.mock('@/components/profile/SignOutSheet', () => ({ SignOutSheet: 'SignOutSheet' }));
vi.mock('@/components/profile/DeleteAccountModal', () => ({
  DeleteAccountModal: 'DeleteAccountModal',
}));

vi.mock('@/hooks/useCaliCash', () => ({
  useCaliCash: () => ({
    loading: false,
    totalBalance: 1240,
    state: {
      balances: { earned: 1000, purchased: 240 },
      packs: [],
      ledger: [],
    },
    refresh: vi.fn().mockResolvedValue(undefined),
  }),
}));

vi.mock('@/hooks/useIndividualProgress', () => ({
  useIndividualProgress: () => ({
    loading: false,
    data: {
      workouts: { total_workouts: 12 },
      calories: { logged_days_count: 21 },
      weight: { total_change_kg: -1.0 },
    },
    refresh: vi.fn().mockResolvedValue(undefined),
  }),
}));

vi.mock('@/hooks/useSubscription', () => ({
  useSubscription: () => ({
    loading: false,
    entitlement:
      mocks.tier === 'pro'
        ? {
            tier: 'pro',
            status: 'paid',
            period_end: mocks.periodEnd,
            store_product_id: 'calipartner_pro_annual',
            source: mocks.provider,
          }
        : mocks.tier === 'plus'
          ? { tier: 'plus', status: 'trial', period_end: mocks.periodEnd, source: 'none' }
          : { tier: 'free', status: 'free', period_end: null, source: 'none' },
    restore: mocks.restore,
  }),
}));

vi.mock('@/hooks/useTargets', () => ({
  useTargets: () => ({
    currentGoalProfile: { goal: 'cut', protein_grams: 140 },
  }),
}));

vi.mock('@/hooks/useFoodLibrary', () => ({
  useFoodLibrary: () => foodLibValue,
}));

vi.mock('@/services/workoutRedesignService', () => ({
  workoutRedesignService: {
    fetchEligibility: vi.fn().mockResolvedValue({ previews_used: 1 }),
    fetchActivePlan: vi.fn().mockResolvedValue({ name: 'Push / Pull / Legs', source: 'ai' }),
  },
}));

vi.mock('@/services/dodoService', () => ({
  openDodoPortal: mocks.openDodoPortal,
}));

vi.mock('@/lib/safeLinking', () => ({
  openExternalUrl: vi.fn().mockResolvedValue(true),
}));

vi.mock('@/components/workouts/WorkoutHubModal', () => ({
  WorkoutHubModal: 'WorkoutHubModal',
}));

vi.mock('@/components/profile/HelpCentreModal', () => ({
  HelpCentreModal: 'HelpCentreModal',
}));

vi.mock('@/db', () => ({
  getDb: vi.fn().mockResolvedValue({}),
}));

vi.mock('@/services/friendsService', () => ({
  loadSocialProfile: vi.fn().mockResolvedValue({ data: { training_style: 'Gym' } }),
}));

vi.mock('@/lib/supabase', () => ({
  getSupabase: () => ({
    rpc: vi.fn().mockResolvedValue({ data: [], error: null }),
    from: () => ({
      select: () => ({
        eq: () => ({
          eq: () => ({
            order: () => ({
              limit: vi.fn().mockResolvedValue({ data: mocks.purchasesRows, error: null }),
            }),
          }),
        }),
      }),
    }),
  }),
}));

import ProfileEditScreen from '@/app/profile/edit';
import { YouScreenV1 } from '@/components/profile/YouScreenV1';
import { planLabels } from './planLabels';
import { PlanBillingModal } from '@/components/profile/PlanBillingModal';
import { DiscoverabilityModal } from '@/components/profile/DiscoverabilityModal';
import { SearchEverythingModal } from '@/components/home/SearchEverythingModal';
import { QuickAddOverlayV1 } from '@/components/diary/QuickAddOverlayV1';

let tree: ReactTestRenderer | undefined;

describe('You, Billing, Visibility, Search Everything & Quick Add v1', () => {
  beforeEach(() => {
    mocks.tier = 'free';
    mocks.provider = 'apple';
    mocks.profileLoaded = true;
    mocks.platform = 'ios';
    mocks.purchasesRows = [];
    vi.clearAllMocks();
  });

  afterEach(async () => {
    if (tree) {
      await act(async () => {
        tree?.unmount();
      });
      tree = undefined;
    }
  });

  it('avoids saving placeholder data and only confirms an acknowledged edit', async () => {
    mocks.profileLoaded = false;
    await act(async () => {
      tree = create(<ProfileEditScreen />);
    });
    const byId = (testID: string) => tree!.root.findByProps({ testID }).props;
    expect(tree!.root.findAllByProps({ testID: 'btn-save-profile' })).toHaveLength(0);
    await act(async () => {
      byId('profile-edit-retry').onPress();
    });
    expect(mocks.refreshProfile).toHaveBeenCalledOnce();
    mocks.profileLoaded = true;
    await act(async () => {
      tree!.update(<ProfileEditScreen />);
    });
    await act(async () => {
      byId('input-edit-height').onChangeText('170x');
    });
    await act(async () => {
      await byId('btn-save-profile').onPress();
    });
    expect(mocks.updateProfile).not.toHaveBeenCalled();
    await act(async () => {
      byId('input-edit-height').onChangeText('170,5');
      byId('switch-discoverable').onValueChange(false);
    });
    mocks.updateProfile.mockResolvedValueOnce({ error: new Error('Offline') });
    await act(async () => {
      await byId('btn-save-profile').onPress();
    });
    expect(mocks.updateProfile).toHaveBeenCalledWith({
      nickname: 'Priya',
      height_cm: 170.5,
      units: 'metric',
      discoverable: false,
    });
    expect(JSON.stringify(tree!.toJSON())).toContain('could not be confirmed');
    expect(JSON.stringify(tree!.toJSON())).not.toContain('Profile updated');
    await act(async () => {
      await byId('btn-save-profile').onPress();
    });
    expect(JSON.stringify(tree!.toJSON())).toContain('Profile updated');
  });

  it('renders You (Free & Pro), separates gear -> /settings and opens Billing on Pro', async () => {
    await act(async () => {
      tree = create(<YouScreenV1 />);
    });
    expect(tree!.root.findByProps({ testID: 'you-display-name' }).props.children).toBe('Priya');
    expect(tree!.root.findByProps({ testID: 'you-plan-title' }).props.children).toBe('Free');
    expect(tree!.root.findByProps({ testID: 'btn-sign-out' })).toBeDefined();
    expect(tree!.root.findByProps({ testID: 'btn-delete-account' })).toBeDefined();

    await act(async () => {
      tree!.root.findByProps({ testID: 'you-settings-button' }).props.onPress();
    });
    expect(mocks.routerPush).toHaveBeenCalledWith('/settings');
    await act(async () => {
      tree!.root.findByProps({ testID: 'you-explore-friends' }).props.onPress();
    });
    expect(mocks.routerPush).toHaveBeenCalledWith('/friends?tab=connections');

    mocks.tier = 'pro';
    await act(async () => {
      tree!.update(<YouScreenV1 />);
    });
    expect(tree!.root.findByProps({ testID: 'you-plan-title' }).props.children).toBe(
      'Pro · Yearly',
    );
    await act(async () => {
      tree!.root.findByProps({ testID: 'you-manage-plan-button' }).props.onPress();
    });
    expect(tree!.root.findByProps({ testID: 'modal-plan-billing' })).toBeDefined();
  });

  it('shows an end date for a cardless trial without claiming a renewal or offering store management', async () => {
    mocks.tier = 'plus';
    await act(async () => {
      tree = create(<PlanBillingModal visible onClose={vi.fn()} onUpgrade={vi.fn()} />);
    });
    const output = JSON.stringify(tree!.toJSON());
    expect(output).toContain('Trial ends');
    expect(output).not.toContain('Renews');
    expect(tree!.root.findAllByProps({ testID: 'billing-manage-button' })).toHaveLength(0);
  });

  it.each([
    ['quarterly', 'Pro · 3 months'],
    ['semiannual', 'Pro · 6 months'],
  ] as const)(
    'uses the %s billing term and avoids renewal copy after cancellation',
    (period, title) => {
      const plan = planLabels({
        user_id: 'test-user',
        tier: 'pro',
        source: 'razorpay',
        status: 'paid',
        period,
        period_end: mocks.periodEnd,
        cancel_at_period_end: true,
      });
      expect(plan.title).toBe(title);
      expect(plan.subtitle).toMatch(/^Access until /);
    },
  );

  it('opens the existing Razorpay management flow for a web plan', async () => {
    mocks.tier = 'pro';
    mocks.provider = 'razorpay';
    mocks.platform = 'web';
    await act(async () => {
      tree = create(<PlanBillingModal visible onClose={vi.fn()} />);
    });
    await act(async () => {
      await tree!.root.findByProps({ testID: 'billing-manage-button' }).props.onPress();
    });
    expect(mocks.openDodoPortal).not.toHaveBeenCalled();
    expect(tree!.root.findByType('PaywallModal' as React.ElementType).props.visible).toBe(true);
  });

  it('renders Plan and billing and executes purchase restore', async () => {
    await act(async () => {
      tree = create(<PlanBillingModal visible onClose={vi.fn()} onUpgrade={vi.fn()} />);
    });
    expect(tree!.root.findByProps({ testID: 'billing-plan-title' }).props.children).toBe('Free');
    await act(async () => {
      await tree!.root.findByProps({ testID: 'billing-restore-button' }).props.onPress();
    });
    expect(mocks.restore).toHaveBeenCalledOnce();
    expect(tree!.root.findByProps({ testID: 'billing-status-message' }).props.children).toBe(
      'Purchases restored.',
    );
  });

  it('persists Partner Finder per-field visibility toggles and updates preview', async () => {
    const onUpdateVisibility = vi.fn().mockResolvedValue(undefined);
    await act(async () => {
      tree = create(
        <DiscoverabilityModal
          visible
          discoverable
          onClose={vi.fn()}
          onUpdateDiscoverable={vi.fn().mockResolvedValue(undefined)}
          onUpdateVisibility={onUpdateVisibility}
        />,
      );
    });
    await act(async () => {
      await tree!.root.findByProps({ testID: 'switch-vis-city' }).props.onValueChange(true);
    });
    expect(onUpdateVisibility).toHaveBeenCalledWith(expect.objectContaining({ city: true }));
    expect(mocks.secureSet).toHaveBeenCalled();
  });

  it('renders SearchEverything jump tiles, live matches and quick actions', async () => {
    const onClose = vi.fn();
    mocks.backHandlerCb = undefined;
    await act(async () => {
      tree = create(
        <SearchEverythingModal
          visible
          isPro={false}
          onClose={onClose}
          onLogWater={mocks.logWater}
          onOpenWorkouts={mocks.openWorkouts}
          onOpenCoach={mocks.openCoach}
        />,
      );
    });
    expect(mocks.useBrowserModalBack).toHaveBeenCalledWith(true, onClose);
    expect(mocks.backHandlerCb).toBeTypeOf('function');
    let handled = false;
    await act(async () => {
      handled = mocks.backHandlerCb?.() ?? false;
    });
    expect(handled).toBe(true);
    expect(onClose).toHaveBeenCalledTimes(1);

    expect(tree!.root.findByProps({ testID: 'search-jump-recipes' })).toBeDefined();
    expect(tree!.root.findByProps({ testID: 'search-jump-programs' })).toBeDefined();
    const addWater = () =>
      tree!.root.findByProps({ testID: 'search-action-water' }).props.onPress();
    mocks.logWater.mockRejectedValueOnce(new Error('NETWORK_UNAVAILABLE'));
    onClose.mockClear();
    await act(async () => {
      await Promise.all([addWater(), addWater()]);
    });
    expect(mocks.logWater).toHaveBeenCalledOnce();
    expect(onClose).not.toHaveBeenCalled();
    expect(tree!.root.findByProps({ testID: 'search-water-error' }).props.accessibilityRole).toBe(
      'alert',
    );
    await act(async () => addWater());
    expect(mocks.logWater).toHaveBeenCalledTimes(2);
    expect(onClose).toHaveBeenCalledOnce();

    await act(async () => {
      tree!.root.findByProps({ testID: 'search-everything-input' }).props.onChangeText('Salmon');
    });
    const textDump = JSON.stringify(tree!.toJSON());
    expect(textDump).toContain('Salmon');
  });

  it('triggers QuickAddOverlayV1 hold-+ actions for Weight, Water and Scan meal', async () => {
    const onSelect = vi.fn();
    await act(async () => {
      tree = create(
        <QuickAddOverlayV1 visible bottomOffset={24} onClose={vi.fn()} onSelectAction={onSelect} />,
      );
    });
    await act(async () => {
      tree!.root.findByProps({ testID: 'quick-add-weight' }).props.onPress();
    });
    const addWater = () => tree!.root.findByProps({ testID: 'quick-add-water' }).props.onPress();
    onSelect.mockRejectedValueOnce(new Error('NETWORK_UNAVAILABLE'));
    await act(async () => {
      addWater();
      addWater();
    });
    expect(
      tree!.root.findByProps({ testID: 'quick-add-water-error' }).props.accessibilityRole,
    ).toBe('alert');
    await act(async () => addWater());
    expect(tree!.root.findAllByProps({ testID: 'quick-add-water-error' })).toHaveLength(0);
    await act(async () => {
      tree!.root.findByProps({ testID: 'quick-add-scan' }).props.onPress();
    });
    expect(onSelect.mock.calls.map(([a]) => a)).toEqual(['weight', 'water', 'water', 'scan']);
  });
});
