import assert from 'node:assert/strict';

export async function runCompanionsAndSquadXpTests(db) {
  const uid = (i) => `ca990000-0000-4000-8000-${String(i).padStart(12, '0')}`;
  const rid = (i) => `cb990000-0000-4000-8000-${String(i).padStart(12, '0')}`;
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
    await db.exec('savepoint denied_companions_xp');
    await assert.rejects(fn, pattern);
    await db.exec('rollback to savepoint denied_companions_xp');
  };

  let currentTest = 'setup';
  let passed = 0;
  const test = async (name, fn) => {
    currentTest = name;
    await fn();
    passed++;
    console.log(`PASS ${name}`);
  };

  await admin();
  await db.exec('begin');
  try {
    // Seed 3 users: user 1 (host with Pro entitlement), user 2 (free member), user 3 (free browser)
    for (let i = 1; i <= 3; i++) {
      await db.query('insert into auth.users(id,email) values($1,$2)', [
        uid(i),
        `comp_xp_${i}@example.com`,
      ]);
      await db.query(
        "insert into public.profiles(id,username,nickname,date_of_birth,sex,height_cm,timezone) values($1,$2,$3,'1995-01-01','male',175,'UTC')",
        [uid(i), `comp_xp_${i}`, `Comp User ${i}`],
      );
      await db.query(
        "insert into public.goal_profiles(id,user_id,goal,activity_level,current_weight_kg,weekly_rate_kg,daily_calorie_target,protein_grams,fat_grams,carb_grams,bmr,tdee,gym_days,input_height_cm,effective_from,confirmed_at) values(gen_random_uuid(),$1,'maintain','moderate',70,0,2200,100,60,200,1650,2200,3,175,now()-interval '45 days',now()-interval '45 days')",
        [uid(i)],
      );
    }

    await db.query(
      "insert into public.entitlements(user_id,tier,period,source,status,period_end) values($1,'pro','monthly','none','paid',now()+interval '1 year')",
      [uid(1)],
    );

    await test('Companion defaults: ember unlocked, marlo/bean locked until commerce or IAP sync', async () => {
      await user(2);
      const state = await scalar('select public.get_my_companion_state()');
      assert.equal(state.selected_companion, 'ember');
      assert.equal(state.show_companion, true);
      assert.deepEqual(state.unlocked_companions, ['ember']);

      await rejects(
        () => db.query("select public.set_my_companion_preferences('marlo', true)"),
        /COMPANION_LOCKED/,
      );

      // Simulate Dodo / Razorpay checkout order + payment event via service_role
      await admin();
      const orderId = rid(901);
      await db.query(
        "insert into public.workout_commerce_orders(id,user_id,kind,target_id,provider,provider_ref,amount,currency,state) values($1,$2,'companion_unlock','marlo','dodo','dodo_ref_marlo',19900,'INR','ready')",
        [orderId, uid(2)],
      );
      await service();
      await db.query(
        "select public.apply_workout_commerce_event($1,'dodo','dodo_ref_marlo','pay_1',false)",
        [orderId],
      );

      await user(2);
      const afterUnlock = await scalar('select public.set_my_companion_preferences($1,$2)', [
        'marlo',
        false,
      ]);
      assert.equal(afterUnlock.selected_companion, 'marlo');
      assert.equal(afterUnlock.show_companion, false);
      assert.equal(afterUnlock.unlocked_companions.includes('marlo'), true);

      // IAP sync for bean & refund revocation on marlo resets selected_companion to ember
      await service();
      await db.query(
        "select public.sync_companion_store_purchase($1,'bean','apple_iap','iap_tx_bean_1',false)",
        [uid(2)],
      );
      await db.query(
        "select public.apply_workout_commerce_event($1,'dodo','dodo_ref_marlo','pay_1',true)",
        [orderId],
      );

      await user(2);
      const afterRefund = await scalar('select public.get_my_companion_state()');
      assert.equal(afterRefund.selected_companion, 'ember');
      assert.equal(afterRefund.unlocked_companions.includes('marlo'), false);
      assert.equal(afterRefund.unlocked_companions.includes('bean'), true);
    });

    await test('Squad host can pick & switch squad character; members cannot switch it', async () => {
      await user(1);
      await db.query('select public.create_room_v3($1,$2)', [rid(1), 'Wolfpack']);
      const switched = await scalar('select public.set_room_companion($1,$2,$3)', [
        rid(1),
        'bean',
        'BeanBot',
      ]);
      assert.equal(switched.companion_id, 'bean');
      assert.equal(switched.companion_name, 'BeanBot');

      // Invite / join user 2 via room_members directly or code
      await admin();
      await db.query(
        "insert into public.room_members(room_id,user_id,role,status) values($1,$2,'member','active')",
        [rid(1), uid(2)],
      );

      await user(2);
      await rejects(
        () => db.query("select public.set_room_companion($1,'ember',null)", [rid(1)]),
        /NOT_AUTHORIZED/,
      );
    });

    await test('Squad XP awards +5 workout, +3 meal, +10 macro goal, level up per 100 XP, soft-delete rollback & 7d/30d squad streaks', async () => {
      await user(1);
      const w1 = rid(201);
      const f1 = rid(202);
      // Workout (+5) + Meal hitting macros (+3 + 10 = +13) -> total 18
      await db.query(
        "insert into public.workouts(id,user_id,type,name,local_date,duration_minutes) values($1,$2,'strength','Push','2026-11-20',45)",
        [w1, uid(1)],
      );
      await db.query(
        "insert into public.food_entries(id,user_id,food_name,meal_section,quantity,unit,calories,protein,carbs,fat,local_date,source) values($1,$2,'Bowl','lunch',1,'serving',1740,100,200,60,'2026-11-20','search')",
        [f1, uid(1)],
      );

      let state = await scalar('select public.get_squad_character_state($1)', [rid(1)]);
      assert.equal(state.xp_total, 18);
      assert.equal(state.level, 1);

      // Soft-delete workout reverses its 5 XP cleanly
      await db.query('update public.workouts set deleted_at = now() where id = $1', [w1]);
      state = await scalar('select public.get_squad_character_state($1)', [rid(1)]);
      assert.equal(state.xp_total, 13);

      // Restore workout (+5 -> 18) and seed 30 continuous days where both user 1 and user 2 log daily meals (Wait: 100 XP crosses Level 2)
      await db.query('update public.workouts set deleted_at = null where id = $1', [w1]);
      await admin();
      for (let d = 0; d < 30; d++) {
        // Compute date string from 2026-10-01 .. 2026-10-30
        const dayStr = `2026-10-${String(d + 1).padStart(2, '0')}`;
        await db.query(
          "insert into public.food_entries(id,user_id,food_name,meal_section,quantity,unit,calories,protein,carbs,fat,local_date,source) values(gen_random_uuid(),$1,'Daily','breakfast',1,'serving',400,20,40,10,$2,'search')",
          [uid(1), dayStr],
        );
        await db.query(
          "insert into public.food_entries(id,user_id,food_name,meal_section,quantity,unit,calories,protein,carbs,fat,local_date,source) values(gen_random_uuid(),$1,'Daily','breakfast',1,'serving',400,20,40,10,$2,'search')",
          [uid(2), dayStr],
        );
      }

      await db.query("select public.recompute_squad_streak_and_xp($1, '2026-10-30')", [rid(1)]);
      await user(1);
      state = await scalar('select public.get_squad_character_state($1)', [rid(1)]);
      // 18 (from Nov 20) + 60*3 (180 from Oct meals) + 4*7 (Days 7,14,21,28) + 30 (Day 30) = 256 -> Level 3!
      assert.equal(state.squad_streak_days, 30);
      assert.equal(state.xp_total, 256);
      assert.equal(state.level, 3);
      assert.equal(state.xp_in_level, 56);
      assert.equal(state.xp_to_next_level, 44);
      assert.equal(state.member_xp_leaderboard.length, 2);
    });

    await test('Free user can browse discoverable squads, request to join, and host approves', async () => {
      await user(1);
      await db.query(
        "select public.set_room_discoverability($1,true,'cut','morning',array['English'],'Consistent morning crew')",
        [rid(1)],
      );

      // Free user 3 browses squads
      await user(3);
      const list = await scalar(
        "select public.browse_discoverable_squads('cut','morning','English')",
      );
      assert.equal(list.length >= 1, true);
      const squad = list.find((s) => s.id === rid(1));
      assert.ok(squad);
      assert.equal(squad.companion_id, 'bean');
      assert.equal(squad.level, 3);
      assert.equal(squad.xp_total, 256);

      const req = await scalar('select public.request_to_join_squad($1)', [rid(1)]);
      assert.equal(req.status, 'pending');

      // Idempotent request retry returns existing pending request
      const retryReq = await scalar('select public.request_to_join_squad($1)', [rid(1)]);
      assert.equal(retryReq.request_id, req.request_id);

      // Host reviews & approves
      await user(1);
      const inbox = await scalar('select public.get_squad_join_requests($1)', [rid(1)]);
      assert.equal(inbox.requests.length, 1);
      assert.equal(inbox.requests[0].id, req.request_id);

      const approved = await scalar('select public.respond_to_squad_join_request($1,true)', [
        req.request_id,
      ]);
      assert.equal(approved.status, 'accepted');

      // User 3 is now active member in the room & visible on global leaderboard
      await user(3);
      const rooms = await scalar('select public.get_my_rooms()');
      assert.equal(
        rooms.some((r) => r.id === rid(1) && r.companion_id === 'bean' && r.level === 3),
        true,
      );

      const globalLb = await scalar('select public.get_global_squad_xp_leaderboard(10)');
      const entry = globalLb.find((g) => g.room_id === rid(1));
      assert.ok(entry);
      assert.equal(entry.xp_total, 256);
      assert.equal(entry.is_my_squad, true);
    });

    console.log(`Companions & Squad XP DB tests passed: ${passed}`);
  } catch (err) {
    console.error(`FAIL in [${currentTest}]:`, err?.message ?? err);
    throw err;
  } finally {
    await admin();
    await db.exec('rollback');
  }
}
