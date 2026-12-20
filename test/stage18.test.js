import test from 'node:test';
import assert from 'node:assert/strict';
import { handleUpdate, runReminders } from '../lib/logic.js';
import { habitCron } from '../lib/habitnudge.js';
import { mem2 as mem, bot } from './memdb.js';

const T = (hm, date = '2026-12-01') => new Date(`${date}T${hm}:00+01:00`); // Lagos time
const msg = (id, text) => ({ message: { chat: { id, type: 'private' }, from: { id }, text } });
const cb = (id, data) => ({ callback_query: { id: 'q', from: { id }, message: { chat: { id, type: 'private' } }, data } });
const last = (b) => b.out[b.out.length - 1];
async function member(id, extra = {}, now = T('06:00')) {
  const db = mem(), tg = bot(), d = { db, tg, now };
  await db.saveUser(id, { onboarded: true, name: 'Amina', tz: 'Africa/Lagos', remind_time: '06:00', plan_until: '2027-06-01T00:00:00Z', ...extra });
  await db.addHabit(id, 'Read 10 pages'); await db.addHabit(id, 'Walk');
  return { db, tg, d };
}
const hid = (db, n = 0) => db.habits[n].id;

test('daily reminder carries one-tap habit buttons, and a tap logs the habit', async () => {
  const { db, tg, d } = await member(1);
  await runReminders({ db, tg, now: T('06:00') });
  const m = last(tg);
  assert.match(m.t, /Time for today's check-in/);
  assert.match(m.t, /Habits today:\n\[ \] Read 10 pages\n\[ \] Walk/);
  const labels = m.r.flat().map((b) => b[0]);
  assert.ok(labels.includes('Check in') && labels.includes('Done: Read 10 pages') && labels.includes('Log yesterday'));
  await handleUpdate(cb(1, `hb:t:${hid(db)}`), d);
  assert.match(last(tg).t, /Logged: Read 10 pages\. 1 left today/);
  assert.equal(await db.hasHabitLog(hid(db), '2026-12-01'), true);
  await handleUpdate(cb(1, `hb:t:${hid(db, 1)}`), d);
  assert.match(last(tg).t, /All your habits are done for today/);
});

test('reminder is unchanged for free members and members without habits', async () => {
  const a = await member(2, { plan_until: null });
  await runReminders({ db: a.db, tg: a.tg, now: T('06:00') });
  assert.doesNotMatch(last(a.tg).t, /Habits today/);
  assert.deepEqual(last(a.tg).r, [[['Check in', 'go']]]);
  const b = await member(3); b.db.habits.length = 0;
  await runReminders({ db: b.db, tg: b.tg, now: T('06:00') });
  assert.doesNotMatch(last(b.tg).t, /Habits today/);
});

test('second nudge: once, only when habits are open, never after they are done', async () => {
  const { db, tg } = await member(4);
  assert.equal(await habitCron(db.users.get(4), { db, tg, now: T('09:00') }), 0); // too early
  assert.equal(await habitCron(db.users.get(4), { db, tg, now: T('10:15') }), 1);
  assert.match(last(tg).t, /2 habits are still open today/);
  assert.equal(await habitCron(db.users.get(4), { db, tg, now: T('10:30') }), 0); // claimed for the day
  const o = await member(5);
  await o.db.addHabitLog(5, hid(o.db), '2026-12-01'); await o.db.addHabitLog(5, hid(o.db, 1), '2026-12-01');
  assert.equal(await habitCron(o.db.users.get(5), { db: o.db, tg: o.tg, now: T('10:15') }), 0);
  assert.equal(o.tg.out.length, 0);
});

test('evening round runs after the close-out start and respects /habitnudge off', async () => {
  const { db, tg, d } = await member(6);
  assert.equal(await habitCron(db.users.get(6), { db, tg, now: T('20:10') }), 0); // before 20:30
  assert.equal(await habitCron(db.users.get(6), { db, tg, now: T('20:40') }), 1);
  assert.match(last(tg).t, /Evening habit check\. Which habits did you do today\?/);
  const x = await member(7);
  await handleUpdate(msg(7, '/habitnudge'), x.d);
  assert.match(last(x.tg).t, /nudges are off/);
  assert.equal(await habitCron(x.db.users.get(7), { db: x.db, tg: x.tg, now: T('10:15') }), 0);
  assert.equal(await habitCron(x.db.users.get(7), { db: x.db, tg: x.tg, now: T('20:40') }), 0);
  await handleUpdate(msg(7, '/habitnudge'), x.d);
  assert.equal(x.db.users.get(7).habit_nudge, true);
});

test('quiet hours stop habit messages through the reminder run', async () => {
  const { db, tg } = await member(8, { quiet: '22:00-05:00', remind_time: '21:00' });
  await runReminders({ db, tg, now: T('23:00') });
  assert.equal(tg.out.length, 0);
});

test('log yesterday: only yesterday, one habit at a time, no double logging', async () => {
  const { db, tg, d } = await member(9);
  await handleUpdate(cb(9, 'hb:yl'), d);
  assert.match(last(tg).t, /Yesterday's habits:/);
  await handleUpdate(cb(9, `hb:y:${hid(db)}`), d);
  assert.match(last(tg).t, /Logged: Read 10 pages\. 1 left for yesterday/);
  assert.equal(await db.hasHabitLog(hid(db), '2026-11-30'), true);
  assert.equal(await db.hasHabitLog(hid(db), '2026-12-01'), false);
  await handleUpdate(cb(9, `hb:y:${hid(db)}`), d);
  assert.equal(db.hlogs.filter((l) => l.habit_id === hid(db)).length, 1);
  await handleUpdate(cb(9, `hb:y:${hid(db, 1)}`), d);
  assert.match(last(tg).t, /Yesterday is complete/);
  await handleUpdate(cb(9, 'hb:yl'), d);
  assert.match(last(tg).t, /already logged|all logged/i);
});

test('own habit time: habits leave the daily reminder and arrive at that time', async () => {
  const { db, tg, d } = await member(10);
  await handleUpdate(msg(10, '/habittime 9pm'), d);
  assert.equal(db.users.get(10).habit_time, '21:00');
  await runReminders({ db, tg, now: T('06:00') });
  assert.doesNotMatch(last(tg).t, /Habits today/);
  assert.equal(await habitCron(db.users.get(10), { db, tg, now: T('21:05') }), 1);
  assert.match(last(tg).t, /^Habits today:/);
  await handleUpdate(msg(10, '/habittime nonsense'), d);
  assert.match(last(tg).t, /Send a time/);
  await handleUpdate(msg(10, '/habittime reset'), d);
  assert.equal(db.users.get(10).habit_time, null);
});

test('habit settings are Premium only, and callbacks are gated', async () => {
  const { db, tg, d } = await member(11, { plan_until: null });
  await handleUpdate(msg(11, '/habittime 9pm'), d);
  assert.match(last(tg).t, /part of Premium/);
  await handleUpdate(cb(11, `hb:t:${hid(db)}`), d);
  assert.match(last(tg).t, /part of Premium/);
  assert.equal(db.hlogs.length, 0);
});
