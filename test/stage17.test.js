import test from 'node:test';
import assert from 'node:assert/strict';
import { handleUpdate, runReminders, buildReview } from '../lib/logic.js';
import { closeoutDue } from '../lib/growth.js';
import { renderCard, buildCsv, retention, weekStart, focusFor } from '../lib/stage17.js';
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

test('share card renders a real PNG and is sent with an invite link', async () => {
  const png = renderCard(30, 'Amina');
  assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  assert.ok(png.length > 5000);
  const { db, tg, d } = await member(1);
  const photos = []; tg.photo = async (c, p, cap) => { photos.push({ c, p, cap }); };
  await handleUpdate(msg(1, '/share'), d);
  assert.match(last(tg).t, /check in first/);
  for (const day of ['2026-11-29', '2026-11-30', '2026-12-01']) await db.saveCheckin(1, day, { priority: 'x', mood: 3 });
  await handleUpdate(msg(1, '/share'), d);
  assert.equal(photos.length, 1);
  assert.match(photos[0].cap, /3 days in a row/);
  assert.match(photos[0].cap, /start=ref_1/);
});

test('share card renders large and long-name cases', () => {
  assert.ok(renderCard(1, '').length > 3000);
  assert.ok(renderCard(1234, 'A name <b>&</b> that is far too long to fit').length > 3000);
});

