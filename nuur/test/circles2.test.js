import test from 'node:test';
import assert from 'node:assert/strict';
import { handleUpdate } from '../lib/logic.js';
import { circleName } from '../lib/extras.js';
import { mem2 as mem, bot } from './memdb.js';

const NOW = new Date('2026-12-01T07:00:00Z');
const PREM = '2027-01-30T00:00:00Z';
const msg = (id, text) => ({ message: { chat: { id, type: 'private' }, from: { id }, text } });
const last = (b) => b.out[b.out.length - 1];
const tokenOf = (t) => /\n\n([A-Z0-9]{6})\n/.exec(t)[1];

test('a premium member names a circle and gets an invite link plus a code', async () => {
  const db = mem(), tg = bot(), d = { db, tg, now: NOW };
  await db.saveUser(1, { name: 'Owner', onboarded: true, plan_until: PREM });
  await handleUpdate(msg(1, '/circle Fajr Fighters'), d);
  assert.match(last(tg).t, /Your circle "Fajr Fighters" is ready/);
  assert.match(last(tg).t, /t\.me\/NuurGrowthBot\?start=circle_[A-Z0-9]{6}/);
  assert.match(last(tg).t, /each friend needs premium/);
  assert.equal(db.circles[0].name, 'Fajr Fighters');
});

test('a tapped invite link joins a premium member who is already set up, and tells the circle', async () => {
  const db = mem(), tg = bot(), d = { db, tg, now: NOW };
  await db.saveUser(1, { name: 'Owner', onboarded: true, plan_until: PREM });
  await db.saveUser(2, { name: 'Friend', onboarded: true, plan_until: PREM });
  await handleUpdate(msg(1, '/circle Fajr Fighters'), d);
  const token = db.circles[0].token;
  await handleUpdate(msg(2, '/start circle_' + token), d);
  assert.match(last(tg).t, /You joined "Fajr Fighters"/);
  assert.equal(db.users.get(2).circle_id, db.circles[0].id);
  assert.ok(tg.out.some((m) => m.c === 1 && /Friend joined "Fajr Fighters"/.test(m.t)));
});

test('a free member who taps the link is told it needs premium and is not added', async () => {
  const db = mem(), tg = bot(), d = { db, tg, now: NOW };
  await db.saveUser(1, { name: 'Owner', onboarded: true, plan_until: PREM });
  await db.saveUser(3, { name: 'Free', onboarded: true });
  await handleUpdate(msg(1, '/circle Fajr Fighters'), d);
  await handleUpdate(msg(3, '/start circle_' + db.circles[0].token), d);
  assert.match(last(tg).t, /Circles are a premium feature/);
  assert.match(last(tg).t, /Fajr Fighters/);
  assert.equal(db.users.get(3).circle_id, undefined);
});

test('a new member who arrives through the link is welcomed and reminded of the code', async () => {
  const db = mem(), tg = bot(), d = { db, tg, now: NOW };
  await db.saveUser(1, { name: 'Owner', onboarded: true, plan_until: PREM });
  await handleUpdate(msg(1, '/circle Fajr Fighters'), d);
  const token = db.circles[0].token;
  await handleUpdate(msg(9, '/start circle_' + token), d);
  assert.match(last(tg).t, /Welcome to Nuur/);
  assert.match(last(tg).t, new RegExp(`circle "Fajr Fighters".*\\/joincircle ${token}`));
  assert.match(last(tg).t, /What should I call you/);
});

test('only the owner sees the invite and can rename; names are cleaned', async () => {
  const db = mem(), tg = bot(), d = { db, tg, now: NOW };
  await db.saveUser(1, { name: 'Owner', onboarded: true, plan_until: PREM });
  await db.saveUser(2, { name: 'Friend', onboarded: true, plan_until: PREM });
  await handleUpdate(msg(1, '/circle'), d);
  assert.match(tokenOf(last(tg).t), /^[A-Z0-9]{6}$/);
  await handleUpdate(msg(2, '/joincircle ' + db.circles[0].token), d);
  await handleUpdate(msg(2, '/circle Hijack'), d);
  assert.equal(db.circles[0].name, null);
  assert.doesNotMatch(last(tg).t, /start=circle_/);
  await handleUpdate(msg(1, '/circle Study Squad'), d);
  assert.equal(db.circles[0].name, 'Study Squad');
  assert.match(last(tg).t, /"Study Squad" \(2 of 5\)/);
  assert.match(last(tg).t, /start=circle_/);
  assert.equal(circleName('/circle   /x\n  Late   Risers  '), 'x Late Risers');
  assert.equal(circleName('/circle ' + 'a'.repeat(80)).length, 30);
});
