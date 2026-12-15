import assert from 'node:assert/strict';
export async function runFriendSharingTests(db) {
  const id = (n) => 'cc000000-0000-4000-8000-' + String(n).padStart(12, '0');
  const as = async (n) =>
    db.exec(
      `reset role; select set_config('request.jwt.claims','{"sub":"${id(n)}","role":"authenticated"}',false); set role authenticated`,
    );
  const read = async (n) =>
    (await db.query('select public.get_friend_progress($1) r', [id(n)])).rows[0].r;
  const save = (fields, rev, prev = null) =>
    db.query('select public.set_friend_progress($1,$2,$3,$4,$5)', [
      id(2),
      id(4),
      fields,
      id(rev),
      prev ? id(prev) : null,
    ]);
  await db.exec('begin');
  try {
    for (const n of [1, 2, 3]) {
      await db.query('insert into auth.users(id,email) values($1,$2)', [
        id(n),
        'testshare' + n + '@example.com',
      ]);
      await db.query(
        "insert into public.profiles(id,username,nickname,date_of_birth,sex,height_cm) values($1,$2,'Test','1995-01-01','male',176)",
        [id(n), 'testshare' + n],
      );
    }
    await db.query(
      "insert into public.friend_requests(id,sender_id,recipient_id,status) values($1,$2,$3,'accepted'),($4,$2,$5,'accepted')",
      [id(4), id(1), id(2), id(5), id(3)],
    );
    await db.query(
      "insert into public.workouts(id,user_id,type,name,duration_minutes,notes,local_date) values($1,$2,'strength','Upper',45,'private note',(now() at time zone 'UTC')::date::text)",
      [id(12), id(1)],
    );
    await db.query(
      "insert into public.food_entries(id,user_id,food_name,meal_section,quantity,unit,calories,protein,carbs,fat,local_date,source) values($1,$2,'Oats','breakfast',1,'bowl',400,20,60,8,(now() at time zone 'UTC')::date,'search')",
      [id(13), id(1)],
    );
    const deny = async (fn) => {
      await db.exec('savepoint denied');
      await assert.rejects(fn);
      await db.exec('rollback to denied');
    };
    await as(1);
    await deny(() => db.query('select * from public.friend_progress_permissions'));
    await deny(() => db.query('select public.list_feed_posts()'));
    await deny(() => db.query('select public.get_feed_post($1)', [id(1)]));
    await deny(() => save(['email'], 6));
    await save(['height', 'workouts', 'meals', 'nutrition', 'steps', 'water', 'weight', 'goal'], 6);
    await save(['height', 'workouts', 'meals', 'nutrition', 'steps', 'water', 'weight', 'goal'], 6);
    assert.deepEqual((await read(2)).progress, {});
    await as(2);
    const shared = await read(1);
    assert.equal(shared.progress.height, 176);
    assert.equal(shared.progress.workouts[0].name, 'Upper');
    assert.equal(shared.progress.meals[0].name, 'Oats');
    assert.equal(shared.progress.nutrition.protein, 20);
    assert.ok(!JSON.stringify(shared).includes('private note'));
    assert.ok(!Object.hasOwn(shared.progress.nutrition, 'calories'));
    assert.deepEqual(shared.fields, []);
    await deny(() => read(3));
    await as(3);
    assert.deepEqual((await read(1)).progress, {});
    await as(1);
    await save(['water'], 7, 6);
    await deny(() => save(['height'], 6));
    await as(2);
    assert.deepEqual((await read(1)).progress, { water: null });
    await db.exec('reset role');
    await db.query('insert into public.blocks(blocker_id,blocked_id) values($1,$2)', [
      id(1),
      id(2),
    ]);
    await as(2);
    await deny(() => read(1));
    await db.exec(
      "reset role;delete from public.blocks where blocker_id='" +
        id(1) +
        "'; update public.friend_requests set status='removed' where id='" +
        id(4) +
        "'",
    );
    await as(2);
    await deny(() => read(1));
    await db.exec('reset role;set role anon');
    await deny(() => read(1));
    console.log(
      'PASS Feed lock and directional friend sharing, separation, retries, revocation, blocks and removal',
    );
  } finally {
    await db.exec('rollback; reset role');
  }
}
