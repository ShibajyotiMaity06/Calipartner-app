import { describe, expect, it } from 'vitest';
import {
  audioExtensionForMime,
  buildQuickNoteSystemPrompt,
  isAllowedAudioMimeType,
  normalizeAudioMimeType,
  parseAndValidateQuickNoteOutput,
} from './quickNote';

describe('quickNote parser and helpers', () => {
  it('parses mixed food, workout, cardio, weight, and water entries cleanly', () => {
    const raw = JSON.stringify({
      items: [
        {
          kind: 'food',
          name: 'Boiled eggs',
          quantity: 2,
          unit: 'piece',
          meal_section: 'breakfast',
          calories: 155,
          protein_g: 13,
          carbs_g: 1,
          fat_g: 11,
        },
        {
          kind: 'workout',
          exercise_name: 'Dumbbell press',
          sets: [
            { reps: 10, weight_kg: 30 },
            { reps: 10, weight_kg: 30 },
            { reps: 8, weight_kg: 30 },
          ],
          duration_minutes: 12,
        },
        {
          kind: 'cardio',
          activity: 'Running',
          duration_minutes: 25,
          distance_km: 4.2,
        },
        { kind: 'weight', weight_kg: 68.45 },
        { kind: 'water', amount_ml: 500 },
      ],
    });

    const result = parseAndValidateQuickNoteOutput(raw, 'lunch');
    expect(result.warnings).toEqual([]);
    expect(result.items).toHaveLength(5);
    expect(result.items[0]).toMatchObject({
      kind: 'food',
      name: 'Boiled eggs',
      meal_section: 'breakfast',
      calories: 155,
    });
    expect(result.items[1]).toMatchObject({
      kind: 'workout',
      exercise_name: 'Dumbbell press',
      duration_minutes: 12,
    });
    expect((result.items[1] as { sets: unknown[] }).sets).toHaveLength(3);
    expect(result.items[2]).toMatchObject({
      kind: 'cardio',
      activity: 'Running',
      duration_minutes: 25,
      distance_km: 4.2,
    });
    expect(result.items[3]).toMatchObject({ kind: 'weight', weight_kg: 68.5 });
    expect(result.items[4]).toMatchObject({ kind: 'water', amount_ml: 500 });
  });

  it('handles markdown code fences and falls back to defaultMealSection', () => {
    const raw = [
      '```json',
      JSON.stringify({
        items: [
          {
            kind: 'food',
            name: 'Idli',
            quantity: 3,
            unit: 'piece',
            meal_section: 'unknown_slot',
            calories: 180,
            protein_g: 6,
            carbs_g: 36,
            fat_g: 1,
          },
        ],
      }),
      '```',
    ].join('\n');

    const result = parseAndValidateQuickNoteOutput(raw, 'dinner');
    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toMatchObject({
      kind: 'food',
      name: 'Idli',
      meal_section: 'dinner',
    });
  });

  it('rejects malformed JSON and out-of-range values safely', () => {
    expect(parseAndValidateQuickNoteOutput('not json at all').items).toEqual([]);

    const badValues = JSON.stringify({
      items: [
        { kind: 'weight', weight_kg: 5 },
        { kind: 'weight', weight_kg: 999 },
        { kind: 'water', amount_ml: 10 },
        { kind: 'water', amount_ml: 50000 },
        { kind: 'cardio', activity: 'Run', duration_minutes: 0 },
        { kind: 'workout', exercise_name: 'Bench', sets: [] },
        { kind: 'food', name: 'Bad', quantity: 0, calories: 100 },
      ],
    });
    const result = parseAndValidateQuickNoteOutput(badValues, 'snacks');
    expect(result.items).toEqual([]);
    expect(result.warnings.length).toBeGreaterThanOrEqual(6);
  });

  it('normalizes and validates audio mime types', () => {
    expect(isAllowedAudioMimeType('audio/m4a')).toBe(true);
    expect(isAllowedAudioMimeType('audio/webm;codecs=opus')).toBe(true);
    expect(isAllowedAudioMimeType('image/png')).toBe(false);
    expect(normalizeAudioMimeType('audio/x-m4a')).toBe('audio/mp4');
    expect(audioExtensionForMime('audio/webm;codecs=opus')).toBe('webm');
    expect(audioExtensionForMime('audio/m4a')).toBe('m4a');
  });

  it('builds prompt including context and untrusted-data safeguard', () => {
    const prompt = buildQuickNoteSystemPrompt({
      defaultMealSection: 'lunch',
      localDate: '2026-12-27',
      units: 'metric',
    });
    expect(prompt).toContain('untrusted data');
    expect(prompt).toContain('lunch');
    expect(prompt).toContain('2026-12-27');
  });
});
