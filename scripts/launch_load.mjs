// Run with a dedicated disposable PostgreSQL 17 cluster on loopback.
// Each run creates a fresh database. The cluster must not contain application data.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import pg from 'pg';
import { testAuthSchema, testRoles } from './test_db_bootstrap.mjs';
const users = Array.from({ length: 100 }, () => randomUUID());
const poolSize = 12;
const name = 'cp_launch_' + Date.now();
if (
  process.env.PGHOST !== '127.0.0.1' ||
  process.env.PGUSER !== 'opsbench' ||
  process.env.PGPORT !== '55642'
) {
  throw Error('Use the disposable opsbench cluster on 127.0.0.1:55642');
}
const connection = {
  host: '127.0.0.1',
  user: 'opsbench',
  port: 55642,
  connectionTimeoutMillis: 10000,
};
const root = new pg.Client({ ...connection, database: 'postgres' });
await root.connect();
try {
  const check = (
    await root.query(
      "select current_user as actor,host(inet_server_addr()) as host, current_setting('max_connections') as cap",
    )
  ).rows[0];
  assert.equal(check.actor, 'opsbench');
  assert.equal(check.host, '127.0.0.1');
  console.log('database', name, 'connection limit', check.cap, 'pool', poolSize);
  if (!(await root.query("select 1 from pg_roles where rolname='anon'")).rowCount)
    await root.query(testRoles);
  if (!(await root.query("select 1 from pg_roles where rolname='postgres'")).rowCount)
    await root.query('create role postgres nologin');
  await root.query('create database ' + pg.escapeIdentifier(name));
} finally {
  await root.end();
}
const pool = new pg.Pool({ ...connection, database: name, max: poolSize });
const sql = async (q, args = []) => (await pool.query(q, args)).rows;
const timings = new Map();
let active = 0,
  peak = 0,
  failures = 0;
async function call(user, key, q, args = []) {
  const start = performance.now();
  const c = await pool.connect();
  try {
    await c.query('begin');
    await c.query('set local role authenticated');
    await c.query("select set_config('request.jwt.claims',$1,true)", [
      JSON.stringify({ sub: user, role: 'authenticated' }),
    ]);
    const rows = (await c.query(q, args)).rows;
    await c.query('commit');
    if (key) {
      if (!timings.has(key)) timings.set(key, []);
      timings.get(key).push(performance.now() - start);
    }
    return rows;
  } catch (e) {
    await c.query('rollback');
    throw e;
  } finally {
    c.release();
  }
}
try {
  await pool.query(testAuthSchema);
  const files = (await readdir('supabase/migrations')).filter((f) => f.endsWith('.sql')).sort();
  for (const file of files) await pool.query(await readFile('supabase/migrations/' + file, 'utf8'));
  console.log('migrations', files.length);
  await sql(
    "insert into auth.users(id,email) select u,u::text||'@example.invalid' from unnest($1::uuid[]) u",
    [users],
  );
  await sql(
    "insert into public.profiles(id,username,nickname,date_of_birth,sex,height_cm,timezone) select id,'bench_'||n,'Member '||n,'1995-01-01','male',175,'UTC' from unnest($1::uuid[]) with ordinality as u(id,n)",
    [users],
  );
  await sql(
    "insert into public.entitlements(user_id,tier,status,period_end) select u,'pro','paid',now()+interval '30 days' from unnest($1::uuid[]) u on conflict(user_id) do update set tier='pro',status='paid',period_end=excluded.period_end",
    [users.filter((_, i) => i % 5 === 0)],
  );
  for (let i = 0; i < users.length; i += 5) {
    const room = randomUUID();
    await call(users[i], null, 'select public.create_room_v3($1,$2)', [room, 'Crew ' + i]);
    const [{ code }] = await sql('select code from public.rooms where id=$1', [room]);
    for (let j = 1; j < 5; j++)
      await call(users[i + j], null, 'select public.join_by_code($1)', [code]);
  }
  // Each five-member group forms a ring of real accepted friendships.
  for (let i = 0; i < users.length; i++) {
    const next = users[i % 5 === 4 ? i - 4 : i + 1];
    const id = randomUUID();
    await call(users[i], null, 'select public.send_friend_request($1,$2,$3)', [users[i], id, next]);
    await call(next, null, 'select public.respond_friend_request($1,$2,$3)', [next, id, 'accept']);
    await call(users[i], null, 'select public.get_or_create_direct_thread($1,$2)', [
      next,
      'friends',
    ]);
  }
  await sql('analyze');
  const start = performance.now();
  const outcomes = await Promise.allSettled(
    users.map(async (user, i) => {
      active++;
      peak = Math.max(active, peak);
      try {
        for (let n = 0; n < 3; n++) {
          const id = randomUUID();
          const change = JSON.stringify([
            {
              id,
              entity: 'water_logs',
              operation: 'upsert',
              payload: {
                id,
                user_id: user,
                amount_ml: 200 + i,
                local_date: '2026-12-16',
                logged_at: '2026-12-16T12:00:00Z',
              },
            },
          ]);
          const [rooms, contacts, chats] = await Promise.all([
            call(user, 'squads', 'select public.get_my_rooms() as items'),
            call(user, 'friends', 'select public.get_friend_inbox() as inbox'),
            call(user, 'messages', 'select public.list_direct_threads() as chats'),
          ]);
          assert.equal(rooms[0].items.length, 1);
          assert.equal(contacts[0].inbox.friends.length, 2);
          assert.equal(chats[0].chats.length, 2);
          await call(user, 'save', 'select public.save_tracking_changes($1::jsonb)', [change]);
          await call(user, 'retry', 'select public.save_tracking_changes($1::jsonb)', [change]);
          const rows = await call(
            user,
            'read',
            'select user_id,amount_ml from public.water_logs where local_date=$1',
            ['2026-12-16'],
          );
          assert.equal(rows.length, n + 1);
          assert.ok(rows.every((row) => row.user_id === user && row.amount_ml === 200 + i));
        }
      } finally {
        active--;
      }
    }),
  );
  const elapsed = (performance.now() - start) / 1000;
  const errors = outcomes.filter((x) => x.status === 'rejected');
  failures = errors.length;
  let calls = 0;
  for (const [key, series] of timings) {
    series.sort((a, b) => a - b);
    calls += series.length;
    const p = (n) => Math.ceil(series[Math.ceil((series.length * n) / 100) - 1]);
    console.log(
      key,
      series.length,
      'p50',
      p(50),
      'p95',
      p(95),
      'p99',
      p(99),
      'ms including pool wait',
    );
  }
  console.log({
    peak,
    failures,
    calls,
    seconds: +elapsed.toFixed(2),
    transactionsPerSecond: Math.round(calls / elapsed),
  });
  if (failures) throw errors[0].reason;
  assert.equal(calls, 1800);
  assert.equal((await sql('select count(*)::int n from public.water_logs'))[0].n, 300);
  console.log(
    'PASS 100 simultaneous clients, 20 squads, 300 unique entries after 600 saves, isolated reads',
  );
} finally {
  await pool.end();
}
