import test from 'node:test';
import assert from 'node:assert/strict';
import { handleUpdate, runReminders, computeStreak, parseTime, dueForReminder, localParts, addDays, validDate, daysBetween } from '../lib/logic.js';
import { PROMPTS, promptFor } from '../lib/prompts.js';
import { runBroadcasts } from '../lib/broadcast.js';
import webhook from '../api/webhook.js';

function mem() {
  const users = new Map(), checkins = [], goals = [], codes = new Map(), habits = [], hlogs = [], enrols = new Map(), challenges = [], members = [], bcs = [], trials = new Map(); let gid = 1, hid = 1, cid = 1, bid = 1;
  return {
    users, checkins, goals, codes, habits, hlogs, enrols, challenges, members, bcs, trials,
    async getUser(c) { return users.get(c) ? { ...users.get(c) } : null; },
    async saveUser(c, p) { users.set(c, { chat_id: c, tz: 'Africa/Lagos', remind_time: '06:00', state: 'idle', ctx: {}, onboarded: false, active: true, last_reminded: null, weekly: true, last_review: null, plan_until: null, partner_id: null, pair_token: null, last_nudge: null, last_notice: null, last_report: null, last_ask: null, trial_used: false, last_upsell: null, ...(users.get(c) || {}), ...p }); },
    async getCheckin(c, d) { return checkins.find((x) => x.chat_id === c && x.day === d) || null; },
    async saveCheckin(c, d, v) { const i = checkins.findIndex((x) => x.chat_id === c && x.day === d); const row = { chat_id: c, day: d, ...v }; if (i < 0) checkins.push(row); else checkins[i] = row; },
    async listDays(c) { return checkins.filter((x) => x.chat_id === c).map((x) => x.day).sort().reverse(); },
    async getPrevCheckin(c, b) { return checkins.filter((x) => x.chat_id === c && x.day < b).sort((a, z) => z.day.localeCompare(a.day))[0] || null; },
    async listCheckins(c) { return checkins.filter((x) => x.chat_id === c).sort((a, z) => a.day.localeCompare(z.day)); },
    async deleteAll(c) { users.delete(c); for (let i = checkins.length - 1; i >= 0; i--) if (checkins[i].chat_id === c) checkins.splice(i, 1); },
    async hasTrial(c) { return trials.has(c); },
    async addTrial(c, hash) { if (trials.has(c) || (hash && [...trials.values()].some((v) => v.hash === hash))) return false; trials.set(c, { hash }); return true; },
    async addBroadcast(text, audience, total) { const b = { id: bid++, text, audience, total, cursor: 0, sent: 0, failed: 0, done: false, lock_until: null }; bcs.push(b); return b; },
    async getOpenBroadcast() { const b = bcs.find((x) => !x.done); return b ? { ...b } : null; },
    async latestBroadcast() { const b = bcs[bcs.length - 1]; return b ? { ...b } : null; },
    async lockBroadcast(id, nowIso, untilIso) { const b = bcs.find((x) => x.id === id && !x.done); if (!b || (b.lock_until && b.lock_until >= nowIso)) return null; b.lock_until = untilIso; return { ...b }; },
    async saveBroadcast(id, p) { Object.assign(bcs.find((x) => x.id === id), p); },
    async listRecipients(aud, cur, lim, nowIso) { return [...users.values()].filter((u) => u.active && u.onboarded && u.chat_id > cur && (aud !== 'premium' || (u.plan_until && u.plan_until > nowIso))).sort((a, z) => a.chat_id - z.chat_id).slice(0, lim).map((u) => ({ chat_id: u.chat_id })); },
    async listAllUsers() { return [...users.values()]; },
    async getUserByToken(t) { return [...users.values()].find((u) => u.pair_token === t) || null; },
    async getCode(c) { return codes.get(c) || null; },
    async getCodeByRef(ref) { return [...codes.values()].find((x) => x.ref === ref) || null; },
    async stats({ nowIso, today, weekAgo }) {
      const all = [...users.values()].filter((u) => u.onboarded);
      return {
        members: all.length, active: all.filter((u) => u.active).length, joined7: all.length, joined30: all.length,
        checkinsToday: checkins.filter((x) => x.day === today).length,
        checkinUsers7: new Set(checkins.filter((x) => x.day >= weekAgo).map((x) => x.chat_id)).size,
        premium: [...users.values()].filter((u) => u.plan_until && u.plan_until > nowIso).length,
        trials: trials.size, codesIssued: codes.size, codesUsed: [...codes.values()].filter((x) => x.used_by).length,
        programmes: enrols.size, habits: habits.length, goals: goals.filter((g) => g.status === 'active').length
      };
    },
    async claimCode(c, by, at) { const x = codes.get(c); if (!x || x.used_by) return false; x.used_by = by; x.used_at = at; return true; },
    async addCodes(rows) { for (const r of rows) codes.set(r.code, { ...r, used_by: null }); },
    async listHabits(c) { return habits.filter((h) => h.chat_id === c); },
    async addHabit(c, title) { habits.push({ id: hid++, chat_id: c, title }); },
    async getHabit(c, id) { return habits.find((h) => h.id === id && h.chat_id === c) || null; },
    async deleteHabit(c, id) { const i = habits.findIndex((h) => h.id === id && h.chat_id === c); if (i >= 0) habits.splice(i, 1); },
    async listHabitDays(id) { return hlogs.filter((l) => l.habit_id === id).map((l) => l.day); },
    async hasHabitLog(id, day) { return hlogs.some((l) => l.habit_id === id && l.day === day); },
    async addHabitLog(c, id, day) { hlogs.push({ habit_id: id, chat_id: c, day }); },
    async deleteHabitLog(id, day) { const i = hlogs.findIndex((l) => l.habit_id === id && l.day === day); if (i >= 0) hlogs.splice(i, 1); },
    async getEnrol(c) { return enrols.get(c) ? { ...enrols.get(c) } : null; },
    async saveEnrol(c, p) { enrols.set(c, { chat_id: c, ...(enrols.get(c) || {}), ...p }); },
    async deleteEnrol(c) { enrols.delete(c); },
    async getActiveChallenge() { return challenges.filter((x) => x.active).slice(-1)[0] || null; },
    async addChallenge(c) { challenges.forEach((x) => { x.active = false; }); const r = { id: cid++, active: true, ...c }; challenges.push(r); return r; },
    async endChallenges() { challenges.forEach((x) => { x.active = false; }); },
    async joinChallenge(id, c) { if (!members.some((m) => m.id === id && m.c === c)) members.push({ id, c }); },
    async listChallengeMembers(id) { return members.filter((m) => m.id === id).map((m) => m.c); },
    async listGoals(c, st) { return goals.filter((g) => g.chat_id === c && (!st || g.status === st)).map((g) => ({ ...g })); },
    async addGoal(c, title, deadline) { goals.push({ id: gid++, chat_id: c, title, deadline: deadline || null, status: 'active', done_at: null }); },
    async getGoal(c, id) { const g = goals.find((x) => x.id === id && x.chat_id === c); return g ? { ...g } : null; },
    async setGoalDone(c, id, at) { const g = goals.find((x) => x.id === id && x.chat_id === c); if (g) { g.status = 'done'; g.done_at = at; } },
    async deleteGoal(c, id) { const i = goals.findIndex((x) => x.id === id && x.chat_id === c); if (i >= 0) goals.splice(i, 1); },
    async listCheckinsBetween(c, from, to) { return checkins.filter((x) => x.chat_id === c && x.day >= from && x.day <= to).sort((a, z) => a.day.localeCompare(z.day)); },
    async listActiveUsers() { return [...users.values()].filter((u) => u.active && u.onboarded); }
  };
}
function bot() { const out = []; return { out, send: async (c, t, r, mk) => { out.push({ c, t, r, mk }); }, answer: async () => {} }; }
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

