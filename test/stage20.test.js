import test from 'node:test';
import assert from 'node:assert/strict';
import { handleUpdate, runReminders } from '../lib/logic.js';
import { wrappedStats, wrappedSvg, habitGrid, moodLink, buildYearPdf, buildHabitCsv, stage20Cron } from '../lib/stage20.js';
import { maybeFreeze, freezesLeft } from '../lib/extras.js';
import { mem2 as mem, bot } from './memdb.js';

const T = (hm, date = '2026-12-01') => new Date(`${date}T${hm}:00+01:00`);
const msg = (id, text) => ({ message: { chat: { id, type: 'private' }, from: { id }, text } });
const cb = (id, data) => ({ callback_query: { id: 'q', from: { id }, message: { chat: { id, type: 'private' } }, data } });
const last = (b) => b.out[b.out.length - 1];
const PREM = '2027-06-01T00:00:00Z';
async function member(id, extra = {}, now = T('06:00')) {
  const db = mem(), tg = bot(), d = { db, tg, now };
  tg.photo = async (c, png, cap) => { tg.out.push({ c, t: cap, photo: png }); };
  tg.document = async (c, bytes, name, cap, mime) => { tg.out.push({ c, t: cap, doc: bytes, name, mime }); };
  await db.saveUser(id, { onboarded: true, name: 'Amina', tz: 'Africa/Lagos', remind_time: '06:00', plan_until: PREM, ...extra });
  return { db, tg, d };
}

test('all stage 20 commands are Premium only', async () => {
  const { tg, d } = await member(1, { plan_until: null });
  for (const c of ['/wrapped', '/habitstats', '/coach', '/reminders', '/nudge', '/circleboard', '/template', '/yearreview', '/exporthabits', '/reflect', '/repeat']) {
    await handleUpdate(msg(1, c), d);
    assert.match(last(tg).t, /part of Premium/, c);
  }
});

test('streak insurance: premium gets four freezes a month, free gets one', async () => {
  const run = async (plan) => {
    const { db } = await member(2, { plan_until: plan });
    let user = db.users.get(2), used = 0;
    for (const [prev, today] of [['2026-12-01', '2026-12-03'], ['2026-12-04', '2026-12-06'], ['2026-12-07', '2026-12-09'], ['2026-12-10', '2026-12-12'], ['2026-12-13', '2026-12-15']]) {
      const list = []; for (let i = 0; i < 3; i++) { const d = new Date(Date.parse(prev + 'T00:00:00Z') - i * 86400000).toISOString().slice(0, 10); list.push(d); await db.saveCheckin(2, d, { priority: 'p' }); }
      await db.saveCheckin(2, today, { priority: 'p' });
      const f = await maybeFreeze(2, user, today, db, [...list, today]);
      if (f) used++;
      user = db.users.get(2);
    }
    return { used, user };
  };
  assert.equal((await run(null)).used, 1);
  const p = await run(PREM);
  assert.equal(p.used, 4);
  assert.equal(freezesLeft(p.user, '2026-12-20'), 0);
  assert.equal(freezesLeft({ plan_until: PREM }, '2026-12-20'), 4);
});

test('pause: premium can pause 60 days, free 30', async () => {
  const a = await member(3); await handleUpdate(msg(3, '/pause 60'), a.d); assert.match(last(a.tg).t, /Paused for 60 days/);
  const b = await member(4, { plan_until: null }); await handleUpdate(msg(4, '/pause 45'), b.d); assert.match(last(b.tg).t, /from 1 to 30.*Premium members can pause for up to 60/);
});

