import test from 'node:test';
import assert from 'node:assert/strict';
import { handleUpdate, runReminders, buildReview } from '../lib/logic.js';
import { khatmStatus, khatmText, suggestedTime, adhkarCron } from '../lib/stage19.js';
import { PROMPTS } from '../lib/prompts.js';
import { PROMPTS_I18N } from '../lib/prompts_i18n.js';
import { computeStreak } from '../lib/util.js';
import { withFreezes } from '../lib/extras.js';
import { mem2 as mem, bot } from './memdb.js';

const T = (hm, date = '2026-12-01') => new Date(`${date}T${hm}:00+01:00`);
const msg = (id, text) => ({ message: { chat: { id, type: 'private' }, from: { id }, text } });
const cb = (id, data) => ({ callback_query: { id: 'q', from: { id }, message: { chat: { id, type: 'private' } }, data } });
const last = (b) => b.out[b.out.length - 1];
async function member(id, extra = {}, now = T('06:00')) {
  const db = mem(), tg = bot(), d = { db, tg, now };
  await db.saveUser(id, { onboarded: true, name: 'Amina', tz: 'Africa/Lagos', remind_time: '06:00', ...extra });
  return { db, tg, d };
}

test('/pause holds the streak, silences reminders and welcomes the member back', async () => {
  const { db, tg, d } = await member(1);
  for (const x of ['2026-11-28', '2026-11-29', '2026-11-30']) await db.saveCheckin(1, x, { priority: 'p' });
  await handleUpdate(msg(1, '/pause 3'), d);
  assert.match(last(tg).t, /Paused for 3 days, through 2026-12-03/);
  assert.equal((await runReminders({ db, tg, now: T('06:00') })).reminded, 0);
  assert.equal((await runReminders({ db, tg, now: T('06:00', '2026-12-03') })).reminded, 0);
  const n = tg.out.length;
  const r = await runReminders({ db, tg, now: T('06:00', '2026-12-04') });
  assert.equal(r.reminded, 1);
  assert.match(tg.out[n].t, /^Welcome back\. Your streak was held/);
  // streak across the pause: Nov 28-30 + paused Dec 1-3 + a check-in on Dec 4
  const u = db.users.get(1);
  const list = [...(await db.listDays(1)), '2026-12-04'];
  assert.equal(computeStreak(withFreezes(list, u), '2026-12-04').current, 7);
});

test('/pause validates, shows status and ends early', async () => {
  const { db, tg, d } = await member(2);
  await handleUpdate(msg(2, '/pause 99'), d);
  assert.match(last(tg).t, /from 1 to 30/);
  await handleUpdate(msg(2, '/pause off'), d);
  assert.match(last(tg).t, /not on a pause/);
  await handleUpdate(msg(2, '/pause 5'), d);
  await handleUpdate(msg(2, '/pause'), d);
  assert.match(last(tg).t, /paused through 2026-12-05/);
  await handleUpdate(msg(2, '/pause off'), { ...d, now: T('09:00') });
  assert.match(last(tg).t, /Pause ended/);
  assert.equal(db.users.get(2).pause_until, null);
});

