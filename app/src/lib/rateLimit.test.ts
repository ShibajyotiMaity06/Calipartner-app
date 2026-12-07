import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createActionGuard, resetActionRateLimit, runWithActionRateLimit } from './rateLimit';

describe('rateLimit guards', () => {
  beforeEach(() => {
    resetActionRateLimit();
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-07T10:00:00Z'));
  });

  it('blocks rapid duplicate calls within the cooldown window and allows calls after cooldown', async () => {
    const guard = createActionGuard(500);
    const fn = vi.fn(async () => 'ok');

    expect(await guard(fn)).toBe('ok');
    expect(await guard(fn)).toBeUndefined();
    expect(fn).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(550);
    expect(await guard(fn)).toBe('ok');
    expect(fn).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });

  it('prevents concurrent overlapping execution for keyed actions', async () => {
    let finish!: () => void;
    const action = vi.fn(
      () =>
        new Promise<string>((resolve) => {
          finish = () => resolve('done');
        }),
    );

    const first = runWithActionRateLimit('paywall.checkout', 1000, action);
    const second = runWithActionRateLimit('paywall.checkout', 1000, action);
    expect(await second).toBeUndefined();
    expect(action).toHaveBeenCalledTimes(1);

    finish();
    expect(await first).toBe('done');
    vi.useRealTimers();
  });
});