const ADMIN = 999;
const PREM = '2027-01-15T00:00:00Z';
const adm = (db, tg) => ({ db, tg, now: NOW, admin: ADMIN, premiumUrl: 'https://store.example/nuur' });

test('premium gate, codes, redeem and stacking', async () => {
  const db = mem(), tg = bot(), d = adm(db, tg);
  await db.saveUser(60, { name: 'P', onboarded: true });
  await handleUpdate(msg(60, '/habits'), d);
  assert.match(last(tg).t, /premium feature/);
  await handleUpdate(msg(60, '/premium'), d);
  assert.match(last(tg).t, /Nuur Premium \(monthly\)/);
  assert.match(last(tg).t, /store\.example/);
  await handleUpdate(msg(ADMIN, '/newcode 30 2'), d);
  const codes = last(tg).t.split('\n').slice(1);
  assert.equal(codes.length, 2);
  await handleUpdate(msg(60, '/redeem nonsense'), d);
  assert.match(last(tg).t, /not valid/);
  await handleUpdate(msg(60, '/redeem ' + codes[0]), d);
  assert.match(last(tg).t, /Premium is active until 2026-12-31/);
  await handleUpdate(msg(60, '/redeem ' + codes[0]), d);
  assert.match(last(tg).t, /not valid or has already been used/);
  await handleUpdate(msg(60, '/redeem ' + codes[1]), d);
  assert.match(last(tg).t, /until 2027-01-30/);
  await handleUpdate(msg(60, '/newcode'), d);
  assert.equal(db.codes.size, 2); // non-admin cannot mint codes
});

