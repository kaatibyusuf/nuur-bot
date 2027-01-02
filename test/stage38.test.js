import test from 'node:test';
import assert from 'node:assert/strict';
import { handleApp, joined } from '../lib/app.js';
import { handleUpdate } from '../lib/logic.js';
import { addDays } from '../lib/util.js';
import { mem2 as mem, bot } from './memdb.js';

// Stage 38: evening close-out, rest and pause, Qur'an pages, adhkar and the calendar in the app.
const NOW = new Date('2027-01-20T10:00:00+01:00'), TODAY = '2027-01-20', at = (n) => new Date(NOW.getTime() + n * 86400000);
async function start(mailTo = 'amina@example.com') {
  const db = mem(), tg = bot(), box = [];
  const call = async (body, key, now = NOW) => {
    const res = { code: 0, body: null, setHeader() {}, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
    await handleApp({ method: 'POST', body, headers: { 'content-type': 'application/json', 'x-real-ip': '1.1.1.1', ...(key ? { authorization: 'Bearer ' + key } : {}) } }, res, { db, tg, now, mail: async (to, code) => { box.push(code); return true; } });
    return res;
  };
  await call({ action: 'email_start', email: mailTo });
  const key = (await call({ action: 'email_check', email: mailTo, code: box[0] })).body.session;
  await call({ action: 'profile', name: 'Amina', tz: 'Africa/Lagos' }, key);
  const id = await db.appAccount(mailTo);
  return { db, tg, id, key, call, act: (action, more = {}, now) => call({ action, ...more }, key, now), fill: async (from, n) => { for (let i = 0; i < n; i++) await db.saveCheckin(id, addDays(from, i), { priority: 'Day ' + i, mood: 3 }); } };
}

test('the evening question is answered once a day, can be changed, and tomorrow does not ask again', async () => {
  const { db, id, act } = await start();
  assert.equal((await act('closeout', { value: 'done', date: TODAY })).body.error, 'day', 'nothing to answer yet');
  await act('checkin', { priority: 'Read', mood: 4 });
  assert.equal((await act('closeout', { value: 'maybe', date: TODAY })).body.error, 'closeout');
  assert.equal((await act('closeout', { value: 'partly', date: TODAY })).body.today.result, 'partly');
  const r = await act('closeout', { value: 'done', date: TODAY }); assert.equal(r.body.today.result, 'done'); assert.equal(r.body.today.priority, 'Read');
  await act('checkin_edit', { priority: 'Read more', mood: 5, date: TODAY }); assert.equal((await db.getCheckin(id, TODAY)).closeout, 'done');
  assert.equal((await act('closeout', { value: 'no', date: TODAY }, at(1))).body.error, 'day');
  const n = await act('checkin', { priority: 'Write', mood: 3 }, at(1)); assert.equal(n.body.yesterday, null);
  assert.equal((await db.getCheckin(id, '2027-01-21')).prev_done, 'yes');
  assert.equal((await act('closeout', { on: false })).body.evening.on, false); assert.equal((await act('closeout', { on: true })).body.evening.on, true);
});
test('a rest day keeps the streak, twice a month, and not after a check-in', async () => {
  const { db, id, act, fill } = await start(); await fill('2027-01-15', 5);
  assert.equal((await act('rest', { reason: 'x' })).body.error, 'rest');
  const r = await act('rest', { reason: 'sick' }); assert.deepEqual(r.body.rest, { today: true, left: 1, month: 2 }); assert.equal(r.body.streak.current, 6); assert.ok(r.body.held.includes(TODAY));
  assert.equal((await act('rest', { reason: 'sick' })).body.rest.left, 1, 'asking twice costs one');
  const c = await act('checkin', { priority: 'Back', mood: 3 }, at(1)); assert.equal(c.body.streak.current, 7);
  assert.equal((await act('rest', { reason: 'rest' }, at(1))).body.error, 'rest_done');
  await act('rest', { reason: 'rest' }, at(2)); assert.equal((await act('rest', { reason: 'rest' }, at(3))).body.error, 'rest_used');
  assert.equal((await act('rest', { reason: 'rest' }, new Date('2027-02-01T10:00:00+01:00'))).body.rest.left, 1, 'a new month');
  assert.equal((await db.getUser(id)).freezes.length, 3);
});
test('a pause holds the streak, can be changed or ended, and a second one does not forget the first', async () => {
  const { act, fill } = await start(); await fill('2027-01-15', 5);
  for (const days of [0, 31, 2.5, '7']) assert.equal((await act('pause', { days })).body.error, 'pause');
  let r = await act('pause', { days: 3 }); assert.deepEqual(r.body.pause, { from: TODAY, until: '2027-01-22', max: 30 }); assert.equal(r.body.streak.current, 6);
  r = await act('pause', { days: 5 }, at(1)); assert.equal(r.body.pause.from, TODAY); assert.equal(r.body.pause.until, '2027-01-25');
  r = await act('pause', { off: true }, at(2)); assert.equal(r.body.pause.until, null); assert.equal(r.body.streak.current, 7);
  await act('checkin', { priority: 'Back', mood: 3 }, at(2));
  r = await act('pause', { days: 2 }, at(3)); assert.equal(r.body.streak.current, 9, 'five days, two held, one, and today');
  assert.equal((await act('pause', { off: true }, at(3))).body.streak.current, 8, 'ended on the day it began');
});
test('Qur’an pages add up by day and can be cleared', async () => {
  const { act } = await start();
  for (const n of [0, 605, 1.5, '3']) assert.equal((await act('quran', { n })).body.error, 'quran');
  await act('quran', { n: 2 }, at(-1)); await act('quran', { n: 5 });
  const r = await act('quran', { n: 1 }); assert.equal(r.body.quran.today, 6); assert.equal(r.body.quran.month, 8); assert.equal(r.body.quran.streak, 2); assert.deepEqual(r.body.quran.week, [0, 0, 0, 0, 0, 2, 6]);
  assert.equal(r.body.pages.today, 0, 'book pages are separate');
  assert.equal((await act('quran', { undo: true })).body.quran.month, 2);
});
test('adhkar: ticks, a streak and reminder times', async () => {
  const { db, id, act } = await start();
  await act('adhkar', { which: 'e', done: true }, at(-1));
  let r = await act('adhkar', { which: 'm', done: true }); assert.deepEqual(r.body.adhkar.today, ['m']); assert.equal(r.body.adhkar.streak, 2);
  r = await act('adhkar', { which: 'm', done: false }); assert.deepEqual(r.body.adhkar.today, []); assert.equal((await db.getUser(id)).adhkar_log[TODAY], undefined);
  r = await act('adhkar', { morning: '05:45', evening: '17:30' }); assert.equal(r.body.adhkar.morning, '05:45');
  r = await act('adhkar', { morning: null }); assert.equal(r.body.adhkar.morning, null); assert.equal(r.body.adhkar.evening, '17:30');
  for (const x of [{ morning: '25:00' }, { evening: '5pm' }]) assert.equal((await act('adhkar', x)).body.error, 'time');
  for (const x of [{}, { which: 'x', done: true }, { which: 'm' }]) assert.equal((await act('adhkar', x)).body.error, 'adhkar');
});
test('the calendar shows one month, how each day went, and no one else’s days', async () => {
  const { db, id, act } = await start();
  await db.saveCheckin(id, '2026-11-30', { priority: 'Old', mood: 2 });
  await db.saveCheckin(id, '2026-12-31', { priority: 'Last', mood: 5 }); await db.saveCheckin(id, '2027-01-01', { priority: 'First', mood: 4, prev_done: 'partly' });
  await db.saveCheckin(7, '2026-12-30', { priority: 'Secret', mood: 1 }); await db.saveUser(id, { freezes: ['2026-12-29', '2027-01-02'] });
  const r = (await act('history', { month: '2026-12' })).body;
  assert.deepEqual(r, { month: '2026-12', today: TODAY, first: '2026-11', days: [{ day: '2026-12-31', priority: 'Last', mood: 5, result: 'partly' }], held: ['2026-12-29'] });
  const now = (await act('history', { month: '2027-01' })).body; assert.equal(now.days.length, 1); assert.deepEqual(now.held, ['2027-01-02']);
  for (const month of ['2027-02', '2027-13', '', null, 5]) assert.equal((await act('history', { month })).body.month, '2027-01');
});
test('joining Telegram brings the new things along, and Telegram’s own choices win', async () => {
  const { db, tg, id, key, call, act } = await start();
  await db.saveUser(7, { name: 'Amina', onboarded: true, tz: 'Africa/Lagos', quran_log: { [TODAY]: 9 }, adhkar_evening: '18:00', freezes: ['2027-01-03'] });
  await act('quran', { n: 2 }, at(-1)); await act('quran', { n: 5 }); await act('adhkar', { which: 'm', done: true }); await act('adhkar', { morning: '05:00' }); await act('rest', { reason: 'rest' }); await act('pause', { days: 7 });
  await handleUpdate({ message: { chat: { id: 7, type: 'private' }, from: { id: 7 }, text: '/app' } }, { db, tg, now: NOW });
  const code = /([A-Z0-9]{4}-[A-Z0-9]{4})/.exec(tg.out.at(-1).t)[1], r = (await call({ action: 'telegram', code }, key)).body.data;
  assert.equal(r.quran.today, 9); assert.equal(r.quran.month, 11); assert.deepEqual(r.adhkar.today, ['m']); assert.equal(r.adhkar.morning, null); assert.equal(r.adhkar.evening, '18:00');
  assert.equal(r.pause.until, '2027-01-26'); assert.equal(r.rest.today, true); assert.equal(r.rest.left, 1); assert.deepEqual((await db.getUser(7)).freezes, ['2027-01-03', TODAY]);
  assert.equal(await db.getUser(id), null); assert.deepEqual(joined({}, {}, TODAY), {});
});