test('Wrapped: stats, card text and a PNG', async () => {
  const cks = [{ day: '2026-12-01', mood: 4, closeout: 'done' }, { day: '2026-12-02', mood: 2, closeout: 'no' }, { day: '2026-12-03', mood: 3 }];
  const s = wrappedStats({ checkins: cks, habitDays: 5, quranPages: 40, freezes: [], from: '2026-12-01', to: '2026-12-05' });
  assert.deepEqual([s.n, s.longest, s.mood, s.done, s.habits, s.quran], [3, 3, '3.0', 1, 5, 40]);
  assert.match(wrappedSvg(s, 'Amina', 'December 2026'), /Nuur Wrapped[\s\S]*40/);
  const { db, tg, d } = await member(5);
  await handleUpdate(msg(5, '/wrapped'), d);
  assert.match(last(tg).t, /no check-ins/);
  for (const x of cks) await db.saveCheckin(5, x.day, { priority: 'p', mood: x.mood });
  await handleUpdate(msg(5, '/wrapped'), { ...d, now: T('09:00', '2026-12-05') });
  const m = last(tg);
  assert.ok(m.photo && m.photo.slice(1, 4).toString() === 'PNG');
  assert.match(m.t, /My December 2026 on Nuur: 3 check-ins/);
});

test('habit stats: grid, best day and mood link', async () => {
  const g = habitGrid(['2026-12-01', '2026-11-30'], '2026-12-01');
  assert.equal(g.count, 2); assert.equal(g.rows.length, 4); assert.match(g.rows[3], /■$/);
  const cks = []; const done = [];
  for (let i = 1; i <= 12; i++) { const day = `2026-11-${String(i).padStart(2, '0')}`; const yes = i <= 6; if (yes) done.push(day); cks.push({ day, mood: yes ? 5 : 3 }); }
  assert.match(moodLink(done, cks), /averages 5\.0, against 3\.0/);
  assert.equal(moodLink(done.slice(0, 2), cks), '');
  const { db, tg, d } = await member(6);
  await db.addHabit(6, 'Walk');
  for (const x of ['2026-11-30', '2026-12-01', '2026-11-23']) await db.addHabitLog(6, db.habits[0].id, x);
  await handleUpdate(msg(6, '/habitstats'), d);
  assert.match(last(tg).t, /^Walk\nLast 28 days, oldest first:\n.*\n.*\n.*\n.*\n3 of 28 days\./);
  assert.match(last(tg).t, /Best day: Mon \(2 times\)/);
});

test('journal search and summary (Premium) and the weekly reflection', async () => {
  const { db, tg, d } = await member(7, { journal: [{ d: '2026-11-05', t: 'Learning patience with the kids' }, { d: '2026-12-01', t: 'Finished the chapter' }] });
  await handleUpdate(msg(7, '/journal search patience'), d);
  assert.match(last(tg).t, /1 entry mentions "patience"[\s\S]*2026-11-05/);
  await handleUpdate(msg(7, '/journal search zzz'), d);
  assert.match(last(tg).t, /No entries mention/);
  await handleUpdate(msg(7, '/journal summary'), d);
  assert.match(last(tg).t, /Entries: 1 on 1 days[\s\S]*Words written: 3/);
  await handleUpdate(msg(7, '/reflect'), d);
  assert.equal(db.users.get(7).reflect, true);
  const sun = T('17:30', '2026-12-06');
  assert.equal(await stage20Cron(db.users.get(7), { db, tg, now: sun }), 1);
  assert.match(last(tg).t, /^Sunday reflection\n.+\n\nAnswer with \/journal/);
  assert.equal(await stage20Cron(db.users.get(7), { db, tg, now: T('18:00', '2026-12-06') }), 0);
  const f = await member(8, { plan_until: null, journal: [{ d: '2026-12-01', t: 'x' }] });
  await handleUpdate(msg(8, '/journal search x'), f.d);
  assert.match(last(f.tg).t, /part of Premium/);
});

