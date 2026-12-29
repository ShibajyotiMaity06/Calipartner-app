import React, { useMemo, useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import Svg, { Circle, Polyline, Rect, Text as SvgText } from 'react-native-svg';
import { routeGeometry, type CardioMode, type RoutePoint } from '@calipartner/core';
import {
  CloseIcon,
  IconButton,
  PrimaryButton,
  Segmented,
  Sheet,
  Text,
  borders,
  colors,
  fonts,
  radius,
  space,
} from '@calipartner/ui/v1';
import { t } from '@/i18n';
import { escapeXml, shareSvgMarkupAsPng, shareSvgRefAsPng } from '@/services/shareCard';

const SIZE = 1080;

export interface CardioRouteShareSheetProps {
  visible: boolean;
  mode: CardioMode;
  primaryStat: string;
  durationLabel: string;
  paceOrSpeedLabel?: string;
  dateLabel: string;
  points: RoutePoint[];
  segments?: RoutePoint[][];
  onClose: () => void;
}

/**
 * Strava-style Cardio Route Poster & Transparent Sticker Sheet (Moment #3).
 * Renders warm-dark poster OR clear transparent PNG sticker over user photos.
 */
export function CardioRouteShareSheet({
  visible,
  mode,
  primaryStat,
  durationLabel,
  paceOrSpeedLabel,
  dateLabel,
  points,
  segments,
  onClose,
}: CardioRouteShareSheetProps): React.JSX.Element {
  const svgRef = useRef<Svg>(null);
  const [cardMode, setCardMode] = useState<'dark' | 'clear'>('dark');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  const isClear = cardMode === 'clear';
  const normalizedSegments = useMemo(
    () => (segments && segments.length > 0 ? segments : points.length > 0 ? [points] : []),
    [points, segments],
  );
  const route = useMemo(() => (points.length > 0 ? routeGeometry(points) : []), [points]);

  const mapBox = { x: 160, y: 210, size: 760 };
  const mappedLines = useMemo(() => {
    let offset = 0;
    return normalizedSegments.map((seg) => {
      const slice = route.slice(offset, offset + seg.length);
      offset += seg.length;
      return slice.map((pt) => ({
        x: mapBox.x + (pt.x / 100) * mapBox.size,
        y: mapBox.y + (pt.y / 100) * mapBox.size * 0.62,
      }));
    });
  }, [mapBox.size, mapBox.x, mapBox.y, normalizedSegments, route]);

  const startPt = mappedLines.flat()[0] ?? null;
  const endPt = mappedLines.flat().at(-1) ?? null;

  const eyebrow =
    mode === 'cycling'
      ? t('shareMoments.rideCardEyebrow')
      : mode === 'steps'
        ? t('shareMoments.walkCardEyebrow')
        : t('shareMoments.runCardEyebrow');
  const sheetTitle =
    mode === 'cycling'
      ? t('shareMoments.rideCardSheetTitle')
      : mode === 'steps'
        ? t('shareMoments.walkCardSheetTitle')
        : t('shareMoments.runCardSheetTitle');

  const metaLine = paceOrSpeedLabel ? `${durationLabel} · ${paceOrSpeedLabel}` : durationLabel;

  const buildSvgMarkup = () => {
    const bg = isClear
      ? ''
      : `<rect width="${SIZE}" height="${SIZE}" rx="72" fill="${colors.bg0}"/>` +
        `<rect x="34" y="34" width="${SIZE - 68}" height="${SIZE - 68}" rx="50" fill="none" stroke="${colors.hairline}" stroke-width="2"/>`;
    const routeNodes =
      mappedLines.length > 0
        ? mappedLines
            .filter((line) => line.length >= 2)
            .map((line) => {
              const pts = line.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
              return (
                `<polyline points="${pts}" fill="none" stroke="${colors.apricot}" stroke-opacity="0.28" stroke-width="28" stroke-linecap="round" stroke-linejoin="round"/>` +
                `<polyline points="${pts}" fill="none" stroke="${colors.apricot}" stroke-width="12" stroke-linecap="round" stroke-linejoin="round"/>`
              );
            })
            .join('') +
          (startPt
            ? `<circle cx="${startPt.x.toFixed(1)}" cy="${startPt.y.toFixed(1)}" r="15" fill="${colors.bg0}" stroke="${colors.textHi}" stroke-width="6"/>`
            : '') +
          (endPt
            ? `<circle cx="${endPt.x.toFixed(1)}" cy="${endPt.y.toFixed(1)}" r="15" fill="${colors.apricot}" stroke="${colors.bg0}" stroke-width="4"/>`
            : '')
        : `<circle cx="540" cy="445" r="165" fill="none" stroke="${colors.apricot}" stroke-width="24" stroke-opacity="0.2"/>` +
          `<circle cx="540" cy="445" r="120" fill="none" stroke="${colors.apricot}" stroke-width="12"/>`;

    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}" viewBox="0 0 ${SIZE} ${SIZE}">
  ${bg}
  <text x="540" y="128" text-anchor="middle" font-size="26" font-weight="700" font-family="${fonts.bold}, sans-serif" letter-spacing="5" fill="${colors.apricot}">${escapeXml(eyebrow)}</text>
  <text x="540" y="178" text-anchor="middle" font-size="28" font-family="${fonts.medium}, sans-serif" fill="${colors.textLo}">${escapeXml(dateLabel)}</text>
  ${routeNodes}
  <text x="540" y="790" text-anchor="middle" font-size="112" font-family="${fonts.display}, Georgia, serif" fill="${colors.textHi}">${escapeXml(primaryStat)}</text>
  <text x="540" y="858" text-anchor="middle" font-size="38" font-family="${fonts.medium}, sans-serif" fill="${colors.textMid}">${escapeXml(metaLine)}</text>
  <text x="540" y="968" text-anchor="middle" font-size="30" font-weight="700" font-family="${fonts.bold}, sans-serif" letter-spacing="5" fill="${colors.apricot}">CALIPARTNER</text>
</svg>`;
  };

  const handleShare = async () => {
    if (busy) return;
    setBusy(true);
    setError(false);
    const fallback = `${eyebrow}: ${primaryStat} · ${metaLine} — CaliPartner`;
    try {
      const fileName = `calipartner-${mode}-${cardMode}.png`;
      if (Platform.OS === 'web') {
        await shareSvgMarkupAsPng(buildSvgMarkup(), SIZE, SIZE, fileName, sheetTitle, fallback);
      } else {
        await shareSvgRefAsPng(svgRef, fileName, sheetTitle, fallback);
      }
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      accessibilityLabel={sheetTitle}
      testID="cardio-route-share-sheet"
    >
      <View style={styles.stack}>
        <View style={styles.header}>
          <Text variant="titleS" color="textHi">
            {sheetTitle}
          </Text>
          <IconButton
            icon={<CloseIcon size={18} color={colors.textHi} />}
            inSheet
            accessibilityLabel={t('common.cancel')}
            onPress={onClose}
            testID="close-cardio-route-share"
          />
        </View>

        <Segmented
          options={[
            { value: 'dark', label: t('shareMoments.darkCard') },
            { value: 'clear', label: t('shareMoments.clearSticker') },
          ]}
          value={cardMode}
          onChange={(next) => setCardMode(next as 'dark' | 'clear')}
          testID="cardio-share-mode"
        />

        <View style={[styles.preview, isClear ? styles.previewClear : styles.previewDark]}>
          <Svg
            ref={svgRef}
            width="100%"
            height="100%"
            viewBox={`0 0 ${SIZE} ${SIZE}`}
            accessibilityLabel={t('shareMoments.cardPreviewLabel')}
          >
            {!isClear ? (
              <>
                <Rect width={SIZE} height={SIZE} rx={72} fill={colors.bg0} />
                <Rect
                  x={34}
                  y={34}
                  width={SIZE - 68}
                  height={SIZE - 68}
                  rx={50}
                  fill="none"
                  stroke={colors.hairline}
                  strokeWidth={2}
                />
              </>
            ) : null}

            <SvgText
              x={540}
              y={128}
              textAnchor="middle"
              fontSize={26}
              fontFamily={fonts.bold}
              letterSpacing={5}
              fill={colors.apricot}
            >
              {eyebrow}
            </SvgText>
            <SvgText
              x={540}
              y={178}
              textAnchor="middle"
              fontSize={28}
              fontFamily={fonts.medium}
              fill={colors.textLo}
            >
              {dateLabel}
            </SvgText>

            {mappedLines.length > 0 ? (
              <>
                {mappedLines.map((line, idx) =>
                  line.length >= 2 ? (
                    <React.Fragment key={idx}>
                      <Polyline
                        points={line.map((p) => `${p.x},${p.y}`).join(' ')}
                        fill="none"
                        stroke={colors.apricot}
                        strokeOpacity={0.28}
                        strokeWidth={28}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      <Polyline
                        points={line.map((p) => `${p.x},${p.y}`).join(' ')}
                        fill="none"
                        stroke={colors.apricot}
                        strokeWidth={12}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </React.Fragment>
                  ) : null,
                )}
                {startPt ? (
                  <Circle
                    cx={startPt.x}
                    cy={startPt.y}
                    r={15}
                    fill={colors.bg0}
                    stroke={colors.textHi}
                    strokeWidth={6}
                  />
                ) : null}
                {endPt ? (
                  <Circle
                    cx={endPt.x}
                    cy={endPt.y}
                    r={15}
                    fill={colors.apricot}
                    stroke={colors.bg0}
                    strokeWidth={4}
                  />
                ) : null}
              </>
            ) : (
              <>
                <Circle
                  cx={540}
                  cy={445}
                  r={165}
                  fill="none"
                  stroke={colors.apricot}
                  strokeWidth={24}
                  strokeOpacity={0.2}
                />
                <Circle
                  cx={540}
                  cy={445}
                  r={120}
                  fill="none"
                  stroke={colors.apricot}
                  strokeWidth={12}
                />
              </>
            )}

            <SvgText
              x={540}
              y={790}
              textAnchor="middle"
              fontSize={112}
              fontFamily={fonts.display}
              fill={colors.textHi}
            >
              {primaryStat}
            </SvgText>
            <SvgText
              x={540}
              y={858}
              textAnchor="middle"
              fontSize={38}
              fontFamily={fonts.medium}
              fill={colors.textMid}
            >
              {metaLine}
            </SvgText>
            <SvgText
              x={540}
              y={968}
              textAnchor="middle"
              fontSize={30}
              fontFamily={fonts.bold}
              letterSpacing={5}
              fill={colors.apricot}
            >
              CALIPARTNER
            </SvgText>
          </Svg>
        </View>

        {isClear ? (
          <Text variant="meta" color="textLo" style={styles.hint}>
            {t('shareMoments.stickerHint')}
          </Text>
        ) : null}

        {error ? (
          <Text variant="meta" color="danger" accessibilityRole="alert">
            {t('shareMoments.shareError')}
          </Text>
        ) : null}

        <PrimaryButton
          title={busy ? t('shareMoments.sharing') : t('shareMoments.shareCard')}
          loading={busy}
          disabled={busy}
          onPress={() => void handleShare()}
          testID="btn-share-cardio-route"
        />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  stack: {
    gap: space.md,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  preview: {
    width: '100%',
    aspectRatio: 1,
    maxHeight: 280,
    alignSelf: 'center',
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
  hint: {
    textAlign: 'center',
  },
});
