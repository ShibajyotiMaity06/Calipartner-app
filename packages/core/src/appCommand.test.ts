import { describe, expect, it } from 'vitest';
import {
  buildAppCommandSystemPrompt,
  detectBackToTodayCommand,
  detectLogCodeword,
  enumerateIsoDates,
  formatCommandDateLabel,
  isValidIsoDate,
  parseAndValidateAppCommandOutput,
} from './appCommand';

describe('appCommand core parser and validator', () => {
  it('detects the explicit log codeword and strips it cleanly', () => {
    expect(detectLogCodeword('log 2 eggs and toast')).toEqual({
      isLog: true,
      strippedText: '2 eggs and toast',
    });
    expect(detectLogCodeword('Log: bench press 3 sets 60kg')).toEqual({
      isLog: true,
      strippedText: 'bench press 3 sets 60kg',
    });
    expect(detectLogCodeword('log, 500 ml water')).toEqual({
      isLog: true,
      strippedText: '500 ml water',
    });
  });

  it('does not treat navigation or login phrases as the log codeword', () => {
    expect(detectLogCodeword('I want to see my workouts on 12 December 2026').isLog).toBe(false);
    expect(detectLogCodeword('open log menu').isLog).toBe(false);
    expect(detectLogCodeword('log sheet').isLog).toBe(false);
    expect(detectLogCodeword('login').isLog).toBe(false);
    expect(detectLogCodeword('log in').isLog).toBe(false);
    expect(detectLogCodeword('log').isLog).toBe(false);
  });

  it('validates real calendar dates strictly', () => {
    expect(isValidIsoDate('2026-12-12')).toBe(true);
    expect(isValidIsoDate('2026-02-29')).toBe(false);
    expect(isValidIsoDate('2024-02-29')).toBe(true);
    expect(isValidIsoDate('not-a-date')).toBe(false);
    expect(formatCommandDateLabel('2026-12-12')).toBe('12 Dec 2026');
  });

  it('parses open_workouts with a specific date and builds a readable label', () => {
    const parsed = parseAndValidateAppCommandOutput(
      '```json\n{"action":"open_workouts","date":"2026-12-12"}\n```',
    );
    expect(parsed).toEqual({
      command: { action: 'open_workouts', date: '2026-12-12', view: 'history' },
      label: 'Workouts · 12 Dec 2026',
    });
  });

  it('rejects unknown actions, invalid dates, and invalid enum fields safely', () => {
    expect(parseAndValidateAppCommandOutput('{"action":"delete_account"}').command.action).toBe(
      'unknown',
    );
    expect(
      parseAndValidateAppCommandOutput('{"action":"open_progress","tab":"invalid","range":"90d"}'),
    ).toEqual({
      command: { action: 'open_progress', range: '90d' },
      label: 'Progress · 90d',
    });
    expect(
      parseAndValidateAppCommandOutput(
        '{"action":"open_diary","date":"2026-02-31","meal_section":"dinner"}',
      ),
    ).toEqual({
      command: { action: 'open_diary', meal_section: 'dinner' },
      label: 'Dinner',
    });
  });

  it('supports ask_coach and log_note fallbacks and builds system prompt with date and timezone', () => {
    expect(
      parseAndValidateAppCommandOutput(
        '{"action":"ask_coach","prompt":"What should I eat for dinner with 400 kcal left?"}',
      ),
    ).toEqual({
      command: {
        action: 'ask_coach',
        prompt: 'What should I eat for dinner with 400 kcal left?',
      },
      label: 'AI coach',
    });
    const parsed = parseAndValidateAppCommandOutput(
      '{"action":"log_note","note_text":"500 ml water"}',
    );
    expect(parsed).toEqual({
      command: { action: 'log_note', note_text: '500 ml water' },
      label: 'Quick note',
    });
    const prompt = buildAppCommandSystemPrompt({
      todayDate: '2026-12-27',
      timezone: 'Asia/Kolkata',
    });
    expect(prompt).toContain('2026-12-27');
    expect(prompt).toContain('Asia/Kolkata');
    expect(prompt).toContain('open_workouts');
    expect(prompt).toContain('show_insight');
  });

  it('detects "come back to today" deterministically without touching workouts', () => {
    expect(detectBackToTodayCommand('come back to today', '2026-12-27')).toEqual({
      command: { action: 'open_diary', date: '2026-12-27' },
      label: 'Today · 27 Dec 2026',
    });
    expect(detectBackToTodayCommand('go back to today', '2026-12-27')?.command).toEqual({
      action: 'open_diary',
      date: '2026-12-27',
    });
    expect(detectBackToTodayCommand('show workouts today', '2026-12-27')).toBeNull();
    expect(detectBackToTodayCommand('what did I eat today', '2026-12-27')).toBeNull();
  });

  it('parses show_insight for single days and custom multi-day ranges', () => {
    expect(
      parseAndValidateAppCommandOutput(
        '{"action":"show_insight","start_date":"2026-12-26","end_date":"2026-12-27","focus":"progress"}',
      ),
    ).toEqual({
      command: {
        action: 'show_insight',
        start_date: '2026-12-26',
        end_date: '2026-12-27',
        focus: 'progress',
      },
      label: 'Summary · 2 days',
    });
    expect(
      parseAndValidateAppCommandOutput(
        '{"action":"show_insight","start_date":"2026-12-26","focus":"meals"}',
      ),
    ).toEqual({
      command: {
        action: 'show_insight',
        start_date: '2026-12-26',
        end_date: '2026-12-26',
        focus: 'meals',
      },
      label: 'Meals · 26 Dec 2026',
    });
    expect(enumerateIsoDates('2026-12-27', '2026-12-26')).toEqual(['2026-12-26', '2026-12-27']);
  });
});
