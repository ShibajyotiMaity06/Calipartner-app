import { beforeEach, describe, expect, it, vi } from 'vitest';
import { WORKOUT_PROGRAMS_SEED } from '@calipartner/core';
import {
  claimProFreeProgram,
  fetchWorkoutPrograms,
  fetchProgramEnrollments,
  startProgramEnrollment,
  completeProgramSession,
} from './workoutCommerceService';

const client = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn() }));
vi.mock('@/lib/supabase', () => ({ getSupabase: () => client }));
vi.mock('react-native', () => ({ Platform: { OS: 'web' } }));
vi.mock('@/i18n', () => ({ t: (key: string) => key, getLocale: () => 'en' }));
vi.mock('./foodService', () => ({ generateClientUuid: () => 'client-uuid' }));
vi.mock('./dodoService', () => ({ navigateToCheckout: vi.fn() }));
vi.mock('./webBillingService', () => ({ loadRazorpay: vi.fn() }));

const program = { ...WORKOUT_PROGRAMS_SEED[0]!, unlocked: true, unlocked_source: 'web' };
const enrollment = {
  id: 'id',
  program_id: program.id,
  user_id: 'A',
  completed_session_keys: [],
  program_snapshot: { id: program.id, phases: [{ name: 'private' }] },
};
function query(data: unknown) {
  const chain = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    is: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    data,
  };
  return chain;
}
describe('workout program authorization', () => {
  beforeEach(() => vi.resetAllMocks());
  it('requests only store metadata and filters revoked purchases', async () => {
    const catalog = query([{ ...program, program_payload: enrollment.program_snapshot }]);
    const access = query([{ program_id: program.id, source: 'web' }]);
    client.from.mockReturnValueOnce(catalog).mockReturnValueOnce(access);
    const rows = await fetchWorkoutPrograms('A');
    expect(catalog.select.mock.calls[0]?.[0]).not.toMatch(/\*|payload|days_json|phases/);
    expect(access.eq).toHaveBeenCalledWith('user_id', 'A');
    expect(access.is).toHaveBeenCalledWith('revoked_at', null);
    expect(rows[0]?.unlocked).toBe(true);
    expect(JSON.stringify(rows)).not.toContain('private');
    client.from.mockReturnValueOnce(catalog).mockReturnValueOnce(query([]));
    expect((await fetchWorkoutPrograms('B'))[0]?.unlocked).toBe(false);
  });
  it('requires a current unlock and a matching server response even for returning owners', async () => {
    await expect(
      startProgramEnrollment({ ...program, unlocked: false }, undefined, 'A'),
    ).rejects.toThrow();
    expect(client.rpc).not.toHaveBeenCalled();
    client.rpc
      .mockResolvedValueOnce({ data: enrollment })
      .mockResolvedValueOnce({ data: null, error: { message: 'revoked' } })
      .mockResolvedValueOnce({ data: enrollment });
    await expect(startProgramEnrollment(program, undefined, 'A')).resolves.toMatchObject(
      enrollment,
    );
    await expect(startProgramEnrollment(program, undefined, 'A')).rejects.toThrow();
    await expect(startProgramEnrollment(program, undefined, 'B')).rejects.toThrow();
    client.from.mockReturnValueOnce(query([enrollment]));
    await expect(fetchProgramEnrollments('B')).rejects.toThrow();
    await expect(fetchProgramEnrollments()).resolves.toEqual([]);
  });
  it('does not treat a missing claim or a rejected completion as progress', async () => {
    client.rpc
      .mockResolvedValueOnce({ data: { unlocked: false } })
      .mockResolvedValueOnce({ data: enrollment });
    await expect(claimProFreeProgram(program.id)).rejects.toThrow();
    await expect(completeProgramSession(program.id, 'w1-d1', 1, false, 'A')).rejects.toThrow();
  });
});
