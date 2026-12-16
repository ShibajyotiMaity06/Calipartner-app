import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

// No payment accounts, provider API calls, or outbound email. Exercise the real
// entitlement event handler and scheduled room job after the last migration.
export async function runPaidTrialReleaseTests(db) {
  const uid = randomUUID(),
    room = randomUUID(),
    claim = randomUUID(),
    checkout = randomUUID();
  const scalar = async (q, a = []) => Object.values((await db.query(q, a)).rows[0])[0];
  const role = async (service) => {
    await db.exec('reset role');
    await db.query("select set_config('request.jwt.claims',$1,true)", [
      JSON.stringify(service ? { role: 'service_role' } : { role: 'authenticated', sub: uid }),
    ]);
    await db.exec(service ? 'set local role service_role' : 'set local role authenticated');
  };
  const targets = async () =>
    (await scalar('select public.get_trial_day5_email_targets()')).filter((x) => x.user_id === uid);
  const state = async () => scalar('select state from public.rooms where id=$1', [room]);
  const ai = async (allowed) => {
    for (const sql of [
      'select public.check_ai_food_photo_access($1)',
      'select public.check_ai_coach_access($1)',
    ]) {
      const access = await scalar(sql, [uid]);
      assert.equal(access.allowed, allowed, JSON.stringify(access));
    }
  };
  const event = async (key, type, seconds = 0) => {
    await db.query(
      "select public.apply_dodo_event($1,$2,'pro_annual',now()+interval '1 year',now()+$3*interval '1 second',$4,'cus_sim','pdt_sim',$5,$6)",
      [
        key,
        type,
        seconds,
        'sub_' + uid,
        checkout,
        JSON.stringify({ event: { original_transaction_id: 'sub_' + uid } }),
      ],
    );
  };
  await db.exec('reset role; begin');
  try {
    await db.query("insert into auth.users(id,email) values($1,'simulation@example.invalid')", [
      uid,
    ]);
    await db.query(
      "insert into public.profiles(id,username,nickname,date_of_birth,sex,height_cm,timezone) values($1,'simulation_web','Sim','1995-01-01','male',170,'UTC')",
      [uid],
    );
    await role(false);
    const squad = await scalar(
      "select public.create_trial_squad($1,$2,$3,'isolated-release-test')",
      [room, claim, "Sam's running club"],
    );
    await db.exec('reset role');
    assert.equal(
      await scalar('select name from public.rooms where id=$1', [room]),
      "Sam's running club",
    );
    const peer = randomUUID();
    await db.query(
      "insert into auth.users(id,email) values($1,'peer_simulation@example.invalid')",
      [peer],
    );
    await db.query(
      "insert into public.profiles(id,username,nickname,date_of_birth,sex,height_cm,timezone) values($1,'sim_peer','Peer','1995-01-01','male',170,'UTC')",
      [peer],
    );
    await db.query("select set_config('request.jwt.claims',$1,true)", [
      JSON.stringify({ role: 'authenticated', sub: peer }),
    ]);
    await db.exec('set local role authenticated');
    await scalar('select public.join_by_code($1)', [squad.code]);
    await role(true);
    await ai(false);
    const move = async (hours) => {
      await db.query(
        "update public.plus_trial_claims set started_at=now()-$2*interval '1 hour',ends_at=now()+(168-$2)*interval '1 hour' where user_id=$1",
        [uid, hours],
      );
      await db.query(
        "update public.entitlements set trial_started_at=now()-$2*interval '1 hour',period_end=now()+(168-$2)*interval '1 hour' where user_id=$1",
        [uid, hours],
      );
    };
    await move(95);
    assert.equal((await targets()).length, 0);
    await move(96);
    const t = await targets();
    assert.equal(t.length, 1);
    assert.equal(t[0].room_id, room);
    assert.equal((await targets()).length, 1);
    await db.exec('savepoint before_payment');
    await db.query(
      "insert into public.dodo_checkouts(id,user_id,product_key,product_id) values($1,$2,'pro_annual','pdt_sim')",
      [checkout, uid],
    );
    await event('sim_upgrade', 'INITIAL_PURCHASE');
    await event('sim_upgrade', 'INITIAL_PURCHASE');
    assert.equal(
      (await scalar('select public.check_ai_food_photo_access($1)', [uid])).code,
      'CONSENT_REQUIRED',
    );
    await db.query(
      "insert into public.consent_records(user_id,consent_type,version,accepted_at) values($1,'ai_processing','launch-test',now())",
      [uid],
    );
    await ai(true);
    assert.equal((await targets()).length, 0);
    await scalar('select public.process_room_lifecycle_cron()');
    assert.equal(await state(), 'active');
    await db.exec('rollback to savepoint before_payment');
    console.log(
      'PASS Day 5 starts after 96 hours, unmarked reminders retry, duplicate Pro events grant AI and stop reminders',
    );
    assert.equal(
      await scalar('select public.mark_trial_day5_email_sent($1)', [t[0].claim_id]),
      true,
    );
    assert.equal(
      await scalar('select public.mark_trial_day5_email_sent($1)', [t[0].claim_id]),
      false,
    );
    assert.equal((await targets()).length, 0);
    await move(167);
    await scalar('select public.process_room_lifecycle_cron()');
    assert.equal(await state(), 'active');
    await move(168);
    await scalar('select public.process_room_lifecycle_cron()');
    assert.equal(await state(), 'locked');
    await scalar('select public.process_room_lifecycle_cron()');
    assert.equal(await state(), 'locked');
    console.log(
      'PASS One reminder acknowledgement, active at hour 167, frozen at hour 168, safe repeated maintenance',
    );
    await db.query(
      "insert into public.dodo_checkouts(id,user_id,product_key,product_id) values($1,$2,'pro_annual','pdt_sim')",
      [checkout, uid],
    );
    await db.query(
      "insert into public.consent_records(user_id,consent_type,version,accepted_at) values($1,'ai_processing','launch-test',now())",
      [uid],
    );
    await event('sim_recover', 'INITIAL_PURCHASE', 1);
    await ai(true);
    await scalar('select public.process_room_lifecycle_cron()');
    assert.equal(await state(), 'active');
    await role(false);
    assert.equal(await scalar('select public.hosted_room_limit($1)', [uid]), 20);
    assert.equal((await scalar('select public.get_my_rooms()'))[0].state, 'active');
    await role(true);
    await event('sim_revoke', 'REVOCATION', 3);
    await ai(false);
    await scalar('select public.process_room_lifecycle_cron()');
    assert.equal(await state(), 'locked');
    console.log(
      'PASS Confirmed web purchase restores squad, Pro grants 20 rooms, revocation removes AI and freezes the room',
    );
  } finally {
    await db.exec('rollback; reset role');
  }
}
