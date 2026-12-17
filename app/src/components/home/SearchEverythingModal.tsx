import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BackHandler,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, type Href } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import {
  Badge,
  Card,
  ChevronRightIcon,
  CloseIcon,
  DropletIcon,
  DumbbellIcon,
  SearchIcon,
  SlidersIcon,
  SparkIcon,
  Text,
  TimerIcon,
  UsersIcon,
  UtensilsIcon,
  borders,
  colors,
  fonts,
  layout,
  radius,
  space,
} from '@calipartner/ui/v1';
import { useAuth } from '@/contexts/AuthContext';
import { closeBrowserModalsThen, useBrowserModalBack } from '@/hooks/useBrowserModalBack';
import { useFoodLibrary } from '@/hooks/useFoodLibrary';
import { t } from '@/i18n';
import { OWNER_RECIPES } from '@/services/recipeService';

export interface SearchEverythingModalProps {
  visible: boolean;
  onClose: () => void;
  isPro: boolean;
  onLogWater: () => Promise<void> | void;
  onOpenWorkouts: () => void;
  onOpenCoach: () => void;
  onOpenFoodSearch?: (query: string) => void;
  workoutSubLabel?: string;
}

const DEFAULT_RECENT_QUERIES = ['Greek yogurt', 'Bench press', 'Weight', 'Recipes'];

