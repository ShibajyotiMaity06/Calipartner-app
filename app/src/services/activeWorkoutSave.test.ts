import { EXERCISE_CATALOG } from '@calipartner/core';
import { expect, it, vi } from 'vitest';
import { workoutRedesignService as workouts } from './workoutRedesignService';

const mock = vi.hoisted(() => ({ rpc: vi.fn(), changed: vi.fn() }));
vi.mock('@/lib/supabase', () => ({
  getSupabase: () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'owner' } } }) },
    from: () => ({ select: () => ({ in: async () => ({ data: [] }) }) }),
    rpc: mock.rpc,
  }),
}));
vi.mock('./networkService', () => ({ isDeviceOffline: async () => false }));
vi.mock('./workoutEvents', () => ({ workoutEvents: { emitChange: mock.changed } }));

it('keeps the active workout on rejection and retries the complete session with identical row IDs', async () => {
  mock.rpc.mockResolvedValue({ error: null });
  const session = await workouts.startEmptyWorkout('2026-12-15');
  const added = await workouts.addExercisesToSession(session.id, [EXERCISE_CATALOG[0]!]);
  expect(added[0]?.sets).toHaveLength(1);
  expect(mock.rpc.mock.lastCall?.[1].p_changes[0].payload.exercise_id).toBeNull();
  const extra = await workouts.addSetToSessionExercise(session.id, added[0]!.id);
  expect(extra?.set_number).toBe(2);
  const range = { started_at: '2026-12-15T10:00:00.000Z', ended_at: '2026-12-15T10:32:00.000Z' };
  await workouts.tickSet(added[0]!.sets[0]!.id, true, 12, null);
  mock.rpc.mockResolvedValueOnce({ error: new Error('network') });
  await expect(workouts.finishSession(session.id, 7, true, range)).rejects.toThrow('network');
  expect(mock.changed).not.toHaveBeenCalled();
  expect((await workouts.fetchActiveSession())?.id).toBe(session.id);
  const failed = mock.rpc.mock.lastCall?.[1].p_changes;
  await workouts.finishSession(session.id, 7, true, range);
  expect(mock.changed).toHaveBeenCalledOnce();
  const rows = mock.rpc.mock.lastCall?.[1].p_changes;
  expect(rows.map((r: { id: string }) => r.id)).toEqual(failed.map((r: { id: string }) => r.id));
  expect(rows[0].payload).toMatchObject({ ...range, duration_minutes: 32, status: 'completed' });
  expect(rows[3].id).toBe(extra?.id);
  expect(rows[2].payload).toMatchObject({ completed: true, reps: 12 });
});
