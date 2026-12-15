import { it, expect } from 'vitest';
import { convertPortion } from './food';
const food = {
  serving_units: [
    { unit: 'bowl', grams: 180 },
    { unit: 'spoon', grams: 15 },
  ],
};
it('preserves a serving across grams and custom units', () => {
  expect(convertPortion(food, 1.5, 'bowl', 'g')).toBe(270);
  expect(convertPortion(food, 270, 'g', 'bowl')).toBe(1.5);
  expect(convertPortion(food, 1.5, 'bowl', 'spoon')).toBe(18);
  expect(convertPortion(food, 1, 'g', 'bowl')).toBeCloseTo(1 / 180, 8);
});
it('rejects malformed portions', () => {
  for (const amount of [NaN, Infinity, 0, -1])
    expect(() => convertPortion(food, amount, 'g', 'bowl')).toThrow('INVALID_PORTION');
});
