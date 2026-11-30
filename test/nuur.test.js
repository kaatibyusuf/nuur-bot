import test from 'node:test';
import assert from 'node:assert/strict';
import { handleUpdate, runReminders, computeStreak, parseTime, dueForReminder, localParts, addDays, validDate, daysBetween } from '../lib/logic.js';
import { PROMPTS, promptFor } from '../lib/prompts.js';
import webhook from '../api/webhook.js';

function mem() {
  const users = new Map(), checkins = [], goals = []; let gid = 1;
  return {
    users, checkins, goals,
    async getUser(c) { return users.get(c) ? { ...users.get(c) } : null; },
    async saveUser(c, p) { users.set(c, { chat_id: c, tz: 'Africa/Lagos', remind_time: '06:00', state: 'idle', ctx: {}, onboarded: false, active: true, last_reminded: null, weekly: true, last_review: null, ...(users.get(c) || {}), ...p }); },
    async getCheckin(c, d) { return checkins.find((x) => x.chat_id === c && x.day === d) || null; },
    async saveCheckin(c, d, v) { const i = checkins.findIndex((x) => x.chat_id === c && x.day === d); const row = { chat_id: c, day: d, ...v }; if (i < 0) checkins.push(row); else checkins[i] = row; },
    async listDays(c) { return checkins.filter((x) => x.chat_id === c).map((x) => x.day).sort().reverse(); },
    async getPrevCheckin(c, b) { return checkins.filter((x) => x.chat_id === c && x.day < b).sort((a, z) => z.day.localeCompare(a.day))[0] || null; },
    async listCheckins(c) { return checkins.filter((x) => x.chat_id === c).sort((a, z) => a.day.localeCompare(z.day)); },
    async deleteAll(c) { users.delete(c); for (let i = checkins.length - 1; i >= 0; i--) if (checkins[i].chat_id === c) checkins.splice(i, 1); },
    async listGoals(c, st) { return goals.filter((g) => g.chat_id === c && (!st || g.status === st)).map((g) => ({ ...g })); },
    async addGoal(c, title, deadline) { goals.push({ id: gid++, chat_id: c, title, deadline: deadline || null, status: 'active', done_at: null }); },
    async getGoal(c, id) { const g = goals.find((x) => x.id === id && x.chat_id === c); return g ? { ...g } : null; },
    async setGoalDone(c, id, at) { const g = goals.find((x) => x.id === id && x.chat_id === c); if (g) { g.status = 'done'; g.done_at = at; } },
    async deleteGoal(c, id) { const i = goals.findIndex((x) => x.id === id && x.chat_id === c); if (i >= 0) goals.splice(i, 1); },
    async listCheckinsBetween(c, from, to) { return checkins.filter((x) => x.chat_id === c && x.day >= from && x.day <= to).sort((a, z) => a.day.localeCompare(z.day)); },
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
  assert.equal((await runReminders({ db, tg, now: NOW })).reminded, 1);
  assert.equal(tg.out[0].c, 10);
  assert.equal((await runReminders({ db, tg, now: NOW })).reminded, 0);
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

test('daily reminder carries the prompt; /prompt matches it', async () => {
  const db = mem(), tg = bot(), d = { db, tg, now: NOW };
  await db.saveUser(20, { name: 'Zed', onboarded: true, remind_time: '06:00' });
  await runReminders({ db, tg, now: NOW });
  assert.match(tg.out[0].t, /Today's prompt: /);
  assert.ok(tg.out[0].t.includes(promptFor('2026-12-01')));
  await handleUpdate(msg(20, '/prompt'), d);
  assert.ok(last(tg).t.includes(promptFor('2026-12-01')));
  assert.notEqual(promptFor('2026-12-01'), promptFor('2026-12-02'));
  assert.equal(promptFor('2026-12-01'), promptFor(addDays('2026-12-01', PROMPTS.length)));
});

test('dates', () => {
  assert.equal(validDate('2026-12-31'), true);
  assert.equal(validDate('2026-02-30'), false);
  assert.equal(validDate('tomorrow'), false);
  assert.equal(daysBetween('2026-12-01', '2026-12-31'), 30);
  assert.equal(localParts('Africa/Lagos', new Date('2026-12-04T17:30:00Z')).wd, 'Fri');
});

test('goals: add with button deadline, typed date, limits, done, drop, isolation', async () => {
  const db = mem(), tg = bot(), d = { db, tg, now: NOW };
  await db.saveUser(30, { name: 'G', onboarded: true });
  await db.saveUser(31, { name: 'H', onboarded: true });
  await handleUpdate(msg(30, '/goals'), d);
  assert.match(last(tg).t, /no active goals/);
  await handleUpdate(cb(30, 'ga'), d);
  await handleUpdate(msg(30, 'Finish chapter one'), d);
  assert.match(last(tg).t, /When is it due/);
  await handleUpdate(cb(30, 'gl:30'), d);
  assert.match(last(tg).t, /Goal added: Finish chapter one \(due 2026-12-31\)/);
  await handleUpdate(msg(30, '/addgoal'), d);
  await handleUpdate(msg(30, 'Run 5km'), d);
  await handleUpdate(msg(30, '2020-01-01'), d);
  assert.match(last(tg).t, /future date/);
  await handleUpdate(msg(30, '2027-02-01'), d);
  assert.equal(db.goals.length, 2);
  await handleUpdate(msg(30, '/addgoal'), d);
  await handleUpdate(msg(30, 'Read'), d);
  await handleUpdate(msg(30, 'skip'), d);
  assert.equal(db.goals.length, 3);
  await handleUpdate(msg(30, '/addgoal'), d);
  assert.match(last(tg).t, /already have 3 active goals/);
  await handleUpdate(msg(30, '/goals'), d);
  assert.match(last(tg).t, /1\. Finish chapter one, due 2026-12-31 \(30 days left\)/);
  const id1 = db.goals[0].id;
  await handleUpdate(cb(31, 'gd:' + id1), d);
  assert.match(last(tg).t, /no longer active/);
  assert.equal(db.goals[0].status, 'active');
  await handleUpdate(cb(30, 'gd:' + id1), d);
  assert.match(last(tg).t, /Goal done: Finish chapter one/);
  await handleUpdate(cb(30, 'gx:' + db.goals[1].id), d);
  assert.equal(db.goals.length, 2);
  await handleUpdate(cb(31, 'gl:30'), d);
  assert.match(last(tg).t, /step has ended/);
});

test('weekly review: Friday evening, once, respects opt-out and empty weeks', async () => {
  const db = mem(), tg = bot();
  const FRI = new Date('2026-12-04T17:30:00Z'); // 18:30 Lagos, Friday
  for (const id of [40, 41, 42, 43]) await db.saveUser(id, { name: 'U' + id, onboarded: true, remind_time: '23:00' });
  await db.saveUser(41, { weekly: false });
  for (const id of [40, 41]) {
    await db.saveCheckin(id, '2026-12-02', { priority: 'Write outline', mood: 4, prev_done: 'yes' });
    await db.saveCheckin(id, '2026-12-03', { priority: 'Draft intro', mood: 2, prev_done: 'partly' });
  }
  await db.addGoal(40, 'Finish chapter one', '2026-12-10');
  const r = await runReminders({ db, tg, now: FRI });
  assert.equal(r.reviewed, 1);
  const rev = tg.out.find((m) => m.c === 40).t;
  assert.match(rev, /Check-ins: 2 of 7/);
  assert.match(rev, /Average mood: 3\.0 out of 5/);
  assert.match(rev, /1 yes, 1 partly, 0 no/);
  assert.match(rev, /Wed: Write outline/);
  assert.match(rev, /1\. Finish chapter one, due 2026-12-10 \(6 days left\)/);
  assert.equal(tg.out.some((m) => m.c === 41 || m.c === 42 || m.c === 43), false);
  assert.equal((await runReminders({ db, tg, now: FRI })).reviewed, 0);
  const THU = new Date('2026-12-03T17:30:00Z');
  await db.saveUser(40, { last_review: null });
  assert.equal((await runReminders({ db, tg, now: THU })).reviewed, 0);
});

test('/weekly toggles', async () => {
  const db = mem(), tg = bot(), d = { db, tg, now: NOW };
  await db.saveUser(50, { name: 'W', onboarded: true });
  await handleUpdate(msg(50, '/weekly'), d);
  assert.equal(db.users.get(50).weekly, false);
  await handleUpdate(msg(50, '/weekly'), d);
  assert.equal(db.users.get(50).weekly, true);
});
