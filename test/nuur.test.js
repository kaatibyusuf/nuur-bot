import test from 'node:test';
import assert from 'node:assert/strict';
import { handleUpdate, runReminders, computeStreak, parseTime, dueForReminder, localParts, addDays } from '../lib/logic.js';
import webhook from '../api/webhook.js';

function mem() {
  const users = new Map(), checkins = [];
  return {
    users, checkins,
    async getUser(c) { return users.get(c) ? { ...users.get(c) } : null; },
    async saveUser(c, p) { users.set(c, { chat_id: c, tz: 'Africa/Lagos', remind_time: '06:00', state: 'idle', ctx: {}, onboarded: false, active: true, last_reminded: null, ...(users.get(c) || {}), ...p }); },
    async getCheckin(c, d) { return checkins.find((x) => x.chat_id === c && x.day === d) || null; },
    async saveCheckin(c, d, v) { const i = checkins.findIndex((x) => x.chat_id === c && x.day === d); const row = { chat_id: c, day: d, ...v }; if (i < 0) checkins.push(row); else checkins[i] = row; },
    async listDays(c) { return checkins.filter((x) => x.chat_id === c).map((x) => x.day).sort().reverse(); },
    async getPrevCheckin(c, b) { return checkins.filter((x) => x.chat_id === c && x.day < b).sort((a, z) => z.day.localeCompare(a.day))[0] || null; },
    async listCheckins(c) { return checkins.filter((x) => x.chat_id === c).sort((a, z) => a.day.localeCompare(z.day)); },
    async deleteAll(c) { users.delete(c); for (let i = checkins.length - 1; i >= 0; i--) if (checkins[i].chat_id === c) checkins.splice(i, 1); },
    async listActiveUsers() { return [...users.values()].filter((u) => u.active && u.onboarded); }
  };
}
function bot() { const out = []; return { out, send: async (c, t, r) => { out.push({ c, t, r }); }, answer: async () => {} }; }
const NOW = new Date('2026-12-01T07:00:00Z'); // 08:00 in Lagos
const msg = (id, text, type = 'private') => ({ message: { chat: { id, type }, from: { id }, text } });
const cb = (id, data) => ({ callback_query: { id: 'q', from: { id }, message: { chat: { id, type: 'private' } }, data } });
const last = (b) => b.out[b.out.length - 1];

test('parseTime', () => {
  assert.equal(parseTime('6:30am'), '06:30');
  assert.equal(parseTime('6pm'), '18:00');
  assert.equal(parseTime('12am'), '00:00');
  assert.equal(parseTime('18:05'), '18:05');
  assert.equal(parseTime('25:00'), null);
  assert.equal(parseTime('soon'), null);
});

test('computeStreak', () => {
  assert.deepEqual(computeStreak([], '2026-12-01'), { current: 0, longest: 0 });
  assert.equal(computeStreak(['2026-11-30', '2026-11-29'], '2026-12-01').current, 2);
  assert.equal(computeStreak(['2026-12-01', '2026-11-30'], '2026-12-01').current, 2);
  assert.equal(computeStreak(['2026-11-20'], '2026-12-01').current, 0);
  assert.equal(computeStreak(['2026-11-01', '2026-11-02', '2026-11-03', '2026-11-10'], '2026-12-01').longest, 3);
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
});

test('onboarding then first check-in', async () => {
  const db = mem(), tg = bot(), d = { db, tg, now: NOW };
  await handleUpdate(msg(1, '/start'), d);
  assert.match(last(tg).t, /What should I call you/);
  await handleUpdate(msg(1, 'Amina'), d);
  assert.match(last(tg).t, /timezone/);
  await handleUpdate(cb(1, 'tz:Africa/Lagos'), d);
  assert.match(last(tg).t, /remind you/);
  await handleUpdate(cb(1, 'rt:06:00'), d);
  assert.match(last(tg).t, /All set, Amina/);
  assert.equal(db.users.get(1).onboarded, true);
  await handleUpdate(msg(1, '/checkin'), d);
  assert.match(last(tg).t, /feeling/);
  await handleUpdate(cb(1, 'mood:4'), d);
  await handleUpdate(msg(1, 'Finish chapter one'), d);
  assert.match(last(tg).t, /Streak: 1 day\./);
  assert.equal(db.checkins[0].mood, 4);
  await handleUpdate(msg(1, '/checkin'), d);
  assert.match(last(tg).t, /already checked in/);
});

