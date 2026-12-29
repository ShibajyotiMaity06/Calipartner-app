import { visualPrimitives } from '@calipartner/ui/tokens';
import { Button } from '@calipartner/ui';
import { useTheme as useAppearance } from '@calipartner/ui/theme';
import { type as inputTypography } from '@calipartner/ui';
import { type as typography } from '@calipartner/ui';
import React, { useState, useMemo } from 'react';
import { Modal, ScrollView, StyleSheet, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Text, space, radius } from '@calipartner/ui';
import exercisesSeedData from '@/data/exercises_seed.json';
import { playClickSound, playSuccessSound } from '@/lib/sound';
import { deduplicateExercises } from '@/services/workoutService';
import type { Exercise } from '@calipartner/core';

export interface AddExercisePickerModalProps {
  visible: boolean;
  onClose: () => void;
  onSelectExercise: (exercise: { name: string; muscleGroup: string; plannedSets: number }) => void;
  initialMuscle?: string;
}

interface MuscleOption {
  key: string;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  filterValue: string;
}

const MUSCLE_OPTIONS: MuscleOption[] = [
  { key: 'all', label: 'All Body Parts', icon: 'grid-outline', filterValue: 'All' },
  { key: 'chest', label: 'Chest', icon: 'barbell-outline', filterValue: 'chest' },
  { key: 'back', label: 'Back & Traps', icon: 'body-outline', filterValue: 'back' },
  { key: 'shoulders', label: 'Shoulders', icon: 'shield-outline', filterValue: 'shoulders' },
  {
    key: 'arms',
    label: 'Arms (Biceps, Triceps, Forearms)',
    icon: 'fitness-outline',
    filterValue: 'arms',
  },
  {
    key: 'legs',
    label: 'Legs (Quads, Hamstrings, Glutes, Calves)',
    icon: 'walk-outline',
    filterValue: 'legs',
  },
  { key: 'core', label: 'Abs & Core', icon: 'contract-outline', filterValue: 'core' },
  {
    key: 'full_body',
    label: 'Full Body & Explosive',
    icon: 'fitness-outline',
    filterValue: 'full_body',
  },
  { key: 'cardio', label: 'Cardio & Conditioning', icon: 'heart-outline', filterValue: 'cardio' },
  { key: 'other', label: 'Mobility & Flexibility', icon: 'leaf-outline', filterValue: 'other' },
];

