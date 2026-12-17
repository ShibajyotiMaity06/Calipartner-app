import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  EXERCISE_CATALOG,
  suggestExercisesForFocus,
  type CatalogExercise,
} from '@calipartner/core';
import {
  Card,
  CheckIcon,
  Chip,
  CloseIcon,
  DumbbellIcon,
  Input,
  LinkButton,
  PlusIcon,
  PrimaryButton,
  SearchIcon,
  Sheet,
  Text,
  borders,
  colors,
  layout,
  radius,
  space,
} from '@calipartner/ui/v1';
import { useBrowserModalBack } from '@/hooks/useBrowserModalBack';
import { t } from '@/i18n';

export interface AddExerciseModalV1Props {
  visible: boolean;
  dayName?: string | null;
  existingExerciseNames: string[];
  customExercises: CatalogExercise[];
  onInspectExercise: (ex: CatalogExercise) => void;
  onAddExercises: (selected: CatalogExercise[]) => void;
  onCreateExercise: (input: {
    name: string;
    muscle_group: string;
    equipment: string;
  }) => Promise<CatalogExercise>;
  onClose: () => void;
}

const MUSCLE_FILTER_CHIPS: ReadonlyArray<{ id: string; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'chest', label: 'Chest' },
  { id: 'back', label: 'Back' },
  { id: 'shoulders', label: 'Shoulders' },
  { id: 'arms', label: 'Arms' },
  { id: 'legs', label: 'Legs' },
  { id: 'core', label: 'Core' },
];

const CREATE_MUSCLES: ReadonlyArray<{ id: string; label: string }> = [
  { id: 'chest', label: 'Chest' },
  { id: 'back', label: 'Back' },
  { id: 'shoulders', label: 'Shoulders' },
  { id: 'arms', label: 'Arms' },
  { id: 'legs', label: 'Legs' },
  { id: 'core', label: 'Core' },
  { id: 'full_body', label: 'Full body' },
];

const CREATE_EQUIPMENT: ReadonlyArray<{ id: string; label: string }> = [
  { id: 'barbell', label: 'Barbell' },
  { id: 'dumbbell', label: 'Dumbbell' },
  { id: 'cable', label: 'Cable' },
  { id: 'machine', label: 'Machine' },
  { id: 'bodyweight', label: 'Bodyweight' },
  { id: 'kettlebell', label: 'Kettlebell' },
  { id: 'band', label: 'Band' },
];

