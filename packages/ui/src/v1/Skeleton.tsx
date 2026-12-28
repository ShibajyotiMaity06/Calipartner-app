import React, { useEffect, useRef } from 'react';
import {
  Animated,
  Easing,
  StyleSheet,
  View,
  type DimensionValue,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useTheme } from '../theme';
import { borders, colors, radius } from './theme';

export interface SkeletonProps {
  width?: DimensionValue;
  height: number;
  borderRadius?: number;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * Calm warm-dark skeleton block following Design System v1 tokens.
 * Pulses gently between s2/s3 opacity and becomes static when Reduce Motion is enabled.
 */
export function Skeleton({
  width = '100%',
  height,
  borderRadius = radius.chip,
  style,
  testID,
}: SkeletonProps): React.JSX.Element {
  const { reduceMotion } = useTheme();
  const pulse = useRef(new Animated.Value(reduceMotion ? 0.72 : 0.48)).current;

  useEffect(() => {
    if (reduceMotion) {
      pulse.setValue(0.72);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 900,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0.48,
          duration: 900,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse, reduceMotion]);

  return (
    <Animated.View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      testID={testID}
      style={[
        styles.block,
        {
          width,
          height,
          borderRadius,
          opacity: pulse,
        },
        style,
      ]}
    />
  );
}

export interface SkeletonCircleProps {
  size: number;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export function SkeletonCircle({ size, style, testID }: SkeletonCircleProps): React.JSX.Element {
  return (
    <Skeleton width={size} height={size} borderRadius={size / 2} style={style} testID={testID} />
  );
}

export interface SkeletonRingProps {
  size: number;
  strokeWidth?: number;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/** Concentric ring skeleton matching the calorie Ring hero silhouette. */
export function SkeletonRing({
  size,
  strokeWidth = 12,
  style,
  testID,
}: SkeletonRingProps): React.JSX.Element {
  const { reduceMotion } = useTheme();
  const pulse = useRef(new Animated.Value(reduceMotion ? 0.72 : 0.45)).current;

  useEffect(() => {
    if (reduceMotion) {
      pulse.setValue(0.72);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 0.95,
          duration: 950,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0.45,
          duration: 950,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse, reduceMotion]);

  return (
    <Animated.View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      testID={testID}
      style={[
        styles.ring,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          borderWidth: strokeWidth,
          opacity: pulse,
        },
        style,
      ]}
    >
      <View style={styles.ringCenter}>
        <View style={styles.ringNum} />
        <View style={styles.ringSub} />
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  block: {
    backgroundColor: colors.s3,
  },
  ring: {
    borderColor: colors.s3,
    backgroundColor: colors.s1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringCenter: {
    alignItems: 'center',
    gap: 6,
  },
  ringNum: {
    width: 48,
    height: 18,
    borderRadius: radius.bar,
    backgroundColor: colors.s3,
  },
  ringSub: {
    width: 40,
    height: 8,
    borderRadius: radius.bar,
    backgroundColor: colors.s2,
    borderWidth: borders.width,
    borderColor: colors.hairline,
  },
});