test('admin: grant, revoke, members; non-admin refused', async () => {
  const db = mem(), tg = bot(), d = adm(db, tg);
  await db.saveUser(61, { name: 'Q', onboarded: true });
  await handleUpdate(msg(61, '/grant 61 30'), d);
  assert.equal(db.users.get(61).plan_until, null);
  await handleUpdate(msg(ADMIN, '/grant 61 10'), d);
  assert.ok(new Date(db.users.get(61).plan_until) > NOW);
  await handleUpdate(msg(ADMIN, '/members'), d);
  assert.match(last(tg).t, /Premium: 1/);
  await handleUpdate(msg(ADMIN, '/revoke 61'), d);
  assert.equal(db.users.get(61).plan_until, null);
});

test('programme: start, lesson, mark done, next day, finish', async () => {
  const db = mem(), tg = bot();
  const d = adm(db, tg);
  await db.saveUser(70, { name: 'Pr', onboarded: true, plan_until: PREM });
  await handleUpdate(msg(70, '/programmes'), d);
  assert.match(last(tg).t, /Consistency Starter \(30 days\)/);
  await handleUpdate(cb(70, 'pp:consistency'), d);
  assert.match(last(tg).t, /day 1 of 30/);
  await handleUpdate(cb(70, 'pm:1'), d);
  assert.match(last(tg).t, /1 of 30 days completed/);
  await handleUpdate(cb(70, 'pm:5'), d);
  assert.match(last(tg).t, /step has ended/);
  await handleUpdate(msg(70, '/programmes'), d);
  await handleUpdate(cb(70, 'pp:consistency'), d);
  assert.match(last(tg).t, /already on Consistency Starter/);
  const d2 = { ...d, now: new Date('2026-12-03T07:00:00Z') };
  await handleUpdate(msg(70, '/programme'), d2);
  assert.match(last(tg).t, /day 3 of 30/);
  await runReminders({ db, tg, now: new Date('2026-12-03T05:30:00Z') });
  assert.match(tg.out.find((m) => /Programme day 3/.test(m.t)).t, /Programme day 3: /);
  const d3 = { ...d, now: new Date('2027-01-05T07:00:00Z') };
  await handleUpdate(msg(70, '/programme'), d3);
  assert.match(last(tg).t, /You finished Consistency Starter/);
  assert.equal(db.enrols.has(70), false);
});

test('habits: add, toggle, streak, limit, remove', async () => {
  const db = mem(), tg = bot(), d = adm(db, tg);
  await db.saveUser(71, { name: 'H', onboarded: true, plan_until: PREM });
  await handleUpdate(msg(71, '/addhabit Read 10 pages'), d);
  await handleUpdate(msg(71, '/addhabit'), d);
  await handleUpdate(msg(71, 'Walk'), d);
  assert.equal(db.habits.length, 2);
  await db.addHabitLog(71, 1, '2026-11-30');
  await handleUpdate(msg(71, '/habits'), d);
  assert.match(last(tg).t, /\[ \] Read 10 pages \(streak 1 day\)/);
  await handleUpdate(cb(71, 'ht:1'), d);
  assert.match(last(tg).t, /\[x\] Read 10 pages \(streak 2 days\)/);
  await handleUpdate(cb(71, 'ht:1'), d);
  assert.match(last(tg).t, /\[ \] Read 10 pages/);
  for (const t of ['a', 'b', 'c']) await handleUpdate(msg(71, '/addhabit ' + t), d);
  await handleUpdate(msg(71, '/addhabit six'), d);
  assert.match(last(tg).t, /5 habits/);
  await handleUpdate(cb(71, 'hx:2'), d);
  assert.equal(db.habits.length, 4);
  await handleUpdate(cb(72, 'ht:1'), d);
  assert.match(last(tg).t, /Send \/start/);
});

