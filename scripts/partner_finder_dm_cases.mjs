import assert from 'node:assert/strict';

export async function runPartnerFinderAndDmTests(db) {
  const uid = (i) => `ba000000-0000-4000-8000-${String(i).padStart(12, '0')}`;
  const mid = (i) => `bb000000-0000-4000-8000-${String(i).padStart(12, '0')}`;
  const admin = () => db.exec("reset role;select set_config('request.jwt.claims','',false)");
  const scalar = async (sql, args = []) => Object.values((await db.query(sql, args)).rows[0])[0];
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

  await admin();
  await test('Retired invitations are inaccessible to clients and cannot dispatch stale notifications', async () => {
    assert.equal(
      await scalar(
        "select exists(select from public.push_notification_queue where data->>'url'='/friends' and status in ('pending','processing'))",
      ),
      false,
    );
    assert.equal(
      await scalar(
        "select has_function_privilege('authenticated','public.can_direct_message(uuid,uuid)','EXECUTE')",
      ),
      false,
    );
    assert.equal(
      await scalar(
        "select has_table_privilege('authenticated','retired_social_202612.friend_requests','SELECT')",
      ),
      false,
    );
  });
  for (let i = 1; i <= 4; i++) {
    await db.query('insert into auth.users(id,email) values($1,$2)', [
      uid(i),
      `pf${i}@example.com`,
    ]);
    await db.query(
      "insert into public.profiles(id,username,nickname,date_of_birth,sex,height_cm,timezone,place,partner_finder_visibility) values($1,$2,$3,'1998-05-01','male',178,'UTC',$4,$5)",
      [
        uid(i),
        `pf_user_${i}`,
        `Partner ${i}`,
        i === 3 ? 'Manchester' : 'London',
        JSON.stringify(
          i === 3
            ? { age_range: false, training_style: true, city: false, preferred_time: false }
            : { age_range: true, training_style: true, city: true, preferred_time: true },
        ),
      ],
    );
    await db.query(
      "insert into public.goal_profiles(user_id,goal,activity_level,current_weight_kg,weekly_rate_kg,daily_calorie_target,protein_grams,fat_grams,carb_grams,bmr,tdee) values($1,'cut','moderate',72,0.5,2000,150,65,200,1700,2500)",
      [uid(i)],
    );
  }

  // Give user 1 a Pro room entitlement so active_room_tier(uid(1)) = 'pro'
  await db.query(
    `insert into public.entitlements(user_id,tier,status,source,period_end)
     values($1,'pro','paid','apple',now() + interval '30 days')
     on conflict (user_id) do update set tier = excluded.tier, status = excluded.status, period_end = excluded.period_end`,
    [uid(1)],
  );

  await asUser(1);
  await db.query(
    `select public.set_social_profile($1, $2, now(), 'Training for a half marathon.', 'Gym', '', '', true)`,
    [uid(1), mid(1)],
  );
  await db.query(
    `select public.set_partner_finder_profile('evening', array['Running','Strength'], array['English'], 'Weekdays, 6:30-8:00 PM', 51.5074, -0.1278)`,
  );

  await asUser(2);
  await db.query(
    `select public.set_social_profile($1, $2, now(), 'Looking for an evening gym buddy.', 'Gym', '', '', true)`,
    [uid(2), mid(2)],
  );
  await db.query(
    `select public.set_partner_finder_profile('evening', array['Running','Strength','Football'], array['English','Hindi'], 'Weekdays, 6:30-8:00 PM', 51.5200, -0.1000)`,
  );

  await asUser(3);
  await db.query(
    `select public.set_social_profile($1, $2, now(), 'Calisthenics outdoors.', 'Calisthenics', '', '', true)`,
    [uid(3), mid(3)],
  );
  await db.query(
    `select public.set_partner_finder_profile('morning', array['Calisthenics'], array['English'], 'Mornings 7 AM', 53.4808, -2.2426)`,
  );

  await asUser(4);
  await db.query(
    `select public.set_social_profile($1, $2, now(), 'Hidden profile.', 'Gym', '', '', false)`,
    [uid(4), mid(4)],
  );

  await test('Free user cannot browse Partner Finder', async () => {
    await asUser(2);
    await assert.rejects(
      () => db.query('select public.browse_partner_finder()'),
      /UPGRADE_REQUIRED/,
    );
  });

  await test('Pro user sees banded Partner Finder candidates respecting visibility & distance', async () => {
    await asUser(1);
    const list = await scalar('select public.browse_partner_finder(20, 40, null, null, 10)');
    const u2 = list.find((c) => c.id === uid(2));
    assert(u2, 'expected user 2 within 10 km');
    assert(
      !list.some((c) => c.id === uid(3)),
      'user 3 in Manchester should be excluded by 10 km filter',
    );
    assert.equal(u2.nickname, 'Partner 2');
    assert.equal(u2.city, 'London');
    assert.equal(u2.preferred_time, 'evening');
    assert.ok(u2.distance_km !== null && u2.distance_km < 10);
    // Strangers must not receive username or exact weight/calories
    assert.equal(u2.username, undefined);
    assert.equal(u2.current_weight_kg, undefined);

    // Distance Any includes user 3 with city/age/preferred_time masked by their visibility toggles
    const allList = await scalar('select public.browse_partner_finder(20, 40, null, null, null)');
    const u3 = allList.find((c) => c.id === uid(3));
    assert(u3, 'expected user 3 in unfiltered distance');
    assert.equal(u3.city, null);
    assert.equal(u3.age, null);
    assert.equal(u3.preferred_time, 'either');
    assert(!allList.some((c) => c.id === uid(4)));
  });

  await test('Pass hides candidate from Partner Finder browse', async () => {
    await asUser(1);
    await db.query('select public.pass_partner_finder($1)', [uid(3)]);
    const allList = await scalar('select public.browse_partner_finder(20, 40, null, null, null)');
    assert(!allList.some((c) => c.id === uid(3)));
  });

  await test('Username search opens one private thread without consent requests and retries safely', async () => {
    await asUser(1);
    assert.equal(await scalar("select to_regclass('public.friend_requests')"), null);
    assert.equal(await scalar("select to_regprocedure('public.get_friend_inbox(uuid)')"), null);
    assert.equal(
      await scalar("select has_schema_privilege('authenticated','retired_social_202612','USAGE')"),
      false,
    );
    const found = await scalar("select public.search_social_profiles('@PF_USER_2')");
    assert.equal(found[0].id, uid(2));
    assert(!('relationship' in found[0]));
    assert.equal((await scalar('select public.challenge_catalog()')).partners.length, 0);
    const thread = await scalar('select public.get_or_create_direct_thread($1, $2)', [
      uid(2),
      'partner_finder',
    ]);
    assert(thread.thread_id);
    assert.equal(thread.matched_via, 'partner_finder');

    assert.equal(
      (await scalar("select public.get_or_create_direct_thread($1,'username')", [uid(2)]))
        .thread_id,
      thread.thread_id,
    );
    assert.equal((await scalar('select public.list_direct_threads()')).length, 0);
    const msgId = 'ba999999-0000-4000-8000-000000000001';
    await db.query('select public.send_direct_message($1, $2, $3)', [
      msgId,
      thread.thread_id,
      'Hey! Saw we are both doing a cut',
    ]);
    // Idempotent retry does not duplicate
    await db.query('select public.send_direct_message($1, $2, $3)', [
      msgId,
      thread.thread_id,
      'Hey! Saw we are both doing a cut',
    ]);

    await asUser(2);
    const inbox = await scalar('select public.list_direct_threads()');
    assert.equal(inbox.length, 1);
    assert.equal(inbox[0].unread_count, 1);
    assert.equal(inbox[0].last_message, 'Hey! Saw we are both doing a cut');

    assert.equal((await scalar('select public.get_user_navigation_badges()')).chat, 1);
    const conv = await scalar('select public.list_direct_messages($1, 50)', [thread.thread_id]);
    assert.equal(conv.messages.length, 1);
    await db.query('select public.mark_direct_thread_read($1)', [thread.thread_id]);
    const inboxAfter = await scalar('select public.list_direct_threads()');
    assert.equal(inboxAfter[0].unread_count, 0);
  });

  await test('A third account cannot read, post, mark or impersonate a DM participant. A block revokes both sides', async () => {
    await asUser(2);
    const thread = (await scalar('select public.list_direct_threads()'))[0].thread_id;
    assert.equal((await scalar('select public.get_user_navigation_badges()')).chat, 0);
    await asUser(3);
    for (const rpc of ['list_direct_messages', 'mark_direct_thread_read']) {
      await assert.rejects(
        () => scalar('select public.' + rpc + '($1)', [thread]),
        /THREAD_NOT_FOUND/,
      );
    }
    await assert.rejects(
      () => scalar("select public.send_direct_message($1,$2,'spam')", [mid(9), thread]),
      /THREAD_NOT_FOUND/,
    );
    await assert.rejects(
      () => scalar("select public.get_or_create_direct_thread($1,'squad',$2)", [uid(2), uid(1)]),
      /NOT_AUTHORIZED/,
    );
    await assert.rejects(
      () => scalar('select public.get_or_create_direct_thread($1)', [uid(3)]),
      /DIRECT_MESSAGE_NOT_ALLOWED/,
    );
    await asUser(2);
    await scalar('select public.block_social_profile($1,$2)', [uid(2), uid(1)]);
    for (const u of [1, 2]) {
      await asUser(u);
      assert.deepEqual(await scalar('select public.list_direct_threads()'), []);
      await assert.rejects(
        () => scalar('select public.list_direct_messages($1)', [thread]),
        /DIRECT_MESSAGE_NOT_ALLOWED/,
      );
      await assert.rejects(
        () => scalar("select public.send_direct_message($1,$2,'hello')", [mid(8), thread]),
        /DIRECT_MESSAGE_NOT_ALLOWED/,
      );
      await assert.rejects(
        () => scalar('select public.get_or_create_direct_thread($1)', [uid(3 - u)]),
        /DIRECT_MESSAGE_NOT_ALLOWED/,
      );
    }
  });
  await test('A username invite and a room code both connect squad members. Only members appear in challenges', async () => {
    await admin();
    await db.query('update public.profiles set discoverable=false where id=$1', [uid(4)]);
    await asUser(1);
    assert.deepEqual(await scalar("select public.search_social_profiles('@pf_user_4')"), []);
    await assert.rejects(
      () => scalar("select public.get_or_create_direct_thread($1,'squad')", [uid(4)]),
      /DIRECT_MESSAGE_NOT_ALLOWED/,
    );
    const squad = await scalar("select public.create_room_v3($1,'Morning crew')", [mid(11)]);
    const invitation = await scalar("select public.send_room_invitation($1,'pf_user_3')", [
      squad.room_id,
    ]);
    assert.deepEqual(await scalar('select public.squad_contacts()'), []);
    await asUser(3);
    await scalar("select public.respond_to_request($1,'accept')", [invitation.request_id]);
    await asUser(4);
    await scalar('select public.join_by_code($1)', [squad.code]);
    await asUser(1);
    const people = await scalar('select public.squad_contacts()');
    assert.deepEqual(
      people.map((p) => p.id),
      [uid(3), uid(4)],
    );
    assert.equal(people[1].bio, '');
    assert.deepEqual((await scalar('select public.challenge_catalog()')).partners, people);
    assert.ok(
      (await scalar("select public.get_or_create_direct_thread($1,'squad')", [uid(4)])).thread_id,
    );
    await asUser(4);
    await scalar('select public.block_social_profile($1,$2)', [uid(4), uid(1)]);
    await asUser(1);
    assert.deepEqual(
      (await scalar('select public.challenge_catalog()')).partners.map((p) => p.id),
      [uid(3)],
    );
  });
  console.log(`Partner Finder & DM: ${passed} passed`);
}
