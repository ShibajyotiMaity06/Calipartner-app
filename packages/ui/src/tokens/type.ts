import { fonts, type as v1 } from '../v1/theme';

export interface TextStyleToken {
  readonly fontFamily: string;
  readonly fontSize: number;
  readonly lineHeight: number;
  readonly fontVariant?: readonly ['tabular-nums'];
}

// Color is resolved by the current theme. Do not spread v1 surface colors into inputs.
function role({ fontFamily, fontSize, lineHeight }: TextStyleToken) {
  return { fontFamily, fontSize, lineHeight };
}

function numberRole(spec: TextStyleToken) {
  return { ...role(spec), fontVariant: ['tabular-nums'] as const };
}

// Keep compact layout sizes while using the same static faces as v1 screens.
export const type = {
  splashTitle: role(v1.titleM),
  pickerValue: { ...numberRole(v1.numL), fontSize: 42, lineHeight: 52 },
  numeralXL: { ...numberRole(v1.numL), fontSize: 42, lineHeight: 48 },
  numeralL: { ...numberRole(v1.numM), lineHeight: 36 },
  numeralM: { ...numberRole(v1.numS), fontSize: 19, lineHeight: 24 },
  title1: role(v1.titleS),
  title2: { ...role(v1.titleS), fontSize: 20, lineHeight: 26 },
  heading: role(v1.rowTitle),
  body: role(v1.body),
  bodyS: { ...role(v1.body), fontSize: 14, lineHeight: 20 },
  label: role(v1.label),
  micro: role(v1.micro),
  button: role(v1.buttonM),
} as const;

export type TypeVariant = keyof typeof type;

function hindi(variant: TypeVariant, fontFamily: string): TextStyleToken {
  const spec = type[variant];
  return {
    fontFamily,
    fontSize: spec.fontSize,
    lineHeight: Math.round(spec.lineHeight * 1.15),
  };
}

export const typeHindi: Record<TypeVariant, TextStyleToken> = {
  splashTitle: hindi('splashTitle', 'AnekDevanagari_600'),
  pickerValue: type.pickerValue,
  numeralXL: type.numeralXL,
  numeralL: type.numeralL,
  numeralM: type.numeralM,
  title1: hindi('title1', 'AnekDevanagari_600'),
  title2: hindi('title2', 'AnekDevanagari_600'),
  heading: hindi('heading', 'AnekDevanagari_600'),
  body: hindi('body', 'AnekDevanagari_400'),
  bodyS: hindi('bodyS', 'AnekDevanagari_400'),
  label: hindi('label', 'AnekDevanagari_500'),
  micro: hindi('micro', 'AnekDevanagari_500'),
  button: hindi('button', 'AnekDevanagari_600'),
};

export function getTypeStyle(variant: TypeVariant, isHindi = false): TextStyleToken {
  return isHindi ? typeHindi[variant] : type[variant];
}

export const latinFonts = fonts;
