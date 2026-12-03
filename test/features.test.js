import test from 'node:test';
import assert from 'node:assert/strict';
import { handleUpdate, runReminders } from '../lib/logic.js';
import { hijri, fastKind, parseQuiet, inQuiet, cardUrl } from '../lib/features.js';
import { GUIDE } from '../lib/guide.js';
import { mem2 as mem, bot } from './memdb.js';

const NOW = new Date('2026-12-01T07:00:00Z'); // Tuesday 08:00 Lagos
const msg = (id, text) => ({ message: { chat: { id, type: 'private' }, from: { id }, text } });
const cb = (id, data) => ({ callback_query: { id: 'q', from: { id }, message: { chat: { id, type: 'private' } }, data } });
const last = (b) => b.out[b.out.length - 1];
async function member(id, extra = {}, now = NOW) {
  const db = mem(), tg = bot(), d = { db, tg, now };
  await db.saveUser(id, { onboarded: true, name: 'Amina', tz: 'Africa/Lagos', remind_time: '06:00', ...extra });
  return { db, tg, d };
}

test('hijri dates and Sunnah fast days, never Ramadan, Eid or tashreeq', () => {
  const h = hijri('2026-12-04');
  assert.ok(h.m >= 1 && h.m <= 12 && h.d >= 1 && h.d <= 30);
  assert.equal(fastKind('2026-12-03'), 'a Thursday'); // 2026-12-03 is a Thursday, outside Ramadan and the White Days
  assert.equal(fastKind('2026-12-02'), null); // Wednesday
  assert.equal(fastKind('2026-03-02'), null); // Monday, but in Ramadan 1447
});

test('quiet hours parse, wrap past midnight and are set with /quiet', async () => {
  assert.equal(parseQuiet('22:00-05:00'), '22:00-05:00');
  assert.equal(parseQuiet('10pm to 5am'), '22:00-05:00');
  assert.equal(parseQuiet('nonsense'), null);
  assert.equal(inQuiet({ quiet: '22:00-05:00' }, '23:30'), true);
  assert.equal(inQuiet({ quiet: '22:00-05:00' }, '04:59'), true);
  assert.equal(inQuiet({ quiet: '22:00-05:00' }, '12:00'), false);
  const { db, tg, d } = await member(1);
  await handleUpdate(msg(1, '/quiet 07:00-09:00'), d);
  assert.equal(db.users.get(1).quiet, '07:00-09:00');
  assert.match(last(tg).t, /Quiet hours set/);
  await handleUpdate(msg(1, '/quiet off'), d);
  assert.equal(db.users.get(1).quiet, null);
});

test('no daily reminder is sent during quiet hours, and it arrives after', async () => {
  const { db, tg } = await member(2, { quiet: '07:00-08:30' });
  await runReminders({ db, tg, now: NOW });
  assert.ok(!tg.out.some((m) => m.c === 2));
  await runReminders({ db, tg, now: new Date('2026-12-01T07:45:00Z') }); // 08:45 Lagos
  assert.ok(tg.out.some((m) => m.c === 2 && /check-in/.test(m.t)));
});

test('/wird sets a target, marks it done, builds a streak and is asked after check-in', async () => {
  const { db, tg, d } = await member(3);
  await handleUpdate(msg(3, '/wird'), d);
  await handleUpdate(msg(3, '1 page of Qur\'an'), d);
  assert.equal(db.users.get(3).wird, '1 page of Qur\'an');
  await handleUpdate(msg(3, '/checkin'), d); await handleUpdate(cb(3, 'mood:4'), d); await handleUpdate(msg(3, 'Study'), d);
  assert.ok(tg.out.some((m) => /Have you done your wird today/.test(m.t)));
  await handleUpdate(cb(3, 'wd:done'), d);
  assert.equal(db.users.get(3).wird_streak, 1);
  await handleUpdate(cb(3, 'wd:done'), d);
  assert.match(last(tg).t, /Already marked/);
  const d2 = { ...d, now: new Date('2026-12-02T07:00:00Z') };
  await handleUpdate(cb(3, 'wd:done'), d2);
  assert.equal(db.users.get(3).wird_streak, 2);
  assert.equal(db.users.get(3).wird_best, 2);
  const d4 = { ...d, now: new Date('2026-12-05T07:00:00Z') };
  await handleUpdate(cb(3, 'wd:done'), d4);
  assert.equal(db.users.get(3).wird_streak, 1);
});

test('/read needs a book phase, marks a book finished once and saves a takeaway', async () => {
  const { db, tg, d } = await member(4);
  await handleUpdate(msg(4, '/read'), d);
  assert.match(last(tg).t, /\/books/);
  await db.saveUser(4, { book_phase: 'start' });
  await handleUpdate(msg(4, '/read'), d);
  assert.match(last(tg).t, /Not finished yet/);
  await handleUpdate(cb(4, 'rd:done'), d); await handleUpdate(cb(4, 'rd:done'), d);
  assert.equal(db.users.get(4).books_read, 1);
  await handleUpdate(cb(4, 'rd:note'), d);
  await handleUpdate(msg(4, 'Start small'), d);
  assert.equal(db.users.get(4).book_note, 'Start small');
  await handleUpdate(msg(4, '/read'), d);
  assert.match(last(tg).t, /Your takeaway: Start small/);
});

test('/kind counts good deeds this month and in total', async () => {
  const { db, tg, d } = await member(5);
  await handleUpdate(msg(5, '/kind'), d); await handleUpdate(msg(5, '/kind'), d);
  assert.equal(db.users.get(5).kind_n, 2);
  assert.match(last(tg).t, /this month: 2\. Total: 2/);
});