test('/edit changes today\'s priority and mood and keeps the rest', async () => {
  const { db, tg, d } = await member(3);
  await handleUpdate(msg(3, '/edit'), d);
  assert.match(last(tg).t, /not checked in today/);
  await db.saveCheckin(3, '2026-12-01', { priority: 'old', prev_done: 'yes', mood: 2 });
  await handleUpdate(msg(3, '/edit'), d);
  assert.match(last(tg).t, /Priority: old\nMood: 2/);
  await handleUpdate(cb(3, 'ed:p'), d);
  assert.equal(db.users.get(3).state, 'edit_priority');
  await handleUpdate(msg(3, 'Finish the chapter'), d);
  assert.match(last(tg).t, /Updated\. Today's priority: Finish the chapter/);
  assert.equal(db.users.get(3).state, 'idle');
  await handleUpdate(cb(3, 'ed:s5'), d);
  const c = await db.getCheckin(3, '2026-12-01');
  assert.deepEqual([c.priority, c.mood, c.prev_done], ['Finish the chapter', 5, 'yes']);
  await handleUpdate(msg(3, '/edit Call mum'), d);
  assert.equal((await db.getCheckin(3, '2026-12-01')).priority, 'Call mum');
});

test('Friday review shows habit rates for Premium members only', async () => {
  const fri = '2026-12-04';
  const a = await member(4, { plan_until: '2027-06-01T00:00:00Z', last_review: null }, T('18:30', fri));
  await a.db.addHabit(4, 'Read 10 pages');
  const id = a.db.habits[0].id;
  for (const x of ['2026-12-01', '2026-12-02', '2026-12-03']) await a.db.addHabitLog(4, id, x);
  await a.db.saveCheckin(4, '2026-12-03', { priority: 'p' });
  await runReminders({ db: a.db, tg: a.tg, now: T('18:30', fri) });
  assert.match(a.tg.out.map((m) => m.t).join('\n'), /Habits this week:\nRead 10 pages: 3 of 7/);
  const b = await member(5, {}, T('18:30', fri));
  await b.db.saveCheckin(5, '2026-12-03', { priority: 'p' });
  await runReminders({ db: b.db, tg: b.tg, now: T('18:30', fri) });
  assert.doesNotMatch(b.tg.out.map((m) => m.t).join('\n'), /Habits this week/);
  assert.match(buildReview({ date: fri, checkins: [{ day: fri, priority: 'x' }], goals: [], streak: 1, tz: 'Africa/Lagos', habits: [{ title: 'Walk', n: 5 }] }), /Walk: 5 of 7/);
});

test('Khatm planner: plan, ahead/behind and completion', async () => {
  const { db, tg, d } = await member(6);
  await handleUpdate(msg(6, '/khatm 30'), d);
  assert.match(last(tg).t, /about 21 pages a day/);
  assert.match(last(tg).t, /Day 1 of 30\. Read 0 of 604/);
  assert.match(last(tg).t, /21 pages to read today to be on plan/);
  await handleUpdate(cb(6, 'qr:5'), d);
  assert.match(last(tg).t, /Khatm plan:/);
  const u = { khatm: { start: '2026-12-01', days: 30 }, quran_log: { '2026-12-01': 25, '2026-12-02': 20 } };
  const s = khatmStatus(u, '2026-12-02');
  assert.equal(s.read, 45); assert.equal(s.expected, 41); assert.equal(s.delta, 4);
  assert.match(khatmText(u, '2026-12-02'), /4 pages ahead of plan/);
  assert.match(khatmText({ ...u, quran_log: { '2026-12-01': 604 } }, '2026-12-05'), /Alhamdulillah/);
  assert.match(khatmText({ khatm: { start: '2027-02-08', days: 30 }, quran_log: {} }, '2026-12-20'), /starts in 50 days/);
  assert.match(khatmText({ khatm: { start: '2026-11-01', days: 30 }, quran_log: { '2026-11-02': 100 } }, '2026-12-10'), /window has ended\. You read 100 of 604/);
  await handleUpdate(msg(6, '/khatm ramadan'), d);
  assert.equal(db.users.get(6).khatm.start, '2027-02-08');
  assert.match(last(tg).t, /expected to begin around 8 February/);
  await handleUpdate(msg(6, '/khatm 3'), d);
  assert.match(last(tg).t, /between 5 and 60/);
  await handleUpdate(msg(6, '/khatm off'), d);
  assert.equal(db.users.get(6).khatm, null);
});

test('Adhkar reminders: on, one-tap done, streak, once a day', async () => {
  const { db, tg, d } = await member(7);
  await handleUpdate(msg(7, '/adhkar on'), d);
  assert.equal(db.users.get(7).adhkar_morning, '06:30');
  await handleUpdate(msg(7, '/adhkar evening 5:15pm'), d);
  assert.equal(db.users.get(7).adhkar_evening, '17:15');
  assert.equal(await adhkarCron(db.users.get(7), { db, tg, now: T('06:00') }), 0);
  assert.equal(await adhkarCron(db.users.get(7), { db, tg, now: T('06:40') }), 1);
  assert.match(last(tg).t, /Time for your morning adhkar, Amina/);
  assert.deepEqual(last(tg).r, [[['Done', 'ad:m']]]);
  assert.equal(await adhkarCron(db.users.get(7), { db, tg, now: T('06:50') }), 0);
  await handleUpdate(cb(7, 'ad:m'), d);
  assert.match(last(tg).t, /Morning adhkar done\.[\s\S]*streak: 1 day/);
  assert.equal(await adhkarCron(db.users.get(7), { db, tg, now: T('09:00') }), 0); // window over
  assert.equal(await adhkarCron(db.users.get(7), { db, tg, now: T('17:20') }), 1);
  await handleUpdate(msg(7, '/adhkar off'), d);
  assert.equal(db.users.get(7).adhkar_morning, null);
  // runs from the main cron too, and stays quiet while paused
  const p = await member(8, { adhkar_morning: '06:00', pause_from: '2026-12-01', pause_until: '2026-12-02' });
  await runReminders({ db: p.db, tg: p.tg, now: T('06:10') });
  assert.equal(p.tg.out.length, 0);
});

test('smart time suggestion: needs a habit of late check-ins, asks once a month, one tap to accept', async () => {
  const late = Array(8).fill('21:10');
  assert.equal(suggestedTime({ checkin_times: late, remind_time: '06:00' }, '2026-12-01'), '21:15');
  assert.equal(suggestedTime({ checkin_times: late.slice(0, 5), remind_time: '06:00' }, '2026-12-01'), null);
  assert.equal(suggestedTime({ checkin_times: late, remind_time: '20:00' }, '2026-12-01'), null);
  assert.equal(suggestedTime({ checkin_times: late, remind_time: '06:00', time_suggest: '2026-11-20' }, '2026-12-01'), null);
  assert.equal(suggestedTime({ checkin_times: late, remind_time: '06:00', remind_prayer: 'fajr' }, '2026-12-01'), null);
  const { db, tg, d } = await member(9, { checkin_times: Array(6).fill('21:05') });
  await handleUpdate(msg(9, '/checkin'), { ...d, now: T('21:05') });
  await handleUpdate(cb(9, 'mood:3'), { ...d, now: T('21:05') });
  await handleUpdate(msg(9, 'Plan the week'), { ...d, now: T('21:06') });
  const m = tg.out.find((x) => /You usually check in around 21:00/.test(x.t));
  assert.ok(m, 'suggestion sent');
  assert.deepEqual(m.r[0][1], ['No, keep it', 'ts:no']);
  await handleUpdate(cb(9, 'ts:21:00'), d);
  assert.equal(db.users.get(9).remind_time, '21:00');
  assert.match(last(tg).t, /reminder is now at 21:00/);
});

test('/language switches the daily prompt, questions and buttons; English is untouched', async () => {
  assert.equal(PROMPTS_I18N.ha.length, PROMPTS.length);
  assert.equal(PROMPTS_I18N.yo.length, PROMPTS.length);
  assert.equal(PROMPTS_I18N.pcm.length, PROMPTS.length);
  for (const l of ['ha', 'yo', 'pcm']) for (const p of PROMPTS_I18N[l]) assert.ok(p && p.length > 10 && p.length < 200);
  const { db, tg, d } = await member(10);
  await handleUpdate(msg(10, '/language'), d);
  assert.deepEqual(last(tg).r.flat().map((b) => b[1]), ['lg:en', 'lg:ha', 'lg:yo', 'lg:pcm']);
  await handleUpdate(cb(10, 'lg:ha'), d);
  assert.equal(db.users.get(10).lang, 'ha');
  await runReminders({ db, tg, now: T('06:00') });
  assert.match(last(tg).t, /^Lokaci ya yi na rajistar yau, Amina/);
  assert.equal(last(tg).r[0][0][0], 'Yi rajista');
  await handleUpdate(cb(10, 'go'), d);
  assert.match(last(tg).t, /Yaya kake\/kike ji a yau/);
  await handleUpdate(cb(10, 'mood:4'), d);
  assert.match(last(tg).t, /Mene ne babban aikin/);
  await handleUpdate(msg(10, 'Rubuta rahoto'), d);
  assert.match(tg.out.at(-2).t, /^An adana\. Babban aikin yau: Rubuta rahoto/);
  await handleUpdate(msg(10, '/language pidgin'), d);
  assert.equal(db.users.get(10).lang, 'pcm');
  await handleUpdate(msg(10, '/language english'), d);
  assert.equal(db.users.get(10).lang, 'en');
  const e = await member(11);
  await runReminders({ db: e.db, tg: e.tg, now: T('06:00') });
  assert.match(last(e.tg).t, /^Time for today's check-in, Amina\.\n\nToday's prompt: /);
  assert.equal(last(e.tg).r[0][0][0], 'Check in');
});

test('stage 19 commands need setup first', async () => {
  const db = mem(), tg = bot(), d = { db, tg, now: T('06:00') };
  await db.saveUser(20, { onboarded: false, state: 'idle' });
  for (const c of ['/pause 3', '/edit', '/khatm 30', '/adhkar on', '/language']) {
    await handleUpdate(msg(20, c), d);
    assert.match(last(tg).t, /Send \/start/);
  }
});
