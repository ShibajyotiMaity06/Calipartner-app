import { describe, it, expect } from 'vitest';
import { type, typeHindi, getTypeStyle } from '../tokens/type';
import { onboardingType } from '../tokens/onboarding';

import { fonts, type as v1 } from '../v1/theme';

describe('Shared app and onboarding typography', () => {
  it('uses v1 static fonts for every English role, including compact and onboarding views', () => {
    for (const [variant, spec] of Object.entries(type)) {
      expect(Object.values(fonts)).toContain(spec.fontFamily);
      expect(onboardingType[variant as keyof typeof type]).toEqual(spec);
    }
    expect(v1.titleS).toMatchObject(type.title1);
    expect(v1.body).toMatchObject(type.body);
    expect(v1.buttonM).toMatchObject(type.button);
    expect(v1.rowTitle).toMatchObject(type.heading);
    for (const spec of [type.numeralXL, type.numeralL, type.numeralM, type.pickerValue]) {
      expect(spec.fontFamily).toBe(fonts.display);
      expect(spec.fontVariant).toContain('tabular-nums');
    }
  });

  it('includes all required type scale variants', () => {
    const requiredVariants = [
      'numeralXL',
      'numeralL',
      'numeralM',
      'title1',
      'title2',
      'heading',
      'body',
      'bodyS',
      'label',
      'micro',
      'button',
    ] as const;

    for (const v of requiredVariants) {
      expect(type[v]).toBeDefined();
      expect(type[v].fontSize).toBeGreaterThan(0);
      expect(type[v].lineHeight).toBeGreaterThan(0);
      expect(type[v].fontFamily).toBeDefined();
    }
  });

  it('scales Hindi line height by 1.15 to avoid clipping matras', () => {
    expect(typeHindi.body.lineHeight).toBe(Math.round(type.body.lineHeight * 1.15));
    expect(typeHindi.heading.lineHeight).toBe(Math.round(type.heading.lineHeight * 1.15));
    expect(typeHindi.body.fontFamily).toBe('AnekDevanagari_400');
    expect(typeHindi.heading.fontFamily).toBe('AnekDevanagari_600');
    // Numerals use the same tabular display face
    expect(typeHindi.numeralXL.fontFamily).toBe(fonts.display);
  });

  it('getTypeStyle correctly switches for Hindi', () => {
    expect(getTypeStyle('body', false).fontFamily).toBe(fonts.regular);
    expect(getTypeStyle('body', true).fontFamily).toBe('AnekDevanagari_400');
  });
});
