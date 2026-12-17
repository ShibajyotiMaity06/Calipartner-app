import React, { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Card,
  ChevronLeftIcon,
  ChevronRightIcon,
  Chip,
  CloseIcon,
  DumbbellIcon,
  Input,
  SearchIcon,
  Text,
  borders,
  colors,
  layout,
  radius,
  space,
} from '@calipartner/ui/v1';
import { useBrowserModalBack } from '@/hooks/useBrowserModalBack';
import { t } from '@/i18n';
import type { WorkoutProgramWithUnlock } from '@/services/workoutCommerceService';
import { ProgramGridGraphic } from './ProgramGridGraphic';

export interface ProgramsBrowseV1ModalProps {
  visible: boolean;
  programs: WorkoutProgramWithUnlock[];
  onSelectProgram: (program: WorkoutProgramWithUnlock) => void;
  onClose: () => void;
}

function splitHeadlineAccent(title: string): { lead: string; accent: string | null } {
  const parts = title.trim().split(/\s+/);
  if (parts.length < 2) return { lead: title, accent: null };
  const accent = parts.pop() ?? null;
  return { lead: `${parts.join(' ')} `, accent };
}

export function ProgramsBrowseV1Modal({
  visible,
  programs,
  onSelectProgram,
  onClose,
}: ProgramsBrowseV1ModalProps): React.JSX.Element {
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');

  const categories = useMemo(() => {
    const unique = Array.from(new Set(programs.map((p) => p.category.trim()).filter(Boolean)));
    return ['All', ...unique];
  }, [programs]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return programs.filter((prog) => {
      if (selectedCategory !== 'All' && prog.category.trim() !== selectedCategory) {
        return false;
      }
      if (!q) return true;
      return `${prog.title} ${prog.subtitle} ${prog.category}`.toLowerCase().includes(q);
    });
  }, [programs, selectedCategory, query]);

  const featured = filtered[0] ?? null;
  const rest = featured ? filtered.slice(1) : [];

  const handleBack = () => {
    if (searchOpen) setSearchOpen(false);
    else onClose();
  };

  useBrowserModalBack(visible, handleBack, {
    depth: searchOpen ? 1 : 0,
    onDepthChange: () => setSearchOpen(false),
  });

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={handleBack}>
      <SafeAreaView style={styles.safeArea} testID="screen-programs-browse-v1">
        <View style={styles.headerRow}>
          <Pressable
            onPress={onClose}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={t('common.back')}
            style={({ pressed }) => [styles.circleBtn, pressed ? styles.pressedBg : null]}
            testID="programs-browse-back"
          >
            <ChevronLeftIcon size={20} color={colors.textHi} />
          </Pressable>

          <Text variant="rowTitle" color="textHi" accessibilityRole="header">
            {t('workoutsV1.programsAllTitle')}
          </Text>

          <Pressable
            onPress={() => setSearchOpen((prev) => !prev)}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={t('workoutsV1.programsSearchPlaceholder')}
            style={({ pressed }) => [styles.circleBtn, pressed ? styles.pressedBg : null]}
            testID="programs-browse-search-btn"
          >
            {searchOpen ? (
              <CloseIcon size={18} color={colors.textHi} />
            ) : (
              <SearchIcon size={18} color={colors.textHi} />
            )}
          </Pressable>
        </View>

        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <Text variant="body" color="textMid">
            {t('workoutsV1.programsBrowseSubtitle')}
          </Text>

          {searchOpen ? (
            <Input
              value={query}
              onChangeText={setQuery}
              placeholder={t('workoutsV1.programsSearchPlaceholder')}
              testID="programs-browse-search-input"
            />
          ) : null}

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filterRow}
          >
            {categories.map((cat) => (
              <Chip
                key={cat}
                label={cat === 'All' ? t('workoutsV1.programsFilterAll') : cat}
                selected={selectedCategory === cat}
                onPress={() => setSelectedCategory(cat)}
                testID={`programs-filter-${cat.toLowerCase().replace(/\s+/g, '-')}`}
              />
            ))}
          </ScrollView>

          {featured ? (
            <Pressable
              onPress={() => onSelectProgram(featured)}
              accessibilityRole="button"
              accessibilityLabel={featured.title}
              testID={`sheet-program-item-${featured.id}`}
            >
              <Card variant="highlight" style={styles.featuredCard}>
                <View style={styles.featuredTop}>
                  <View style={styles.flexOne}>
                    <Text variant="eyebrow" color="textLo">
                      {t('workoutsV1.programsFeaturedEyebrow')}
                    </Text>
                    {(() => {
                      const { lead, accent } = splitHeadlineAccent(featured.title);
                      return (
                        <Text variant="title" color="textHi" style={styles.featuredTitle}>
                          {lead}
                          {accent ? (
                            <Text variant="title" italic color="apricot">
                              {accent}
                            </Text>
                          ) : null}
                        </Text>
                      );
                    })()}
                    <Text variant="meta" color="textMid">
                      {`${featured.category} · ${featured.days_per_week} days a week · ${featured.weeks_count} weeks`}
                    </Text>
                  </View>
                  <ProgramGridGraphic cells={featured.accent_grid} size="sm" />
                </View>

                <Text variant="label" color="apricot">
                  {t('workoutsV1.programsExploreLink')}
                </Text>
              </Card>
            </Pressable>
          ) : null}

          <View style={styles.listStack}>
            {rest.map((prog) => (
              <Pressable
                key={prog.id}
                onPress={() => onSelectProgram(prog)}
                accessibilityRole="button"
                accessibilityLabel={prog.title}
                style={({ pressed }) => [styles.programListRow, pressed ? styles.pressedBg : null]}
                testID={`sheet-program-item-${prog.id}`}
              >
                <View style={styles.programIconTile}>
                  <DumbbellIcon size={18} color={colors.textMid} />
                </View>
                <View style={styles.flexOne}>
                  <Text variant="rowTitle" color="textHi">
                    {prog.title}
                  </Text>
                  <Text variant="meta" color="textLo">
                    {`${prog.category} · ${prog.days_per_week} days a week · ${prog.weeks_count} weeks`}
                  </Text>
                </View>
                <ChevronRightIcon size={16} color={colors.textLo} />
              </Pressable>
            ))}
          </View>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.bg0,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: layout.screenPaddingX,
    paddingVertical: space.md,
  },
  circleBtn: {
    width: layout.minTouchTarget,
    height: layout.minTouchTarget,
    borderRadius: radius.full,
    backgroundColor: colors.s1,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressedBg: {
    backgroundColor: colors.s2,
  },
  scrollContent: {
    paddingHorizontal: layout.screenPaddingX,
    paddingBottom: space.xxl,
    gap: space.lg,
  },
  filterRow: {
    flexDirection: 'row',
    gap: space.sm,
  },
  featuredCard: {
    padding: space.lg,
    gap: space.md,
    borderColor: colors.hairlineLit,
  },
  featuredTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space.md,
  },
  flexOne: {
    flex: 1,
  },
  featuredTitle: {
    marginTop: space.xs,
    marginBottom: space.xs,
  },
  listStack: {
    gap: space.md,
  },
  programListRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    backgroundColor: colors.s1,
    borderRadius: radius.card,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    padding: space.lg,
    minHeight: 72,
  },
  programIconTile: {
    width: 40,
    height: 40,
    borderRadius: radius.iconTile,
    backgroundColor: colors.s2,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
