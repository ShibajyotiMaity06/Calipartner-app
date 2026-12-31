import React, { useMemo, useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import Svg, { Circle, G, Rect, Text as SvgText } from 'react-native-svg';
import type { ChallengeCatalog, ChallengeSnapshot } from '@calipartner/core';
import { Segmented, Text, borders, colors, fonts, radius, space } from '@calipartner/ui/v1';
import { challengeLayout as layout } from '@calipartner/ui';
import { t } from '@/i18n';
import { ct, challengeText } from '@/i18n/challenges';
import { escapeXml, shareSvgMarkupAsPng, shareSvgRefAsPng } from '@/services/shareCard';
import { CButton, useCs } from './ChallengeUI';

const RING_RADIUS = 164;
const RING_STROKE = 26;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;
const MAX_DOTS = 14;

export function ChallengeShareCard({
  snapshot,
  catalog,
  onShared,
}: {
  snapshot: ChallengeSnapshot;
  catalog: ChallengeCatalog;
  onShared: () => void;
}) {
  const cs = useCs();
  const svgRef = useRef<Svg>(null);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [chapterStyle, setChapterStyle] = useState(false);
  const [cardMode, setCardMode] = useState<'dark' | 'clear'>('dark');

  const summary = snapshot.participants.find((p) => p.self)?.summary;
  const title =
    snapshot.challenge.custom_title ??
    challengeText(catalog, snapshot.challenge.rules_snapshot.title_key);
  const chapter =
    chapterStyle && snapshot.self.benefits.custom && summary?.chapters.length
      ? challengeText(catalog, summary.chapters[summary.chapters.length - 1]!)
      : undefined;

  const isClear = cardMode === 'clear';
  const pct =
    summary && Number.isFinite(summary.percent) ? Math.max(0, Math.min(100, summary.percent)) : 0;
  const dashOffset = RING_CIRCUMFERENCE * (1 - pct / 100);
  const cx = layout.shareWidth / 2;
  const ringCy = 480;

  const dots = useMemo(() => {
    if (!summary) return [];
    const total = Math.max(1, Math.min(MAX_DOTS, summary.eligible || 7));
    const filled =
      summary.eligible > 0 ? Math.round((summary.passed / summary.eligible) * total) : 0;
    return Array.from({ length: total }, (_, idx) => idx < filled);
  }, [summary]);

  const dotsStartX = useMemo(() => {
    const gap = 36;
    const width = (dots.length - 1) * gap;
    return cx - width / 2;
  }, [cx, dots.length]);

  const summaryLine = summary
    ? ct('resultBody', {
        passed: summary.passed,
        eligible: summary.eligible,
        percent: summary.percent.toFixed(0),
      })
    : '';

  const buildSvgMarkup = () => {
    const bgRect = isClear
      ? ''
      : `<rect width="${layout.shareWidth}" height="${layout.shareHeight}" rx="72" fill="${colors.bg0}"/>` +
        `<rect x="34" y="34" width="${layout.shareWidth - 68}" height="${layout.shareHeight - 68}" rx="50" fill="none" stroke="${colors.hairline}" stroke-width="2"/>`;
    const chapterFrame =
      chapter && !isClear
        ? `<rect x="${layout.shareFrameInset}" y="${layout.shareFrameInset}" width="${layout.shareWidth - layout.shareFrameInset * 2}" height="${layout.shareHeight - layout.shareFrameInset * 2}" rx="40" fill="none" stroke="${colors.apricot}" stroke-width="3" stroke-opacity="0.7"/>`
        : '';
    const dotNodes = dots
      .map((filled, idx) => {
        const dx = dotsStartX + idx * 36;
        return `<circle cx="${dx}" cy="712" r="10" fill="${filled ? colors.apricot : colors.s3}" stroke="${filled ? colors.apricot : colors.hairlineLit}" stroke-width="2"/>`;
      })
      .join('');
    const chapterText = chapter
      ? `<text x="${cx}" y="848" text-anchor="middle" font-size="30" font-family="${fonts.bold}, sans-serif" letter-spacing="3" fill="${colors.apricot}">${escapeXml(chapter.toUpperCase())}</text>`
      : '';
    const halo = isClear
      ? ''
      : `<circle cx="${cx}" cy="${ringCy}" r="${RING_RADIUS + 46}" fill="none" stroke="${colors.apricot}" stroke-width="2" stroke-opacity="0.16"/>` +
        `<circle cx="${cx}" cy="${ringCy}" r="${RING_RADIUS + 92}" fill="none" stroke="${colors.apricot}" stroke-width="1" stroke-opacity="0.08"/>`;

    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${layout.shareWidth}" height="${layout.shareHeight}" viewBox="0 0 ${layout.shareWidth} ${layout.shareHeight}">
  ${bgRect}
  ${chapterFrame}
  ${halo}
  <text x="${cx}" y="128" text-anchor="middle" font-size="26" font-weight="700" font-family="${fonts.bold}, sans-serif" letter-spacing="5" fill="${colors.apricot}">${escapeXml(t('shareMoments.challengeEyebrow'))}</text>
  <text x="${cx}" y="206" text-anchor="middle" font-size="54" font-family="${fonts.display}, Georgia, serif" fill="${colors.textHi}">${escapeXml(title)}</text>
  <circle cx="${cx}" cy="${ringCy}" r="${RING_RADIUS}" fill="${isClear ? 'none' : colors.s1}" stroke="${colors.s3}" stroke-width="${RING_STROKE}" stroke-opacity="${isClear ? 0.45 : 1}"/>
  <circle cx="${cx}" cy="${ringCy}" r="${RING_RADIUS}" fill="none" stroke="${colors.apricot}" stroke-width="${RING_STROKE}" stroke-linecap="round" stroke-dasharray="${RING_CIRCUMFERENCE.toFixed(2)}" stroke-dashoffset="${dashOffset.toFixed(2)}" transform="rotate(-90 ${cx} ${ringCy})"/>
  <text x="${cx}" y="${ringCy + 34}" text-anchor="middle" font-size="108" font-family="${fonts.display}, Georgia, serif" fill="${colors.textHi}">${Math.round(pct)}%</text>
  ${dotNodes}
  <text x="${cx}" y="782" text-anchor="middle" font-size="34" font-family="${fonts.medium}, sans-serif" fill="${colors.textMid}">${escapeXml(summaryLine)}</text>
  ${chapterText}
  <text x="${cx}" y="958" text-anchor="middle" font-size="30" font-weight="700" font-family="${fonts.bold}, sans-serif" letter-spacing="4" fill="${colors.apricot}">CALIPARTNER</text>
</svg>`;
  };

  const share = async () => {
    if (!summary || busy) return;
    setError(false);
    setBusy(true);
    try {
      const text = ct('shareText', {
        title,
        percent: summary.percent.toFixed(0),
        passed: summary.passed,
      });
      const fileName = `calipartner-challenge-${snapshot.challenge.id}-${cardMode}.png`;
      if (Platform.OS === 'web') {
        await shareSvgMarkupAsPng(
          buildSvgMarkup(),
          layout.shareWidth,
          layout.shareHeight,
          fileName,
          title,
          text,
        );
      } else {
        await shareSvgRefAsPng(svgRef, fileName, ct('share'), text);
      }
      onShared();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  };

  if (!summary) return null;

  return (
    <View style={cs.root}>
      <Segmented
        options={[
          { value: 'dark', label: t('shareMoments.darkCard') },
          { value: 'clear', label: t('shareMoments.clearSticker') },
        ]}
        value={cardMode}
        onChange={(next) => setCardMode(next as 'dark' | 'clear')}
        testID="challenge-share-mode"
      />

      <View style={[styles.previewBox, isClear ? styles.previewClear : styles.previewDark]}>
        <Svg
          ref={svgRef}
          width="100%"
          height="100%"
          viewBox={`0 0 ${layout.shareWidth} ${layout.shareHeight}`}
          accessibilityLabel={ct('shareText', {
            title,
            percent: summary.percent.toFixed(0),
            passed: summary.passed,
          })}
        >
          {!isClear ? (
            <>
              <Rect
                width={layout.shareWidth}
                height={layout.shareHeight}
                rx={72}
                fill={colors.bg0}
              />
              <Rect
                x={34}
                y={34}
                width={layout.shareWidth - 68}
                height={layout.shareHeight - 68}
                rx={50}
                fill="none"
                stroke={colors.hairline}
                strokeWidth={2}
              />
              <Circle
                cx={cx}
                cy={ringCy}
                r={RING_RADIUS + 46}
                fill="none"
                stroke={colors.apricot}
                strokeWidth={2}
                strokeOpacity={0.16}
              />
              <Circle
                cx={cx}
                cy={ringCy}
                r={RING_RADIUS + 92}
                fill="none"
                stroke={colors.apricot}
                strokeWidth={1}
                strokeOpacity={0.08}
              />
            </>
          ) : null}

          {chapter && !isClear ? (
            <Rect
              x={layout.shareFrameInset}
              y={layout.shareFrameInset}
              width={layout.shareWidth - layout.shareFrameInset * 2}
              height={layout.shareHeight - layout.shareFrameInset * 2}
              rx={40}
              fill="none"
              stroke={colors.apricot}
              strokeWidth={3}
              strokeOpacity={0.7}
            />
          ) : null}

          <SvgText
            x={cx}
            y={128}
            textAnchor="middle"
            fontSize={26}
            fontFamily={fonts.bold}
            letterSpacing={5}
            fill={colors.apricot}
          >
            {t('shareMoments.challengeEyebrow')}
          </SvgText>

          <SvgText
            x={cx}
            y={206}
            textAnchor="middle"
            fontSize={54}
            fontFamily={fonts.display}
            fill={colors.textHi}
          >
            {title}
          </SvgText>

          <Circle
            cx={cx}
            cy={ringCy}
            r={RING_RADIUS}
            fill={isClear ? 'none' : colors.s1}
            stroke={colors.s3}
            strokeWidth={RING_STROKE}
            strokeOpacity={isClear ? 0.45 : 1}
          />
          <G transform={`rotate(-90 ${cx} ${ringCy})`}>
            <Circle
              cx={cx}
              cy={ringCy}
              r={RING_RADIUS}
              fill="none"
              stroke={colors.apricot}
              strokeWidth={RING_STROKE}
              strokeLinecap="round"
              strokeDasharray={`${RING_CIRCUMFERENCE} ${RING_CIRCUMFERENCE}`}
              strokeDashoffset={dashOffset}
            />
          </G>
          <SvgText
            x={cx}
            y={ringCy + 34}
            textAnchor="middle"
            fontSize={108}
            fontFamily={fonts.display}
            fill={colors.textHi}
          >
            {`${Math.round(pct)}%`}
          </SvgText>

          {dots.map((filled, idx) => (
            <Circle
              key={idx}
              cx={dotsStartX + idx * 36}
              cy={712}
              r={10}
              fill={filled ? colors.apricot : colors.s3}
              stroke={filled ? colors.apricot : colors.hairlineLit}
              strokeWidth={2}
            />
          ))}

          <SvgText
            x={cx}
            y={782}
            textAnchor="middle"
            fontSize={34}
            fontFamily={fonts.medium}
            fill={colors.textMid}
          >
            {summaryLine}
          </SvgText>

          {chapter ? (
            <SvgText
              x={cx}
              y={848}
              textAnchor="middle"
              fontSize={30}
              fontFamily={fonts.bold}
              letterSpacing={3}
              fill={colors.apricot}
            >
              {chapter.toUpperCase()}
            </SvgText>
          ) : null}

          <SvgText
            x={cx}
            y={958}
            textAnchor="middle"
            fontSize={30}
            fontFamily={fonts.bold}
            letterSpacing={4}
            fill={colors.apricot}
          >
            CALIPARTNER
          </SvgText>
        </Svg>
      </View>

      {isClear ? (
        <Text variant="meta" color="textLo" style={styles.hintText}>
          {t('shareMoments.stickerHint')}
        </Text>
      ) : null}

      {snapshot.self.benefits.custom && summary.chapters.length > 0 && (
        <View style={cs.row}>
          <CButton
            label={ct('simpleCard')}
            selected={!chapterStyle}
            onPress={() => setChapterStyle(false)}
            testID="challenge-share-simple"
          />
          <CButton
            label={ct('chapterCard')}
            selected={chapterStyle}
            onPress={() => setChapterStyle(true)}
            testID="challenge-share-chapter"
          />
        </View>
      )}
      <CButton
        label={busy ? t('shareMoments.sharing') : ct('share')}
        disabled={busy}
        onPress={() => void share()}
        testID="challenge-share"
      />
      {error && (
        <Text variant="meta" color="danger" accessibilityRole="alert">
          {ct('error')}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  previewBox: {
    width: '100%',
    aspectRatio: 1,
    borderRadius: radius.card,
    overflow: 'hidden',
    borderWidth: borders.width,
    borderColor: colors.hairline,
  },
  previewDark: {
    backgroundColor: colors.bg0,
  },
  previewClear: {
    backgroundColor: colors.s2,
    borderStyle: 'dashed',
    borderColor: colors.hairlineLit,
  },
  hintText: {
    textAlign: 'center',
    paddingHorizontal: space.sm,
  },
});
