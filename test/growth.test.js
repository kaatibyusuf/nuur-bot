import test from 'node:test';
import assert from 'node:assert/strict';
import { handleUpdate, runReminders, buildReview } from '../lib/logic.js';
import { monthlyExtras, outcomes } from '../lib/insight.js';
import { buildMonthly } from '../lib/premium.js';
import { readingStats, closeoutDue } from '../lib/growth.js';
import { mem2 as mem, bot } from './memdb.js';

const NOW = new Date('2026-12-01T19:30:00Z'); // Tue 20:30 Lagos
const msg = (id, text) => ({ message: { chat: { id, type: 'private' }, from: { id }, text } });
const cb = (id, data) => ({ callback_query: { id: 'q', from: { id }, message: { chat: { id, type: 'private' } }, data } });
const last = (b) => b.out[b.out.length - 1];
async function member(id, extra = {}, now = NOW) {
  const db = mem(), tg = bot(), d = { db, tg, now };
  await db.saveUser(id, { onboarded: true, name: 'Amina', tz: 'Africa/Lagos', remind_time: '06:00', ...extra });
  return { db, tg, d };
}

test('close-out: asked in the evening once, answer stored, weekly count shown', async () => {
  const { db, tg, d } = await member(1);
  await db.saveCheckin(1, '2026-12-01', { priority: 'Write chapter', mood: 4 });
  assert.equal(closeoutDue(db.users.get(1), NOW), true);
  const r = await runReminders({ db, tg, now: NOW });
  assert.equal(r.closeouts, 1);
  assert.match(last(tg).t, /Did you do today's priority/);
  assert.match(last(tg).t, /\/closeout/);
  assert.equal((await runReminders({ db, tg, now: new Date(NOW.getTime() + 900000) })).closeouts, 0);
  await handleUpdate(cb(1, 'co:done'), d);
  assert.equal((await db.getCheckin(1, '2026-12-01')).closeout, 'done');
  assert.match(last(tg).t, /1 of 1 priority finished/);
  await handleUpdate(cb(1, 'co:no'), d);
  assert.match(last(tg).t, /Already noted/);
});

test('close-out: not sent without a check-in, outside the window, or when turned off', async () => {
  const a = await member(2);
  assert.equal((await runReminders({ db: a.db, tg: a.tg, now: NOW })).closeouts, 0);
  const b = await member(3);
  await b.db.saveCheckin(3, '2026-12-01', { priority: 'x', mood: 3 });
  assert.equal((await runReminders({ db: b.db, tg: b.tg, now: new Date('2026-12-01T10:00:00Z') })).closeouts, 0);
  await handleUpdate(msg(3, '/closeout'), b.d);
  assert.equal(b.db.users.get(3).closeout, false);
  assert.equal((await runReminders({ db: b.db, tg: b.tg, now: NOW })).closeouts, 0);
  await handleUpdate(msg(3, '/closeout'), b.d);
  assert.equal(b.db.users.get(3).closeout, true);
});

test('close-out answer replaces the next morning yesterday question', async () => {
  const next = new Date('2026-12-02T06:00:00Z');
  const { db, tg, d } = await member(4, {}, next);
  await db.saveCheckin(4, '2026-12-01', { priority: 'Write', mood: 4, closeout: 'partly' });
  await handleUpdate(msg(4, '/checkin'), d);
  assert.match(last(tg).t, /How are you feeling/);
  assert.equal(db.users.get(4).ctx.prev_done, 'partly');
});

test('weekly review shows the close-out count, and old data is unchanged', () => {
  const cs = [{ day: '2026-12-01', priority: 'a', mood: 3, closeout: 'done' }, { day: '2026-12-02', priority: 'b', mood: 4, closeout: 'no' }];
  assert.match(buildReview({ date: '2026-12-04', checkins: cs, goals: [], streak: 2, tz: 'Africa/Lagos' }), /Evening close-out: you finished 1 of 2 priorities/);
  assert.doesNotMatch(buildReview({ date: '2026-12-04', checkins: [{ day: '2026-12-01', priority: 'a', mood: 3 }], goals: [], streak: 1, tz: 'Africa/Lagos' }), /close-out/);
});

test('reading log: pages add up, streak counts, bad input refused', async () => {
  const { db, tg, d } = await member(5);
  await handleUpdate(msg(5, '/pages 12'), d);
  await handleUpdate(cb(5, 'pg:10'), d);
  assert.equal(db.users.get(5).pages_log['2026-12-01'], 22);
  assert.match(last(tg).t, /Today: 22 pages/);
  assert.match(last(tg).t, /Reading streak: 1 day/);
  await handleUpdate(msg(5, '/pages abc'), d);
  assert.match(last(tg).t, /between 1 and 1000/);
  await handleUpdate(cb(5, 'pg:reset'), d);
  assert.equal(db.users.get(5).pages_log['2026-12-01'], undefined);
  const s = readingStats({ '2026-11-30': 5, '2026-12-01': 3 }, '2026-12-01');
  assert.deepEqual([s.streak, s.month, s.today], [2, 3, 3]);
});

test('invite reward: friend reaching 3 days gives both a bonus freeze, once', async () => {
  const db = mem(), tg = bot(), d = { db, tg, now: new Date('2026-12-03T07:00:00Z') };
  await db.saveUser(10, { onboarded: true, name: 'Inviter', tz: 'Africa/Lagos' });
  await db.saveUser(11, { onboarded: true, name: 'Friend', tz: 'Africa/Lagos', referred_by: 10, state: 'priority', ctx: { mood: 3 } });
  await db.saveCheckin(11, '2026-12-01', { priority: 'a', mood: 3 });
  await db.saveCheckin(11, '2026-12-02', { priority: 'b', mood: 3 });
  await handleUpdate(msg(11, 'Read a book'), d);
  assert.equal(db.users.get(11).bonus_freezes, 1);
  assert.equal(db.users.get(10).bonus_freezes, 1);
  assert.equal(db.users.get(10).ref_rewards, 1);
  assert.ok(tg.out.some((m) => m.c === 10 && /bonus streak freeze/.test(m.t)));
  await db.saveUser(11, { state: 'priority', ctx: { mood: 3 } });
  await handleUpdate(msg(11, 'Again'), d);
  assert.equal(db.users.get(10).bonus_freezes, 1);
});

test('bonus freeze covers a missed day after the monthly one is spent', async () => {
  const { db, tg, d } = await member(12, { freeze_month: '2026-12', bonus_freezes: 1, state: 'priority', ctx: { mood: 3 } }, new Date('2026-12-10T07:00:00Z'));
  for (const day of ['2026-12-05', '2026-12-06', '2026-12-07', '2026-12-08']) await db.saveCheckin(12, day, { priority: 'x', mood: 3 });
  await handleUpdate(msg(12, 'Back at it'), d);
  assert.deepEqual(db.users.get(12).freezes, ['2026-12-09']);
  assert.equal(db.users.get(12).bonus_freezes, 0);
  assert.match(tg.out.map((m) => m.t).join('\n'), /used your streak freeze/);
});

test('rest day: keeps the streak, stops the reminder, two a month, not after a check-in', async () => {
  const morning = new Date('2026-12-03T06:00:00Z');
  const { db, tg, d } = await member(13, {}, morning);
  for (const day of ['2026-12-01', '2026-12-02']) await db.saveCheckin(13, day, { priority: 'x', mood: 3 });
  await handleUpdate(msg(13, '/rest'), d);
  assert.match(last(tg).t, /2 left this month/);
  await handleUpdate(cb(13, 'rs:sick'), d);
  assert.match(last(tg).t, /streak is kept \(3 days\)/);
  assert.deepEqual(db.users.get(13).freezes, ['2026-12-03']);
  const r = await runReminders({ db, tg, now: new Date('2026-12-03T06:30:00Z') });
  assert.equal(r.reminded, 0);
  await handleUpdate(msg(13, '/rest'), d);
  assert.match(last(tg).t, /already a rest day/);
  const e = await member(14, {}, morning);
  await e.db.saveCheckin(14, '2026-12-03', { priority: 'x', mood: 3 });
  await handleUpdate(msg(14, '/rest'), e.d);
  assert.match(last(e.tg).t, /already checked in/);
  const f = await member(15, { rest_ym: '2026-12', rest_n: 2 }, morning);
  await handleUpdate(msg(15, '/rest'), f.d);
  assert.match(last(f.tg).t, /used your 2 rest days/);
});

test('monthly extras: best day and weekly completion trend need enough data', () => {
  assert.deepEqual(monthlyExtras([{ day: '2026-12-01', priority: 'a', closeout: 'done' }]), []);
  const rows = [];
  // Tuesdays done, Wednesdays missed, across four weeks
  for (const [d, c] of [['2026-12-01', 'done'], ['2026-12-02', 'no'], ['2026-12-08', 'done'], ['2026-12-09', 'no'], ['2026-12-15', 'done'], ['2026-12-16', 'no'], ['2026-12-22', 'partly'], ['2026-12-23', 'no']]) rows.push({ day: d, priority: 'x', mood: 3, closeout: c });
  const out = monthlyExtras(rows).join('\n');
  assert.match(out, /Best day for finishing priorities: Tue/);
  assert.match(out, /Hardest: Wed/);
  assert.match(out, /Week 1 ▰/);
  assert.equal(outcomes(rows).length, 8);
  const report = buildMonthly({ ym: '2026-12', span: 31, checkins: rows, goals: [], tz: 'Africa/Lagos', lastDate: '2026-12-31' });
  assert.match(report, /Best day for finishing priorities/);
});

test('morning answer is credited to the previous day when there is no close-out', () => {
  const o = outcomes([{ day: '2026-12-01', priority: 'a' }, { day: '2026-12-02', priority: 'b', prev_done: 'yes' }]);
  assert.deepEqual(o.map((x) => [x.day, x.v]), [['2026-12-01', 'yes']]);
});
