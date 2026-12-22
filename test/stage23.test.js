import test from 'node:test';
import assert from 'node:assert/strict';
import { handleUpdate, runReminders } from '../lib/logic.js';
import { fastKind, fastTypesOf, shawwalCount, FAST_DEFAULT } from '../lib/features.js';
import { upcoming, fastTopic } from '../lib/stage23.js';
import { mem2 as mem, bot } from './memdb.js';

const T = (hm, date = '2027-05-10') => new Date(`${date}T${hm}:00+01:00`);
const msg = (id, text) => ({ message: { chat: { id, type: 'private' }, from: { id }, text } });
const last = (b) => b.out[b.out.length - 1];
const ALL = ['mt', 'white', 'arafah', 'ashura', 'shawwal'];
async function member(id, extra = {}, now = T('10:00')) {
  const db = mem(), tg = bot(), d = { db, tg, now };
  tg.photo = async (c, png, cap) => { tg.out.push({ c, t: cap, photo: png }); };
  await db.saveUser(id, { onboarded: true, name: 'Amina Yusuf', tz: 'Africa/Lagos', remind_time: '06:00', ...extra });
  return { db, tg, d };
}

test('the usual list is unchanged and now includes Arafah and Tasu\'a/Ashura', () => {
  assert.equal(fastKind('2026-12-03'), 'a Thursday');
  assert.equal(fastKind('2027-05-15'), 'the Day of Arafah (if you are not on Hajj)');
  assert.equal(fastKind('2027-06-15'), 'Ashura, the 10th of Muharram');
  assert.equal(fastKind('2027-06-14'), "a Monday and Tasu'a, the 9th of Muharram");
  assert.equal(fastKind('2027-03-10'), null); // Shawwal is opt-in
});

test('a member can limit the list, and Shawwal is opt-in', () => {
  assert.equal(fastKind('2027-06-14', ['white']), null);
  assert.equal(fastKind('2027-06-14', ['ashura']), "Tasu'a, the 9th of Muharram");
  assert.match(fastKind('2027-03-10', ALL), /six days of Shawwal/);
  assert.equal(fastKind('2027-03-09', ALL), null); // Eid al-Fitr
  assert.deepEqual(fastTypesOf({}), FAST_DEFAULT);
  assert.deepEqual(fastTypesOf({ fast_types: ['arafah', 'bogus'] }), ['arafah']);
});

test('the six days of Shawwal stop being offered once six are logged', () => {
  const log = ['2027-03-10', '2027-03-11', '2027-03-12', '2027-03-13', '2027-03-14', '2027-03-15'];
  assert.equal(shawwalCount(log, '2027-03-16'), 6);
  assert.equal(shawwalCount(log.slice(0, 2), '2027-03-16'), 2);
  assert.equal(fastKind('2027-03-17', ALL, log.slice(0, 5)) !== null, true);
  assert.equal(fastKind('2027-03-17', ['shawwal'], log), null);
  assert.equal(shawwalCount(['2027-05-10'], '2027-05-11'), 0); // not a Shawwal day
});

test('topics accept friendly names', () => {
  assert.equal(fastTopic('Mondays'), 'mt');
  assert.equal(fastTopic("Tasu'a"), 'ashura');
  assert.equal(fastTopic('white-days'), 'white');
  assert.equal(fastTopic('nothing'), null);
});

test('upcoming lists the next fasts in the member list, with the rare days included', () => {
  const u = upcoming({ fast_types: ['arafah', 'ashura'] }, '2027-05-10', 3);
  assert.deepEqual(u.map((x) => x.date), ['2027-05-15', '2027-06-14', '2027-06-15']);
  const w = upcoming({}, '2027-05-10', 2);
  assert.deepEqual(w.map((x) => x.date), ['2027-05-13', '2027-05-15']);
  assert.ok(w.every((x) => x.date > '2027-05-10'));
});

test('/sunnahfasts shows the list, turns a fast on or off, and resets', async () => {
  const { db, tg, d } = await member(1, { fast: true });
  await handleUpdate(msg(1, '/sunnahfasts'), d);
  assert.match(last(tg).t, /On\s+Mondays and Thursdays/);
  assert.match(last(tg).t, /Off\s+six days of Shawwal/);
  assert.match(last(tg).t, /Coming up/);
  await handleUpdate(msg(1, '/sunnahfasts mondays off'), d);
  assert.deepEqual((await db.getUser(1)).fast_types, ['white', 'arafah', 'ashura']);
  assert.match(last(tg).t, /Mondays and Thursdays: off/);
  await handleUpdate(msg(1, '/sunnahfasts shawwal on'), d);
  assert.ok((await db.getUser(1)).fast_types.includes('shawwal'));
  await handleUpdate(msg(1, '/fastplan arafah'), d); // no on/off flips it
  assert.ok(!(await db.getUser(1)).fast_types.includes('arafah'));
  await handleUpdate(msg(1, '/sunnahfasts reset'), d);
  assert.equal((await db.getUser(1)).fast_types, null);
  await handleUpdate(msg(1, '/sunnahfasts nonsense'), d);
  assert.match(last(tg).t, /\/sunnahfasts mondays off/);
});

test('/sunnahfasts needs setup, and turning a fast on also turns reminders on', async () => {
  const a = await member(2, { onboarded: false });
  await handleUpdate(msg(2, '/sunnahfasts'), a.d);
  assert.match(last(a.tg).t, /\/start/);
  const { db, d } = await member(3, { fast: false });
  await handleUpdate(msg(3, '/sunnahfasts ashura on'), d);
  assert.equal((await db.getUser(3)).fast, true);
});

test('the evening before Arafah a reminder arrives, unless the member turned Arafah off', async () => {
  const now = T('20:00', '2027-05-14');
  const tg = bot(), db = mem();
  await db.saveUser(4, { onboarded: true, tz: 'Africa/Lagos', fast: true });
  await db.saveUser(5, { onboarded: true, tz: 'Africa/Lagos', fast: true, fast_types: ['mt'] });
  await runReminders({ db, tg, now });
  const to = (id) => tg.out.filter((x) => x.c === id);
  assert.ok(to(4).some((x) => /Tomorrow is the Day of Arafah/.test(x.t)));
  assert.equal(to(5).length, 0);
});

test('a Shawwal reminder shows progress', async () => {
  const now = T('20:00', '2027-03-12'), tg = bot(), db = mem();
  await db.saveUser(6, { onboarded: true, tz: 'Africa/Lagos', fast: true, fast_types: ['shawwal'], fast_log: ['2027-03-10', '2027-03-11'] });
  await runReminders({ db, tg, now });
  const m = tg.out.find((x) => x.c === 6);
  assert.match(m.t, /Six days of Shawwal logged so far: 2 of 6/);
});

test('/fastinvite can name a fast, and a bad name gets help', async () => {
  const { tg, d } = await member(7);
  await handleUpdate(msg(7, '/fastinvite mondays'), d);
  const p = tg.out.find((x) => x.photo);
  assert.ok(p);
  assert.match(p.t, /join me fasting Mondays and Thursdays/);
  assert.match(p.t, /start=fb_7\b/);
  await handleUpdate(msg(7, '/fastinvite pizza'), d);
  assert.match(last(tg).t, /\/fastinvite arafah/);
});