export function SearchEverythingModal({
  visible,
  onClose,
  isPro,
  onLogWater,
  onOpenWorkouts,
  onOpenCoach,
  onOpenFoodSearch,
  workoutSubLabel,
}: SearchEverythingModalProps): React.JSX.Element {
  const router = useRouter();
  const { user } = useAuth();
  const foodLib = useFoodLibrary();
  const [query, setQuery] = useState('');
  const addingWater = useRef(false);
  const [waterSaving, setWaterSaving] = useState(false);
  const [waterSaveFailed, setWaterSaveFailed] = useState(false);
  useEffect(() => {
    if (visible) setWaterSaveFailed(false);
  }, [visible]);
  const [storedRecent, setStoredRecent] = useState<string[]>([]);
  const storageKey = `calipartner_search_recent_${user?.id ?? 'guest'}`;

  useBrowserModalBack(visible, onClose);

  useEffect(() => {
    if (!visible || Platform?.OS === 'web') return;
    const sub = BackHandler?.addEventListener?.('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => sub?.remove?.();
  }, [visible, onClose]);

  useEffect(() => {
    if (!visible) return;
    setQuery('');
    void SecureStore.getItemAsync(storageKey)
      .then((raw) => {
        if (!raw) return;
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setStoredRecent(parsed.filter((item): item is string => typeof item === 'string'));
        }
      })
      .catch(() => undefined);
  }, [visible, storageKey]);

  const recordRecent = (term: string) => {
    const cleaned = term.trim();
    if (!cleaned) return;
    setStoredRecent((prev) => {
      const next = [
        cleaned,
        ...prev.filter((item) => item.toLowerCase() !== cleaned.toLowerCase()),
      ].slice(0, 8);
      void SecureStore.setItemAsync(storageKey, JSON.stringify(next)).catch(() => undefined);
      return next;
    });
  };

  const recentChips = useMemo(() => {
    const merged = [...storedRecent, ...foodLib.searches].filter(
      (v) => typeof v === 'string' && v.trim().length > 0,
    );
    const deduped: string[] = [];
    const seen = new Set<string>();
    for (const item of merged) {
      const key = item.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        deduped.push(item);
      }
      if (deduped.length >= 6) break;
    }
    return deduped.length > 0 ? deduped : DEFAULT_RECENT_QUERIES;
  }, [storedRecent, foodLib.searches]);

  const jumpDestinations = useMemo(
    () => [
      {
        id: 'recipes',
        label: t('searchV1.recipes'),
        icon: <UtensilsIcon size={20} color={colors.textHi} />,
        pro: false,
        testID: 'search-jump-recipes',
        onPress: () => {
          recordRecent(t('searchV1.recipes'));
          onClose();
          closeBrowserModalsThen(() => router.push('/recipes' as Href));
        },
      },
      {
        id: 'programs',
        label: t('searchV1.programs'),
        icon: <DumbbellIcon size={20} color={colors.textHi} />,
        pro: false,
        testID: 'search-jump-programs',
        onPress: () => {
          recordRecent(t('searchV1.programs'));
          onClose();
          onOpenWorkouts();
        },
      },
      {
        id: 'fasting',
        label: t('searchV1.fasting'),
        icon: <TimerIcon size={20} color={colors.textHi} />,
        pro: false,
        testID: 'search-jump-fasting',
        onPress: () => {
          recordRecent(t('searchV1.fasting'));
          onClose();
          closeBrowserModalsThen(() => router.push('/fasting' as Href));
        },
      },
      {
        id: 'partner-finder',
        label: t('searchV1.partnerFinder'),
        icon: <UsersIcon size={20} color={colors.textHi} />,
        pro: !isPro,
        testID: 'search-jump-partner-finder',
        onPress: () => {
          recordRecent(t('searchV1.partnerFinder'));
          onClose();
          closeBrowserModalsThen(() => router.push('/discover' as Href));
        },
      },
      {
        id: 'settings',
        label: t('searchV1.settings'),
        icon: <SlidersIcon size={20} color={colors.textHi} />,
        pro: false,
        testID: 'search-jump-settings',
        onPress: () => {
          recordRecent(t('searchV1.settings'));
          onClose();
          closeBrowserModalsThen(() => router.push('/settings' as Href));
        },
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isPro, onClose, onOpenWorkouts, router],
  );

  const quickActions = useMemo(
    () => [
      {
        id: 'water',
        title: t('searchV1.logWater'),
        subtitle: t('searchV1.logWaterSub'),
        icon: <DropletIcon size={18} color={colors.textHi} />,
        pro: false,
        testID: 'search-action-water',
        onPress: async () => {
          if (addingWater.current) return;
          addingWater.current = true;
          setWaterSaving(true);
          setWaterSaveFailed(false);
          try {
            await onLogWater();
          } catch {
            setWaterSaveFailed(true);
            return;
          } finally {
            addingWater.current = false;
            setWaterSaving(false);
          }
          recordRecent(t('searchV1.logWater'));
          onClose();
        },
      },
      {
        id: 'workout',
        title: t('searchV1.startWorkout'),
        subtitle: workoutSubLabel ?? t('searchV1.startWorkoutDefaultSub'),
        icon: <DumbbellIcon size={18} color={colors.textHi} />,
        pro: false,
        testID: 'search-action-workout',
        onPress: () => {
          recordRecent(t('searchV1.startWorkout'));
          onClose();
          onOpenWorkouts();
        },
      },
      {
        id: 'coach',
        title: t('searchV1.askCoach'),
        subtitle: t('searchV1.askCoachSub'),
        icon: <SparkIcon size={18} color={colors.textHi} />,
        pro: !isPro,
        testID: 'search-action-coach',
        onPress: () => {
          recordRecent(t('searchV1.askCoach'));
          onClose();
          onOpenCoach();
        },
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isPro, onClose, onLogWater, onOpenCoach, onOpenWorkouts, workoutSubLabel],
  );

  const q = query.trim().toLowerCase();
  const filteredDestinations = useMemo(
    () =>
      !q
        ? jumpDestinations
        : jumpDestinations.filter((item) => item.label.toLowerCase().includes(q)),
    [jumpDestinations, q],
  );
  const filteredActions = useMemo(
    () =>
      !q
        ? quickActions
        : quickActions.filter(
            (item) =>
              item.title.toLowerCase().includes(q) || item.subtitle.toLowerCase().includes(q),
          ),
    [quickActions, q],
  );
  const matchingRecipes = useMemo(() => {
    if (!q) return [];
    return OWNER_RECIPES.filter(
      (r) =>
        r.title.toLowerCase().includes(q) ||
        r.cuisine?.toLowerCase().includes(q) ||
        r.diet_tags?.some((d) => d.toLowerCase().includes(q)),
    ).slice(0, 5);
  }, [q]);

  const matchingFoods = useMemo(() => {
    if (!q) return [];
    return foodLib.foods.filter((f) => f.name.toLowerCase().includes(q)).slice(0, 5);
  }, [foodLib.foods, q]);

  const hasAnyMatches =
    filteredDestinations.length > 0 ||
    filteredActions.length > 0 ||
    matchingRecipes.length > 0 ||
    matchingFoods.length > 0;

  return (
    <Modal visible={visible} animationType="fade" onRequestClose={onClose}>
      <SafeAreaView
        style={styles.root}
        edges={['top', 'left', 'right', 'bottom']}
        testID="modal-search-everything"
      >
        {/* Search Header */}
        <View style={styles.searchBarRow}>
          <View style={styles.searchInputWrap}>
            <SearchIcon size={18} color={colors.textLo} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder={t('searchV1.placeholder')}
              placeholderTextColor={colors.textLo}
              autoFocus
              returnKeyType="search"
              onSubmitEditing={() => {
                if (query.trim()) recordRecent(query);
              }}
              style={styles.searchInput}
              testID="search-everything-input"
            />
            {query.length > 0 ? (
              <Pressable
                onPress={() => setQuery('')}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={t('squadDesign.close')}
                style={styles.clearBtn}
              >
                <CloseIcon size={16} color={colors.textLo} />
              </Pressable>
            ) : null}
          </View>

          <Pressable
            onPress={onClose}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={t('searchV1.cancel')}
            style={styles.cancelBtn}
            testID="search-cancel-button"
          >
            <Text variant="label" color="textMid" style={styles.semiText}>
              {t('searchV1.cancel')}
            </Text>
          </Pressable>
        </View>

        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.innerWrap}>
            {/* RECENT */}
            {!q ? (
              <View style={styles.sectionBlock}>
                <Text variant="eyebrow" color="textLo" style={styles.eyebrow}>
                  {t('searchV1.recentEyebrow')}
                </Text>
                <View style={styles.recentWrap}>
                  {recentChips.map((chip, idx) => (
                    <Pressable
                      key={`${chip}-${idx}`}
                      onPress={() => setQuery(chip)}
                      accessibilityRole="button"
                      style={({ pressed }) => [
                        styles.recentChip,
                        pressed ? styles.pressedBg : null,
                      ]}
                      testID={`search-recent-chip-${idx}`}
                    >
                      <Text variant="label" color="textHi">
                        {chip}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            ) : null}

            {/* JUMP TO */}
            {filteredDestinations.length > 0 ? (
              <View style={styles.sectionBlock}>
                <Text variant="eyebrow" color="textLo" style={styles.eyebrow}>
                  {t('searchV1.jumpToEyebrow')}
                </Text>
                <View style={styles.jumpGrid}>
                  {filteredDestinations.map((tile) => (
                    <Pressable
                      key={tile.id}
                      onPress={tile.onPress}
                      accessibilityRole="button"
                      accessibilityLabel={tile.label}
                      style={({ pressed }) => [styles.jumpTile, pressed ? styles.pressedBg : null]}
                      testID={tile.testID}
                    >
                      {tile.pro ? (
                        <View style={styles.jumpProBadge}>
                          <Badge variant="pro" label={t('youV1.proBadge')} />
                        </View>
                      ) : null}
                      {tile.icon}
                      <Text variant="meta" color="textHi" style={styles.jumpTileText}>
                        {tile.label}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            ) : null}

            {/* QUICK ACTIONS */}
            {filteredActions.length > 0 ? (
              <View style={styles.sectionBlock}>
                <Text variant="eyebrow" color="textLo" style={styles.eyebrow}>
                  {t('searchV1.quickActionsEyebrow')}
                </Text>
                <Card style={styles.zeroPadCard}>
                  {filteredActions.map((act, idx) => (
                    <Pressable
                      key={act.id}
                      onPress={act.onPress}
                      disabled={act.id === 'water' && waterSaving}
                      accessibilityState={{ busy: act.id === 'water' && waterSaving }}
                      accessibilityRole="button"
                      accessibilityLabel={act.title}
                      style={({ pressed }) => [
                        styles.actionRow,
                        idx < filteredActions.length - 1 ? styles.rowDivider : null,
                        pressed ? styles.pressedBg : null,
                      ]}
                      testID={act.testID}
                    >
                      <View style={styles.actionIconTile}>{act.icon}</View>
                      <View style={styles.actionTextCol}>
                        <Text variant="label" color="textHi" style={styles.semiText}>
                          {act.title}
                        </Text>
                        <Text variant="micro" color="textLo">
                          {act.subtitle}
                        </Text>
                        {act.id === 'water' && waterSaveFailed ? (
                          <Text
                            variant="meta"
                            color="danger"
                            accessibilityRole="alert"
                            testID="search-water-error"
                          >
                            {t('waterV1.saveFailed')}
                          </Text>
                        ) : null}
                      </View>
                      {act.pro ? <Badge variant="pro" label={t('youV1.proBadge')} /> : null}
                    </Pressable>
                  ))}
                </Card>
              </View>
            ) : null}

            {/* Live Search Matches: Recipes & Foods */}
            {matchingRecipes.length > 0 || matchingFoods.length > 0 ? (
              <View style={styles.sectionBlock}>
                <Text variant="eyebrow" color="textLo" style={styles.eyebrow}>
                  {t('searchV1.resultsEyebrow')}
                </Text>
                <Card style={styles.zeroPadCard}>
                  {matchingRecipes.map((rec, idx) => (
                    <Pressable
                      key={`rec-${rec.id}`}
                      onPress={() => {
                        recordRecent(rec.title);
                        onClose();
                        closeBrowserModalsThen(() => router.push('/recipes' as Href));
                      }}
                      accessibilityRole="button"
                      style={({ pressed }) => [
                        styles.actionRow,
                        idx < matchingRecipes.length - 1 || matchingFoods.length > 0
                          ? styles.rowDivider
                          : null,
                        pressed ? styles.pressedBg : null,
                      ]}
                      testID={`search-recipe-match-${rec.id}`}
                    >
                      <View style={styles.actionIconTile}>
                        <UtensilsIcon size={16} color={colors.apricot} />
                      </View>
                      <View style={styles.actionTextCol}>
                        <Text variant="label" color="textHi" style={styles.semiText}>
                          {rec.title}
                        </Text>
                        <Text variant="micro" color="textLo">
                          {`${Math.round(rec.nutrition_per_serving.calories)} kcal · ${t('searchV1.recipes')}`}
                        </Text>
                      </View>
                      <ChevronRightIcon size={16} color={colors.textLo} />
                    </Pressable>
                  ))}

                  {matchingFoods.map((food, idx) => (
                    <Pressable
                      key={`food-${food.id}`}
                      onPress={() => {
                        recordRecent(food.name);
                        onClose();
                        onOpenFoodSearch?.(food.name);
                      }}
                      accessibilityRole="button"
                      style={({ pressed }) => [
                        styles.actionRow,
                        idx < matchingFoods.length - 1 ? styles.rowDivider : null,
                        pressed ? styles.pressedBg : null,
                      ]}
                      testID={`search-food-match-${food.id}`}
                    >
                      <View style={styles.actionIconTile}>
                        <SearchIcon size={16} color={colors.textMid} />
                      </View>
                      <View style={styles.actionTextCol}>
                        <Text variant="label" color="textHi" style={styles.semiText}>
                          {food.name}
                        </Text>
                        <Text variant="micro" color="textLo">
                          {`${Math.round(food.calories_per_100g)} kcal / 100g`}
                        </Text>
                      </View>
                      <ChevronRightIcon size={16} color={colors.textLo} />
                    </Pressable>
                  ))}
                </Card>
              </View>
            ) : null}

            {q && !hasAnyMatches ? (
              <Card style={styles.emptyCard}>
                <Text variant="body" color="textLo">
                  {t('searchV1.noResults')}
                </Text>
              </Card>
            ) : null}
          </View>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.bg0,
  },
  searchBarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: layout.screenPaddingX,
    paddingVertical: space.sm,
  },
  searchInputWrap: {
    flex: 1,
    minHeight: 46,
    borderRadius: radius.full,
    backgroundColor: colors.s1,
    borderWidth: borders.width,
    borderColor: colors.hairlineLit,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space.md,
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
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelBtn: {
    minHeight: 44,
    paddingHorizontal: space.xs,
    justifyContent: 'center',
  },
  semiText: {
    fontFamily: fonts.semibold,
  },
  scrollContent: {
    paddingHorizontal: layout.screenPaddingX,
    paddingTop: space.sm,
    paddingBottom: space.xxl,
  },
  innerWrap: {
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
    gap: space.lg,
  },
  sectionBlock: {
    gap: space.sm,
  },
  eyebrow: {
    paddingHorizontal: 2,
  },
  recentWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.sm,
  },
  recentChip: {
    minHeight: 40,
    paddingHorizontal: space.md + 2,
    paddingVertical: space.xs + 2,
    borderRadius: radius.full,
    backgroundColor: colors.s1,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    justifyContent: 'center',
  },
  pressedBg: {
    backgroundColor: colors.s2,
  },
  jumpGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.sm,
  },
  jumpTile: {
    width: '31.5%',
    minHeight: 92,
    borderRadius: radius.card,
    backgroundColor: colors.s1,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.xs,
    paddingVertical: space.md,
    gap: space.xs + 2,
    position: 'relative',
  },
  jumpProBadge: {
    position: 'absolute',
    top: 8,
    right: 8,
  },
  jumpTileText: {
    textAlign: 'center',
    fontFamily: fonts.semibold,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space.md,
    paddingVertical: space.md,
    minHeight: 58,
    gap: space.md,
  },
  rowDivider: {
    borderBottomWidth: borders.width,
    borderBottomColor: colors.s2,
  },
  actionIconTile: {
    width: 36,
    height: 36,
    borderRadius: radius.chip,
    backgroundColor: colors.s2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionTextCol: {
    flex: 1,
    gap: 2,
  },
  emptyCard: {
    alignItems: 'center',
    paddingVertical: space.lg,
  },
  zeroPadCard: {
    paddingVertical: 0,
    paddingHorizontal: 0,
    overflow: 'hidden',
  },
});
