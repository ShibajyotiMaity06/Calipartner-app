import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

export async function runWorkoutProgramsTests(db) {
  const uid = (i) => `c1000000-0000-4000-8000-${String(i).padStart(12, '0')}`;
  const admin = () => db.exec("reset role;select set_config('request.jwt.claims','',false)");
  const asUser = async (i) => {
    await admin();
    await db.query("select set_config('request.jwt.claims',$1,false)", [
      JSON.stringify({ sub: uid(i), role: 'authenticated' }),
    ]);
    await db.exec('set role authenticated');
  };

  let passed = 0;
  const test = async (name, fn) => {
    await fn();
    passed++;
    console.log(`PASS ${name}`);
  };
  const reject = async (sql, args, pattern) => {
    await db.exec('savepoint wp_sp');
    try {
      await db.query(sql, args);
      await db.exec('release savepoint wp_sp');
      assert.fail(`Expected rejection matching ${pattern}`);
    } catch (err) {
      await db.exec('rollback to savepoint wp_sp; release savepoint wp_sp');
      assert.match(err instanceof Error ? err.message : String(err), pattern);
    }
  };

  // Fixture profiles use UTC, even on hosts where current_date is still yesterday.
  await db.exec("begin;set local time zone 'UTC'");
  try {
    await admin();
    for (let i = 1; i <= 3; i++) {
      await db.query('insert into auth.users(id,email) values($1,$2)', [
        uid(i),
        `wp${i}@example.com`,
      ]);
      await db.query(
        "insert into public.profiles(id,username,nickname,date_of_birth,sex,height_cm,timezone) values($1,$2,$3,'1996-06-15','male',178,'UTC')",
        [uid(i), `wp_user_${i}`, `WP User ${i}`],
      );
      await db.query(
        "insert into public.goal_profiles(user_id,goal,activity_level,current_weight_kg,weekly_rate_kg,daily_calorie_target,protein_grams,fat_grams,carb_grams,bmr,tdee) values($1,'cut','moderate',75,0.5,2200,160,70,230,1750,2600)",
        [uid(i)],
      );
    }

    await db.query(
      "insert into public.entitlements(user_id,tier,status,period_end) values($1,'pro','paid',now()+interval '1 year')",
      [uid(1)],
    );

    await test('Seeded catalog matches workout_programs.json with versioning & $4 / ₹199 pricing', async () => {
      await asUser(1);
      const { rows: progs } = await db.query(
        'select id, title, weeks_count, days_per_week, price_inr, price_usd, version from public.workout_programs where is_active = true order by sort_order',
      );
      assert.equal(progs.length, 3);
      assert.deepEqual(
        progs.map((p) => p.id),
        ['abs-8-week', 'boulder-shoulders-12-week', 'lean-16-week'],
      );
      for (const p of progs) {
        assert.equal(p.price_inr, 19900);
        assert.equal(p.price_usd, 400);
        assert.equal(p.version, 1);
      }
      for (const column of ['program_payload', 'days_payload', '*']) {
        await reject(
          'select ' + column + ' from public.workout_programs',
          [],
          /permission denied/i,
        );
      }
      await admin();
      const raw = await db.query(
        'select program_payload from public.workout_programs where is_active',
      );
      assert.ok(raw.rows.every((p) => p.program_payload.phases.length === 3));
      await asUser(1);
    });

    await test('Pro free program claim unlocks 1st program free and denies 2nd claim', async () => {
      await asUser(2); // Free user
      await reject(
        'select public.claim_pro_free_program($1, $2)',
        [randomUUID(), 'abs-8-week'],
        /PRO_REQUIRED/,
      );

      await asUser(1); // Pro user
      const claimId = randomUUID();
      const first = (
        await db.query('select public.claim_pro_free_program($1, $2) as res', [
          claimId,
          'abs-8-week',
        ])
      ).rows[0].res;
      assert.equal(first.unlocked, true);

      // Idempotent retry on same program returns already_unlocked
      const replay = (
        await db.query('select public.claim_pro_free_program($1, $2) as res', [
          randomUUID(),
          'abs-8-week',
        ])
      ).rows[0].res;
      assert.equal(replay.already_unlocked, true);

      // Second distinct program cannot also be claimed free
      await reject(
        'select public.claim_pro_free_program($1, $2)',
        [randomUUID(), 'boulder-shoulders-12-week'],
        /PRO_FREE_PROGRAM_USED/,
      );

      // Direct client write into user_program_unlocks blocked by RLS
      await reject(
        "insert into public.user_program_unlocks(id, user_id, program_id, source) values ($1, $2, 'lean-16-week', 'pro_free')",
        [randomUUID(), uid(1)],
        /permission denied|row-level security/i,
      );
    });

    await test('Commerce checkout settlement unlocks discounted 2nd program ($2.80) and revokes on refund', async () => {
      await admin();
      const orderId = randomUUID();
      await db.query(
        "select public.reserve_workout_commerce_checkout($1, $2, 'program_unlock', 'boulder-shoulders-12-week', 'dodo', 'program_boulder_shoulders_12_week', 'USD', 280)",
        [orderId, uid(1)],
      );
      await db.query(
        "update public.workout_commerce_orders set provider_ref = 'sess_boulder_1', state = 'ready' where id = $1",
        [orderId],
      );
      await db.query(
        "select public.apply_workout_commerce_event($1, 'dodo', 'sess_boulder_1', 'pay_boulder_1', false)",
        [orderId],
      );

      const unlocks = await db.query(
        "select program_id, amount_minor from public.user_program_unlocks where user_id = $1 and program_id = 'boulder-shoulders-12-week' and revoked_at is null",
        [uid(1)],
      );
      assert.equal(unlocks.rows.length, 1);
      assert.equal(unlocks.rows[0].amount_minor, 280);

      await asUser(1);
      const purchased = (
        await db.query(
          "select public.start_program_enrollment($1,'boulder-shoulders-12-week',$2) as enrollment",
          [randomUUID(), '2026-12-17'],
        )
      ).rows[0].enrollment;
      assert.ok(purchased.program_snapshot.phases[0].day_templates.length > 0);
      await admin();
      // Refund revokes access cleanly
      await db.query(
        "select public.apply_workout_commerce_event($1, 'dodo', 'sess_boulder_1', 'pay_boulder_1', true)",
        [orderId],
      );
      const afterRefund = await db.query(
        "select id from public.user_program_unlocks where user_id = $1 and program_id = 'boulder-shoulders-12-week' and revoked_at is null",
        [uid(1)],
      );
      assert.equal(afterRefund.rows.length, 0);
      await asUser(1);
      assert.equal(
        (
          await db.query(
            "select program_snapshot from public.user_program_enrollments where program_id='boulder-shoulders-12-week'",
          )
        ).rows.length,
        0,
      );
      await reject(
        "select public.complete_program_session('boulder-shoulders-12-week','w1-d1',1,false)",
        [],
        /PROGRAM_LOCKED/,
      );
      await reject(
        "select public.start_program_enrollment($1,'boulder-shoulders-12-week')",
        [randomUUID()],
        /PROGRAM_LOCKED/,
      );
    });

    await test('Version-pinned enrollment isolates mid-program users from catalog edits & tracks progress idempotently', async () => {
      await asUser(1);
      // Locked program cannot be started
      await reject(
        'select public.start_program_enrollment($1, $2, $3)',
        [randomUUID(), 'lean-16-week', '2026-12-07'],
        /PROGRAM_LOCKED/,
      );

      // Start unlocked abs-8-week
      const enrolled = (
        await db.query('select public.start_program_enrollment($1, $2, $3) as row', [
          randomUUID(),
          'abs-8-week',
          '2026-12-07',
        ])
      ).rows[0].row;
      assert.equal(enrolled.program_version, 1);
      assert.equal(enrolled.program_snapshot.duration_weeks, 8);

      // Simulate admin catalog upgrade to version 2 (e.g. changing duration_weeks to 10)
      await admin();
      await db.query(
        "update public.workout_programs set version = 2, weeks_count = 10, program_payload = jsonb_set(program_payload, '{duration_weeks}', '10'::jsonb) where id = 'abs-8-week'",
      );

      // Re-reading or completing session on user 1 preserves v1 snapshot!
      await asUser(1);
      const afterDone = (
        await db.query('select public.complete_program_session($1, $2, $3, $4) as row', [
          'abs-8-week',
          'w1-d1',
          1,
          false,
        ])
      ).rows[0].row;
      assert.equal(afterDone.program_version, 1);
      assert.equal(afterDone.program_snapshot.duration_weeks, 8);
      assert.deepEqual(afterDone.completed_session_keys, ['w1-d1']);

      // Retry replay does not duplicate w1-d1
      const afterReplay = (
        await db.query('select public.complete_program_session($1, $2, $3, $4) as row', [
          'abs-8-week',
          'w1-d1',
          2,
          false,
        ])
      ).rows[0].row;
      assert.deepEqual(afterReplay.completed_session_keys, ['w1-d1']);
      assert.equal(afterReplay.current_week, 2);

      // Outsider user 2 cannot see or complete user 1 enrollment
      await asUser(2);
      assert.equal(
        (
          await db.query('select * from public.user_program_enrollments where user_id = $1', [
            uid(1),
          ])
        ).rows.length,
        0,
      );
      await reject(
        'select public.complete_program_session($1, $2, 1, false)',
        ['abs-8-week', 'w1-d2'],
        /ENROLLMENT_NOT_FOUND/,
      );
    });

    await test('Squad privacy allows only height and weight hidden; meals and workouts are always visible', async () => {
      await admin();
      await db.query(
        "insert into public.entitlements(user_id,tier,status,period_end) values($1,'pro','paid',now()+interval '1 year') on conflict(user_id) do update set tier='pro',status='paid',period_end=excluded.period_end",
        [uid(1)],
      );
      await asUser(1);
      const roomId = randomUUID();
      const created = (
        await db.query('select public.create_room_v3($1, $2) as r', [roomId, 'Privacy Room'])
      ).rows[0].r;
      await asUser(2);
      await db.query('select public.join_by_code($1)', [created.code]);

      await admin();
      await db.query(
        'update public.room_members set privacy_settings = \'{"share_height":false,"share_weight_number":false,"share_calories_macros":false,"share_meals":"never","share_workouts":false}\'::jsonb where room_id = $1 and user_id = $2',
        [roomId, uid(1)],
      );
      await db.query(
        "insert into public.workouts(id, user_id, type, name, duration_minutes, local_date) values($1, $2, 'strength', 'Upper A', 45, current_date::text)",
        [randomUUID(), uid(1)],
      );
      await db.query(
        "insert into public.food_entries(id, user_id, food_name, meal_section, quantity, unit, calories, protein, carbs, fat, local_date, source) values($1, $2, 'Oats', 'breakfast', 1, 'bowl', 400, 20, 60, 8, current_date, 'search')",
        [randomUUID(), uid(1)],
      );

      await asUser(2);
      const today = (await db.query('select public.get_squad_today($1) as r', [roomId])).rows[0].r;
      const peer = today.members.find((m) => m.user_id === uid(1));
      assert.equal(peer.height_cm, null);
      assert.equal(peer.weight_kg, null);
      assert.equal(peer.calories, 400);
      assert.ok(peer.workout_today !== null);

      await asUser(1);
      const activity = (await db.query('select public.get_squad_activity($1, 10) as r', [roomId]))
        .rows[0].r;
      assert.ok(activity.some((a) => a.kind === 'workout'));

      const compare = (
        await db.query("select public.get_squad_compare($1, $2, $3, 'today') as r", [
          roomId,
          uid(1),
          uid(2),
        ])
      ).rows[0].r;
      assert.equal(compare.left.workouts_shared, true);
      assert.equal(compare.left.meals_shared, true);
    });

    console.log(`Workout programs & squad privacy DB tests: ${passed} passed, 0 failed`);
  } finally {
    await db.exec('rollback');
    await admin();
  }
}