test('asks about yesterday when a previous check-in exists', async () => {
  const db = mem(), tg = bot(), d = { db, tg, now: NOW };
  await db.saveUser(2, { name: 'Bala', onboarded: true });
  await db.saveCheckin(2, '2026-11-30', { priority: 'Run 3km', mood: 3 });
  await handleUpdate(msg(2, '/checkin'), d);
  assert.match(last(tg).t, /yesterday's priority/);
  await handleUpdate(cb(2, 'yd:partly'), d);
  await handleUpdate(cb(2, 'mood:5'), d);
  await handleUpdate(msg(2, 'Read 20 pages'), d);
  const row = db.checkins.find((x) => x.day === '2026-12-01');
  assert.equal(row.prev_done, 'partly');
  assert.match(last(tg).t, /Streak: 2 days/);
});

test('stale buttons and group chats are ignored safely', async () => {
  const db = mem(), tg = bot(), d = { db, tg, now: NOW };
  await db.saveUser(3, { name: 'Cee', onboarded: true });
  await handleUpdate(cb(3, 'mood:5'), d);
  assert.match(last(tg).t, /step has ended/);
  const n = tg.out.length;
  await handleUpdate(msg(3, '/checkin', 'group'), d);
  assert.equal(tg.out.length, n);
});

test('bad timezone and time are rejected, good ones accepted', async () => {
  const db = mem(), tg = bot(), d = { db, tg, now: NOW };
  await db.saveUser(4, { name: 'Dee', onboarded: true });
  await handleUpdate(msg(4, '/timezone'), d);
  await handleUpdate(msg(4, 'Mars/Olympus'), d);
  assert.match(last(tg).t, /could not read/);
  await handleUpdate(msg(4, 'Europe/London'), d);
  assert.equal(db.users.get(4).tz, 'Europe/London');
  await handleUpdate(msg(4, '/time'), d);
  await handleUpdate(msg(4, 'whenever'), d);
  assert.match(last(tg).t, /could not read/);
  await handleUpdate(msg(4, '5:45am'), d);
  assert.equal(db.users.get(4).remind_time, '05:45');
});

test('delete erases everything', async () => {
  const db = mem(), tg = bot(), d = { db, tg, now: NOW };
  await db.saveUser(5, { name: 'Eve', onboarded: true });
  await db.saveCheckin(5, '2026-11-30', { priority: 'x', mood: 3 });
  await handleUpdate(msg(5, '/delete'), d);
  await handleUpdate(cb(5, 'del:yes'), d);
  assert.equal(db.users.has(5), false);
  assert.equal(db.checkins.length, 0);
});

test('reminders: window, once per day, skips done and blocked', async () => {
  const db = mem(), tg = bot();
  await db.saveUser(10, { name: 'A', onboarded: true, remind_time: '06:00' });
  await db.saveUser(11, { name: 'B', onboarded: true, remind_time: '09:00' });
  await db.saveUser(12, { name: 'C', onboarded: true, remind_time: '07:00' });
  await db.saveCheckin(12, '2026-12-01', { priority: 'done', mood: 3 });
  assert.equal(await runReminders({ db, tg, now: NOW }), 1);
  assert.equal(tg.out[0].c, 10);
  assert.equal(await runReminders({ db, tg, now: NOW }), 0);
  const far = new Date('2026-12-01T12:00:00Z');
  assert.equal(dueForReminder({ tz: 'Africa/Lagos', remind_time: '06:00', last_reminded: null }, far, false), false);
  const bad = { send: async () => { const e = new Error('blocked'); e.code = 403; throw e; } };
  await db.saveUser(13, { name: 'D', onboarded: true, remind_time: '06:00' });
  await runReminders({ db, tg: bad, now: NOW });
  assert.equal(db.users.get(13).active, false);
  assert.equal(localParts('Africa/Lagos', NOW).hm, '08:00');
});

test('webhook rejects a wrong secret', async () => {
  process.env.TELEGRAM_WEBHOOK_SECRET = 's3cret';
  const res = { code: 0, status(c) { this.code = c; return this; }, end() { return this; }, json() { return this; }, send() { return this; } };
  await webhook({ method: 'POST', headers: { 'x-telegram-bot-api-secret-token': 'nope' }, body: {} }, res);
  assert.equal(res.code, 401);
});
