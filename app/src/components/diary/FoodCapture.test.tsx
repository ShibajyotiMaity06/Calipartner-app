vi.mock('./MyMealsView', () => ({ MyMealsView: 'MyMealsView' }));
vi.mock('./DescribeMealModal', () => ({ DescribeMealModal: 'DescribeMeal' }));
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const flow = vi.hoisted(() => ({
  analyze: vi.fn(),
  add: vi.fn(),
  access: vi.fn(),
  history: [] as unknown[],
}));
vi.mock('@calipartner/ui', async () => ({
  ...(await import('../../../../packages/ui/src/tokens')),
  Text: 'Text',
  Button: 'Button',
  Chip: 'Chip',
}));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}));
vi.mock('@calipartner/ui/v1', async () => {
  const theme = await import('../../../../packages/ui/src/v1/theme');
  return {
    ...theme,
    BarcodeIcon: 'BarcodeIcon',
    CameraIcon: 'CameraIcon',
    CheckIcon: 'CheckIcon',
    ChevronDownIcon: 'ChevronDownIcon',
    ChevronLeftIcon: 'ChevronLeftIcon',
    Chip: (props: Record<string, unknown>) => React.createElement('Chip', props),
    CloseIcon: 'CloseIcon',
    EditIcon: 'EditIcon',
    IconButton: (props: Record<string, unknown>) => React.createElement('IconButton', props),
    LinkButton: (props: Record<string, unknown>) => React.createElement('LinkButton', props),
    MicIcon: 'MicIcon',
    PlusIcon: 'PlusIcon',
    PrimaryButton: (props: Record<string, unknown>) => React.createElement('Button', props),
    SearchIcon: 'SearchIcon',
    UtensilsIcon: 'UtensilsIcon',
    Segmented: (props: Record<string, unknown>) => React.createElement('Segmented', props),
    Text: ({ children, ...rest }: Record<string, unknown>) =>
      React.createElement('Text', rest, children as React.ReactNode),
  };
});
vi.mock('react-native', () => ({
  ActivityIndicator: 'ActivityIndicator',
  Modal: 'Modal',
  Platform: { OS: 'android' },
  Pressable: 'Pressable',
  ScrollView: 'ScrollView',
  StyleSheet: {
    create: (value: unknown) => value,
    flatten: (value: unknown) =>
      Array.isArray(value) ? Object.assign({}, ...value.flat(Infinity).filter(Boolean)) : value,
    absoluteFill: {},
  },
  Text: 'Text',
  TextInput: 'TextInput',
  View: 'View',
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'owner' } }) }));
vi.mock('@/hooks/useSubscription', () => ({
  useSubscription: () => ({ hasActiveAccess: true, currentTier: 'pro', isTrial: false }),
}));
vi.mock('@/db', () => ({ getDb: vi.fn() }));
vi.mock('@/lib/supabase', () => ({ getSupabase: () => ({}) }));
vi.mock('@/hooks/useFoodSearch', () => ({
  useFoodSearch: () => ({ results: [], query: '', setQuery: vi.fn(), loading: false }),
}));
vi.mock('@/hooks/useFoodLibrary', () => ({
  useFoodLibrary: () => ({
    foods: [],
    searches: [],
    loading: false,
    busy: false,
    error: false,
    isFavorite: () => false,
    favorite: vi.fn(),
    remember: vi.fn(),
    clearHistory: vi.fn(),
    refresh: vi.fn(),
  }),
}));
vi.mock('./FoodFavoritesView', () => ({ FoodFavoritesView: 'FoodFavorites' }));
vi.mock('@/hooks/usePreviouslyLogged', () => ({
  usePreviouslyLogged: () => ({ items: flow.history, loading: false }),
}));
vi.mock('@/hooks/useFoodEntries', () => ({
  useAddEntry: () => ({ addEntry: flow.add, error: null }),
}));
vi.mock('@/services/aiFoodPhotoService', () => ({
  checkAiProcessingConsent: async () => true,
  analyzeFoodPhoto: flow.analyze,
  acceptAiProcessingConsent: vi.fn(),
  getAiFoodPhotoUsageStatus: flow.access,
  savePhotoCandidatesToDiary: vi.fn(),
}));
vi.mock('@/components/rooms/PaywallModal', () => ({ PaywallModal: 'Paywall' }));
vi.mock('@/theme/useTheme', () => ({ useTheme: () => ({ colors: {} }) }));
vi.mock('./BarcodeScannerModal', () => ({ BarcodeScannerModal: 'BarcodeScanner' }));
vi.mock('./CustomFoodModal', () => ({ CustomFoodModal: 'CustomFood' }));
vi.mock('./QuickNoteModal', () => ({ QuickNoteModal: 'QuickNoteModal' }));
vi.mock('./QuickAddCaloriesModal', () => ({ QuickAddCaloriesModal: 'QuickAddCaloriesModal' }));
vi.mock('./QuantityModal', () => ({ QuantityModal: 'Quantity' }));
vi.mock('@/components/recipes', () => ({ RecipeBrowseView: 'Recipes' }));
vi.mock('@/components/food_photo', () => ({
  AiConsentSheet: 'Consent',
  FoodPhotoAnalyzingOverlay: 'Analyzing',
  FoodPhotoCameraModal: 'Camera',
  FoodPhotoDailyLimitModal: 'Limit',
  FoodPhotoResultsEditor: 'Results',
}));
import { FoodLogModal } from './FoodLogModal';
let renderer: ReactTestRenderer;
beforeEach(() => {
  (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.clearAllMocks();
  flow.history = [];
  flow.access.mockResolvedValue({
    allowed: true,
    userState: 'paid_pro',
    usedToday: 0,
    dailyCap: 5,
    remainingToday: 5,
  });
  flow.add.mockResolvedValue({ id: 'saved' });
});
afterEach(async () => {
  await act(async () => renderer.unmount());
});
describe('food capture paths', () => {
  it.each(['NO_FOOD_DETECTED', 'MODEL_ERROR'])(
    'shows an honest %s error without sample food',
    async (code) => {
      flow.analyze.mockRejectedValue({ code });
      await act(async () => {
        renderer = create(
          <FoodLogModal
            visible
            initialTab="photo"
            defaultSection="lunch"
            localDate="2026-10-26"
            onClose={vi.fn()}
          />,
        );
      });
      await act(async () =>
        renderer.root.findByProps({ testID: 'btn-start-photo-scan' }).props.onPress(),
      );
      await act(async () =>
        renderer.root
          .findByType('Camera' as React.ElementType)
          .props.onPhotoCaptured({ base64: 'image', mimeType: 'image/jpeg' }),
      );
      expect(renderer.root.findAllByType('Results' as React.ElementType)).toHaveLength(0);
      expect(renderer.root.findByProps({ testID: 'food-photo-error' }).props.children).toContain(
        code === 'NO_FOOD_DETECTED' ? 'food photo' : 'could not analyze',
      );
      expect(flow.add).not.toHaveBeenCalled();
    },
  );
  it('takes a scanned food through quantity selection and really saves the selected day and meal', async () => {
    const closed = vi.fn();
    await act(async () => {
      renderer = create(
        <FoodLogModal
          visible
          initialTab="scan"
          defaultSection="breakfast"
          localDate="2026-10-25"
          onClose={closed}
        />,
      );
    });
    const food = { id: 'product', name: 'Cereal', barcode: '4006381333931' };
    await act(async () =>
      renderer.root.findByType('BarcodeScanner' as React.ElementType).props.onFoodFound(food),
    );
    await act(async () =>
      renderer.root
        .findByType('Quantity' as React.ElementType)
        .props.onSave({ food, quantity: 40, unit: 'g', mealSection: 'breakfast' }),
    );
    expect(flow.add).toHaveBeenCalledWith({
      food,
      quantity: 40,
      unit: 'g',
      mealSection: 'breakfast',
      localDate: '2026-10-25',
      source: 'scan',
    });
    expect(closed).toHaveBeenCalledOnce();
  });

  it('keeps food log modal open with toast when logging an item from history or search', async () => {
    const closed = vi.fn();
    const logged = vi.fn();
    const item = {
      food: { id: 'apple', name: 'Apple', serving_units: [{ unit: 'piece', grams: 180 }] },
      stats: { last_quantity: 1, last_unit: 'piece', use_count: 2 },
    };
    flow.history = [item];
    flow.add.mockResolvedValueOnce({ id: 'entry-1' });
    await act(async () => {
      renderer = create(
        <FoodLogModal
          visible
          initialTab="search"
          defaultSection="lunch"
          localDate="2026-10-25"
          onClose={closed}
          onLogged={logged}
        />,
      );
    });
    await act(async () => {
      const pressable = renderer.root
        .findByProps({ testID: 'history-item-apple' })
        .findAllByType('Pressable' as React.ElementType)[0];
      pressable?.props.onPress();
    });
    await act(async () => {
      renderer.root
        .findByType('Quantity' as React.ElementType)
        .props.onSave({ food: item.food, quantity: 1, unit: 'piece', mealSection: 'lunch' });
    });
    expect(flow.add).toHaveBeenCalledWith({
      food: item.food,
      quantity: 1,
      unit: 'piece',
      mealSection: 'lunch',
      localDate: '2026-10-25',
      source: 'search',
    });
    expect(logged).toHaveBeenCalledOnce();
    expect(closed).not.toHaveBeenCalled();
    expect(renderer.root.findByProps({ testID: 'food-log-success-toast' })).toBeDefined();
  });
});

it.each(['paid_plus', 'free_taste', 'free_after_trial', 'trial'])(
  'blocks the camera upfront for denied %s access and offers Pro',
  async (userState) => {
    flow.access.mockResolvedValue({
      allowed: false,
      userState,
      usedToday: 0,
      dailyCap: 0,
      remainingToday: 0,
      code: 'UPGRADE_REQUIRED',
    });
    await act(async () => {
      renderer = create(
        <FoodLogModal
          visible
          initialTab="photo"
          defaultSection="lunch"
          localDate="2026-10-27"
          onClose={vi.fn()}
        />,
      );
    });
    await act(async () =>
      renderer.root.findByProps({ testID: 'btn-start-photo-scan' }).props.onPress(),
    );
    expect(renderer.root.findAllByType('Camera' as React.ElementType)).toHaveLength(0);
    const limit = renderer.root.findByType('Limit' as React.ElementType);
    await act(async () => limit.props.onUpgrade());
    expect(renderer.root.findByType('Paywall' as React.ElementType).props.preselectedTier).toBe(
      'pro',
    );
    expect(flow.analyze).not.toHaveBeenCalled();
  },
);
it('does not request camera access when the allowance check fails', async () => {
  flow.access.mockRejectedValue(new Error('Offline'));
  await act(async () => {
    renderer = create(
      <FoodLogModal
        visible
        initialTab="photo"
        defaultSection="lunch"
        localDate="2026-10-27"
        onClose={vi.fn()}
      />,
    );
  });
  await act(async () =>
    renderer.root.findByProps({ testID: 'btn-start-photo-scan' }).props.onPress(),
  );
  expect(renderer.root.findAllByType('Camera' as React.ElementType)).toHaveLength(0);
  expect(renderer.root.findByProps({ testID: 'food-photo-error' })).toBeDefined();
});

it('multi-food selection retries only unsaved foods after a partial storage failure', async () => {
  const food = (id: string) => ({
    id,
    name: id,
    source: 'ifct',
    brand: null,
    owner_id: null,
    serving_units: [{ unit: 'g', grams: 1 }],
    calories_per_100g: 100,
    protein_per_100g: 10,
    carbs_per_100g: 10,
    fat_per_100g: 2,
    fiber_per_100g: 1,
  });
  flow.history = ['first', 'second'].map((id) => ({
    food: food(id),
    stats: { last_quantity: 100, last_unit: 'g', use_count: 1 },
  }));
  flow.add
    .mockResolvedValueOnce({ id: 'first' })
    .mockResolvedValueOnce(null)
    .mockResolvedValue({ id: 'second' });
  const closed = vi.fn();
  await act(async () => {
    renderer = create(
      <FoodLogModal visible defaultSection="lunch" localDate="2026-11-01" onClose={closed} />,
    );
  });
  await act(async () => {
    renderer.root.findByProps({ testID: 'select-history-first' }).props.onPress();
    renderer.root.findByProps({ testID: 'select-history-second' }).props.onPress();
  });
  await act(async () => renderer.root.findByProps({ testID: 'batch-meal-lunch' }).props.onPress());
  await act(async () =>
    renderer.root.findByProps({ testID: 'save-food-selection' }).props.onPress(),
  );
  expect(closed).not.toHaveBeenCalled();
  expect(flow.add.mock.calls.map((call) => call[0].food.id)).toEqual(['first', 'second']);
  await act(async () =>
    renderer.root.findByProps({ testID: 'save-food-selection' }).props.onPress(),
  );
  expect(flow.add.mock.calls.map((call) => call[0].food.id)).toEqual(['first', 'second', 'second']);
  expect(closed).toHaveBeenCalledOnce();
});

it('walks back from nested Food views and keeps the barcode screen underneath Custom Food', async () => {
  const closed = vi.fn();
  await act(async () => {
    renderer = create(
      <FoodLogModal visible defaultSection="lunch" localDate="2026-11-01" onClose={closed} />,
    );
  });
  const press = async (id: string) =>
    act(async () => renderer.root.findByProps({ testID: id }).props.onPress());
  const back = async () =>
    act(async () => renderer.root.findByType('Modal' as React.ElementType).props.onRequestClose());
  await press('tab-log-favorites');
  await press('tab-log-photo');
  await press('tab-log-scan');
  const scanner = () => renderer.root.findByType('BarcodeScanner' as React.ElementType);
  await act(async () => scanner().props.onCreateCustomFood('1234567'));
  expect(scanner().props.covered).toBe(true);
  await act(async () =>
    renderer.root.findByType('CustomFood' as React.ElementType).props.onClose(),
  );
  expect(scanner().props.covered).toBe(false);
  await act(async () => scanner().props.onClose());
  expect(renderer.root.findByProps({ testID: 'tab-view-photo-logging' })).toBeDefined();
  await back();
  expect(renderer.root.findByType('FoodFavorites' as React.ElementType)).toBeDefined();
  await back();
  expect(renderer.root.findAllByType('FoodFavorites' as React.ElementType)).toHaveLength(0);
  expect(closed).not.toHaveBeenCalled();
  await back();
  expect(closed).toHaveBeenCalledOnce();
});
