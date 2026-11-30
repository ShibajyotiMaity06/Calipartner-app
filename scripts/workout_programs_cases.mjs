import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

export async function runWorkoutProgramsTests(db) {
  const freeUser = randomUUID();
  const proUser = randomUUID();
  const claimId = randomUUID();
  const orderRebuild = randomUUID();
  const orderProgram = randomUUID();

  await db.exec('reset role');
  await db.query(
    `insert into auth.users(id, email) values
       ($1, 'free-prog@test.local'),
       ($2, 'pro-prog@test.local')
     on conflict (id) do nothing`,
    [freeUser, proUser],
  );
  await db.query(
    `insert into public.entitlements(user_id, tier, status, source, period_end) values
       ($1, 'free', 'paid', 'none', null),
       ($2, 'pro', 'paid', 'apple', now() + interval '30 days')
     on conflict (user_id) do update set tier = excluded.tier, status = excluded.status, period_end = excluded.period_end`,
    [freeUser, proUser],
  );

  const asAuth = async (uid) => {
    await db.exec('reset role');
    await db.query("select set_config('request.jwt.claims', $1, false)", [
      JSON.stringify({ sub: uid }),
    ]);
    await db.exec('set role authenticated');
  };

  // 1. Seeded catalog readable by authenticated, non-writable
  await asAuth(freeUser);
  const { rows: progs } = await db.query(
    'select id, title from public.workout_programs order by sort_order',
  );
  assert.ok(progs.length >= 4);
  assert.equal(progs[0].id, 'abs-8w');
  await assert.rejects(() =>
    db.query(
      "insert into public.user_program_unlocks(id, user_id, program_id, source) values ($1, $2, 'abs-8w', 'pro_free')",
      [randomUUID(), freeUser],
    ),
  );
  await assert.rejects(() =>
    db.query(
      "insert into public.workout_commerce_orders(id, user_id, kind, target_id, provider, currency, amount) values ($1, $2, 'rebuild_pack_3', 'rebuild_pack_3', 'razorpay', 'INR', 19900)",
      [randomUUID(), freeUser],
    ),
  );

  // 2. Pro free program claim gate + idempotency + one-time cap
  await asAuth(freeUser);
  await assert.rejects(
    () => db.query('select public.claim_pro_free_program($1, $2)', [claimId, 'abs-8w']),
    /PRO_REQUIRED/,
  );

  await asAuth(proUser);
  const firstClaim = await db.query('select public.claim_pro_free_program($1, $2) as res', [
    claimId,
    'abs-8w',
  ]);
  assert.equal(firstClaim.rows[0].res.unlocked, true);
  const retryClaim = await db.query('select public.claim_pro_free_program($1, $2) as res', [
    claimId,
    'abs-8w',
  ]);
  assert.equal(retryClaim.rows[0].res.already_unlocked, true);
  await assert.rejects(
    () => db.query('select public.claim_pro_free_program($1, $2)', [randomUUID(), 'posture-8w']),
    /PRO_FREE_PROGRAM_USED/,
  );

  // 3. Service role only commerce checkout + webhook grant + refund revocation
  await assert.rejects(() =>
    db.query(
      "select public.reserve_workout_commerce_checkout($1, $2, 'rebuild_pack_3', 'rebuild_pack_3', 'razorpay', 'workout_rebuild_pack_3', 'INR', 19900)",
      [orderRebuild, freeUser],
    ),
  );

  await db.exec('reset role');
  await db.exec('set role service_role');
  await db.query(
    "select public.reserve_workout_commerce_checkout($1, $2, 'rebuild_pack_3', 'rebuild_pack_3', 'razorpay', 'workout_rebuild_pack_3', 'INR', 19900)",
    [orderRebuild, freeUser],
  );
  await db.query(
    "update public.workout_commerce_orders set provider_ref = 'order_1' where id = $1",
    [orderRebuild],
  );
  await db.query(
    "select public.apply_workout_commerce_event($1, 'razorpay', 'order_1', 'pay_1', false)",
    [orderRebuild],
  );
  // Idempotent replay does not double-credit
  await db.query(
    "select public.apply_workout_commerce_event($1, 'razorpay', 'order_1', 'pay_1', false)",
    [orderRebuild],
  );
  const stateAfterPay = await db.query(
    'select rebuild_credits from public.ai_plan_state where user_id = $1',
    [freeUser],
  );
  assert.equal(stateAfterPay.rows[0].rebuild_credits, 3);

  await db.query(
    "select public.apply_workout_commerce_event($1, 'razorpay', 'order_1', 'pay_1', true)",
    [orderRebuild],
  );
  const stateAfterRefund = await db.query(
    'select rebuild_credits from public.ai_plan_state where user_id = $1',
    [freeUser],
  );
  assert.equal(stateAfterRefund.rows[0].rebuild_credits, 0);

  await db.query(
    "select public.reserve_workout_commerce_checkout($1, $2, 'program_unlock', 'posture-8w', 'dodo', 'pdt_posture', 'USD', 299)",
    [orderProgram, freeUser],
  );
  await db.query("update public.workout_commerce_orders set provider_ref = 'cs_1' where id = $1", [
    orderProgram,
  ]);
  await db.query(
    "select public.apply_workout_commerce_event($1, 'dodo', 'cs_1', 'pay_dodo_1', false)",
    [orderProgram],
  );

  await asAuth(freeUser);
  const unlocks = await db.query(
    'select program_id, source from public.user_program_unlocks where user_id = $1',
    [freeUser],
  );
  assert.equal(unlocks.rows.length, 1);
  assert.equal(unlocks.rows[0].program_id, 'posture-8w');

  console.log('PASS Workout programs, unlocks, commerce & rebuild credits RLS/RPC checks');
  console.log('Workout programs database tests: 5 passed, 0 failed');
}
