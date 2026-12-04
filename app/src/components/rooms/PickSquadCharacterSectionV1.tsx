import React from 'react';
import * as RN from 'react-native';
import { StyleSheet, View } from 'react-native';
import { COMPANION_CATALOG, COMPANION_IDS, type CompanionId } from '@calipartner/core';
import { Badge, Card, Text, colors, radius, space } from '@calipartner/ui/v1';
import { COMPANION_MANIFEST, getBundledPoster } from '@/services/companionAssets';
import { t } from '@/i18n';

export interface PickSquadCharacterSectionV1Props {
  value: CompanionId;
  onChange: (next: CompanionId) => void;
}

/**
 * Screen 147: "Pick who grows with you" selector used when creating a squad.
 */
export function PickSquadCharacterSectionV1({
  value,
  onChange,
}: PickSquadCharacterSectionV1Props): React.JSX.Element {
  return (
    <View style={styles.pickBlock} testID="pick-squad-character-section">
      <Text variant="titleS" color="textHi">
        {t('companionsV1.pickSquadCharTitle')}
      </Text>
      <Text variant="meta" color="textLo">
        {t('companionsV1.pickSquadCharSub')}
      </Text>
      <View style={styles.pickList}>
        {COMPANION_IDS.map((id) => {
          const def = COMPANION_CATALOG[id];
          const manifestChar = COMPANION_MANIFEST.characters[id];
          const selected = value === id;
          return (
            <Card
              key={id}
              variant={selected ? 'highlight' : 'default'}
              onPress={() => onChange(id)}
              accessibilityLabel={def.name}
              testID={`pick-squad-char-${id}`}
            >
              <View style={styles.pickRow}>
                <View style={styles.posterTile}>
                  {(() => {
                    const RNImage = (
                      Object.prototype.hasOwnProperty.call(RN, 'Image') ? RN.Image : 'Image'
                    ) as typeof RN.Image;
                    return (
                      <RNImage
                        source={getBundledPoster(id, 'idle')}
                        resizeMode="contain"
                        style={styles.posterImage}
                        accessibilityElementsHidden
                      />
                    );
                  })()}
                </View>
                <View style={styles.flex}>
                  <View style={styles.pickTitleRow}>
                    <Text variant="rowTitle" color="textHi">
                      {def.name}
                    </Text>
                    {selected ? <Badge label={t('companionsV1.ownedBadge')} variant="pro" /> : null}
                  </View>
                  <Text variant="meta" color="textLo" style={styles.mtXs}>
                    {manifestChar.squadDesc}
                  </Text>
                </View>
              </View>
            </Card>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  pickBlock: {
    gap: space.xs,
    marginTop: space.xs,
  },
  pickList: {
    gap: space.xs,
    marginTop: space.xs,
  },
  pickRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  posterTile: {
    width: 52,
    height: 52,
    borderRadius: radius.control,
    backgroundColor: colors.s2,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  posterImage: {
    width: 52,
    height: 52,
  },
  pickTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.xs,
  },
  flex: {
    flex: 1,
  },
  mtXs: {
    marginTop: space.xs,
  },
});
