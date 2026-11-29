import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Recipe } from '@calipartner/core';
import type * as RecipeServiceModule from '@/services/recipeService';

const mocks = vi.hoisted(() => ({
  logRecipe: vi.fn().mockResolvedValue({}),
}));

vi.mock('react-native', () => ({
  ActivityIndicator: 'ActivityIndicator',
  Image: 'Image',
  Modal: 'Modal',
  Pressable: 'Pressable',
  ScrollView: 'ScrollView',
  StyleSheet: { create: <T,>(styles: T) => styles },
  View: 'View',
}));

vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: 'SafeAreaView',
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

vi.mock('@calipartner/ui/v1', async () => {
  const theme = await import('../../../../packages/ui/src/v1/theme');
  return {
    ...theme,
    BookmarkIcon: 'BookmarkIcon',
    Card: ({ children, ...rest }: Record<string, unknown>) =>
      React.createElement('Card', rest, children as React.ReactNode),
    ChevronDownIcon: 'ChevronDownIcon',
    ChevronLeftIcon: 'ChevronLeftIcon',
    FlagIcon: 'FlagIcon',
    LockIcon: 'LockIcon',
    MinusIcon: 'MinusIcon',
    PlusIcon: 'PlusIcon',
    PrimaryButton: 'PrimaryButton',
    Text: ({ children, ...rest }: Record<string, unknown>) =>
      React.createElement('Text', rest, children as React.ReactNode),
    UtensilsIcon: 'UtensilsIcon',
  };
});

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'u1' },
    profile: { timezone: 'UTC' },
  }),
}));

vi.mock('@/db', () => ({
  getDb: vi.fn().mockResolvedValue({}),
}));

vi.mock('@/lib/supabase', () => ({
  getSupabase: () => ({}),
}));

vi.mock('@/hooks/useBrowserModalBack', () => ({
  useBrowserModalBack: vi.fn(),
}));

vi.mock('./RecipeReportModal', () => ({
  RecipeReportModal: 'RecipeReportModal',
}));

vi.mock('@/services/recipeService', async (importOriginal) => {
  const actual = await importOriginal<typeof RecipeServiceModule>();
  return {
    ...actual,
    logRecipe: mocks.logRecipe,
  };
});

import { OWNER_RECIPES } from '@/services/recipeService';
import { RecipeCard } from '@/components/recipes/RecipeCard';
import { RecipeDetailModal } from '@/components/recipes/RecipeDetailModal';

const sampleRecipe: Recipe = {
  id: '3eb218fa-9324-5e01-abe5-fa145ab3bb98',
  title: 'Lemon Dill Salmon with Asparagus',
  description: 'High protein salmon bowl.',
  cuisine: 'Mediterranean',
  diet_tags: ['high_protein'],
  meal_type: 'dinner',
  prep_minutes: 10,
  cook_minutes: 15,
  difficulty: 'easy',
  servings: 2,
  steps: ['Season salmon.', 'Roast with asparagus.'],
  tips: ['Serve with lemon.'],
  image_urls: [
    'https://thumb.wikimedia.org/wikipedia/commons/thumb/f/f1/Grilled_plated_salmon_fillet.jpg/960px-Grilled_plated_salmon_fillet.jpg',
  ],
  status: 'published',
  nutrition_per_serving: {
    calories: 544,
    protein: 38,
    carbs: 34,
    fat: 30,
    fiber: 4,
  },
  version: 1,
  created_at: '2026-10-01T00:00:00Z',
  updated_at: '2026-10-01T00:00:00Z',
  ingredients: [
    {
      id: 'i1',
      recipe_id: '3eb218fa-9324-5e01-abe5-fa145ab3bb98',
      food_id: 'f1',
      food_name: 'Salmon fillet',
      quantity: 300,
      unit: 'g',
      note: null,
      display_order: 1,
    },
  ],
};

let tree: ReactTestRenderer | undefined;

describe('Recipes Photography & Design System v1', () => {
  beforeEach(() => {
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

  it('hydrates every recipe in OWNER_RECIPES with a verified image URL', () => {
    expect(OWNER_RECIPES.length).toBe(267);
    const missingImages = OWNER_RECIPES.filter(
      (r) =>
        !Array.isArray(r.image_urls) ||
        r.image_urls.length === 0 ||
        !/^https:\/\//.test(r.image_urls[0]!) ||
        /\.pdf/i.test(r.image_urls[0]!),
    );
    expect(missingImages).toHaveLength(0);
  });

  it('renders RecipeCard with real photography and bookmark toggle', async () => {
    const onFav = vi.fn();
    await act(async () => {
      tree = create(
        <RecipeCard recipe={sampleRecipe} onPress={vi.fn()} onToggleFavorite={onFav} />,
      );
    });
    const imgs = tree!.root.findAllByType('Image' as React.ElementType);
    expect(imgs).toHaveLength(1);
    expect(imgs[0]!.props.source.uri).toContain('Grilled_plated_salmon_fillet.jpg');

    await act(async () => {
      tree!.root
        .findByProps({ testID: `btn-recipe-fav-${sampleRecipe.id}` })
        .props.onPress({ stopPropagation: vi.fn() });
    });
    expect(onFav).toHaveBeenCalledOnce();
  });

  it('renders RecipeDetailModal hero photo, scales servings and logs meal', async () => {
    const onLogged = vi.fn();
    const onClose = vi.fn();
    await act(async () => {
      tree = create(
        <RecipeDetailModal
          visible
          recipe={sampleRecipe}
          initialMealSection="dinner"
          onClose={onClose}
          onLogged={onLogged}
        />,
      );
    });
    expect(tree!.root.findAllByType('Image' as React.ElementType)).toHaveLength(1);
    await act(async () => {
      tree!.root.findByProps({ testID: 'btn-servings-inc' }).props.onPress();
    });
    await act(async () => {
      await tree!.root.findByProps({ testID: 'btn-open-log-recipe' }).props.onPress();
    });
    expect(mocks.logRecipe).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        recipeId: sampleRecipe.id,
        servings: 1.5,
        mealSection: 'dinner',
      }),
    );
    expect(onLogged).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalledOnce();
  });
});
