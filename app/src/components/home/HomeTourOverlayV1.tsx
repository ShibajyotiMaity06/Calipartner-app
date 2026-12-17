import React from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import {
  ChartBarIcon,
  ChatBubbleIcon,
  CloseIcon,
  HomeIcon,
  IconButton,
  PlusIcon,
  PrimaryButton,
  SecondaryButton,
  SquadIcon,
  Text,
  borders,
  colors,
  layout,
  radius,
  space,
} from '@calipartner/ui/v1';
import { t } from '@/i18n';

export type HomeTourStepId = 'log' | 'today' | 'squad' | 'progress' | 'chat' | 'profile';

export const HOME_TOUR_STEPS: readonly HomeTourStepId[] = [
  'log',
  'today',
  'squad',
  'progress',
  'chat',
  'profile',
];

export interface HomeTourOverlayV1Props {
  visible: boolean;
  stepIndex: number;
  bottomOffset: number;
  topInset: number;
  userInitial?: string;
  onNext: () => void;
  onSkip: () => void;
  onClose: () => void;
  onTryLog: () => void;
  onOpenProfile: () => void;
}

function getStepCopy(step: HomeTourStepId): { title: string; body: string } {
  switch (step) {
    case 'log':
      return { title: t('homeTourV1.logTitle'), body: t('homeTourV1.logBody') };
    case 'today':
      return { title: t('homeTourV1.todayTitle'), body: t('homeTourV1.todayBody') };
    case 'squad':
      return { title: t('homeTourV1.squadTitle'), body: t('homeTourV1.squadBody') };
    case 'progress':
      return { title: t('homeTourV1.progressTitle'), body: t('homeTourV1.progressBody') };
    case 'chat':
      return { title: t('homeTourV1.chatTitle'), body: t('homeTourV1.chatBody') };
    case 'profile':
      return { title: t('homeTourV1.profileTitle'), body: t('homeTourV1.profileBody') };
  }
}