test('partner: pair, status, notify on check-in, evening nudge, unpair', async () => {
  const db = mem(), tg = bot(), d = adm(db, tg);
  await db.saveUser(80, { name: 'Ann', onboarded: true, plan_until: PREM });
  await db.saveUser(81, { name: 'Ben', onboarded: true, plan_until: PREM });
  await db.saveUser(82, { name: 'Free', onboarded: true });
  await handleUpdate(msg(80, '/partner'), d);
  const token = db.users.get(80).pair_token;
  assert.match(last(tg).t, new RegExp(token));
  await handleUpdate(msg(82, '/pair ' + token), d);
  assert.match(last(tg).t, /premium feature/);
  await handleUpdate(msg(81, '/pair ' + token), d);
  assert.equal(db.users.get(80).partner_id, 81);
  assert.equal(db.users.get(81).partner_id, 80);
  await handleUpdate(msg(81, '/partner'), d);
  assert.match(last(tg).t, /Ann/);
  assert.match(last(tg).t, /Today: not yet/);
  await handleUpdate(msg(80, '/checkin'), d);
  await handleUpdate(cb(80, 'mood:4'), d);
  const before = tg.out.length;
  await handleUpdate(msg(80, 'Write'), d);
  assert.ok(tg.out.slice(before).some((m) => m.c === 81 && /Ann checked in today/.test(m.t)));
  const EVE = new Date('2026-12-01T18:30:00Z'); // 19:30 Lagos
  await db.saveUser(81, { remind_time: '23:00' });
  const r = await runReminders({ db, tg, now: EVE, premiumUrl: '' });
  assert.ok(r.premium >= 1);
  assert.ok(tg.out.some((m) => m.c === 81 && /Ann has checked in today. Your turn/.test(m.t)));
  await handleUpdate(cb(81, 'pu'), d);
  assert.equal(db.users.get(80).partner_id, null);
});

test('challenge: admin starts, members join, leaderboard ranks', async () => {
  const db = mem(), tg = bot(), d = adm(db, tg);
  await db.saveUser(90, { name: 'Zed', onboarded: true, plan_until: PREM });
  await db.saveUser(91, { name: 'Amy', onboarded: true, plan_until: PREM });
  await handleUpdate(msg(90, '/join'), d);
  assert.match(last(tg).t, /No challenge is running/);
  await handleUpdate(msg(ADMIN, '/newchallenge 21 21-day consistency'), d);
  assert.match(last(tg).t, /Challenge started: 21-day consistency/);
  await handleUpdate(msg(90, '/board'), d);
  assert.match(last(tg).t, /Join the challenge first/);
  await handleUpdate(msg(90, '/join'), d);
  await handleUpdate(msg(91, '/join'), d);
  await handleUpdate(msg(91, '/join'), d);
  assert.match(last(tg).t, /already in/);
  await db.saveCheckin(91, '2026-12-01', { priority: 'x', mood: 3 });
  await db.saveCheckin(90, '2026-12-01', { priority: 'y', mood: 3 });
  await db.saveCheckin(91, '2026-11-30', { priority: 'z', mood: 3 }); // before the start, not counted
  await handleUpdate(msg(91, '/board'), d);
  assert.match(last(tg).t, /1\. Amy: 1 check-in \(you\)\n2\. Zed: 1 check-in/);
  await handleUpdate(msg(ADMIN, '/endchallenge'), d);
  await handleUpdate(msg(90, '/board'), d);
  assert.match(last(tg).t, /No challenge is running/);
});

test('monthly report: on the 1st for last month, and /report', async () => {
  const db = mem(), tg = bot();
  await db.saveUser(100, { name: 'M', onboarded: true, plan_until: '2027-06-01T00:00:00Z', remind_time: '23:00' });
  for (const [day, mood, pd] of [['2026-11-02', 4, 'yes'], ['2026-11-03', 2, 'partly'], ['2026-11-20', 5, 'yes']]) await db.saveCheckin(100, day, { priority: 'p', mood, prev_done: pd });
  await db.addGoal(100, 'Finish book', null);
  const first = new Date('2026-12-01T09:30:00Z'); // 10:30 Lagos on 1 Dec
  const r = await runReminders({ db, tg, now: first });
  const txt = tg.out.find((m) => /Your month: 2026-11/.test(m.t)).t;
  assert.match(txt, /Check-ins: 3 of 30 \(10%\)/);
  assert.match(txt, /Longest streak: 2 days/);
  assert.match(txt, /Average mood: 3\.7 out of 5/);
  assert.match(txt, /first half then second half: 3\.0 then 5\.0/);
  assert.match(txt, /Priorities done: 2 yes, 1 partly, 0 no/);
  assert.equal(r.premium, 1);
  assert.equal((await runReminders({ db, tg, now: first })).premium, 0);
  await db.saveCheckin(100, '2026-12-01', { priority: 'q', mood: 3 });
  await handleUpdate(msg(100, '/report'), { db, tg, now: first, admin: null, premiumUrl: '' });
  assert.match(last(tg).t, /Your month: 2026-12\nCheck-ins: 1 of 1/);
});