function capitalizeLabel(raw: string): string {
  if (!raw) return 'Other';
  return raw.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

function mergeCustomOptions(
  presets: ReadonlyArray<{ id: string; label: string }>,
  extras: string[],
  ignored: ReadonlySet<string> = new Set(['other', 'none']),
): ReadonlyArray<{ id: string; label: string }> {
  const seen = new Set(presets.map((p) => p.id.toLowerCase()));
  const appended: Array<{ id: string; label: string }> = [];
  for (const raw of extras) {
    const normalized = raw.trim().replace(/\s+/g, ' ').toLowerCase();
    if (!normalized || ignored.has(normalized) || seen.has(normalized)) continue;
    seen.add(normalized);
    appended.push({ id: normalized, label: capitalizeLabel(normalized) });
  }
  return appended.length > 0 ? [...presets, ...appended] : presets;
}

interface AttributeChipPickerProps {
  label: string;
  options: ReadonlyArray<{ id: string; label: string }>;
  selectedId: string;
  customOpen: boolean;
  customText: string;
  customPlaceholder: string;
  customButtonLabel: string;
  testIdPrefix: string;
  onSelectPreset: (id: string) => void;
  onOpenCustom: () => void;
  onChangeCustomText: (value: string) => void;
}

function AttributeChipPicker({
  label,
  options,
  selectedId,
  customOpen,
  customText,
  customPlaceholder,
  customButtonLabel,
  testIdPrefix,
  onSelectPreset,
  onOpenCustom,
  onChangeCustomText,
}: AttributeChipPickerProps): React.JSX.Element {
  return (
    <View style={styles.sheetGroup}>
      <Text variant="label" color="textMid">
        {label}
      </Text>
      <View style={styles.wrapChips}>
        {options.map((opt) => (
          <Chip
            key={opt.id}
            label={opt.label}
            selected={!customOpen && selectedId === opt.id}
            small
            onPress={() => onSelectPreset(opt.id)}
            testID={`${testIdPrefix}-${opt.id}`}
          />
        ))}
        <Chip
          label="+"
          selected={customOpen}
          small
          accessibilityLabel={customButtonLabel}
          onPress={onOpenCustom}
          testID={`${testIdPrefix}-custom-btn`}
        />
      </View>
      {customOpen ? (
        <Input
          value={customText}
          onChangeText={onChangeCustomText}
          placeholder={customPlaceholder}
          maxLength={40}
          autoFocus
          testID={`${testIdPrefix}-custom-input`}
        />
      ) : null}
    </View>
  );
}

type ListRowItem =
  | { type: 'section'; key: string; label: string }
  | { type: 'exercise'; key: string; exercise: CatalogExercise };

export function AddExerciseModalV1({
  visible,
  dayName,
  existingExerciseNames,
  customExercises,
  onInspectExercise,
  onAddExercises,
  onCreateExercise,
  onClose,
}: AddExerciseModalV1Props): React.JSX.Element {
  const [query, setQuery] = useState('');
  const [selectedMuscle, setSelectedMuscle] = useState('all');
  const [selectedMap, setSelectedMap] = useState<Record<string, CatalogExercise>>({});

  // Create custom exercise modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newMuscle, setNewMuscle] = useState('chest');
  const [customMuscleOpen, setCustomMuscleOpen] = useState(false);
  const [customMuscleText, setCustomMuscleText] = useState('');
  const [newEquipment, setNewEquipment] = useState('dumbbell');
  const [customEquipOpen, setCustomEquipOpen] = useState(false);
  const [customEquipText, setCustomEquipText] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const filterMuscleChips = useMemo(
    () =>
      mergeCustomOptions(
        MUSCLE_FILTER_CHIPS,
        customExercises.map((ex) => ex.primary_muscle),
      ),
    [customExercises],
  );

  const createMuscleOptions = useMemo(
    () =>
      mergeCustomOptions(
        CREATE_MUSCLES,
        customExercises.map((ex) => ex.primary_muscle),
      ),
    [customExercises],
  );

  const createEquipOptions = useMemo(
    () =>
      mergeCustomOptions(
        CREATE_EQUIPMENT,
        customExercises.map((ex) => ex.equipment),
      ),
    [customExercises],
  );

  const mergedCatalog = useMemo(() => {
    const byKey = new Map<string, CatalogExercise>();
    for (const ex of [...customExercises, ...EXERCISE_CATALOG]) {
      const k = ex.name.toLowerCase().trim();
      if (!byKey.has(k)) byKey.set(k, ex);
    }
    return Array.from(byKey.values());
  }, [customExercises]);

  const suggested = useMemo(
    () => suggestExercisesForFocus(dayName, existingExerciseNames, mergedCatalog, 6),
    [dayName, existingExerciseNames, mergedCatalog],
  );

  const filteredAll = useMemo(() => {
    const q = query.toLowerCase().trim();
    return mergedCatalog.filter((ex) => {
      if (selectedMuscle !== 'all' && ex.primary_muscle.toLowerCase() !== selectedMuscle) {
        return false;
      }
      if (!q) return true;
      return (
        ex.name.toLowerCase().includes(q) ||
        ex.primary_muscle.toLowerCase().includes(q) ||
        ex.equipment.toLowerCase().includes(q)
      );
    });
  }, [mergedCatalog, query, selectedMuscle]);

  const listItems = useMemo<ListRowItem[]>(() => {
    const rows: ListRowItem[] = [];
    const showSuggested = !query.trim() && selectedMuscle === 'all' && suggested.length > 0;
    const suggestedIds = new Set<string>();

    if (showSuggested) {
      const dayLabel = (dayName || 'WORKOUT').toUpperCase();
      rows.push({
        type: 'section',
        key: 'sec-suggested',
        label: t('workoutsV1.suggestedForDay', { day: dayLabel }),
      });
      for (const ex of suggested) {
        suggestedIds.add(ex.id);
        rows.push({ type: 'exercise', key: `sug-${ex.id}`, exercise: ex });
      }
    }

    const rest = showSuggested ? filteredAll.filter((ex) => !suggestedIds.has(ex.id)) : filteredAll;
    if (rest.length > 0) {
      rows.push({
        type: 'section',
        key: 'sec-all',
        label: t('workoutsV1.allExercisesEyebrow'),
      });
      for (const ex of rest) {
        rows.push({ type: 'exercise', key: `all-${ex.id}`, exercise: ex });
      }
    }
    return rows;
  }, [dayName, filteredAll, query, selectedMuscle, suggested]);

  const selectedList = useMemo(() => Object.values(selectedMap), [selectedMap]);

  const toggleSelect = (ex: CatalogExercise) => {
    setSelectedMap((prev) => {
      const next = { ...prev };
      if (next[ex.id]) {
        delete next[ex.id];
      } else {
        next[ex.id] = ex;
      }
      return next;
    });
  };

  const handleConfirmAdd = () => {
    if (selectedList.length === 0) return;
    onAddExercises(selectedList);
    setSelectedMap({});
    setQuery('');
  };

  const handleCreateSubmit = async () => {
    if (creating) return;
    const trimmed = newName.trim();
    if (!trimmed) {
      setCreateError(t('workoutsV1.missingExerciseNameError'));
      return;
    }
    const muscleValue = (customMuscleOpen ? customMuscleText : newMuscle)
      .trim()
      .replace(/\s+/g, ' ');
    if (!muscleValue) {
      setCreateError(t('workoutsV1.missingMuscleGroupError'));
      return;
    }
    const equipValue = (customEquipOpen ? customEquipText : newEquipment)
      .trim()
      .replace(/\s+/g, ' ');
    if (!equipValue) {
      setCreateError(t('workoutsV1.missingEquipmentError'));
      return;
    }
    setCreating(true);
    setCreateError(null);
    try {
      const created = await onCreateExercise({
        name: trimmed,
        muscle_group: muscleValue,
        equipment: equipValue,
      });
      setSelectedMap((prev) => ({ ...prev, [created.id]: created }));
      setCreateOpen(false);
      setNewName('');
      setCustomMuscleOpen(false);
      setCustomMuscleText('');
      setCustomEquipOpen(false);
      setCustomEquipText('');
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Could not save exercise.');
    } finally {
      setCreating(false);
    }
  };

  const handleBack = () => {
    if (creating) return;
    if (createOpen) setCreateOpen(false);
    else onClose();
  };

  useBrowserModalBack(visible, handleBack, {
    depth: createOpen ? 1 : 0,
    onDepthChange: () => {
      if (!creating) setCreateOpen(false);
    },
  });

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={handleBack}>
      <SafeAreaView style={styles.safeArea} testID="modal-add-exercise-v1">
        <View style={styles.headerRow}>
          <Pressable
            onPress={onClose}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={t('common.cancel')}
            style={({ pressed }) => [styles.circleBtn, pressed ? styles.pressedBg : null]}
            testID="add-exercise-close-btn"
          >
            <CloseIcon size={18} color={colors.textHi} />
          </Pressable>

          <Text variant="rowTitle" color="textHi" accessibilityRole="header">
            {t('workoutsV1.addExerciseTitle')}
          </Text>

          <LinkButton
            title={t('workoutsV1.createAction')}
            variant="accent"
            onPress={() => {
              setCreateError(null);
              setCreateOpen(true);
            }}
            testID="add-exercise-create-btn"
          />
        </View>

        <View style={styles.searchWrap}>
          <Input
            value={query}
            onChangeText={setQuery}
            placeholder={t('workoutsV1.search400Exercises')}
            leadingIcon={<SearchIcon size={18} color={colors.textLo} />}
            trailingIcon={
              query ? (
                <Pressable
                  onPress={() => setQuery('')}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={t('workoutsV1.closeAction')}
                  style={styles.clearBtn}
                >
                  <CloseIcon size={14} color={colors.textLo} />
                </Pressable>
              ) : null
            }
            testID="add-exercise-search-input"
          />
        </View>

        <View style={styles.chipsWrap}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chipsRow}
          >
            {filterMuscleChips.map((chip) => (
              <Chip
                key={chip.id}
                label={chip.label}
                selected={selectedMuscle === chip.id}
                small
                onPress={() => setSelectedMuscle(chip.id)}
                testID={`add-exercise-cat-${chip.id}`}
              />
            ))}
          </ScrollView>
        </View>

        <FlatList
          data={listItems}
          keyExtractor={(item) => item.key}
          contentContainerStyle={[
            styles.listContent,
            selectedList.length > 0 ? styles.listWithFooter : null,
          ]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          renderItem={({ item }) => {
            if (item.type === 'section') {
              return (
                <Text variant="eyebrow" color="textLo" style={styles.sectionLabel}>
                  {item.label}
                </Text>
              );
            }
            const ex = item.exercise;
            const isSelected = Boolean(selectedMap[ex.id]);
            return (
              <View style={styles.exerciseRow}>
                <Pressable
                  onPress={() => onInspectExercise(ex)}
                  style={styles.exerciseMainBtn}
                  accessibilityRole="button"
                  accessibilityLabel={ex.name}
                  testID={`add-exercise-row-${ex.id}`}
                >
                  <View style={styles.iconTile}>
                    <DumbbellIcon size={18} color={colors.textMid} />
                  </View>
                  <View style={styles.flexOne}>
                    <Text variant="rowTitle" color="textHi">
                      {ex.name}
                    </Text>
                    <Text variant="meta" color="textLo">
                      {`${capitalizeLabel(ex.primary_muscle)} · ${capitalizeLabel(ex.equipment)}`}
                    </Text>
                  </View>
                </Pressable>

                <Pressable
                  onPress={() => toggleSelect(ex)}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={isSelected ? `Remove ${ex.name}` : `Select ${ex.name}`}
                  accessibilityState={{ selected: isSelected }}
                  style={({ pressed }) => [
                    styles.selectCircle,
                    isSelected ? styles.selectCircleActive : styles.selectCircleIdle,
                    pressed ? styles.pressedOpacity : null,
                  ]}
                  testID={`add-exercise-toggle-${ex.id}`}
                >
                  {isSelected ? (
                    <CheckIcon size={16} color={colors.onBrand} strokeWidth={2.5} />
                  ) : (
                    <PlusIcon size={16} color={colors.textHi} />
                  )}
                </Pressable>
              </View>
            );
          }}
        />

        {selectedList.length > 0 ? (
          <View style={styles.footerDock}>
            <Card style={styles.footerBar}>
              <Text variant="rowTitle" color="textHi" tabular style={styles.flexOne}>
                {t('workoutsV1.selectedCountLabel', { count: selectedList.length })}
              </Text>
              <PrimaryButton
                title={t('workoutsV1.addToWorkoutAction')}
                compact
                fullWidth={false}
                onPress={handleConfirmAdd}
                testID="add-exercise-confirm-btn"
              />
            </Card>
          </View>
        ) : null}

        <Sheet
          visible={createOpen}
          onClose={() => {
            if (!creating) setCreateOpen(false);
          }}
          accessibilityLabel={t('workoutsV1.createExerciseTitle')}
          testID="sheet-create-exercise-v1"
        >
          <ScrollView
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.sheetRoot}
          >
            <View style={styles.sheetHeader}>
              <Text variant="titleS" color="textHi">
                {t('workoutsV1.createExerciseTitle')}
              </Text>
              <Pressable
                onPress={() => {
                  if (!creating) setCreateOpen(false);
                }}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={t('workoutsV1.closeAction')}
                style={styles.circleBtn}
                testID="create-exercise-close-btn"
              >
                <CloseIcon size={18} color={colors.textHi} />
              </Pressable>
            </View>

            <Input
              label={t('workoutsV1.exerciseNamePlaceholder')}
              value={newName}
              onChangeText={setNewName}
              placeholder="Incline cable fly"
              testID="create-exercise-name-input"
            />

            <AttributeChipPicker
              label={t('workoutsV1.muscleGroupLabel')}
              options={createMuscleOptions}
              selectedId={newMuscle}
              customOpen={customMuscleOpen}
              customText={customMuscleText}
              customPlaceholder={t('workoutsV1.customMusclePlaceholder')}
              customButtonLabel={t('workoutsV1.customMuscleAction')}
              testIdPrefix="create-exercise-muscle"
              onSelectPreset={(id) => {
                setCustomMuscleOpen(false);
                setNewMuscle(id);
                setCreateError(null);
              }}
              onOpenCustom={() => {
                setCustomMuscleOpen(true);
                setCreateError(null);
              }}
              onChangeCustomText={setCustomMuscleText}
            />

            <AttributeChipPicker
              label={t('workoutsV1.equipmentLabel')}
              options={createEquipOptions}
              selectedId={newEquipment}
              customOpen={customEquipOpen}
              customText={customEquipText}
              customPlaceholder={t('workoutsV1.customEquipmentPlaceholder')}
              customButtonLabel={t('workoutsV1.customEquipmentAction')}
              testIdPrefix="create-exercise-equip"
              onSelectPreset={(id) => {
                setCustomEquipOpen(false);
                setNewEquipment(id);
                setCreateError(null);
              }}
              onOpenCustom={() => {
                setCustomEquipOpen(true);
                setCreateError(null);
              }}
              onChangeCustomText={setCustomEquipText}
            />

            {createError ? (
              <Text variant="meta" color="danger" accessibilityRole="alert">
                {createError}
              </Text>
            ) : null}

            <PrimaryButton
              title={creating ? '' : t('workoutsV1.saveExercise')}
              loading={creating}
              disabled={creating}
              onPress={() => {
                void handleCreateSubmit();
              }}
              testID="create-exercise-submit-btn"
            />
            {creating ? <ActivityIndicator color={colors.apricot} /> : null}
          </ScrollView>
        </Sheet>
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
    paddingTop: space.xs,
    paddingBottom: space.md,
  },
  circleBtn: {
    width: 44,
    height: 44,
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
  pressedOpacity: {
    opacity: 0.8,
  },
  searchWrap: {
    paddingHorizontal: layout.screenPaddingX,
    marginBottom: space.md,
  },
  clearBtn: {
    minWidth: 32,
    minHeight: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipsWrap: {
    marginBottom: space.md,
  },
  chipsRow: {
    paddingHorizontal: layout.screenPaddingX,
    gap: space.sm,
  },
  listContent: {
    paddingHorizontal: layout.screenPaddingX,
    paddingBottom: space.xxl,
  },
  listWithFooter: {
    paddingBottom: 112,
  },
  sectionLabel: {
    marginTop: space.sm,
    marginBottom: space.sm,
  },
  exerciseRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: space.md,
    borderBottomWidth: borders.width,
    borderBottomColor: colors.hairline,
    gap: space.md,
  },
  exerciseMainBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: 44,
  },
  iconTile: {
    width: 42,
    height: 42,
    borderRadius: radius.iconTile,
    backgroundColor: colors.s1,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  flexOne: {
    flex: 1,
  },
  selectCircle: {
    width: 44,
    height: 44,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectCircleIdle: {
    backgroundColor: colors.s1,
    borderWidth: borders.width,
    borderColor: colors.hairlineLit,
  },
  selectCircleActive: {
    backgroundColor: colors.apricot,
    borderWidth: borders.width,
    borderColor: colors.apricot,
  },
  footerDock: {
    position: 'absolute',
    left: layout.screenPaddingX,
    right: layout.screenPaddingX,
    bottom: space.xl,
  },
  footerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    borderRadius: radius.card,
    borderColor: colors.hairlineLit,
  },
  sheetRoot: {
    paddingHorizontal: layout.sheetPaddingX,
    paddingBottom: space.xl,
    gap: space.lg,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sheetGroup: {
    gap: space.sm,
  },
  wrapChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.sm,
  },
});