test('goal coach: set a step, Sunday question, one-tap answer', async () => {
  const { db, tg, d } = await member(9);
  await db.addGoal(9, 'Write the book', '2027-02-01');
  const gid = db.goals[0].id;
  await handleUpdate(msg(9, '/coach'), d);
  assert.match(last(tg).t, /1\. Write the book, \d+ weeks left\n   No step set this week/);
  await handleUpdate(msg(9, '/coach 1 Write two pages'), { ...d, now: T('09:00', '2026-12-02') });
  assert.match(last(tg).t, /This week's step for "Write the book": Write two pages/);
  const sun = T('17:10', '2026-12-06');
  assert.equal(await stage20Cron(db.users.get(9), { db, tg, now: sun }), 1);
  assert.match(last(tg).t, /Did you do it\?/);
  assert.deepEqual(last(tg).r[0].map((b) => b[1]), [`cs:y:${gid}`, `cs:n:${gid}`]);
  assert.equal(await stage20Cron(db.users.get(9), { db, tg, now: T('17:40', '2026-12-06') }), 0);
  await handleUpdate(cb(9, `cs:y:${gid}`), { ...d, now: sun });
  assert.match(last(tg).t, /Well done/);
  assert.equal(db.users.get(9).coach[gid].done, 1);
  await handleUpdate(cb(9, `cs:y:${gid}`), { ...d, now: sun });
  assert.match(last(tg).t, /step has ended/);
});

test('extra reminders: add, send once in their window, remove, limit three', async () => {
  const { db, tg, d } = await member(10);
  await handleUpdate(msg(10, '/reminders add 13:00 Pray Duha'), d);
  assert.deepEqual(db.users.get(10).extra_reminders, [{ t: '13:00', text: 'Pray Duha' }]);
  await handleUpdate(msg(10, '/reminders add noon-ish x'), d);
  assert.match(last(tg).t, /Send a time/);
  assert.equal(await stage20Cron(db.users.get(10), { db, tg, now: T('12:30') }), 0);
  assert.equal(await stage20Cron(db.users.get(10), { db, tg, now: T('13:05') }), 1);
  assert.equal(last(tg).t, 'Pray Duha');
  assert.equal(await stage20Cron(db.users.get(10), { db, tg, now: T('13:20') }), 0);
  assert.equal(await stage20Cron(db.users.get(10), { db, tg, now: T('13:05', '2026-12-02') }), 1);
  for (const t of ['14:00 a', '15:00 b', '16:00 c']) await handleUpdate(msg(10, '/reminders add ' + t), d);
  assert.match(last(tg).t, /keep 3 extra reminders/);
  await handleUpdate(msg(10, '/reminders del 1'), d);
  assert.equal(db.users.get(10).extra_reminders.length, 2);
});

test('partner nudge and circle board', async () => {
  const a = await member(11);
  await a.db.saveUser(12, { onboarded: true, name: 'Yusuf', tz: 'Africa/Lagos', plan_until: PREM, partner_id: 11 });
  await a.db.saveUser(11, { partner_id: 12 });
  await handleUpdate(msg(11, '/nudge'), a.d);
  assert.match(last(a.tg).t, /Nudge sent to Yusuf/);
  assert.equal(a.tg.out.find((m) => m.c === 12).t, 'Amina is thinking of you. Have you checked in today?');
  await handleUpdate(msg(11, '/nudge'), a.d);
  assert.match(last(a.tg).t, /already nudged/);
  await a.db.saveUser(11, { last_pnudge: null });
  await a.db.saveCheckin(12, '2026-12-01', { priority: 'p' });
  await handleUpdate(msg(11, '/nudge'), a.d);
  assert.match(last(a.tg).t, /already checked in today/);
  const c = await a.db.createCircle('tok', 11, 'Fajr Fighters');
  await a.db.saveUser(11, { circle_id: c.id }); await a.db.saveUser(12, { circle_id: c.id });
  await a.db.saveCheckin(11, '2026-12-01', { priority: 'p' });
  await a.db.saveCheckin(12, '2026-11-30', { priority: 'p' });
  await handleUpdate(msg(11, '/circleboard'), a.d);
  assert.match(last(a.tg).t, /"Fajr Fighters", check-ins this month\n\n1\. .*: 1 of 1\n2\. .*: 1 of 1/);
});

test('/repeat, the Same as yesterday button and templates', async () => {
  const { db, tg, d } = await member(13);
  await db.saveCheckin(13, '2026-11-30', { priority: 'Finish the report', mood: 3 });
  await handleUpdate(msg(13, '/template add Fajr, then ten pages'), d);
  await handleUpdate(msg(13, '/checkin'), d);
  await handleUpdate(cb(13, 'yd:yes'), d);
  await handleUpdate(cb(13, 'mood:4'), d);
  const rows = last(tg).r.flat().map((b) => b[0]);
  assert.deepEqual(rows, ['Same as yesterday', 'Fajr, then ten pages']);
  await handleUpdate(cb(13, 'rp'), d);
  assert.match(tg.out.at(-2).t, /Saved\. Today's priority: Finish the report/);
  assert.equal((await db.getCheckin(13, '2026-12-01')).mood, 4);
  // template button, and /repeat as a command
  const x = await member(14);
  await x.db.saveCheckin(14, '2026-11-30', { priority: 'Old one', mood: 3 });
  await x.db.saveUser(14, { templates: ['Deep work'] });
  await handleUpdate(msg(14, '/repeat'), x.d);
  assert.match(last(x.tg).t, /Start with \/checkin/);
  await handleUpdate(msg(14, '/checkin'), x.d); await handleUpdate(cb(14, 'yd:no'), x.d); await handleUpdate(cb(14, 'mood:2'), x.d);
  await handleUpdate(cb(14, 'tp:0'), x.d);
  assert.match(x.tg.out.at(-2).t, /Today's priority: Deep work/);
  const y = await member(15, { plan_until: null });
  await handleUpdate(msg(15, '/checkin'), y.d); await handleUpdate(cb(15, 'mood:3'), y.d);
  assert.equal(last(y.tg).r, undefined); // free members see no extra buttons
});

test('year review PDF and habit export', async () => {
  const cks = [{ day: '2026-01-05', mood: 4, closeout: 'done', priority: 'Plan the year' }, { day: '2026-03-09', mood: 3, closeout: 'no', priority: 'Café é' }];
  const pdf = await buildYearPdf({ year: '2026', name: 'Amina', checkins: cks, habits: [{ title: 'Walk', n: 12 }], longest: 2 });
  assert.equal(pdf.slice(0, 5).toString(), '%PDF-');
  assert.ok(pdf.length > 1500);
  assert.equal(buildHabitCsv([{ habit: '=cmd', day: '2026-12-01' }, { habit: 'Read, 10', day: '2026-12-02' }]), '\ufeffhabit,date\r\n\'=cmd,2026-12-01\r\n"Read, 10",2026-12-02\r\n');
  const { db, tg, d } = await member(16);
  await handleUpdate(msg(16, '/yearreview'), d);
  assert.match(last(tg).t, /no check-ins/);
  await db.saveCheckin(16, '2026-12-01', { priority: 'p', mood: 4 });
  await db.addHabit(16, 'Walk'); await db.addHabitLog(16, db.habits[0].id, '2026-12-01');
  await handleUpdate(msg(16, '/yearreview'), d);
  assert.equal(last(tg).mime, 'application/pdf');
  assert.equal(last(tg).name, 'nuur-year-2026.pdf');
  await handleUpdate(msg(16, '/exporthabits'), d);
  assert.equal(last(tg).name, 'nuur-habits-2026-12-01.csv');
});

test('the main cron runs the extra reminders and the Sunday jobs', async () => {
  const { db, tg } = await member(17, { extra_reminders: [{ t: '13:00', text: 'Duha' }], pause_from: null });
  const r = await runReminders({ db, tg, now: T('13:10') });
  assert.equal(r.extras, 1);
  assert.equal(last(tg).t, 'Duha');
});