test('mentor: ask reaches admin, reply routes back, one question a day', async () => {
  const db = mem(), tg = bot(), d = adm(db, tg);
  await db.saveUser(110, { name: 'Ask', onboarded: true, plan_until: PREM });
  await handleUpdate(msg(110, '/ask'), d);
  await handleUpdate(msg(110, 'How do I stay consistent?'), d);
  const q = tg.out.find((m) => m.c === ADMIN);
  assert.match(q.t, /Chat: 110/);
  assert.match(q.t, /How do I stay consistent\?/);
  await handleUpdate(msg(110, '/ask another'), d);
  assert.match(last(tg).t, /already asked today/);
  await handleUpdate({ message: { chat: { id: ADMIN, type: 'private' }, from: { id: ADMIN }, text: 'Start with one small habit.', reply_to_message: { text: q.t } } }, d);
  assert.ok(tg.out.some((m) => m.c === 110 && /Mentor reply:\n\nStart with one small habit\./.test(m.t)));
  await handleUpdate({ message: { chat: { id: 111, type: 'private' }, from: { id: 111 }, text: 'hi', reply_to_message: { text: 'Chat: 110' } } }, d);
  assert.equal(tg.out.filter((m) => m.c === 110 && /Mentor reply/.test(m.t)).length, 1);
});

test('expiry notice goes out once, and /whoami works', async () => {
  const db = mem(), tg = bot(), d = adm(db, tg);
  await db.saveUser(120, { name: 'E', onboarded: true, plan_until: '2026-12-03T12:00:00Z', remind_time: '23:00' });
  assert.equal((await runReminders({ db, tg, now: NOW, premiumUrl: 'https://x.test' })).premium, 1);
  assert.match(tg.out[0].t, /premium ends on 2026-12-03/);
  assert.equal((await runReminders({ db, tg, now: NOW })).premium, 0);
  await handleUpdate(msg(120, '/whoami'), d);
  assert.match(last(tg).t, /chat id is 120/);
});

test('broadcast: preview, audience choice, cancel, non-admin refused', async () => {
  const db = mem(), tg = bot(), d = { ...adm(db, tg), sleep: async () => {} };
  await db.saveUser(ADMIN, { name: 'Boss', onboarded: true });
  await db.saveUser(201, { name: 'a', onboarded: true });
  await db.saveUser(202, { name: 'b', onboarded: true, plan_until: PREM });
  await db.saveUser(203, { name: 'c', onboarded: true, active: false });
  await db.saveUser(204, { name: 'd' });
  await handleUpdate(msg(201, '/broadcast hello'), d);
  assert.match(last(tg).t, /do not know that command/);
  await handleUpdate(msg(ADMIN, '/broadcast'), d);
  assert.match(last(tg).t, /Usage: \/broadcast/);
  await handleUpdate(msg(ADMIN, '/broadcast Challenge starts tomorrow.'), d);
  const pv = last(tg);
  assert.match(pv.t, /Preview:\n\nChallenge starts tomorrow\./);
  assert.equal(pv.r[0][0][0], 'Everyone (3)');
  assert.equal(pv.r[0][1][0], 'Premium only (1)');
  const n = tg.out.length;
  await handleUpdate(cb(ADMIN, 'bc:no'), d);
  assert.match(last(tg).t, /Nothing was sent/);
  assert.equal(tg.out.length, n + 1);
  await handleUpdate(cb(201, 'bc:all'), d);
  assert.equal(tg.out.length, n + 1);
  await handleUpdate(cb(ADMIN, 'bc:all'), d);
  assert.match(last(tg).t, /no longer pending/);
});

test('broadcast: sends once to the right people and reports', async () => {
  const db = mem(), tg = bot(), d = { ...adm(db, tg), sleep: async () => {} };
  await db.saveUser(ADMIN, { name: 'Boss', onboarded: true });
  await db.saveUser(201, { name: 'a', onboarded: true });
  await db.saveUser(202, { name: 'b', onboarded: true, plan_until: PREM });
  await db.saveUser(203, { name: 'c', onboarded: true, active: false });
  await db.saveUser(204, { name: 'd' });
  await handleUpdate(msg(ADMIN, '/broadcast Big news'), d);
  await handleUpdate(cb(ADMIN, 'bc:all'), d);
  const got = tg.out.filter((m) => m.t === 'Big news').map((m) => m.c).sort();
  assert.deepEqual(got, [201, 202, ADMIN].sort());
  assert.match(last(tg).t, /Broadcast finished\. Sent 3 of 3, failed 0\./);
  await handleUpdate(msg(ADMIN, '/broadcaststatus'), d);
  assert.match(last(tg).t, /Sent 3 of 3.*Finished/s);
  await handleUpdate(msg(ADMIN, '/broadcast Members only'), d);
  await handleUpdate(cb(ADMIN, 'bc:prem'), d);
  assert.deepEqual(tg.out.filter((m) => m.t === 'Members only').map((m) => m.c), [202]);
});

