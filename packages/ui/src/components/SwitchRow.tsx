import { useTheme as useAppearance } from '../theme/useTheme';
import React from 'react';
import { Pressable, View, StyleSheet, type ViewStyle } from 'react-native';

import { SwitchTrack } from '../v1/Selection';
import { space } from '../tokens/space';
import { Text } from './Text';

export interface SwitchRowProps {
  title: string;
  consequence?: string;
  value: boolean;
  onValueChange: (value: boolean) => void;
  disabled?: boolean;
  accessibilityLabel?: string;
  testID?: string;
  style?: ViewStyle;
}

export function SwitchRow({
  title,
  consequence,
  value,
  onValueChange,
  disabled = false,
  accessibilityLabel,
  testID,
  style,
}: SwitchRowProps): React.JSX.Element {
  const { colors: dark } = useAppearance();

  return (
    <Pressable
      onPress={disabled ? undefined : () => onValueChange(!value)}
      disabled={disabled}
      accessibilityRole="switch"
      aria-checked={value}
      aria-disabled={disabled}
      accessibilityState={{ checked: value, disabled }}
      accessibilityLabel={accessibilityLabel ?? title}
      testID={testID}
      style={({ pressed }) => [
        styles.row,
        pressed && !disabled && { backgroundColor: dark.s2 },
        disabled && styles.disabled,
        style,
      ]}
    >
      <View style={styles.textWrap}>
        <Text variant="heading" color={dark.textHi}>
          {title}
        </Text>
        {consequence ? (
          <Text variant="bodyS" color={dark.textMid} style={styles.consequence}>
            {consequence}
          </Text>
        ) : null}
      </View>

      <SwitchTrack value={value} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: 56, // Rule U9: >= 44
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: space[3], // 12
    paddingHorizontal: space[4], // 16
    gap: space[3], // 12
  },
  textWrap: {
    flex: 1,
  },
  consequence: {
    marginTop: 2,
  },
  disabled: {
    opacity: 0.5,
  },
});
