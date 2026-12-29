import test from 'node:test';
import assert from 'node:assert/strict';
import { handleUpdate, runReminders } from '../lib/logic.js';
import { threeSvg, runSetupNudges, pathNote, setupText } from '../lib/firstdays.js';
import { renderSvgPng } from '../lib/stage17.js';
import { mem2 as mem, bot } from './memdb.js';
const T = (day, hm) => new Date(`2026-12-${day}T${hm}:00+01:00`);
const msg = (id, text) => ({ message: { chat: { id, type: 'private' }, from: { id }, text } });
const cb = (id, data) => ({ callback_query: { id: 'q', from: { id }, message: { chat: { id, type: 'private' } }, data } });
const to = (tg, id) => tg.out.filter((m) => m.c === id).map((m) => m.t);
const photos = (tg) => { tg.photo = async (c, png, t) => { tg.out.push({ c, t, png }); }; return tg; };

test('setup runs straight into the first check-in, with the mood buttons showing', async () => {
  const db = mem(), tg = bot(), d = { db, tg, now: T('10', '19:30') };
  for (const u of [msg(1, '/start'), msg(1, 'Amina'), cb(1, 'tz:Africa/Lagos'), cb(1, 'rt:18:00')]) await handleUpdate(u, d);
  assert.match(tg.out.at(-2).t, /All set, Amina\. I will remind you at 18:00/);
  assert.deepEqual(tg.out.at(-1).r[0].map((b) => b[1]), ['mood:1', 'mood:2', 'mood:3', 'mood:4', 'mood:5']);
  await handleUpdate(cb(1, 'mood:4'), d); await handleUpdate(msg(1, 'Read'), d);
  assert.equal(db.checkins.length, 1);
  assert.match(tg.out.at(-1).t, /1 of 3/);
});
test('a reminder time that has just passed does not fire again on the day of setup, but does the next day', async () => {
  const db = mem(), tg = bot(), d = { db, tg, now: T('10', '19:30') };
  for (const u of [msg(1, '/start'), msg(1, 'Amina'), cb(1, 'tz:Africa/Lagos'), cb(1, 'rt:18:00')]) await handleUpdate(u, d);
  const n = tg.out.length;
  await runReminders({ db, tg, now: T('10', '19:45') }); assert.equal(tg.out.length, n);
  await runReminders({ db, tg, now: T('11', '18:05') }); assert.ok(tg.out.length > n);
});
test('three check-ins: 1 of 3, 2 of 3, a card at 3 of 3, then nothing extra', async () => {
  const db = mem(), tg = photos(bot());
  await db.saveUser(1, { name: 'Amina', onboarded: true });
  for (let i = 1; i <= 4; i++) {
    const d = { db, tg, now: T('0' + i, '08:00') };
    await handleUpdate(msg(1, '/checkin'), d); if (i > 1) await handleUpdate(cb(1, 'yd:yes'), d);
    await handleUpdate(cb(1, 'mood:4'), d); const n = tg.out.length; await handleUpdate(msg(1, 'P' + i), d);
    const extra = tg.out.slice(n).filter((m) => /of 3/.test(m.t));
    assert.equal(extra.length, i <= 3 ? 1 : 0); if (i <= 3) assert.match(extra[0].t, new RegExp(`${i} of 3`));
    assert.equal(!!(extra[0] && extra[0].png), i === 3);
    assert.ok(!tg.out.slice(n).some((m) => /premium free/.test(m.t)), 'no premium offer in the first days');
  }
});
test('reminders before the first three check-ins have their own words; after that the usual one returns', async () => {
  const run = async (days, now, extra = {}) => { const db = mem(), tg = bot(); await db.saveUser(1, { name: 'Amina', onboarded: true, ...extra }); for (const x of days) await db.saveCheckin(1, x, { priority: 'x', mood: 3 }); await runReminders({ db, tg, now }); return to(tg, 1)[0]; };
  assert.match(await run(['2026-12-09'], T('10', '06:05')), /check-in 2 of 3/);
  assert.match(await run(['2026-12-08'], T('10', '06:05')), /check-in 2 of 3[\s\S]*Yesterday slipped by/);
  assert.match(await run(['2026-12-08', '2026-12-09'], T('10', '06:05')), /check-in 3 of 3/);
  assert.match(await run(['2026-12-07', '2026-12-08', '2026-12-09'], T('10', '06:05')), /Time for today's check-in/);
  assert.match(await run(['2026-12-07'], T('10', '06:05')), /three days/);
  assert.match(await run([], T('10', '06:05'), { created_at: '2026-12-09T10:00:00Z' }), /first check-in is still waiting/);
  assert.match(await run([], T('10', '06:05'), { created_at: '2026-12-08T10:00:00Z' }), /Time for today's check-in/);
  assert.match(await run(['2026-12-09'], T('10', '06:05'), { lang: 'pcm' }), /^Na time/);
});
test('setup left halfway: one message, once, in the daytime, and the button resumes at the same question', async () => {
  const db = mem(), tg = bot();
  await db.saveUser(1, { name: 'Amina', state: 'time', ctx: { onboarding: true }, created_at: '2026-12-10T08:00:00Z' });
  await db.saveUser(2, { state: 'name', ctx: { onboarding: true }, created_at: '2026-12-01T08:00:00Z' });
  await db.saveUser(3, { name: 'New', state: 'tz', created_at: '2026-12-10T11:00:00Z' });  // only an hour or so ago
  await db.saveUser(4, { name: 'Old', state: 'tz', created_at: '2026-10-01T08:00:00Z' });  // too long ago
  await db.saveUser(5, { name: 'Done', onboarded: true, created_at: '2026-12-01T08:00:00Z' });
  assert.equal(await runSetupNudges({ db, tg, now: T('10', '22:30') }), 0);
  assert.equal(await runSetupNudges({ db, tg, now: T('10', '13:00') }), 2);
  assert.equal(await runSetupNudges({ db, tg, now: T('12', '13:00') }), 1); // 3 is due by now; 1 and 2 never again
  assert.deepEqual(tg.out.map((m) => m.c), [1, 2, 3]);
  const d = { db, tg, now: T('12', '14:00') };
  await handleUpdate(cb(1, 'su:go'), d); assert.match(tg.out.at(-1).t, /What time should I remind you/);
  await handleUpdate(cb(2, 'su:go'), d); assert.match(tg.out.at(-1).t, /What should I call you/);
  await handleUpdate(cb(3, 'su:go'), d); assert.match(tg.out.at(-1).t, /timezone/);
  await handleUpdate(cb(1, 'rt:06:00'), d); assert.match(tg.out.at(-1).t, /feeling/);
  assert.equal(db.users.get(1).onboarded, true);
});
test('a blocked member is marked inactive, and any other failure is tried again later', async () => {
  const db = mem(); await db.saveUser(1, { name: 'A', state: 'tz', created_at: '2026-12-01T08:00:00Z' }); await db.saveUser(2, { name: 'B', state: 'tz', created_at: '2026-12-01T08:00:00Z' });
  const tg = { send: async (c) => { throw Object.assign(new Error('x'), { code: c === 1 ? 403 : 500 }); } };
  assert.equal(await runSetupNudges({ db, tg, now: T('10', '13:00') }), 0);
  assert.equal(db.users.get(1).active, false); assert.equal(db.users.get(2).last_setup_nudge, null);
});
test('the card renders, and the wording has no em dashes', () => {
  assert.ok(renderSvgPng(threeSvg('Amina Yusuf')).length > 5000);
  for (const t of [pathNote(1, 'A'), pathNote(2, ''), pathNote(3, 'A'), setupText('')]) assert.doesNotMatch(t, /—|undefined/);
});