test('weekly focus: set, shown at check-in and in the review, expires next week', async () => {
  const { db, tg, d } = await member(2);
  await handleUpdate(msg(2, '/focus Finish chapter 3'), d);
  assert.match(last(tg).t, /focus is set: Finish chapter 3/);
  assert.equal(weekStart('2026-12-01'), '2026-11-30');
  await handleUpdate(msg(2, '/checkin'), d);
  await handleUpdate(cb(2, 'mood:4'), d);
  assert.match(last(tg).t, /one priority today[\s\S]*This week's focus: Finish chapter 3/);
  assert.match(buildReview({ date: '2026-12-04', checkins: [{ day: '2026-12-01', priority: 'a', mood: 3 }], goals: [], streak: 1, tz: 'Africa/Lagos', focus: 'Finish chapter 3' }), /This week's focus: Finish chapter 3/);
  assert.equal(focusFor(db.users.get(2), '2026-12-08'), '');
  await handleUpdate(msg(2, '/focus clear'), d);
  assert.equal(db.users.get(2).focus, null);
});

test('friday review carries the focus', async () => {
  const fri = new Date('2026-12-04T17:30:00Z'); // Fri 18:30 Lagos
  const { db, tg } = await member(3, { focus: 'Read more', focus_week: '2026-11-30' }, fri);
  await db.saveCheckin(3, '2026-12-03', { priority: 'x', mood: 3 });
  await runReminders({ db, tg, now: fri });
  assert.ok(tg.out.some((o) => /This week's focus: Read more/.test(o.t)));
});

test('close-out time: window moves, validated, reset', async () => {
  const { db, tg, d } = await member(4);
  await handleUpdate(msg(4, '/closeouttime 9pm'), d);
  assert.equal(db.users.get(4).closeout_time, '21:00');
  assert.equal(closeoutDue(db.users.get(4), NOW), false); // 20:30 is before 21:00
  assert.equal(closeoutDue(db.users.get(4), new Date('2026-12-01T20:30:00Z')), true); // 21:30
  assert.equal(closeoutDue(db.users.get(4), new Date('2026-12-01T22:30:00Z')), false); // 23:30 is after the window
  await handleUpdate(msg(4, '/closeouttime 3am'), d);
  assert.match(last(tg).t, /16:00 to 22:00/);
  assert.equal(db.users.get(4).closeout_time, '21:00');
  await handleUpdate(msg(4, '/closeouttime reset'), d);
  assert.equal(closeoutDue(db.users.get(4), NOW), true);
});

test('journal: save, list newest first, cap, clear, included in export', async () => {
  const { db, tg, d } = await member(5);
  await handleUpdate(msg(5, '/journal'), d);
  assert.match(last(tg).t, /empty/);
  await handleUpdate(msg(5, '/journal First   thought'), d);
  await handleUpdate(msg(5, '/journal Second thought'), d);
  await handleUpdate(msg(5, '/journal'), d);
  assert.match(last(tg).t, /Second thought[\s\S]*First/);
  await db.saveCheckin(5, '2026-12-01', { priority: 'p', mood: 3 });
  await handleUpdate(msg(5, '/export'), d);
  assert.ok(tg.out.some((o) => /Journal:[\s\S]*Second thought/.test(o.t)));
  for (let i = 0; i < 70; i++) await handleUpdate(msg(5, `/journal note ${i}`), d);
  assert.equal(db.users.get(5).journal.length, 60);
  await handleUpdate(msg(5, '/journal clear'), d);
  assert.deepEqual(db.users.get(5).journal, []);
});

test("Qur'an log: pages, buttons, undo, streak, bad input", async () => {
  const { db, tg, d } = await member(6, { quran_log: { '2026-11-30': 2 } });
  await handleUpdate(msg(6, '/quran 3'), d);
  assert.match(last(tg).t, /Logged 3 pages[\s\S]*Today: 3 pages[\s\S]*streak: 2 days/);
  await handleUpdate(cb(6, 'qr:5'), d);
  assert.match(last(tg).t, /Today: 8 pages/);
  await handleUpdate(cb(6, 'qr:reset'), d);
  assert.match(last(tg).t, /Today: 0 pages/);
  await handleUpdate(msg(6, '/quran 9999'), d);
  assert.match(last(tg).t, /between 1 and 604/);
  await handleUpdate(cb(6, 'qr:77'), d);
  assert.match(last(tg).t, /step has ended/);
  assert.equal(db.users.get(6).pages_log, undefined);
});

test('CSV: quoting, formula guard, file is sent', async () => {
  const csv = buildCsv([{ day: '2026-12-01', mood: 4, priority: 'Write, "draft"', prev_done: 'yes', closeout: null }, { day: '2026-12-02', mood: 3, priority: '=SUM(A1)', prev_done: null, closeout: 'done' }]);
  assert.ok(csv.startsWith('\ufeffdate,mood'));
  assert.match(csv, /"Write, ""draft"""/);
  assert.match(csv, /'=SUM\(A1\)/);
  const { db, tg, d } = await member(7);
  const docs = []; tg.document = async (c, b, name) => { docs.push({ c, name, text: b.toString('utf8') }); };
  await handleUpdate(msg(7, '/exportcsv'), d);
  assert.match(last(tg).t, /no check-ins/);
  await db.saveCheckin(7, '2026-12-01', { priority: 'p', mood: 3 });
  await handleUpdate(msg(7, '/exportcsv'), d);
  assert.equal(docs.length, 1);
  assert.match(docs[0].name, /^nuur-checkins-2026-12-01\.csv$/);
  assert.match(docs[0].text, /2026-12-01,3,p/);
});

test('retention maths and admin-only command', async () => {
  const rows = [
    { chat_id: 1, day: '2026-11-10' }, { chat_id: 1, day: '2026-11-11' }, { chat_id: 1, day: '2026-11-20' },
    { chat_id: 2, day: '2026-11-10' },
    { chat_id: 3, day: '2026-11-12' }, { chat_id: 3, day: '2026-11-13' }, { chat_id: 3, day: '2026-11-14' },
    { chat_id: 4, day: '2026-09-01' }, { chat_id: 4, day: '2026-12-01' }
  ];
  const r = retention(rows, '2026-12-01');
  assert.equal(r.cohort, 3); // member 4 started long before the cohort window
  assert.equal(r.d1, '67%'); assert.equal(r.d7, '33%');
  assert.equal(r.once, '33%'); assert.equal(r.few, '67%');
  const a = await member(9);
  a.d.admin = 9; a.db.users.get(9);
  await a.db.saveCheckin(9, '2026-11-30', { priority: 'x', mood: 3 });
  await handleUpdate(msg(9, '/retention'), a.d);
  assert.match(last(a.tg).t, /Retention/);
  const b = await member(10);
  b.d.admin = 9;
  await handleUpdate(msg(10, '/retention'), b.d);
  assert.match(last(b.tg).t, /do not know that command/);
});

test('help lists the stage 17 commands and the old commands still work', async () => {
  const { tg, d } = await member(11);
  await handleUpdate(msg(11, '/help'), d);
  for (const c of ['/share', '/focus', '/closeouttime', '/journal', '/quran', '/exportcsv']) assert.ok(last(tg).t.includes(c), c);
  await handleUpdate(msg(11, '/pages 4'), d);
  assert.match(last(tg).t, /Logged 4 pages/);
});