test('fasting reminder goes out the evening before a Sunnah fast, once, and Yes is counted once', async () => {
  const WED = new Date('2026-12-02T19:30:00Z'); // 20:30 Wednesday Lagos, so Thursday is tomorrow
  const { db, tg, d } = await member(6, { fast: true }, WED);
  await runReminders({ db, tg, now: WED });
  const m = tg.out.find((x) => x.c === 6 && /Sunnah day to fast/.test(x.t));
  assert.ok(m && /Thursday/.test(m.t));
  await runReminders({ db, tg, now: new Date(WED.getTime() + 900000) });
  assert.equal(tg.out.filter((x) => /Sunnah day to fast/.test(x.t)).length, 1);
  await handleUpdate(cb(6, 'fs:yes'), d); await handleUpdate(cb(6, 'fs:yes'), d);
  assert.equal(db.users.get(6).fasts, 1);
  const TUE = new Date('2026-12-01T19:30:00Z'); // Wednesday is tomorrow, not a fast day
  const x = await member(7, { fast: true }, TUE);
  await runReminders({ db: x.db, tg: x.tg, now: TUE });
  assert.ok(!x.tg.out.some((y) => /Sunnah day to fast/.test(y.t)));
});

test('Sunday goal check asks only members with active goals, once', async () => {
  const SUN = new Date('2026-12-06T17:30:00Z'); // 18:30 Sunday Lagos
  const { db, tg, d } = await member(8, { goalcheck: true }, SUN);
  await runReminders({ db, tg, now: SUN });
  assert.ok(!tg.out.some((m) => m.c === 8 && /goal check/.test(m.t)));
  await handleUpdate(msg(8, '/addgoal'), d); await handleUpdate(msg(8, 'Finish book'), d); await handleUpdate(cb(8, 'gl:0'), d);
  await runReminders({ db, tg, now: SUN }); await runReminders({ db, tg, now: new Date(SUN.getTime() + 900000) });
  assert.equal(tg.out.filter((m) => m.c === 8 && /goal check/.test(m.t)).length, 1);
  await handleUpdate(cb(8, 'gc:partly'), d);
  assert.match(last(tg).t, /Progress counts/);
});

test('circle summary counts check-ins without naming anyone, only for members who turned it on', async () => {
  const EVE = new Date('2026-12-01T19:30:00Z'); // 20:30 Tuesday Lagos
  const { db, tg } = await member(9, { circlesum: true, circle_id: 1 }, EVE);
  await db.saveUser(10, { onboarded: true, name: 'Bola', tz: 'Africa/Lagos', circle_id: 1, remind_time: '06:00' });
  await db.createCircle('TOK1', 9, 'Fajr Fighters');
  await db.saveCheckin(10, '2026-12-01', { priority: 'x', mood: 3 });
  await runReminders({ db, tg, now: EVE });
  const m = tg.out.find((x) => x.c === 9 && /tonight/.test(x.t));
  assert.ok(m && /1 of 2 have checked in/.test(m.t) && /still to check in/.test(m.t) && !/Bola/.test(m.t));
  assert.ok(!tg.out.some((x) => x.c === 10 && /tonight/.test(x.t)));
});

test('milestone cards go out at day 7 only with a link, and /cards turns them off', async () => {
  const { db, tg, d } = await member(11);
  for (const day of ['2026-11-25', '2026-11-26', '2026-11-27', '2026-11-28', '2026-11-29', '2026-11-30']) await db.saveCheckin(11, day, { priority: 'p', mood: 3 });
  await handleUpdate(msg(11, '/checkin'), d); await handleUpdate(cb(11, 'yd:yes'), d); await handleUpdate(cb(11, 'mood:3'), d); await handleUpdate(msg(11, 'Pray on time'), d);
  assert.ok(tg.out.some((m) => /7 days in a row/.test(m.t) && /\/card\?d=7&n=Amina/.test(m.t)));
  assert.equal(cardUrl('https://x.test', 30, 'A B'), 'https://x.test/card?d=30&n=A%20B');
  await handleUpdate(msg(11, '/cards'), d);
  assert.equal(db.users.get(11).cards, false);
});

test('/health shows reminder settings and the notification tip', async () => {
  const { tg, d } = await member(12, { quiet: '22:00-05:00' });
  await handleUpdate(msg(12, '/health'), d);
  const t = last(tg).t;
  assert.match(t, /Reminder time: 06:00/); assert.match(t, /Quiet hours: 22:00 to 05:00/); assert.match(t, /Notifications/);
});

test('new extras are in the help text and the guide still fits', async () => {
  const { tg, d } = await member(13);
  await handleUpdate(msg(13, '/help'), d);
  for (const c of ['/wird', '/fasting', '/read', '/kind', '/quiet', '/goalcheck', '/circlesummary', '/cards', '/health']) assert.ok(last(tg).t.includes(c), c);
  for (const p of GUIDE) assert.ok(p.length < 3800);
});

test('the card page draws a flat card from the link and has no gradients or em-dashes', async () => {
  const { readFileSync } = await import('node:fs');
  const html = readFileSync(new URL('../public/card.html', import.meta.url), 'utf8');
  assert.match(html, /URLSearchParams/); assert.match(html, /toBlob/); assert.match(html, /robots/);
  assert.doesNotMatch(html, /gradient/i); assert.doesNotMatch(html, /—/);
});
