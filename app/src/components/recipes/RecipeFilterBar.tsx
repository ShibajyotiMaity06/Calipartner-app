import React from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import type { RecipeFilterCriteria } from '@calipartner/core';
import {
  Chip,
  CloseIcon,
  SearchIcon,
  borders,
  colors,
  fonts,
  layout,
  radius,
  space,
} from '@calipartner/ui/v1';
import { t } from '@/i18n';

export interface RecipeFilterBarProps {
  query: string;
  onQueryChange: (q: string) => void;
  criteria: RecipeFilterCriteria;
  onCriteriaChange: (next: RecipeFilterCriteria) => void;
}

export function RecipeFilterBar({
  query,
  onQueryChange,
  criteria,
  onCriteriaChange,
}: RecipeFilterBarProps) {
  return (
    <View style={styles.container}>
      <View style={styles.searchBox}>
        <SearchIcon size={18} color={colors.textLo} />
        <TextInput
          testID="input-recipe-search"
          value={query}
          onChangeText={onQueryChange}
          placeholder={t('recipes.browse.searchPlaceholder')}
          accessibilityLabel={t('recipes.browse.searchPlaceholder')}
          placeholderTextColor={colors.textLo}
          returnKeyType="search"
          style={styles.searchInput}
        />
        {query.length > 0 ? (
          <Pressable
            testID="btn-clear-recipe-search"
            onPress={() => onQueryChange('')}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={t('homeRefresh.clearSearch')}
            style={styles.clearBtn}
          >
            <CloseIcon size={16} color={colors.textMid} />
          </Pressable>
        ) : null}
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chipsScroll}
      >
        {(['high-protein', 'high-carb', 'indian'] as const).map((filter) => {
          const selected =
            filter === 'indian'
              ? criteria.cuisine_group === 'indian'
              : criteria.nutrition_focus === filter;
          return (
            <Chip
              key={filter}
              small
              selected={selected}
              label={t(
                filter === 'high-protein'
                  ? 'homeRefresh.highProtein'
                  : filter === 'high-carb'
                    ? 'homeRefresh.highCarb'
                    : 'fastingRefresh.indian',
              )}
              testID={`recipe-filter-${filter}`}
              onPress={() =>
                onCriteriaChange({
                  nutrition_focus:
                    filter === 'indian' ? criteria.nutrition_focus : selected ? undefined : filter,
                  cuisine_group:
                    filter === 'indian'
                      ? selected
                        ? undefined
                        : 'indian'
                      : criteria.cuisine_group,
                })
              }
            />
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: space.sm,
    paddingVertical: space.xs,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radius.full,
    paddingHorizontal: space.md,
    minHeight: layout.minTouchTarget,
    backgroundColor: colors.s1,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    gap: space.sm,
  },
  searchInput: {
    flex: 1,
    color: colors.textHi,
    fontFamily: fonts.regular,
    fontSize: 15,
    paddingVertical: space.sm,
  },
  clearBtn: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipsScroll: {
    flexDirection: 'row',
    gap: space.sm,
    paddingVertical: 2,
    alignItems: 'center',
  },
});
