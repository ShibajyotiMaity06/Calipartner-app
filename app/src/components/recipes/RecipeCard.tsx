import React, { useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import type { Recipe } from '@calipartner/core';
import {
  BookmarkIcon,
  LockIcon,
  Text,
  UtensilsIcon,
  borders,
  colors,
  fonts,
  radius,
  space,
} from '@calipartner/ui/v1';
import { t } from '@/i18n';

export interface RecipeCardProps {
  recipe: Recipe;
  isLocked?: boolean;
  locked?: boolean;
  disabled?: boolean;
  onPress: () => void;
  onToggleFavorite?: () => void;
}

export function RecipeCard({
  recipe,
  isLocked = false,
  locked = false,
  disabled = false,
  onPress,
  onToggleFavorite,
}: RecipeCardProps): React.JSX.Element {
  const [imageError, setImageError] = useState(false);

  const effectiveLocked = Boolean(isLocked || locked);
  const hasImage = !imageError && Array.isArray(recipe.image_urls) && recipe.image_urls.length > 0;
  const totalTime = (recipe.prep_minutes ?? 0) + (recipe.cook_minutes ?? 0);
  const kcal = Math.round(recipe.nutrition_per_serving?.calories ?? 0);
  const protein = Math.round(recipe.nutrition_per_serving?.protein ?? 0);

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      testID={`recipe-card-${recipe.id}`}
      accessibilityRole="button"
      accessibilityLabel={`${recipe.title}, ${kcal} kilocalories, ${protein} grams protein`}
      style={({ pressed }) => [styles.card, pressed ? styles.cardPressed : null]}
    >
      <View style={styles.imageContainer}>
        {hasImage ? (
          <Image
            source={{ uri: recipe.image_urls![0] }}
            style={styles.image}
            resizeMode="cover"
            onError={() => setImageError(true)}
            accessibilityIgnoresInvertColors
          />
        ) : (
          <View style={styles.placeholderContainer}>
            <UtensilsIcon size={24} color={colors.textLo} />
          </View>
        )}

        {effectiveLocked ? (
          <View style={styles.lockPill}>
            <LockIcon size={12} color={colors.textHi} />
          </View>
        ) : null}

        {onToggleFavorite ? (
          <Pressable
            testID={`btn-recipe-fav-${recipe.id}`}
            onPress={(e) => {
              e.stopPropagation();
              onToggleFavorite();
            }}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={
              recipe.is_favorite ? t('recipesV1.unsaveLabel') : t('recipesV1.saveLabel')
            }
            accessibilityState={{ selected: !!recipe.is_favorite }}
            style={({ pressed }) => [
              styles.bookmarkButton,
              pressed ? styles.bookmarkPressed : null,
            ]}
          >
            <BookmarkIcon
              size={15}
              color={recipe.is_favorite ? colors.apricot : colors.textHi}
              filled={Boolean(recipe.is_favorite)}
            />
          </Pressable>
        ) : null}
      </View>

      <View style={styles.content}>
        <Text variant="label" color="textHi" style={styles.titleText}>
          {recipe.title}
        </Text>
        <Text variant="micro" color="textMid" tabular>
          {`${kcal} kcal · ${t('recipesV1.proteinChip', { grams: protein })}`}
        </Text>
        <Text variant="micro" color="textLo" tabular>
          {totalTime > 0 ? t('recipesV1.minutesShort', { min: totalTime }) : ''}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    borderRadius: radius.card,
    backgroundColor: colors.s1,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    overflow: 'hidden',
  },
  cardPressed: {
    backgroundColor: colors.s2,
  },
  imageContainer: {
    height: 112,
    width: '100%',
    backgroundColor: colors.s2,
    position: 'relative',
  },
  image: {
    width: '100%',
    height: '100%',
  },
  placeholderContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lockPill: {
    position: 'absolute',
    top: 8,
    left: 8,
    width: 28,
    height: 28,
    borderRadius: radius.full,
    backgroundColor: colors.scrim,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bookmarkButton: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 34,
    height: 34,
    borderRadius: radius.full,
    backgroundColor: colors.scrim,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bookmarkPressed: {
    backgroundColor: colors.s2,
  },
  content: {
    padding: space.md,
    gap: 3,
  },
  titleText: {
    fontFamily: fonts.display,
    fontSize: 15,
    lineHeight: 20,
  },
});
