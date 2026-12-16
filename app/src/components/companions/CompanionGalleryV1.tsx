import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import {
  COMPANION_CATALOG,
  COMPANION_IDS,
  formatCompanionPrice,
  isCompanionUnlocked,
  type CompanionId,
  type CompanionState,
} from '@calipartner/core';
import {
  Badge,
  Card,
  ChevronLeftIcon,
  CloseIcon,
  IconButton,
  PrimaryButton,
  ScreenWrapper,
  Segmented,
  SecondaryButton,
  Sheet,
  Switch,
  Text,
  borders,
  colors,
  layout,
  radius,
  space,
} from '@calipartner/ui/v1';
import { useSubscription } from '@/hooks/useSubscription';
import { useCompanion } from '@/hooks/useCompanion';
import { getLocale, t } from '@/i18n';
import { COMPANION_MANIFEST } from '@/services/companionAssets';
import { prefetchCompanionAssets } from '@/services/companionService';
import { Companion } from './Companion';

function getDisplayCurrency(): 'INR' | 'USD' {
  const loc = getLocale().toLowerCase();
  if (loc === 'hi' || loc.includes('in')) return 'INR';
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone ?? '';
    if (tz.includes('Kolkata') || tz.includes('Calcutta')) return 'INR';
  } catch {
    // non-fatal
  }
  return 'USD';
}

export interface CompanionGalleryV1Props {
  onBack?: () => void;
}

/**
 * Screens 152 & 153: Personal animated companion picker, show toggle,
 * preview sheet (Water / Steps / Run), INR 199 / USD 4 unlock, and restore purchases.
 */
