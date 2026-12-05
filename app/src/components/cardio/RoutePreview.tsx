import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Polyline } from 'react-native-svg';
import { Text } from '@calipartner/ui';
import { useTheme } from '@calipartner/ui/theme';
import { routeGeometry, type RoutePoint } from '@calipartner/core';
import { Companion } from '@/components/companions/Companion';
import { useCompanion } from '@/hooks/useCompanion';
import { t } from '@/i18n';

export function RoutePreview({
  points,
  segments = [points],
  liveRunning = false,
}: {
  points: RoutePoint[];
  segments?: RoutePoint[][];
  liveRunning?: boolean;
}) {
  const { colors } = useTheme();
  const { showCompanion } = useCompanion();
  const route = routeGeometry(points),
    start = route[0],
    end = route.at(-1);
  let offset = 0;
  return (
    <View testID="gps-route">
      <Text>{t('launch.route')}</Text>
      <View style={styles.mapFrame}>
        <Svg
          viewBox="0 0 100 100"
          width="100%"
          style={{ aspectRatio: 1 }}
          accessibilityLabel={t('launch.routeSummary', { count: points.length })}
        >
          {segments.map((segment, index) => {
            const line = route.slice(offset, offset + segment.length);
            offset += segment.length;
            return (
              <Polyline
                key={index}
                points={line.map((p) => `${p.x},${p.y}`).join(' ')}
                stroke={colors.teal}
                strokeWidth={1}
                fill="none"
              />
            );
          })}
          {start && (
            <Circle cx={start.x} cy={start.y} r={3} fill={colors.bg0} stroke={colors.textHi} />
          )}
          {end && <Circle cx={end.x} cy={end.y} r={2} fill={colors.teal} />}
        </Svg>
        {liveRunning && showCompanion && end ? (
          <View
            pointerEvents="none"
            style={[
              styles.companionMarker,
              {
                left: `${Math.max(8, Math.min(82, end.x - 10))}%`,
                top: `${Math.max(8, Math.min(82, end.y - 10))}%`,
              },
            ]}
            testID="cardio-map-companion-marker"
          >
            <Companion state="run" size={40} priority={5} />
          </View>
        ) : null}
      </View>
      <Text>
        {t(points.length ? 'launch.routeSummary' : 'launch.routeEmpty', { count: points.length })}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  mapFrame: {
    position: 'relative',
    width: '100%',
  },
  companionMarker: {
    position: 'absolute',
  },
});