test('broadcast: batches, resumes, handles blocked users, stops, and does not double-send', async () => {
  const db = mem(), tg = bot(), d = { ...adm(db, tg), sleep: async () => {} };
  await db.saveUser(ADMIN, { name: 'Boss', onboarded: true });
  for (let i = 1; i <= 60; i++) await db.saveUser(1000 + i, { name: 'u' + i, onboarded: true });
  const blocked = 1007;
  const real = tg.send;
  tg.send = async (c, t, r) => { if (c === blocked) { const e = new Error('blocked'); e.code = 403; throw e; } return real(c, t, r); };
  await handleUpdate(msg(ADMIN, '/broadcast Hello all'), d);
  const b = await db.addBroadcast('Hello all', 'all', 61);
  const first = await runBroadcasts(d, 0);
  assert.equal(first, 24); // 25 attempted, one blocked
  assert.equal(db.bcs[0].cursor, 1024);
  assert.equal(db.bcs[0].lock_until, null);
  await db.saveBroadcast(b.id, { lock_until: new Date(Date.now() + 60000).toISOString() });
  assert.equal(await runBroadcasts(d, 0), 0);
  await db.saveBroadcast(b.id, { lock_until: null });
  await runBroadcasts(d, 100000);
  const recips = tg.out.filter((m) => m.t === 'Hello all').map((m) => m.c);
  assert.equal(new Set(recips).size, recips.length);
  assert.equal(recips.length, 60);
  assert.equal(db.users.get(blocked).active, false);
  assert.equal(db.bcs[0].failed, 1);
  assert.equal(db.bcs[0].done, true);
  assert.match(last(tg).t, /Broadcast finished\. Sent 60 of 61, failed 1\./);
  const c2 = await db.addBroadcast('Second', 'all', 5);
  await handleUpdate(msg(ADMIN, '/stopbroadcast'), d);
  assert.match(last(tg).t, /Stopped/);
  assert.equal(db.bcs.find((x) => x.id === c2.id).done, true);
});

test('trial: one free 7-day trial for new members only', async () => {
  const db = mem(), tg = bot(), d = adm(db, tg);
  await db.saveUser(300, { name: 'N', onboarded: true });
  await handleUpdate(msg(300, '/trial'), d);
  assert.match(last(tg).t, /first 3 check-ins.*You have done 0 so far/);
  for (const dd of ['2026-11-28', '2026-11-29', '2026-11-30']) await db.saveCheckin(300, dd, { priority: 'x', mood: 3 });
  await handleUpdate(msg(300, '/premium'), d);
  assert.match(last(tg).t, /Try it free for 7 days: send \/trial/);
  await handleUpdate(msg(300, '/trial'), d);
  assert.match(last(tg).t, /7-day free trial is active until 2026-12-08/);
  assert.equal(db.users.get(300).trial_used, true);
  await handleUpdate(msg(300, '/habits'), d);
  assert.doesNotMatch(last(tg).t, /premium feature/);
  await handleUpdate(msg(300, '/trial'), d);
  assert.match(last(tg).t, /already active/);
  const later = { ...d, now: new Date('2026-12-20T07:00:00Z') };
  await handleUpdate(msg(300, '/trial'), later);
  assert.match(last(tg).t, /already been used/);
  await handleUpdate(msg(300, '/habits'), later);
  assert.match(last(tg).t, /premium feature/);
  await db.saveUser(301, { name: 'Paid', onboarded: true, plan_until: '2026-11-01T00:00:00Z' });
  await handleUpdate(msg(301, '/trial'), d);
  assert.match(last(tg).t, /for new members/);
  await handleUpdate(msg(301, '/premium'), d);
  assert.doesNotMatch(last(tg).t, /send \/trial/);
});

test('upsell: 7-day streak nudge for free users, once a week, never for premium', async () => {
  const db = mem(), tg = bot(), d = adm(db, tg);
  await db.saveUser(310, { name: 'S', onboarded: true });
  await db.saveUser(311, { name: 'P', onboarded: true, plan_until: PREM });
  for (const id of [310, 311]) for (let i = 1; i <= 6; i++) await db.saveCheckin(id, addDays('2026-12-01', -i), { priority: 'x', mood: 3 });
  for (const id of [310, 311]) {
    await handleUpdate(msg(id, '/checkin'), d);
    await handleUpdate(cb(id, 'yd:yes'), d);
    await handleUpdate(cb(id, 'mood:3'), d);
    await handleUpdate(msg(id, 'Seventh day'), d);
  }
  const nudges = tg.out.filter((m) => /Seven days in a row/.test(m.t));
  assert.equal(nudges.length, 1);
  assert.equal(nudges[0].c, 310);
  assert.match(nudges[0].t, /send \/trial/);
  assert.equal(db.users.get(310).last_upsell, '2026-12-01');
});