export function CompanionGalleryV1({ onBack }: CompanionGalleryV1Props): React.JSX.Element {
  const router = useRouter();
  const { hasActiveAccess } = useSubscription();
  const {
    selectedCompanion,
    showCompanion,
    unlockedCompanions,
    loading,
    error,
    selectCompanion,
    setShowCompanion,
    purchaseCompanion,
    restoreCompanions,
    refreshCompanions,
  } = useCompanion();

  const [previewChar, setPreviewChar] = useState<CompanionId | null>(null);
  const [previewState, setPreviewState] = useState<CompanionState>('water');
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);

  const currency = useMemo(() => getDisplayCurrency(), []);

  const handleBack = () => {
    if (onBack) {
      onBack();
    } else if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)/me');
    }
  };

  const openPreview = (id: CompanionId) => {
    setBanner(null);
    setPreviewState('water');
    setPreviewChar(id);
    if (id !== 'ember') {
      void prefetchCompanionAssets(id, { preview: true }).catch(() => {});
    }
  };

  const handleToggleShow = async (val: boolean) => {
    setBanner(null);
    try {
      await setShowCompanion(val);
    } catch (err) {
      setBanner(err instanceof Error ? err.message : t('companionsV1.saveError'));
    }
  };

  const handleUse = async (id: CompanionId) => {
    setBusy(true);
    setBanner(null);
    try {
      await selectCompanion(id);
      setPreviewChar(null);
    } catch (err) {
      setBanner(err instanceof Error ? err.message : t('companionsV1.saveError'));
    } finally {
      setBusy(false);
    }
  };

  const handleUnlock = async (id: 'marlo' | 'bean') => {
    setBusy(true);
    setBanner(null);
    try {
      const status = await purchaseCompanion(id, hasActiveAccess);
      if (status === 'paid') {
        await selectCompanion(id);
        setPreviewChar(null);
      } else if (status === 'redirected') {
        setBanner(t('companionsV1.purchaseRedirected'));
      } else if (status === 'cancelled') {
        setBanner(t('companionsV1.purchaseCancelled'));
      }
    } catch (err) {
      setBanner(err instanceof Error ? err.message : t('common.errorBody'));
    } finally {
      setBusy(false);
    }
  };

  const handleRestore = async () => {
    setBusy(true);
    setBanner(null);
    try {
      const restored = await restoreCompanions();
      if (restored.unlockedCompanions.length > 1) {
        setBanner(t('companionsV1.restoredMessage'));
      } else {
        setBanner(t('companionsV1.nothingToRestore'));
      }
    } catch (err) {
      setBanner(err instanceof Error ? err.message : t('common.errorBody'));
    } finally {
      setBusy(false);
    }
  };

  const previewDef = previewChar ? COMPANION_CATALOG[previewChar] : null;
  const previewUnlocked = previewChar
    ? isCompanionUnlocked(previewChar, unlockedCompanions)
    : false;
  const previewManifest = previewChar ? COMPANION_MANIFEST.characters[previewChar] : null;

  return (
    <ScreenWrapper padded={false} testID="screen-companions">
      <View style={styles.header}>
        <Pressable
          onPress={handleBack}
          accessibilityRole="button"
          accessibilityLabel={t('squadDesign.back')}
          style={styles.backBtn}
          testID="companions-back"
        >
          <ChevronLeftIcon size={20} color={colors.textHi} />
        </Pressable>
        <View style={styles.headerTextCol}>
          <Text variant="titleM" color="textHi">
            {t('companionsV1.title')}
          </Text>
          <Text variant="meta" color="textLo">
            {t('companionsV1.subtitle')}
          </Text>
        </View>
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
        <Card variant="default" style={styles.toggleCard} testID="companion-show-toggle-card">
          <View style={styles.toggleRow}>
            <View style={styles.flex}>
              <Text variant="rowTitle" color="textHi">
                {t('companionsV1.showCompanionLabel')}
              </Text>
              <Text variant="meta" color="textLo" style={styles.mtXs}>
                {t('companionsV1.showCompanionDesc')}
              </Text>
            </View>
            <Switch
              value={showCompanion}
              onValueChange={(next) => void handleToggleShow(next)}
              accessibilityLabel={t('companionsV1.showCompanionLabel')}
              testID="switch-show-companion"
            />
          </View>
        </Card>

        {banner ? (
          <Card variant="inner" testID="companions-banner">
            <Text variant="meta" color="apricot">
              {banner}
            </Text>
          </Card>
        ) : null}

        {loading && unlockedCompanions.length <= 1 ? (
          <View style={styles.centerRow}>
            <ActivityIndicator color={colors.apricot} />
          </View>
        ) : error ? (
          <Card variant="default" testID="companions-error-card">
            <Text variant="body" color="textMid">
              {error}
            </Text>
            <SecondaryButton
              title={t('common.retry')}
              onPress={() => void refreshCompanions()}
              style={styles.mtSm}
            />
          </Card>
        ) : (
          <View style={styles.cardsStack}>
            {COMPANION_IDS.map((id) => {
              const def = COMPANION_CATALOG[id];
              const manifestChar = COMPANION_MANIFEST.characters[id];
              const unlocked = isCompanionUnlocked(id, unlockedCompanions);
              const isSelected = selectedCompanion === id;
              const priceLabel = formatCompanionPrice(id, currency);

              return (
                <Card
                  key={id}
                  variant={isSelected ? 'highlight' : 'default'}
                  onPress={() => openPreview(id)}
                  accessibilityLabel={def.name}
                  testID={`companion-card-${id}`}
                >
                  <View style={styles.charRow}>
                    <Companion
                      character={id}
                      state="idle"
                      size={72}
                      showPosterOnly={!isSelected}
                      testID={`companion-gallery-thumb-${id}`}
                    />
                    <View style={styles.charBody}>
                      <View style={styles.charTopLine}>
                        <Text variant="titleS" color="textHi">
                          {def.name}
                        </Text>
                        <Badge
                          label={unlocked ? t('companionsV1.ownedBadge') : priceLabel}
                          variant={isSelected ? 'pro' : 'outlinePro'}
                        />
                      </View>
                      <Text variant="meta" color="textLo">
                        {`${def.species} · ${def.trait}`}
                      </Text>
                      <Text variant="body" color="textMid" style={styles.mtXs}>
                        {manifestChar.shortDesc}
                      </Text>
                      <View style={styles.mtSm}>
                        <Text variant="label" color="apricot">
                          {isSelected
                            ? t('companionsV1.usingNow')
                            : t('companionsV1.previewCharacter')}
                        </Text>
                      </View>
                    </View>
                  </View>
                </Card>
              );
            })}
          </View>
        )}

        <Pressable
          onPress={() => void handleRestore()}
          disabled={busy}
          accessibilityRole="button"
          accessibilityLabel={t('companionsV1.restorePurchases')}
          style={styles.restoreLink}
          testID="companions-restore-purchases"
        >
          <Text variant="label" color="textLo">
            {t('companionsV1.restorePurchases')}
          </Text>
        </Pressable>
      </ScrollView>

      {/* Screen 153: Character preview & unlock sheet */}
      <Sheet
        visible={Boolean(previewChar)}
        onClose={() => setPreviewChar(null)}
        accessibilityLabel={
          previewDef
            ? t('companionsV1.previewTitle', { name: previewDef.name })
            : t('companionsV1.title')
        }
        testID="companion-preview-sheet"
      >
        {previewChar && previewDef && previewManifest ? (
          <View style={styles.sheetStack}>
            <View style={styles.sheetHeader}>
              <View style={styles.flex}>
                <Text variant="eyebrow" color="textLo">
                  {previewUnlocked ? t('companionsV1.ownedBadge') : t('companionsV1.oneTimeLabel')}
                </Text>
                <Text variant="titleM" color="textHi">
                  {t('companionsV1.previewTitle', { name: previewDef.name })}
                </Text>
              </View>
              <IconButton
                icon={<CloseIcon size={18} color={colors.textHi} />}
                inSheet
                accessibilityLabel={t('common.cancel')}
                onPress={() => setPreviewChar(null)}
                testID="close-companion-preview"
              />
            </View>

            <View style={styles.stageBox} testID="companion-preview-stage">
              <Companion
                character={previewChar}
                state={previewState}
                size={140}
                preview
                priority={10}
                onStateComplete={() => setPreviewState('idle')}
                testID="companion-preview-player"
              />
              <Text variant="meta" color="textLo" style={styles.mtSm}>
                {previewManifest.shortDesc}
              </Text>
            </View>

            <Segmented
              options={[
                { value: 'water', label: t('companionsV1.stateWater') },
                { value: 'steps', label: t('companionsV1.stateSteps') },
                { value: 'run', label: t('companionsV1.stateRun') },
              ]}
              value={previewState === 'idle' ? 'water' : previewState}
              onChange={(next) => setPreviewState(next as CompanionState)}
              testID="companion-preview-state-tabs"
            />

            {previewUnlocked ? (
              <PrimaryButton
                title={
                  selectedCompanion === previewChar
                    ? t('companionsV1.usingNow')
                    : t('companionsV1.useCharacter', { name: previewDef.name })
                }
                disabled={busy || selectedCompanion === previewChar}
                onPress={() => void handleUse(previewChar)}
                testID="btn-use-companion"
              />
            ) : (
              <PrimaryButton
                title={t('companionsV1.unlockCta', {
                  name: previewDef.name,
                  price: formatCompanionPrice(previewChar, currency),
                })}
                loading={busy}
                disabled={busy}
                onPress={() => void handleUnlock(previewChar as 'marlo' | 'bean')}
                testID="btn-unlock-companion"
              />
            )}
          </View>
        ) : null}
      </Sheet>
    </ScreenWrapper>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: layout.screenPaddingX,
    paddingTop: space.sm,
    paddingBottom: space.md,
  },
  backBtn: {
    width: 44,
    height: 44,
    borderRadius: radius.full,
    backgroundColor: colors.s2,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTextCol: {
    flex: 1,
    gap: 2,
  },
  scrollContent: {
    paddingHorizontal: layout.screenPaddingX,
    paddingBottom: space.xl,
    gap: space.md,
  },
  toggleCard: {
    paddingVertical: space.md,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  cardsStack: {
    gap: space.sm,
  },
  charRow: {
    flexDirection: 'row',
    gap: space.md,
    alignItems: 'center',
  },
  charBody: {
    flex: 1,
    gap: 2,
  },
  charTopLine: {
    flexWrap: 'wrap',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.xs,
  },
  restoreLink: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: space.sm,
  },
  sheetStack: {
    gap: space.md,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space.md,
  },
  stageBox: {
    alignItems: 'center',
    backgroundColor: colors.s2,
    borderRadius: radius.optionCard,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    paddingVertical: space.lg,
    paddingHorizontal: space.md,
  },
  centerRow: {
    paddingVertical: space.xl,
    alignItems: 'center',
  },
  flex: {
    flex: 1,
  },
  mtXs: {
    marginTop: space.xs,
  },
  mtSm: {
    marginTop: space.sm,
  },
});
