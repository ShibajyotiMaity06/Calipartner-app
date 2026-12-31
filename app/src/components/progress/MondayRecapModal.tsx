import React, { useEffect, useRef, useState } from 'react';
import { Modal, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, G, Rect, Text as SvgText } from 'react-native-svg';
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  CloseIcon,
  IconButton,
  PrimaryButton,
  ProgressBar,
  SecondaryButton,
  Text,
  borders,
  colors,
  fonts,
  layout,
  radius,
  space,
} from '@calipartner/ui/v1';
import { t } from '@/i18n';
import { escapeXml, shareSvgMarkupAsPng, shareSvgRefAsPng } from '@/services/shareCard';

const STORY_W = 1080;
const STORY_H = 1920;
const RING_R = 230;
const RING_SW = 34;
const RING_C = 2 * Math.PI * RING_R;

interface MondayRecapModalProps {
  visible: boolean;
  score?: number;
  scoreDiff?: number;
  loggedDays?: number;
  goalDays?: number;
  onClose: () => void;
  onSeeLeaderboard: () => void;
  testID?: string;
}

/**
 * 3-slide tappable Monday Weekly Recap Story (Slide 1: Score, Slide 2: Habits,
 * Slide 3: Exportable 9:16 Story PNG card). Zero weight-loss or lowest-calorie flexing.
 */