test('upsell: weekly review adds one premium line for free users at most weekly', async () => {
  const db = mem(), tg = bot();
  const FRI = new Date('2026-12-04T17:30:00Z');
  await db.saveUser(320, { name: 'F', onboarded: true, remind_time: '23:00' });
  await db.saveUser(321, { name: 'G', onboarded: true, remind_time: '23:00', plan_until: PREM });
  await db.saveUser(322, { name: 'H', onboarded: true, remind_time: '23:00', last_upsell: '2026-12-01' });
  for (const id of [320, 321, 322]) await db.saveCheckin(id, '2026-12-03', { priority: 'x', mood: 3 });
  await runReminders({ db, tg, now: FRI });
  const text = (id) => tg.out.find((m) => m.c === id).t;
  assert.match(text(320), /Premium also gives you a monthly growth report/);
  assert.match(text(320), /send \/trial/);
  assert.doesNotMatch(text(321), /Premium also gives you/);
  assert.doesNotMatch(text(322), /Premium also gives you/);
  assert.equal(db.users.get(320).last_upsell, '2026-12-04');
});

const mkCard = (id, phone, uid) => ({ message: { chat: { id, type: 'private' }, from: { id }, contact: { phone_number: phone, user_id: uid === undefined ? id : uid, first_name: 'x' } } });
const seed3 = async (db, id, name) => { await db.saveUser(id, { name, onboarded: true }); for (const dd of ['2026-11-28', '2026-11-29', '2026-11-30']) await db.saveCheckin(id, dd, { priority: 'x', mood: 3 }); };

test('trial with phone check: asks for the number, rejects a forwarded card, one trial per number', async () => {
  const db = mem(), tg = bot(), d = { ...adm(db, tg), trialSalt: 'pepper' };
  await seed3(db, 400, 'A'); await seed3(db, 401, 'B');
  await handleUpdate(msg(400, '/trial'), d);
  assert.equal(last(tg).mk.keyboard[0][0].request_contact, true);
  assert.match(last(tg).t, /never the number itself/);
  assert.equal(db.users.get(400).plan_until, null);
  await handleUpdate(mkCard(400, '+2348012345678', 555), d);
  assert.match(last(tg).t, /your own number/);
  assert.equal(db.users.get(400).plan_until, null);
  await handleUpdate(mkCard(400, '+234 801 234 5678'), d);
  assert.match(last(tg).t, /7-day free trial is active/);
  assert.deepEqual(last(tg).mk, { remove_keyboard: true });
  assert.ok(new Date(db.users.get(400).plan_until) > NOW);
  await handleUpdate(mkCard(401, '2348012345678'), d);
  assert.match(last(tg).t, /already been used with this account or number/);
  assert.equal(db.users.get(401).plan_until, null);
  const stored = JSON.stringify([...db.trials.values()]);
  assert.equal(/2348012345678|8012345678/.test(stored), false);
});

test('trial: cannot be repeated by deleting the account; needs the check-ins first', async () => {
  const db = mem(), tg = bot(), d = adm(db, tg);
  await seed3(db, 410, 'C');
  await handleUpdate(msg(410, '/trial'), d);
  assert.match(last(tg).t, /free trial is active/);
  await handleUpdate(msg(410, '/delete'), d);
  await handleUpdate(cb(410, 'del:yes'), d);
  assert.equal(db.users.has(410), false);
  await seed3(db, 410, 'C again');
  await handleUpdate(msg(410, '/trial'), d);
  assert.match(last(tg).t, /already been used/);
  assert.equal(db.users.get(410).plan_until, null);
  await db.saveUser(411, { name: 'New', onboarded: true });
  await handleUpdate(msg(411, '/trial'), d);
  assert.match(last(tg).t, /You have done 0 so far/);
  assert.equal(db.users.get(411).plan_until, null);
});

test('every programme is complete and has a unique id', async () => {
  const { PROGRAMMES } = await import('../lib/programmes.js');
  const ids = new Set();
  for (const p of PROGRAMMES) {
    assert.ok(/^[a-z]+$/.test(p.id) && !ids.has(p.id));
    ids.add(p.id);
    assert.ok(p.title && p.blurb);
    assert.equal(p.days.length, 30, p.id);
    for (const d of p.days) assert.ok(d.t && d.l && d.k, p.id);
  }
  assert.ok(PROGRAMMES.length >= 7);
});

