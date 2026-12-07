import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Text, borders, colors, radius, space } from '@calipartner/ui/v1';
import { t } from '@/i18n';

export interface OfflineRefreshPillProps {
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export function OfflineRefreshPill({
  style,
  testID = 'offline-refresh-pill',
}: OfflineRefreshPillProps): React.JSX.Element {
  return (
    <View
      style={[styles.pill, style]}
      accessibilityRole="text"
      accessibilityLiveRegion="polite"
      testID={testID}
    >
      <View style={styles.dot} />
      <Text variant="micro" color="textMid" numberOfLines={2} style={styles.label}>
        {t('common.connectInternetRefresh')}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    paddingHorizontal: space.md,
    paddingVertical: space.xs,
    borderRadius: radius.chip,
    backgroundColor: colors.s2,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    maxWidth: '100%',
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: radius.full,
    backgroundColor: colors.textLo,
  },
  label: {
    flexShrink: 1,
  },
});
