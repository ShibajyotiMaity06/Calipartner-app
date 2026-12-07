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
  AUTH_STORAGE_KEY: 'auth-token',
  sessionStorage: {
    getItem: async () =>
      JSON.stringify({ user: { id: state.actor }, refresh_token: 'refresh-token' }),
  },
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
import { clearOfflineWrites, readOfflineWrites } from './offlineQueueService';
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

describe('offline manual logging and reconnect sync', () => {
  it('saves manual macro/food, weight, water, and workout logs locally offline and flushes idempotently online', async () => {
    const { db, sql } = openMemoryDb();

    await logWeight(db, 'owner-1', 72.4, '2026-12-07', undefined, null, '2026-12-07', 'wt-uuid-1');
    await logWater(db, 'owner-1', 350, '2026-12-07', 'wa-uuid-1');
    await logWorkoutExercise(db, {
      userId: 'owner-1',
      localDate: '2026-12-07',
      exerciseName: 'Bench Press',
      durationMinutes: 25,
      sets: [{ reps: 10, weightKg: 60 }],
    });
    await saveRemote(db, {
      id: 'fe-uuid-1',
      entity: 'food_entries',
      operation: 'upsert',
      payload: {
        id: 'fe-uuid-1',
        user_id: 'owner-1',
        local_date: '2026-12-07',
        calories: 520,
      },
    });

    expect(state.rpc).not.toHaveBeenCalled();
    expect(sql.prepare('SELECT weight_kg FROM local_weight_logs').all()).toEqual([
      { weight_kg: 72.4 },
    ]);
    expect(sql.prepare('SELECT amount_ml FROM local_water_logs').all()).toEqual([
      { amount_ml: 350 },
    ]);
    expect(sql.prepare('SELECT name FROM local_workouts').all()).toEqual([{ name: 'Bench Press' }]);

    const queued = await readOfflineWrites('owner-1');
    expect(queued.map((item) => item.entity)).toEqual([
      'weight_logs',
      'water_logs',
      'workouts',
      'workout_exercises',
      'workout_sets',
      'food_entries',
    ]);

    // Bring internet back -> flush automatically syncs queued writes cleanly
    state.offline = false;
    const flushedCount = await flushOfflineQueue();
    expect(flushedCount).toBe(6);
    expect(state.rpc).toHaveBeenCalledTimes(1);
    const rpcChanges = state.rpc.mock.calls[0]![1].p_changes as RemoteWrite[];
    expect(rpcChanges).toHaveLength(6);
    expect(rpcChanges.find((c) => c.id === 'wt-uuid-1')?.entity).toBe('weight_logs');
    expect(await readOfflineWrites('owner-1')).toEqual([]);
  });

  it('flushes pending offline logs before loadAccountTable replaces local cache rows', async () => {
    const { db, sql } = openMemoryDb();
    await logWeight(db, 'owner-1', 73.1, '2026-12-07', undefined, null, '2026-12-07', 'wt-uuid-2');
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