test('members can change their name, with or without the name in the command', async () => {
  const db = mem(), tg = bot(), d = { db, tg, now: NOW };
  await db.saveUser(7, { name: 'Amna', onboarded: true, tz: 'Africa/Lagos', state: 'idle', ctx: {} });
  await handleUpdate(msg(7, '/name'), d);
  assert.match(last(tg).t, /What should I call you/);
  await handleUpdate(msg(7, 'Aminah'), d);
  assert.equal(db.users.get(7).name, 'Aminah');
  assert.equal(db.users.get(7).state, 'idle');
  await handleUpdate(msg(7, '/name Aminat   Yusuf'), d);
  assert.equal(db.users.get(7).name, 'Aminat Yusuf');
  assert.match(last(tg).t, /Aminat Yusuf/);
});


test('/stats is admin only and reports the numbers', async () => {
  const db = mem(), tg = bot(), d = { db, tg, now: NOW, admin: 1 };
  await db.saveUser(1, { onboarded: true, name: 'Admin' });
  await db.saveUser(2, { onboarded: true, name: 'A', plan_until: '2026-12-20T00:00:00.000Z' });
  await db.saveUser(3, { onboarded: true, name: 'B', active: false });
  await db.saveCheckin(2, '2026-12-01', { priority: 'x' });
  await db.addCodes([{ code: 'AAAAABBBBB', days: 30 }, { code: 'CCCCCDDDDD', days: 30 }]);
  await handleUpdate(msg(2, '/stats'), d);
  assert.doesNotMatch(last(tg).t, /Nuur stats/);
  await handleUpdate(msg(1, '/stats'), d);
  const t = last(tg).t;
  assert.match(t, /Members: 3 \(2 active, 1 stopped or blocked\)/);
  assert.match(t, /Check-ins today: 1/);
  assert.match(t, /Premium now: 1/);
  assert.match(t, /Codes: 2 issued, 0 redeemed, 2 unused/);
});

test('a Selar sale issues one redeemable code, once per sale', async () => {
  const { issueSaleCode, secretOk } = await import('../lib/selar.js');
  const db = mem(), tg = bot();
  const d = { db, tg, admin: 1, productMatch: 'nuur premium', days: 30, botLink: 'https://t.me/NuurGrowthBot' };
  assert.equal((await issueSaleCode({ product: 'Nuur Premium (monthly)' }, { ...d, productMatch: '' })).status, 503);
  const book = await issueSaleCode({ product: 'Facing The Dreams You Let Die', email: 'x@y.com' }, d);
  assert.equal(book.json.ignored, true);
  assert.equal(db.codes.size, 0);
  const sale = { product: 'Nuur Premium (monthly)', email: 'amina@example.com', sale_id: 'S-1001' };
  const a = await issueSaleCode(sale, d);
  assert.equal(a.status, 200);
  assert.match(a.json.code, /^[A-Z2-9]{5}-[A-Z2-9]{5}$/);
  assert.match(a.json.message, /\/redeem /);
  assert.equal(db.codes.size, 1);
  assert.match(last(tg).t, /amina@example.com/);
  const again = await issueSaleCode(sale, d);
  assert.equal(again.json.code, a.json.code);
  assert.equal(again.json.duplicate, true);
  assert.equal(db.codes.size, 1);
  await db.saveUser(9, { onboarded: true, name: 'Amina' });
  await handleUpdate(msg(9, '/redeem ' + a.json.code), { db, tg, now: NOW });
  assert.ok(db.users.get(9).plan_until > NOW.toISOString());
  assert.equal(secretOk('abc', 'abc'), true);
  assert.equal(secretOk('abd', 'abc'), false);
  assert.equal(secretOk('abc', ''), false);
  assert.equal(secretOk(undefined, 'abc'), false);
});

test('lists page past the 1000-row Supabase limit', async () => {
  process.env.SUPABASE_URL = 'http://db.test'; process.env.SUPABASE_SERVICE_KEY = 'sb_secret_x';
  const real = globalThis.fetch; const seen = [];
  globalThis.fetch = async (url) => {
    seen.push(String(url));
    const off = Number(/offset=(\d+)/.exec(url)[1]);
    const n = off === 0 ? 1000 : off === 1000 ? 1000 : 37;
    const rows = Array.from({ length: n }, (_, i) => ({ chat_id: off + i }));
    return { ok: true, text: async () => JSON.stringify(rows) };
  };
  try {
    const { db: real_db } = await import('../lib/db.js');
    const all = await real_db.listActiveUsers();
    assert.equal(all.length, 2037);
    assert.equal(seen.length, 3);
    assert.ok(seen.every((u) => /order=chat_id\.asc/.test(u)));
  } finally { globalThis.fetch = real; }
});
