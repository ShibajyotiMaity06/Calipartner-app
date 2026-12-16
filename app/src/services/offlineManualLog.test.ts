import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { migrations } from '@/db/migrations';
import type { LocalDb, RemoteWrite } from './accountDataService';

const state = vi.hoisted(() => ({
  offline: true,
  actor: 'owner-1',
  store: new Map<string, string>(),
  rpc: vi.fn(),
  tables: {} as Record<string, Record<string, unknown>[]>,
}));

vi.mock('./networkService', () => ({
  isDeviceOffline: async () => state.offline,
}));

vi.mock('@/lib/secureStore', () => ({
  secureStoreAdapter: {
    getItem: async (key: string) => state.store.get(key) ?? null,
    setItem: async (key: string, value: string) => {
      state.store.set(key, value);
    },
    removeItem: async (key: string) => {
      state.store.delete(key);
    },
  },
}));

vi.mock('@/lib/supabase', () => ({
  getSupabase: () => ({
    auth: { getUser: async () => ({ data: { user: { id: state.actor } } }) },
    rpc: state.rpc,
    from: (table: string) => {
      const filters: Record<string, unknown> = {};
      const query = {
        select: () => query,
        eq: (key: string, value: unknown) => {
          filters[key] = value;
          return query;
        },
        order: () => query,
        range: async (start: number, end: number) => ({
          error: null,
          data: (state.tables[table] ?? [])
            .filter((row) => Object.entries(filters).every(([k, v]) => row[k] === v))
            .slice(start, end + 1),
        }),
      };
      return query;
    },
  }),
}));

import { flushOfflineQueue, loadAccountTable, saveRemote } from './accountDataService';
import { clearOfflineWrites, enqueueOfflineWrites, readOfflineWrites } from './offlineQueueService';
import { logWater } from './waterService';
import { logWeight } from './weightService';
import { logWorkoutExercise } from './workoutLogService';

const connections: DatabaseSync[] = [];
function openMemoryDb() {
  const sql = new DatabaseSync(':memory:');
  connections.push(sql);
  for (const m of migrations) sql.exec(m.sql);
  const params = (args: unknown[]) => (Array.isArray(args[0]) ? args[0] : args) as never[];
  const db: LocalDb = {
    runAsync: async (query, ...args) => sql.prepare(query).run(...params(args)),
    getAllAsync: async <T>(query: string, ...args: unknown[]) =>
      sql.prepare(query).all(...params(args)) as T[],
    getFirstAsync: async <T>(query: string, ...args: unknown[]) =>
      (sql.prepare(query).get(...params(args)) ?? null) as T | null,
    withTransactionAsync: async (action) => {
      sql.exec('BEGIN');
      try {
        await action();
        sql.exec('COMMIT');
      } catch (e) {
        sql.exec('ROLLBACK');
        throw e;
      }
    },
  };
  return { sql, db };
}

beforeEach(async () => {
  state.offline = true;
  state.actor = 'owner-1';
  state.store.clear();
  state.tables = {};
  state.rpc.mockReset().mockImplementation(async () => ({ error: null }));
  await clearOfflineWrites('owner-1');
});

afterEach(() => {
  connections.splice(0).forEach((c) => c.close());
});

