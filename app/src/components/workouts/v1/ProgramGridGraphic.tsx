import React from 'react';
import { StyleSheet, View } from 'react-native';
import { colors, radius, space } from '@calipartner/ui/v1';

export interface ProgramGridGraphicProps {
  cells?: number[];
  size?: 'sm' | 'md';
}

export function ProgramGridGraphic({
  cells = [1, 1, 0, 1, 0, 0],
  size = 'sm',
}: ProgramGridGraphicProps): React.JSX.Element {
  const normalized = [0, 1, 2, 3, 4, 5].map((i) => Number(cells[i] ?? (i % 2 === 0 ? 1 : 0)));
  const cellStyle = size === 'md' ? styles.cellMd : styles.cellSm;

  return (
    <View style={styles.grid} accessible={false}>
      <View style={styles.row}>
        {normalized.slice(0, 3).map((active, idx) => (
          <View key={`r1-${idx}`} style={[cellStyle, active ? styles.cellLit : styles.cellMuted]} />
        ))}
      </View>
      <View style={styles.row}>
        {normalized.slice(3, 6).map((active, idx) => (
          <View
            key={`r2-${idx}`}
            style={[
              cellStyle,
              active ? (idx === 0 ? styles.cellMedium : styles.cellLit) : styles.cellDim,
            ]}
          />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  grid: {
    gap: space.xs,
    justifyContent: 'center',
  },
  row: {
    flexDirection: 'row',
    gap: space.xs,
  },
  cellSm: {
    width: 11,
    height: 11,
    borderRadius: radius.tick,
  },
  cellMd: {
    width: 13,
    height: 13,
    borderRadius: radius.tick,
  },
  cellLit: {
    backgroundColor: colors.apricot,
  },
  cellMedium: {
    backgroundColor: colors.apricotPressed,
  },
  cellMuted: {
    backgroundColor: colors.hairlineLit,
  },
  cellDim: {
    backgroundColor: colors.s3,
  },
});