function DownArrowSvg() {
  return (
    <Svg width={24} height={28} viewBox="0 0 24 28" fill="none">
      <Path
        d="M12 2V24M12 24L5 17M12 24L19 17"
        stroke={colors.apricot}
        strokeWidth={2.4}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

function UpArrowSvg() {
  return (
    <Svg width={24} height={28} viewBox="0 0 24 28" fill="none">
      <Path
        d="M12 26V4M12 4L5 11M12 4L19 11"
        stroke={colors.apricot}
        strokeWidth={2.4}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

function renderTabIcon(step: HomeTourStepId) {
  switch (step) {
    case 'today':
      return <HomeIcon size={20} color={colors.apricot} />;
    case 'squad':
      return <SquadIcon size={20} color={colors.apricot} />;
    case 'progress':
      return <ChartBarIcon size={20} color={colors.apricot} />;
    case 'chat':
      return <ChatBubbleIcon size={20} color={colors.apricot} />;
    default:
      return null;
  }
}

export function HomeTourOverlayV1({
  visible,
  stepIndex,
  bottomOffset,
  topInset = 0,
  userInitial = 'Y',
  onNext,
  onSkip,
  onClose,
  onTryLog,
  onOpenProfile,
}: HomeTourOverlayV1Props): React.JSX.Element | null {
  const { width: windowWidth } = useWindowDimensions();

  if (!visible) return null;

  const safeIndex = Math.max(0, Math.min(HOME_TOUR_STEPS.length - 1, stepIndex));
  const step = HOME_TOUR_STEPS[safeIndex]!;
  const isLast = safeIndex === HOME_TOUR_STEPS.length - 1;
  const copy = getStepCopy(step);

  // Compute approximate horizontal center of the highlighted bottom-bar element
  const usableWidth = Math.max(280, windowWidth - layout.floatingEdge * 2);
  const fabWidth = 64;
  const tabPillWidth = Math.max(180, usableWidth - fabWidth - space.md);
  const tabSlotWidth = tabPillWidth / 4;

  const getArrowCenterX = (): number => {
    if (step === 'log') {
      return windowWidth - layout.floatingEdge - fabWidth / 2;
    }
    if (step === 'profile') {
      return windowWidth - layout.screenPaddingX - 22;
    }
    const tabIdx = step === 'today' ? 0 : step === 'squad' ? 1 : step === 'progress' ? 2 : 3;
    return layout.floatingEdge + tabSlotWidth * (tabIdx + 0.5);
  };

  const arrowLeft = Math.max(
    layout.screenPaddingX + space.md,
    Math.min(windowWidth - layout.screenPaddingX - space.xl, getArrowCenterX() - 12),
  );

  const isTopTarget = step === 'profile';
  const profileTop = topInset + space.md + 26;
  const cleanInitial = (userInitial.trim().slice(0, 1) || 'Y').toUpperCase();

  return (
    <View style={styles.overlay} pointerEvents="box-none" testID="home-tour-overlay">
      <View style={styles.scrim} pointerEvents="auto" />

      {/* Highlighted Target Spotlight */}
      {step === 'log' ? (
        <Pressable
          onPress={onTryLog}
          accessibilityRole="button"
          accessibilityLabel={t('homeTourV1.tryLogLabel')}
          style={[
            styles.logSpotlight,
            {
              right: layout.floatingEdge,
              bottom: bottomOffset,
            },
          ]}
          testID="tour-spotlight-log"
        >
          <PlusIcon size={24} color={colors.onBrand} strokeWidth={2.5} />
        </Pressable>
      ) : null}

      {step === 'today' || step === 'squad' || step === 'progress' || step === 'chat' ? (
        <View
          pointerEvents="none"
          style={[
            styles.tabSpotlight,
            {
              left: Math.max(layout.floatingEdge, getArrowCenterX() - 26),
              bottom: bottomOffset + 6,
            },
          ]}
          testID={`tour-spotlight-${step}`}
        >
          {renderTabIcon(step)}
        </View>
      ) : null}

      {step === 'profile' ? (
        <Pressable
          onPress={onOpenProfile}
          accessibilityRole="button"
          accessibilityLabel={t('homeTourV1.openProfileLabel')}
          style={[
            styles.profileSpotlight,
            {
              top: profileTop,
              right: layout.screenPaddingX,
            },
          ]}
          testID="tour-spotlight-profile"
        >
          <Text variant="buttonS" color="onBrand">
            {cleanInitial}
          </Text>
        </Pressable>
      ) : null}

      {/* Coachmark Card + Directional Arrow */}
      <View
        pointerEvents="box-none"
        style={[
          styles.cardAnchor,
          isTopTarget ? { top: profileTop + 52 } : { bottom: bottomOffset + 76 },
        ]}
      >
        {isTopTarget ? (
          <View style={[styles.arrowRow, { paddingLeft: arrowLeft }]}>
            <UpArrowSvg />
          </View>
        ) : null}

        <View style={styles.card} testID={`tour-card-${step}`}>
          <View style={styles.cardHeader}>
            <Text variant="eyebrow" color="apricot" tabular>
              {t('homeTourV1.stepCounter', {
                current: safeIndex + 1,
                total: HOME_TOUR_STEPS.length,
              })}
            </Text>
            <IconButton
              icon={<CloseIcon size={16} color={colors.textMid} />}
              size={36}
              inSheet
              onPress={onClose}
              accessibilityLabel={t('homeTourV1.closeLabel')}
              testID="tour-btn-close"
            />
          </View>

          <Text variant="titleS" color="textHi" testID="tour-step-title">
            {copy.title}
          </Text>
          <Text variant="body" color="textMid" style={styles.bodyText} testID="tour-step-body">
            {copy.body}
          </Text>

          <View style={styles.dotsRow}>
            {HOME_TOUR_STEPS.map((id, idx) => (
              <View key={id} style={[styles.dot, idx === safeIndex ? styles.dotActive : null]} />
            ))}
          </View>

          <View style={styles.actionsRow}>
            {!isLast ? (
              <SecondaryButton
                title={t('homeTourV1.skip')}
                onPress={onSkip}
                style={styles.actionBtn}
                testID="tour-btn-skip"
              />
            ) : null}
            <PrimaryButton
              compact
              title={isLast ? t('homeTourV1.done') : t('homeTourV1.next')}
              onPress={isLast ? onClose : onNext}
              style={styles.actionBtn}
              testID="tour-btn-next"
            />
          </View>
        </View>

        {!isTopTarget ? (
          <View style={[styles.arrowRow, { paddingLeft: arrowLeft }]}>
            <DownArrowSvg />
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFill,
    zIndex: 90,
  },
  scrim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: colors.scrim,
  },
  cardAnchor: {
    position: 'absolute',
    left: 0,
    right: 0,
  },
  arrowRow: {
    paddingVertical: space.xs,
  },
  card: {
    marginHorizontal: layout.screenPaddingX,
    backgroundColor: colors.s1,
    borderWidth: borders.selectedWidth,
    borderColor: colors.apricot,
    borderRadius: radius.card,
    padding: layout.cardPadding,
    gap: space.sm,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  bodyText: {
    marginTop: space.xs,
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    marginTop: space.xs,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: radius.full,
    backgroundColor: colors.hairline,
  },
  dotActive: {
    width: 18,
    backgroundColor: colors.apricot,
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    marginTop: space.sm,
  },
  actionBtn: {
    flex: 1,
  },
  logSpotlight: {
    position: 'absolute',
    width: 64,
    height: 64,
    borderRadius: radius.full,
    backgroundColor: colors.apricot,
    borderWidth: 3,
    borderColor: colors.textHi,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabSpotlight: {
    position: 'absolute',
    width: 52,
    height: 52,
    borderRadius: radius.full,
    backgroundColor: colors.s2,
    borderWidth: 2,
    borderColor: colors.apricot,
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileSpotlight: {
    position: 'absolute',
    width: 44,
    height: 44,
    borderRadius: radius.full,
    backgroundColor: colors.apricot,
    borderWidth: 3,
    borderColor: colors.textHi,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