export function AddExercisePickerModal({
  visible,
  onClose,
  onSelectExercise,
  initialMuscle = 'All',
}: AddExercisePickerModalProps) {
  const { colors: dark } = useAppearance();
  const styles = createStyles(dark);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedMuscle, setSelectedMuscle] = useState(initialMuscle);
  const [showDropdownModal, setShowDropdownModal] = useState(false);
  const [selectedExerciseName, setSelectedExerciseName] = useState('Barbell Bench Press');
  const [customExerciseName, setCustomExerciseName] = useState('');
  const [plannedSets, setPlannedSets] = useState(3);

  React.useEffect(() => {
    if (initialMuscle) {
      setSelectedMuscle(initialMuscle);
    }
  }, [initialMuscle, visible]);

  const currentOption =
    MUSCLE_OPTIONS.find((opt) => opt.filterValue === selectedMuscle) ?? MUSCLE_OPTIONS[0]!;

  const filteredExercises = useMemo(() => {
    const rawList = (
      exercisesSeedData as Array<{
        id: string;
        name: string;
        muscle_group: string;
        equipment: string;
      }>
    ).map((ex) => ({
      ...ex,
      type: 'strength' as const,
      owner_id: null,
    }));
    const deduped = deduplicateExercises(rawList as Exercise[]);
    return deduped.filter((ex) => {
      const matchesSearch =
        !searchQuery.trim() || ex.name.toLowerCase().includes(searchQuery.toLowerCase().trim());
      const matchesMuscle =
        selectedMuscle === 'All' || ex.muscle_group.toLowerCase() === selectedMuscle.toLowerCase();
      return matchesSearch && matchesMuscle;
    });
  }, [searchQuery, selectedMuscle]);

  const handleAdd = () => {
    playSuccessSound();
    const finalName = customExerciseName.trim() || selectedExerciseName || 'Custom Exercise';
    const found = exercisesSeedData.find((e) => e.name.toLowerCase() === finalName.toLowerCase());
    const muscleGroup = found
      ? found.muscle_group.charAt(0).toUpperCase() + found.muscle_group.slice(1)
      : selectedMuscle !== 'All'
        ? selectedMuscle
        : 'Full Body';

    onSelectExercise({
      name: finalName,
      muscleGroup,
      plannedSets,
    });
    onClose();
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent={false}
      onRequestClose={onClose}
      testID="modal-add-exercise-picker"
    >
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <View style={styles.container}>
          {/* Header */}
          <View style={styles.header}>
            <Text variant="title2" color={dark.textHi} style={styles.title}>
              Choose Exercise
            </Text>

            <Button
              variant="tertiary"
              fullWidth={false}
              label="Cancel"
              iconOnly
              icon={<Ionicons name="close" size={24} color={dark.textHi} />}
              onPress={onClose}
              style={styles.closeBtn}
              accessibilityRole="button"
              accessibilityLabel="Cancel"
              testID="btn-close-exercise-picker"
            />
          </View>

          {/* Search Box */}
          <View style={styles.searchRow}>
            <Ionicons
              name="search"
              size={18}
              color={dark.textLo}
              style={{ marginRight: space[2] }}
            />
            <TextInput
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="Search 400+ exercises..."
              placeholderTextColor={dark.textLo}
              style={[styles.searchInput, { fontFamily: inputTypography.body.fontFamily }]}
              testID="input-search-exercise"
            />
            {searchQuery.length > 0 && (
              <TouchableOpacity onPress={() => setSearchQuery('')}>
                <Ionicons name="close-circle" size={18} color={dark.textLo} />
              </TouchableOpacity>
            )}
          </View>

          {/* Dropdown Trigger for Body Parts / Muscle Group */}
          <View style={styles.dropdownContainer}>
            <TouchableOpacity
              style={styles.dropdownTrigger}
              onPress={() => {
                playClickSound();
                setShowDropdownModal(true);
              }}
              accessibilityRole="button"
              accessibilityLabel={`Target muscle group: ${currentOption.label}`}
              testID="btn-bodypart-dropdown"
            >
              <View style={styles.dropdownTriggerLeft}>
                <Ionicons name={currentOption.icon} size={18} color={dark.apricot} />
                <View style={{ marginLeft: space[2] }}>
                  <Text variant="micro" color={dark.textLo} style={{ letterSpacing: 0.5 }}>
                    BODY PART FILTER
                  </Text>
                  <Text variant="bodyS" color={dark.textHi} style={{ fontWeight: '700' }}>
                    {currentOption.label}
                  </Text>
                </View>
              </View>

              <View style={styles.dropdownTriggerRight}>
                <View style={styles.countBadge}>
                  <Text variant="micro" color={dark.textHi} style={{ fontWeight: '700' }}>
                    {filteredExercises.length}
                  </Text>
                </View>
                <Ionicons
                  name="chevron-down"
                  size={18}
                  color={dark.textMid}
                  style={{ marginLeft: 6 }}
                />
              </View>
            </TouchableOpacity>
          </View>

          {/* Custom Exercise Write-in */}
          <View style={styles.customRow}>
            <Text variant="micro" color={dark.textLo} style={{ marginBottom: 4 }}>
              CAN&apos;T FIND IT? ADD CUSTOM EXERCISE:
            </Text>
            <TextInput
              value={customExerciseName}
              onChangeText={(text) => {
                setCustomExerciseName(text);
                if (text.trim()) setSelectedExerciseName('');
              }}
              placeholder="e.g. Bulgarian Split Squat, Dragon Flags..."
              placeholderTextColor={dark.textLo}
              style={[styles.customInput, { fontFamily: inputTypography.body.fontFamily }]}
              testID="input-custom-exercise-name"
            />
          </View>

          {/* Sets Config Stepper */}
          <View style={styles.setsPickerRow}>
            <Text variant="body" color={dark.textHi} style={{ fontWeight: '600' }}>
              Planned Sets:
            </Text>
            <View style={styles.stepperContainer}>
              <Button
                variant="tertiary"
                fullWidth={false}
                label="Decrease sets"
                iconOnly
                icon={<Ionicons name="remove" size={18} color={dark.textHi} />}
                onPress={() => {
                  playClickSound();
                  setPlannedSets((prev) => Math.max(1, prev - 1));
                }}
                style={styles.stepBtn}
                accessibilityRole="button"
                accessibilityLabel="Decrease sets"
              />
              <Text variant="title2" color={dark.apricot} style={styles.setsNumberText}>
                {plannedSets}
              </Text>
              <Button
                variant="tertiary"
                fullWidth={false}
                label="Increase sets"
                iconOnly
                icon={<Ionicons name="add" size={18} color={dark.textHi} />}
                onPress={() => {
                  playClickSound();
                  setPlannedSets((prev) => Math.min(10, prev + 1));
                }}
                style={styles.stepBtn}
                accessibilityRole="button"
                accessibilityLabel="Increase sets"
              />
            </View>
          </View>

          {/* Exercise List */}
          <ScrollView style={styles.exerciseScroll} showsVerticalScrollIndicator={false}>
            {filteredExercises.map((ex) => {
              const isSelected = !customExerciseName.trim() && selectedExerciseName === ex.name;
              return (
                <TouchableOpacity
                  key={ex.id}
                  onPress={() => {
                    playClickSound();
                    setSelectedExerciseName(ex.name);
                    setCustomExerciseName('');
                  }}
                  style={[styles.exerciseCard, isSelected && styles.exerciseCardActive]}
                  accessibilityRole="button"
                  accessibilityLabel={`${ex.name}, ${ex.muscle_group}`}
                  testID={`picker-item-${ex.id}`}
                >
                  <View style={styles.exerciseIconCircle}>
                    <Ionicons
                      name="barbell-outline"
                      size={20}
                      color={isSelected ? dark.apricot : dark.textMid}
                    />
                  </View>

                  <View style={{ flex: 1 }}>
                    <Text
                      variant="body"
                      color={dark.textHi}
                      style={{ fontWeight: isSelected ? '700' : '500' }}
                    >
                      {ex.name}
                    </Text>
                    <View style={styles.tagsRow}>
                      <Text variant="micro" color={dark.textLo} style={styles.tagText}>
                        {ex.muscle_group.toUpperCase()}
                      </Text>
                      <Text variant="micro" color={dark.textLo} style={styles.tagText}>
                        • {ex.equipment}
                      </Text>
                    </View>
                  </View>

                  {isSelected && (
                    <Ionicons name="checkmark-circle" size={24} color={dark.apricot} />
                  )}
                </TouchableOpacity>
              );
            })}
            <View style={{ height: space[8] }} />
          </ScrollView>

          {/* Bottom Confirm Button */}
          <View style={styles.bottomBar}>
            <TouchableOpacity
              onPress={handleAdd}
              style={styles.addConfirmBtn}
              accessibilityRole="button"
              accessibilityLabel="Add to workout"
              testID="btn-confirm-add-exercise"
            >
              <Ionicons name="checkmark" size={20} color={dark.onBrand} />
              <Text variant="heading" color={dark.onBrand} style={styles.addConfirmBtnText}>
                Add {customExerciseName.trim() || selectedExerciseName || 'Exercise'} ({plannedSets}{' '}
                sets)
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Dropdown Modal Sheet */}
        <Modal
          visible={showDropdownModal}
          transparent
          animationType="fade"
          onRequestClose={() => setShowDropdownModal(false)}
        >
          <TouchableOpacity
            style={styles.modalOverlay}
            activeOpacity={1}
            onPress={() => setShowDropdownModal(false)}
          >
            <View style={styles.dropdownModalCard}>
              <View style={styles.dropdownModalHeader}>
                <Text variant="heading" color={dark.textHi}>
                  Select Body Part
                </Text>
                <TouchableOpacity
                  onPress={() => setShowDropdownModal(false)}
                  style={styles.dropdownModalClose}
                >
                  <Ionicons name="close" size={20} color={dark.textMid} />
                </TouchableOpacity>
              </View>

              <ScrollView style={{ maxHeight: 380 }}>
                {MUSCLE_OPTIONS.map((opt) => {
                  const isOptSelected = selectedMuscle === opt.filterValue;
                  const count = (exercisesSeedData as Array<{ muscle_group: string }>).filter(
                    (e) =>
                      opt.filterValue === 'All' ||
                      e.muscle_group.toLowerCase() === opt.filterValue.toLowerCase(),
                  ).length;

                  return (
                    <TouchableOpacity
                      key={opt.key}
                      style={[
                        styles.dropdownItemRow,
                        isOptSelected && styles.dropdownItemRowSelected,
                      ]}
                      onPress={() => {
                        playClickSound();
                        setSelectedMuscle(opt.filterValue);
                        setShowDropdownModal(false);
                      }}
                    >
                      <View style={styles.dropdownItemLeft}>
                        <Ionicons
                          name={opt.icon}
                          size={20}
                          color={isOptSelected ? dark.apricot : dark.textMid}
                        />
                        <Text
                          variant="body"
                          color={isOptSelected ? dark.apricot : dark.textHi}
                          style={{
                            marginLeft: space[3],
                            fontWeight: isOptSelected ? '700' : '400',
                          }}
                        >
                          {opt.label}
                        </Text>
                      </View>

                      <View style={styles.dropdownItemRight}>
                        <Text variant="micro" color={dark.textLo} style={{ marginRight: 6 }}>
                          {count}
                        </Text>
                        {isOptSelected && (
                          <Ionicons name="checkmark" size={18} color={dark.apricot} />
                        )}
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>
          </TouchableOpacity>
        </Modal>
      </SafeAreaView>
    </Modal>
  );
}

const createStyles = (dark: ReturnType<typeof useAppearance>['colors']) =>
  StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: visualPrimitives.colors.deepBrown,
    },
    container: {
      flex: 1,
      backgroundColor: visualPrimitives.colors.deepBrown,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: space[4],
      paddingVertical: space[3],
      borderBottomWidth: 1,
      borderBottomColor: visualPrimitives.colors.brownBorder,
    },
    closeBtn: {
      width: 44,
      height: 44,
      justifyContent: 'center',
      alignItems: 'center',
    },
    title: {
      textAlign: 'center',
    },
    searchRow: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: dark.s1,
      borderRadius: radius.control,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: dark.hairline,
      marginHorizontal: space[4],
      marginTop: space[3],
      paddingHorizontal: space[3],
      height: 44,
    },
    searchInput: {
      flex: 1,
      color: dark.textHi,
      fontFamily: typography.body.fontFamily,
      fontSize: 15,
    },
    dropdownContainer: {
      marginHorizontal: space[4],
      marginTop: space[2],
      marginBottom: space[2],
    },
    dropdownTrigger: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: dark.s1,
      borderRadius: radius.control,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: dark.hairline,
      paddingHorizontal: space[3],
      paddingVertical: space[2],
      minHeight: 44,
    },
    dropdownTriggerLeft: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    dropdownTriggerRight: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    countBadge: {
      backgroundColor: visualPrimitives.colors.brownRaised,
      borderRadius: radius.full,
      paddingHorizontal: 8,
      paddingVertical: 2,
      borderWidth: 1,
      borderColor: visualPrimitives.colors.brownBorderLit,
    },
    modalOverlay: {
      flex: 1,
      backgroundColor: 'rgba(0, 0, 0, 0.75)',
      justifyContent: 'center',
      paddingHorizontal: space[4],
    },
    dropdownModalCard: {
      backgroundColor: visualPrimitives.colors.ink,
      borderRadius: radius.card,
      borderWidth: 1,
      borderColor: visualPrimitives.colors.brownBorderLit,
      paddingVertical: space[3],
      overflow: 'hidden',
    },
    dropdownModalHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingHorizontal: space[4],
      paddingBottom: space[3],
      borderBottomWidth: 1,
      borderBottomColor: visualPrimitives.colors.brownBorder,
    },
    dropdownModalClose: {
      width: 32,
      height: 32,
      borderRadius: radius.full,
      backgroundColor: visualPrimitives.colors.brownRaised,
      justifyContent: 'center',
      alignItems: 'center',
    },
    dropdownItemRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: space[4],
      paddingVertical: 12,
      borderBottomWidth: 1,
      borderBottomColor: visualPrimitives.colors.brownHairline,
    },
    dropdownItemRowSelected: {
      backgroundColor: visualPrimitives.colors.brownInset,
    },
    dropdownItemLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      flex: 1,
    },
    dropdownItemRight: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    customRow: {
      marginHorizontal: space[4],
      marginBottom: space[2],
    },
    customInput: {
      backgroundColor: dark.s1,
      borderRadius: radius.control,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: dark.hairline,
      paddingHorizontal: space[3],
      height: 44,
      color: dark.textHi,
      fontFamily: typography.body.fontFamily,
      fontSize: 14,
    },
    setsPickerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginHorizontal: space[4],
      marginVertical: space[2],
      paddingHorizontal: space[3],
      paddingVertical: space[2],
      backgroundColor: dark.s1,
      borderRadius: radius.control,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: dark.hairline,
    },
    stepperContainer: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space[3],
    },
    stepBtn: {
      width: 36,
      height: 36,
      borderRadius: radius.full,
      backgroundColor: dark.s2,
      justifyContent: 'center',
      alignItems: 'center',
    },
    setsNumberText: {
      minWidth: 28,
      textAlign: 'center',
      fontWeight: '700',
    },
    exerciseScroll: {
      flex: 1,
      paddingHorizontal: space[4],
    },
    exerciseCard: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: 'transparent',
      borderRadius: radius.control,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: dark.hairline,
      paddingVertical: space[2],
      paddingHorizontal: space[2],
      marginBottom: 2,
      gap: space[3],
    },
    exerciseCardActive: {
      backgroundColor: dark.s2,
      borderBottomColor: 'transparent',
    },
    exerciseIconCircle: {
      width: 36,
      height: 36,
      borderRadius: radius.full,
      backgroundColor: dark.s2,
      justifyContent: 'center',
      alignItems: 'center',
    },
    tagsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      marginTop: 2,
      gap: 4,
    },
    tagText: {
      letterSpacing: 0.5,
    },
    bottomBar: {
      paddingHorizontal: space[4],
      paddingVertical: space[3],
      backgroundColor: visualPrimitives.colors.deepUmber,
      borderTopWidth: 1,
      borderTopColor: visualPrimitives.colors.brownBorder,
    },
    addConfirmBtn: {
      height: 52,
      backgroundColor: dark.apricot,
      borderRadius: radius.control,
      flexDirection: 'row',
      justifyContent: 'center',
      alignItems: 'center',
      gap: space[2],
    },
    addConfirmBtnText: {
      fontWeight: '700',
      fontFamily: typography.body.fontFamily,
      fontSize: 16,
    },
  });