describe('signed-in logging and recovery of previously queued entries', () => {
  it('rolls back offline weight, water and multi-row workout saves and rejects direct writes', async () => {
    const { db, sql } = openMemoryDb();
    await expect(
      logWeight(db, 'owner-1', 72.4, '2026-12-07', undefined, null, '2026-12-07', 'wt-uuid-1'),
    ).rejects.toThrow('NETWORK_UNAVAILABLE');
    await expect(logWater(db, 'owner-1', 350, '2026-12-07')).rejects.toThrow('NETWORK_UNAVAILABLE');
    await expect(
      logWorkoutExercise(db, {
        userId: 'owner-1',
        localDate: '2026-12-07',
        exerciseName: 'Bench Press',
        durationMinutes: 25,
        sets: [{ reps: 10, weightKg: 60 }],
      }),
    ).rejects.toThrow('NETWORK_UNAVAILABLE');
    await expect(
      saveRemote(db, {
        id: 'fe-uuid-1',
        entity: 'food_entries',
        operation: 'upsert',
        payload: {
          id: 'fe-uuid-1',
          user_id: 'owner-1',
          local_date: '2026-12-07',
          calories: 520,
        },
      }),
    ).rejects.toThrow('NETWORK_UNAVAILABLE');
    expect(sql.prepare('SELECT id FROM local_weight_logs').all()).toEqual([]);
    expect(sql.prepare('SELECT id FROM local_water_logs').all()).toEqual([]);
    expect(sql.prepare('SELECT id FROM local_workouts').all()).toEqual([]);
    expect(sql.prepare('SELECT id FROM local_workout_exercises').all()).toEqual([]);
    expect(sql.prepare('SELECT id FROM local_workout_sets').all()).toEqual([]);
    expect(await readOfflineWrites('owner-1')).toEqual([]);
    state.offline = false;
    expect(await flushOfflineQueue()).toBe(0);
    expect(state.rpc).not.toHaveBeenCalled();
    await logWater(db, 'owner-1', 350, '2026-12-07');
    expect(state.rpc).toHaveBeenCalledTimes(1);
    expect(sql.prepare('SELECT amount_ml FROM local_water_logs').all()).toEqual([
      { amount_ml: 350 },
    ]);
  });

  it('does not start an offline write when the adapter lacks transaction support', async () => {
    const { db, sql } = openMemoryDb();
    delete db.withTransactionAsync;
    await expect(logWater(db, 'owner-1', 350, '2026-12-07')).rejects.toThrow('NETWORK_UNAVAILABLE');
    expect(sql.prepare('SELECT id FROM local_water_logs').all()).toEqual([]);
    expect(state.rpc).not.toHaveBeenCalled();
  });

  it('keeps a legacy queue on RPC failure and retries the original IDs only for its owner', async () => {
    const batch: RemoteWrite[] = ['wt-uuid-1', 'wt-uuid-2'].map((id) => ({
      id,
      entity: 'weight_logs',
      operation: 'upsert',
      payload: { id, user_id: 'owner-1', weight_kg: 72.4 },
    }));
    await enqueueOfflineWrites('owner-1', batch);
    expect(await flushOfflineQueue()).toBe(0);
    state.offline = false;
    state.actor = 'owner-2';
    expect(await flushOfflineQueue(undefined, 'owner-1')).toBe(0);
    expect(state.rpc).not.toHaveBeenCalled();
    state.actor = 'owner-1';
    state.rpc.mockResolvedValueOnce({ error: new Error('request failed') });
    await expect(flushOfflineQueue()).rejects.toThrow('request failed');
    expect(await readOfflineWrites('owner-1')).toEqual(batch);
    expect(await flushOfflineQueue()).toBe(2);
    expect(await flushOfflineQueue()).toBe(0);
    expect(state.rpc).toHaveBeenCalledTimes(2);
    for (const call of state.rpc.mock.calls) {
      expect(call).toEqual(['save_tracking_changes', { p_changes: batch }]);
    }
    expect(await readOfflineWrites('owner-1')).toEqual([]);
  });

  it('flushes pending offline logs before loadAccountTable replaces local cache rows', async () => {
    const { db, sql } = openMemoryDb();
    await enqueueOfflineWrites('owner-1', [
      {
        id: 'wt-uuid-2',
        entity: 'weight_logs',
        operation: 'upsert',
        payload: { id: 'wt-uuid-2', user_id: 'owner-1', weight_kg: 73.1, local_date: '2026-12-07' },
      },
    ]);
    expect(await readOfflineWrites('owner-1')).toHaveLength(1);

    state.offline = false;
    state.tables.weight_logs = [
      {
        id: 'wt-uuid-2',
        user_id: 'owner-1',
        weight_kg: 73.1,
        logged_at: '2026-12-07T08:00:00Z',
        local_date: '2026-12-07',
        notes: null,
        created_at: '2026-12-07T08:00:00Z',
        updated_at: '2026-12-07T08:00:00Z',
        deleted_at: null,
      },
    ];

    await loadAccountTable(db, 'weight_logs', 'owner-1');
    expect(state.rpc).toHaveBeenCalledTimes(1);
    expect(await readOfflineWrites('owner-1')).toEqual([]);
    expect(sql.prepare('SELECT id FROM local_weight_logs').all()).toEqual([{ id: 'wt-uuid-2' }]);
  });
});