export function MondayRecapModal({
  visible,
  score = 84.5,
  scoreDiff = 4.2,
  loggedDays = 6,
  goalDays = 5,
  onClose,
  onSeeLeaderboard,
  testID = 'monday-recap-modal',
}: MondayRecapModalProps) {
  const insets = useSafeAreaInsets();
  const svgRef = useRef<Svg>(null);
  const [slide, setSlide] = useState(0);
  const [busy, setBusy] = useState(false);
  const [shareError, setShareError] = useState(false);

  useEffect(() => {
    if (visible) {
      setSlide(0);
      setShareError(false);
      setBusy(false);
    }
  }, [visible]);

  if (!visible) return null;

  const safeLogged = Number.isFinite(loggedDays)
    ? Math.max(0, Math.min(7, Math.round(loggedDays)))
    : 0;
  const safeGoal = Number.isFinite(goalDays) ? Math.max(0, Math.min(7, Math.round(goalDays))) : 0;
  const pct = Number.isFinite(score) ? Math.max(0, Math.min(100, score)) : 0;
  const dashOffset = RING_C * (1 - pct / 100);
  const safeDiff = Number.isFinite(scoreDiff) ? scoreDiff : 0;
  const diffLabel =
    safeDiff >= 0
      ? t('shareMoments.recapDeltaUp', { diff: safeDiff.toFixed(1) })
      : t('shareMoments.recapDeltaDown', { diff: safeDiff.toFixed(1) });
  const cx = STORY_W / 2;
  const ringCy = 860;
  const dots = Array.from({ length: 7 }, (_, i) => i < safeLogged);
  const dotsStartX = cx - 3 * 72;

  const buildSvgMarkup = () => {
    const dotNodes = dots
      .map(
        (filled, i) =>
          `<circle cx="${dotsStartX + i * 72}" cy="1330" r="18" fill="${filled ? colors.apricot : colors.s3}" stroke="${filled ? colors.apricot : colors.hairlineLit}" stroke-width="3"/>`,
      )
      .join('');
    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${STORY_W}" height="${STORY_H}" viewBox="0 0 ${STORY_W} ${STORY_H}">
  <rect width="${STORY_W}" height="${STORY_H}" fill="${colors.bg0}"/>
  <rect x="44" y="44" width="${STORY_W - 88}" height="${STORY_H - 88}" rx="64" fill="none" stroke="${colors.hairline}" stroke-width="3"/>
  <circle cx="${cx}" cy="${ringCy}" r="${RING_R + 70}" fill="none" stroke="${colors.apricot}" stroke-width="3" stroke-opacity="0.18"/>
  <circle cx="${cx}" cy="${ringCy}" r="${RING_R + 135}" fill="none" stroke="${colors.apricot}" stroke-width="2" stroke-opacity="0.08"/>
  <text x="${cx}" y="300" text-anchor="middle" font-size="34" font-weight="700" font-family="${fonts.bold}, sans-serif" letter-spacing="8" fill="${colors.apricot}">${escapeXml(t('shareMoments.recapEyebrow'))}</text>
  <text x="${cx}" y="396" text-anchor="middle" font-size="68" font-family="${fonts.display}, Georgia, serif" fill="${colors.textHi}">${escapeXml(t('progress.recap.title'))}</text>
  <circle cx="${cx}" cy="${ringCy}" r="${RING_R}" fill="${colors.s1}" stroke="${colors.s3}" stroke-width="${RING_SW}"/>
  <circle cx="${cx}" cy="${ringCy}" r="${RING_R}" fill="none" stroke="${colors.apricot}" stroke-width="${RING_SW}" stroke-linecap="round" stroke-dasharray="${RING_C.toFixed(2)}" stroke-dashoffset="${dashOffset.toFixed(2)}" transform="rotate(-90 ${cx} ${ringCy})"/>
  <text x="${cx}" y="${ringCy + 42}" text-anchor="middle" font-size="146" font-family="${fonts.display}, Georgia, serif" fill="${colors.textHi}">${score.toFixed(1)}</text>
  <text x="${cx}" y="${ringCy + 104}" text-anchor="middle" font-size="32" font-family="${fonts.medium}, sans-serif" fill="${colors.textLo}">${escapeXml(t('shareMoments.recapScoreCaption'))}</text>
  <text x="${cx}" y="1220" text-anchor="middle" font-size="40" font-family="${fonts.semibold}, sans-serif" fill="${colors.apricot}">${escapeXml(diffLabel)}</text>
  ${dotNodes}
  <text x="${cx}" y="1435" text-anchor="middle" font-size="38" font-family="${fonts.medium}, sans-serif" fill="${colors.textMid}">${escapeXml(`${safeLogged}/7 logged · ${safeGoal}/7 on goal`)}</text>
  <text x="${cx}" y="1720" text-anchor="middle" font-size="38" font-weight="700" font-family="${fonts.bold}, sans-serif" letter-spacing="6" fill="${colors.apricot}">CALIPARTNER</text>
</svg>`;
  };

  const handleShareCard = async () => {
    if (busy) return;
    setBusy(true);
    setShareError(false);
    const fallback = `${t('progress.recap.title')}: ${score.toFixed(1)} (${diffLabel}) · ${safeLogged}/7 days logged · ${safeGoal}/7 on goal — CaliPartner`;
    try {
      if (Platform.OS === 'web') {
        await shareSvgMarkupAsPng(
          buildSvgMarkup(),
          STORY_W,
          STORY_H,
          `calipartner-weekly-recap-${score.toFixed(0)}.png`,
          t('progress.recap.title'),
          fallback,
        );
      } else {
        await shareSvgRefAsPng(
          svgRef,
          `calipartner-weekly-recap-${score.toFixed(0)}.png`,
          t('progress.recap.title'),
          fallback,
        );
      }
    } catch {
      setShareError(true);
    } finally {
      setBusy(false);
    }
  };

  const renderPosterSvg = () => (
    <Svg ref={svgRef} width="100%" height="100%" viewBox={`0 0 ${STORY_W} ${STORY_H}`}>
      <Rect width={STORY_W} height={STORY_H} fill={colors.bg0} />
      <Rect
        x={44}
        y={44}
        width={STORY_W - 88}
        height={STORY_H - 88}
        rx={64}
        fill="none"
        stroke={colors.hairline}
        strokeWidth={3}
      />
      <Circle
        cx={cx}
        cy={ringCy}
        r={RING_R + 70}
        fill="none"
        stroke={colors.apricot}
        strokeWidth={3}
        strokeOpacity={0.18}
      />
      <Circle
        cx={cx}
        cy={ringCy}
        r={RING_R + 135}
        fill="none"
        stroke={colors.apricot}
        strokeWidth={2}
        strokeOpacity={0.08}
      />
      <SvgText
        x={cx}
        y={300}
        textAnchor="middle"
        fontSize={34}
        fontFamily={fonts.bold}
        letterSpacing={8}
        fill={colors.apricot}
      >
        {t('shareMoments.recapEyebrow')}
      </SvgText>
      <SvgText
        x={cx}
        y={396}
        textAnchor="middle"
        fontSize={68}
        fontFamily={fonts.display}
        fill={colors.textHi}
      >
        {t('progress.recap.title')}
      </SvgText>
      <Circle
        cx={cx}
        cy={ringCy}
        r={RING_R}
        fill={colors.s1}
        stroke={colors.s3}
        strokeWidth={RING_SW}
      />
      <G transform={`rotate(-90 ${cx} ${ringCy})`}>
        <Circle
          cx={cx}
          cy={ringCy}
          r={RING_R}
          fill="none"
          stroke={colors.apricot}
          strokeWidth={RING_SW}
          strokeLinecap="round"
          strokeDasharray={`${RING_C} ${RING_C}`}
          strokeDashoffset={dashOffset}
        />
      </G>
      <SvgText
        x={cx}
        y={ringCy + 42}
        textAnchor="middle"
        fontSize={146}
        fontFamily={fonts.display}
        fill={colors.textHi}
      >
        {score.toFixed(1)}
      </SvgText>
      <SvgText
        x={cx}
        y={ringCy + 104}
        textAnchor="middle"
        fontSize={32}
        fontFamily={fonts.medium}
        fill={colors.textLo}
      >
        {t('shareMoments.recapScoreCaption')}
      </SvgText>
      <SvgText
        x={cx}
        y={1220}
        textAnchor="middle"
        fontSize={40}
        fontFamily={fonts.semibold}
        fill={colors.apricot}
      >
        {diffLabel}
      </SvgText>
      {dots.map((filled, idx) => (
        <Circle
          key={idx}
          cx={dotsStartX + idx * 72}
          cy={1330}
          r={18}
          fill={filled ? colors.apricot : colors.s3}
          stroke={filled ? colors.apricot : colors.hairlineLit}
          strokeWidth={3}
        />
      ))}
      <SvgText
        x={cx}
        y={1435}
        textAnchor="middle"
        fontSize={38}
        fontFamily={fonts.medium}
        fill={colors.textMid}
      >
        {`${safeLogged}/7 logged · ${safeGoal}/7 on goal`}
      </SvgText>
      <SvgText
        x={cx}
        y={1720}
        textAnchor="middle"
        fontSize={38}
        fontFamily={fonts.bold}
        letterSpacing={6}
        fill={colors.apricot}
      >
        CALIPARTNER
      </SvgText>
    </Svg>
  );

  return (
    <Modal
      visible={visible}
      animationType="fade"
      transparent
      onRequestClose={onClose}
      testID={testID}
    >
      <View style={[styles.root, { paddingTop: Math.max(space.lg, insets.top + space.sm) }]}>
        {/* 3-segment Story progress indicator */}
        <View style={styles.progressSegments}>
          {[0, 1, 2].map((idx) => (
            <Pressable
              key={idx}
              onPress={() => setSlide(idx)}
              accessibilityRole="button"
              accessibilityLabel={`Slide ${idx + 1} of 3`}
              style={[styles.segmentTrack, idx <= slide ? styles.segmentActive : null]}
              testID={`${testID}-slide-dot-${idx}`}
            />
          ))}
        </View>

        <View style={styles.headerRow}>
          <Text variant="eyebrow" color="apricot">
            {slide === 0
              ? t('shareMoments.recapEyebrow')
              : slide === 1
                ? t('shareMoments.recapHabitsEyebrow')
                : t('shareMoments.recapShareEyebrow')}
          </Text>
          <IconButton
            icon={<CloseIcon size={18} color={colors.textHi} />}
            accessibilityLabel={t('common.cancel')}
            onPress={onClose}
            testID={`${testID}-close`}
          />
        </View>

        <View style={styles.stage}>
          {slide === 0 ? (
            <View style={styles.slideCard}>
              <Text variant="title" color="textHi" style={styles.centerText}>
                {t('progress.recap.title')}
              </Text>
              <Text variant="meta" color="textLo" style={styles.centerText}>
                {t('progress.recap.subtitle')}
              </Text>

              <View style={styles.scoreRingBox}>
                <Text variant="numXL" color="apricot" tabular testID={`${testID}-score`}>
                  {score.toFixed(1)}
                </Text>
                <Text variant="meta" color="textMid">
                  {t('shareMoments.recapScoreCaption')}
                </Text>
              </View>

              <View style={styles.diffPill}>
                <Text variant="label" color="textHi" tabular>
                  {diffLabel}
                </Text>
              </View>

              <View style={styles.dotsRow}>
                {dots.map((filled, idx) => (
                  <View key={idx} style={[styles.weekDot, filled ? styles.weekDotFilled : null]} />
                ))}
              </View>
            </View>
          ) : null}

          {slide === 1 ? (
            <View style={styles.slideCard}>
              <Text variant="title" color="textHi" style={styles.centerText}>
                {t('shareMoments.recapHabitsHeadline', { logged: safeLogged })}
              </Text>
              <Text variant="body" color="textMid" style={styles.centerText}>
                {t('shareMoments.recapHabitsSub')}
              </Text>

              <View style={styles.barsCard}>
                <View style={styles.barBlock}>
                  <View style={styles.barLabelRow}>
                    <Text variant="label" color="textHi">
                      {t('shareMoments.recapDaysLogged')}
                    </Text>
                    <Text variant="label" color="apricot" tabular>
                      {`${safeLogged} / 7`}
                    </Text>
                  </View>
                  <ProgressBar progress={safeLogged / 7} />
                </View>

                <View style={styles.barBlock}>
                  <View style={styles.barLabelRow}>
                    <Text variant="label" color="textHi">
                      {t('shareMoments.recapDaysOnGoal')}
                    </Text>
                    <Text variant="label" color="apricot" tabular>
                      {`${safeGoal} / 7`}
                    </Text>
                  </View>
                  <ProgressBar progress={safeGoal / 7} />
                </View>
              </View>

              <Text variant="meta" color="textLo" style={styles.centerText}>
                {t('progress.recap.tieBreaker')}
              </Text>
            </View>
          ) : null}

          {slide === 2 ? (
            <View style={styles.posterSlide}>
              <Text variant="titleS" color="textHi" style={styles.centerText}>
                {t('shareMoments.recapShareTitle')}
              </Text>
              <View style={styles.posterPreview}>{renderPosterSvg()}</View>
              <Text variant="meta" color="textLo" style={styles.centerText}>
                {t('shareMoments.recapShareSub')}
              </Text>
              {shareError ? (
                <Text variant="meta" color="danger" accessibilityRole="alert">
                  {t('shareMoments.shareError')}
                </Text>
              ) : null}
            </View>
          ) : null}
        </View>

        <View
          style={[
            styles.footer,
            { paddingBottom: Math.max(layout.ctaBottomMin, insets.bottom + space.md) },
          ]}
        >
          {slide === 2 ? (
            <>
              <PrimaryButton
                title={busy ? t('shareMoments.sharing') : t('shareMoments.shareWeekCard')}
                loading={busy}
                disabled={busy}
                onPress={() => void handleShareCard()}
                testID={`${testID}-share-card`}
              />
              <SecondaryButton
                title={t('progress.recap.seeLeaderboard')}
                onPress={() => {
                  onClose();
                  onSeeLeaderboard();
                }}
                testID={`${testID}-see-leaderboard`}
              />
            </>
          ) : (
            <View style={styles.navBtnsRow}>
              <Pressable
                onPress={() => setSlide((s) => Math.max(0, s - 1))}
                disabled={slide === 0}
                accessibilityRole="button"
                accessibilityLabel={t('shareMoments.slideBack')}
                style={[styles.navArrowBtn, slide === 0 ? styles.navDisabled : null]}
                testID={`${testID}-prev`}
              >
                <ChevronLeftIcon size={20} color={colors.textHi} />
              </Pressable>
              <View style={styles.nextBtnWrap}>
                <PrimaryButton
                  title={t('shareMoments.slideNext')}
                  icon={<ChevronRightIcon size={18} color={colors.onBrand} />}
                  onPress={() => setSlide((s) => Math.min(2, s + 1))}
                  testID={`${testID}-next`}
                />
              </View>
            </View>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.bg0,
    paddingHorizontal: layout.screenPaddingX,
    gap: space.md,
  },
  progressSegments: {
    flexDirection: 'row',
    gap: space.xs,
  },
  segmentTrack: {
    flex: 1,
    height: 4,
    borderRadius: radius.full,
    backgroundColor: colors.s3,
  },
  segmentActive: {
    backgroundColor: colors.apricot,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  stage: {
    flex: 1,
    justifyContent: 'center',
  },
  slideCard: {
    backgroundColor: colors.s1,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    borderRadius: radius.hero,
    paddingHorizontal: space.xl,
    paddingVertical: space.xxl,
    alignItems: 'center',
    gap: space.lg,
  },
  scoreRingBox: {
    width: 196,
    height: 196,
    borderRadius: radius.full,
    borderWidth: 6,
    borderColor: colors.apricot,
    backgroundColor: colors.s2,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.xs,
  },
  diffPill: {
    backgroundColor: colors.s2,
    borderWidth: borders.width,
    borderColor: colors.hairlineLit,
    borderRadius: radius.full,
    paddingHorizontal: space.lg,
    paddingVertical: space.xs + 2,
  },
  dotsRow: {
    flexDirection: 'row',
    gap: space.sm,
  },
  weekDot: {
    width: 18,
    height: 18,
    borderRadius: radius.full,
    backgroundColor: colors.s3,
    borderWidth: borders.width,
    borderColor: colors.hairlineLit,
  },
  weekDotFilled: {
    backgroundColor: colors.apricot,
    borderColor: colors.apricot,
  },
  barsCard: {
    width: '100%',
    gap: space.lg,
    paddingVertical: space.sm,
  },
  barBlock: {
    gap: space.xs,
  },
  barLabelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  posterSlide: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
  },
  posterPreview: {
    width: 225,
    height: 400,
    borderRadius: radius.card,
    overflow: 'hidden',
    borderWidth: borders.width,
    borderColor: colors.hairlineLit,
    backgroundColor: colors.bg0,
  },
  centerText: {
    textAlign: 'center',
  },
  footer: {
    gap: space.sm,
    paddingTop: space.sm,
  },
  navBtnsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  navArrowBtn: {
    width: 52,
    height: 52,
    borderRadius: radius.full,
    backgroundColor: colors.s2,
    borderWidth: borders.width,
    borderColor: colors.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navDisabled: {
    opacity: 0.4,
  },
  nextBtnWrap: {
    flex: 1,
  },
});
