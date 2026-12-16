import { colors, radius } from '../v1/theme';
/**
 * CaliPartner Workout Redesign Tokens
 * Source of truth: Workout Redesign Specification & PDF (S00 to S32)
 */

export const workoutColors = {
  background: colors.bg0,
  card: colors.s1,
  inset: colors.s2,
  selected: colors.s3,
  border: colors.hairline,
  borderStrong: colors.hairlineLit,
  text: colors.textHi,
  muted: colors.textMid,
  dim: colors.textLo,
  accent: colors.apricot,
  accentSoft: colors.apricotGlow,
  onAccent: colors.onBrand,
  success: '#86D3A0',
  danger: colors.danger,
  scrim: colors.scrim,
} as const;

export const workoutTokens = workoutColors;

export const workoutRadius = {
  none: 0,
  dot: 2,
  bar: 3,
  indicator: 4,
  badge: 11,
  control: 12,
  input: radius.input,
  row: 16,
  circleSmall: 17,
  chip: radius.chip,
  card: radius.card,
  circleMedium: 22,
  cardLg: radius.heroCard,
  button: radius.button,
  sheet: radius.sheet,
  circleLarge: 32,
  full: 999,
} as const;
