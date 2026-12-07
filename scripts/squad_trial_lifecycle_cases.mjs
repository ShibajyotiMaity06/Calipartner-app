import assert from 'node:assert/strict';

export async function runSquadTrialLifecycleTests(db) {
  const uid = (i) => `fb770000-0000-4000-8000-${String(i).padStart(12, '0')}`;
  const rid = (i) => `fc770000-0000-4000-8000-${String(i).padStart(12, '0')}`;
  const admin = () => db.exec("reset role; select set_config('request.jwt.claims','',false)");
  const user = async (i) => {
    await admin();
    await db.query("select set_config('request.jwt.claims',$1,false)", [
      JSON.stringify({ sub: uid(i), role: 'authenticated' }),
    ]);
    await db.exec('set role authenticated');
  };
  const service = async () => {
    await admin();
    await db.exec(
      'set role service_role; select set_config(\'request.jwt.claims\',\'{"role":"service_role"}\',false)',
    );
  };
  const scalar = async (sql, args = []) => Object.values((await db.query(sql, args)).rows[0])[0];
  const rejects = async (fn, pattern) => {
    await db.exec('savepoint denied_squad_trial');
    await assert.rejects(fn, pattern);
    await db.exec('rollback to savepoint denied_squad_trial');
  };

  let passed = 0;
  const test = async (name, fn) => {
    await fn();
    passed++;
    console.log(`PASS ${name}`);
  };

  await admin();
  await db.exec('begin');
  try {
    for (let i = 1; i <= 5; i++) {
      await db.query('insert into auth.users(id,email) values($1,$2)', [
        uid(i),
        `squad_trial_${i}@example.com`,
      ]);
      await db.query(
        "insert into public.profiles(id,username,nickname,date_of_birth,sex,height_cm,timezone) values($1,$2,$3,'1995-01-01','male',175,'UTC')",
        [uid(i), `squad_trial_${i}`, `Member ${i}`],
      );
    }

    await test('Free users have 0 hosted room allowance and can only join active rooms by code', async () => {
      await user(1);
      assert.equal(await scalar('select public.hosted_room_limit($1)', [uid(1)]), 0);
      assert.equal(await scalar('select public.can_create_room($1)', [uid(1)]), false);
      await rejects(
        () => db.query('select public.create_room_v3($1,$2)', [rid(1), 'Free Blocked']),
        /HOSTED_ROOM_LIMIT/,
      );
    });

    await test('create_trial_squad atomically starts 7-day no-card trial without AI, allows code lookup & free join', async () => {
      await user(1);
      const res = await scalar('select public.create_trial_squad($1,$2,$3,$4)', [
        rid(1),
        rid(101),
        'Morning Crew',
        'device-trial-1',
      ]);
      assert.equal(res.room_id, rid(1));
      assert.equal(res.trial.active, true);
      // Retrying with same room_id is idempotent
      const retry = await scalar('select public.create_trial_squad($1,$2,$3,$4)', [
        rid(1),
        rid(101),
        'Morning Crew',
        'device-trial-1',
      ]);
      assert.equal(retry.room_id, rid(1));

      // AI remains locked during 7-day trial
      await service();
      assert.equal(
        (await scalar('select public.check_ai_coach_access($1)', [uid(1)])).allowed,
        false,
      );

      // Free user 2 can look up and join active room by code
      await user(2);
      const preview = await scalar('select public.lookup_room_by_code($1)', [res.code]);
      assert.equal(preview.found, true);
      assert.equal(preview.is_frozen, false);
      assert.equal(preview.can_join, true);
      assert.equal(preview.owner_name, 'Member 1');
      await scalar('select public.join_by_code($1)', [res.code]);

      // Host sees active trial fields in get_my_rooms
      await user(1);
      const rooms = await scalar('select public.get_my_rooms()');
      assert.equal(rooms[0].host_on_trial, true);
      assert.ok(rooms[0].host_trial_ends_at);
    });

    await test('Day-5 email targets return trial hosts on Day 5 and mark idempotently', async () => {
      await admin();
      await db.query(
        "update public.plus_trial_claims set started_at = now() - interval '4 days 2 hours', ends_at = now() + interval '2 days 22 hours' where user_id = $1",
        [uid(1)],
      );
      await service();
      const targets = await scalar('select public.get_trial_day5_email_targets()');
      const hit = targets.find((t) => t.user_id === uid(1));
      assert.ok(hit);
      assert.equal(hit.email, 'squad_trial_1@example.com');
      assert.equal(hit.room_name, 'Morning Crew');
      assert.equal(
        await scalar('select public.mark_trial_day5_email_sent($1)', [hit.claim_id]),
        true,
      );
      const afterMark = await scalar('select public.get_trial_day5_email_targets()');
      assert.equal(
        afterMark.some((t) => t.user_id === uid(1)),
        false,
      );
    });

    await test('When trial expires, room freezes, blocks free joins, supports ownership transfer requests and Pro takeover', async () => {
      await admin();
      await db.query(
        "update public.entitlements set period_end = now() - interval '1 hour' where user_id = $1",
        [uid(1)],
      );
      assert.equal(await scalar('select public.recompute_room_state($1)', [rid(1)]), 'locked');

      // Free outsider user 3 sees paused preview and cannot join free by code
      await user(3);
      const code = await (async () => {
        await admin();
        return scalar('select code from public.rooms where id = $1', [rid(1)]);
      })();
      await user(3);
      const previewFrozen = await scalar('select public.lookup_room_by_code($1)', [code]);
      assert.equal(previewFrozen.found, true);
      assert.equal(previewFrozen.is_frozen, true);
      assert.equal(previewFrozen.can_join, false);
      await rejects(() => db.query('select public.join_by_code($1)', [code]), /ROOM_LOCKED/);
      await rejects(
        () => db.query('select public.take_ownership_by_code($1)', [code]),
        /PLAN_REQUIRED/,
      );

      // Member 2 can nudge host once per day
      await user(2);
      const nudge = await scalar('select public.nudge_host_to_resume($1)', [rid(1)]);
      assert.equal(nudge.sent, true);

      // Host sends ownership transfer request to member 2 even while paused
      await user(1);
      const reqTransfer = await scalar('select public.request_ownership_transfer($1,$2)', [
        rid(1),
        uid(2),
      ]);
      assert.equal(reqTransfer.status, 'requested');

      // Member 2 cannot re-enable the locked room with a free 7-day trial until someone pays
      await admin();
      await db.query(
        "insert into public.entitlements(user_id,tier,period,source,status,trial_started_at,period_end) values($1,'plus','monthly','none','trial',now(),now()+interval '7 days') on conflict(user_id) do update set tier='plus',source='none',status='trial',period_end=excluded.period_end",
        [uid(2)],
      );
      await user(2);
      await rejects(() => db.query('select public.sponsor_room($1)', [rid(1)]), /PLAN_REQUIRED/);

      // Member 2 sees pending transfer in get_my_rooms and takes over after buying Pro
      await user(2);
      const memberRooms = await scalar('select public.get_my_rooms()');
      assert.equal(memberRooms[0].state, 'locked');
      assert.equal(memberRooms[0].host_lapsed_reason, 'trial');
      assert.equal(memberRooms[0].pending_transfer_to_me, true);

      await admin();
      await db.query(
        "insert into public.entitlements(user_id,tier,status,period_end) values($1,'pro','paid',now()+interval '1 year') on conflict(user_id) do update set tier='pro',status='paid',period_end=excluded.period_end",
        [uid(2)],
      );
      await user(2);
      const taken = await scalar('select public.sponsor_room($1)', [rid(1)]);
      assert.equal(taken.plan_holder_id, uid(2));
      const activeRooms = await scalar('select public.get_my_rooms()');
      assert.equal(activeRooms[0].state, 'active');
      assert.equal(activeRooms[0].role, 'host');

      // Former host stays in squad as a member; outsider Pro user can also take over a paused room by code
      await admin();
      await db.query(
        "update public.entitlements set status='lapsed', period_end = now() - interval '1 hour' where user_id = $1",
        [uid(2)],
      );
      await scalar('select public.recompute_room_state($1)', [rid(1)]);
      await db.query(
        "insert into public.entitlements(user_id,tier,status,period_end) values($1,'pro','paid',now()+interval '1 year') on conflict(user_id) do update set tier='pro',status='paid',period_end=excluded.period_end",
        [uid(3)],
      );
      await user(3);
      const codeTakeover = await scalar('select public.take_ownership_by_code($1)', [code]);
      assert.equal(codeTakeover.status, 'taken_over');
      assert.equal(codeTakeover.plan_holder_id, uid(3));
    });

    console.log(`Squad trial lifecycle database tests: ${passed} passed, 0 failed`);
  } catch (err) {
    console.error('SQUAD_TRIAL_CASE_ERROR:', err);
    throw err;
  } finally {
    await admin();
    await db.exec('rollback');
  }
}
