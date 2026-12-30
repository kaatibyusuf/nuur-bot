import test from 'node:test';
import assert from 'node:assert/strict';
import { handleUpdate, runReminders, addDays } from '../lib/logic.js';
import { fastKind, fastTypesOf, FAST_TYPES } from '../lib/features.js';
import { upcoming, fastTopic } from '../lib/stage23.js';
import { mem2 as mem, bot } from './memdb.js';

const T = (hm, date = '2026-12-30') => new Date(`${date}T${hm}:00+01:00`), last = (b) => b.out.at(-1);
const say = (d, text, now = T('20:05')) => handleUpdate({ message: { chat: { id: 1, type: 'private' }, from: { id: 1 }, text } }, { ...d, now });
async function member(p = {}) { const d = { db: mem(), tg: bot() }; d.tg.photo = async (c, png, t) => { d.tg.out.push({ c, t, photo: png }); }; await d.db.saveUser(1, { onboarded: true, name: 'Amina', weekly: false, lastcall: false, last_reminded: 'x', ...p }); return d; }
const types = async (d) => (await d.db.getUser(1)).fast_types;

test('/dawud explains itself first and changes nothing', async () => {
  const d = await member(); await say(d, '/dawud');
  assert.match(last(d.tg).t, /most beloved to Allah[\s\S]*al-Bukhārī 1131, Muslim 1159[\s\S]*\/dawud today[\s\S]*\/dawud tomorrow/); assert.equal(await types(d), undefined);
});

test('every other day, from the day the member chose', async () => {
  const d = await member(); await say(d, '/dawud tomorrow');
  assert.ok((await types(d)).includes('dawud@2026-12-31')); assert.equal((await d.db.getUser(1)).fast, true);
  assert.match(last(d.tg).t, /Thu 2026-12-31\nSat 2027-01-02\nMon 2027-01-04\nWed 2027-01-06/);
  const e = await member(); await say(e, '/dawud today'); assert.match(last(e.tg).t, /Fri 2027-01-01\nSun 2027-01-03/);
});

test('the reminder comes on alternate evenings only, and one tap leads to the evening check', async () => {
  const d = await member(); await say(d, '/dawud tomorrow'); const got = [];
  for (let i = 0; i < 8; i++) { const day = addDays('2026-12-30', i), n = d.tg.out.length; for (const hm of ['19:15', '20:30', '21:30']) await runReminders({ ...d, now: T(hm, day) }); got.push(d.tg.out.slice(n).filter((x) => /^Tomorrow is/.test(x.t)).length); }
  assert.deepEqual(got, [1, 0, 1, 0, 1, 0, 1, 0]);
  const f = await member(); await say(f, '/dawud tomorrow'); await runReminders({ ...f, now: T('20:15') });
  assert.match(last(f.tg).t, /a Thursday and a day of Ṣawm Dāwūd, a Sunnah day to fast/);
  await handleUpdate({ callback_query: { id: 'q', from: { id: 1 }, message: { chat: { id: 1, type: 'private' } }, data: 'fs:yes' } }, { ...f, now: T('20:16') });
  await runReminders({ ...f, now: T('18:00', '2026-12-31') }); assert.match(last(f.tg).t, /Did you keep your fast today/);
});

test('rest days stay rest days, except for Arafah and Ashura', () => {
  const t = ['mt', 'white', 'arafah', 'ashura', 'shawwal', 'dawud@2026-12-31'];
  assert.equal(fastKind('2027-01-07', t), null, 'a Thursday that is a rest day'); assert.equal(fastKind('2027-01-04', t), 'a Monday and a day of Ṣawm Dāwūd');
  const off = ['dawud@2027-05-14', 'arafah', 'ashura']; assert.equal(fastKind('2027-05-15', off), 'the Day of Arafah (if you are not on Hajj)');
  assert.equal(fastKind('2026-12-29', t), null, 'nothing before it begins');
});

test('Ramadan, Eid and the days of tashriq are never fasting days, and the count goes on after them', () => {
  const t = ['dawud@2026-12-31'], days = []; for (let x = '2026-12-31'; x < '2027-07-01'; x = addDays(x, 1)) if (fastKind(x, t)) days.push(x);
  assert.ok(!days.some((x) => (x >= '2027-02-08' && x <= '2027-03-09') || (x >= '2027-05-16' && x <= '2027-05-19')));
  assert.ok(days.every((x) => (Date.parse(x) - Date.parse('2026-12-31')) / 86400000 % 2 === 0)); assert.ok(days.some((x) => x > '2027-05-19'));
});

test('shift moves the count by a day, off stops it and keeps the rest of the list', async () => {
  const d = await member({ fast_types: ['mt', 'arafah'] }); await say(d, '/dawud tomorrow'); await say(d, '/dawud shift'); assert.match(last(d.tg).t, /Fri 2027-01-01\nSun 2027-01-03/);
  await say(d, '/dawud shift', T('10:00', '2027-01-01')); assert.match(last(d.tg).t, /Sat 2027-01-02\nMon 2027-01-04/); await say(d, '/dawud shift', T('10:00', '2027-01-01')); assert.match(last(d.tg).t, /Sun 2027-01-03/);
  await say(d, '/dawud', T('10:00', '2027-01-01')); assert.match(last(d.tg).t, /is on[\s\S]*Sun 2027-01-03/);
  await say(d, '/sunnahfasts'); assert.match(last(d.tg).t, /On\s+Ṣawm Dāwūd/);
  await say(d, '/sunnahfasts mondays off'); assert.equal((await types(d)).length, 2);
  await say(d, '/dawud off'); assert.deepEqual(await types(d), ['arafah']); await say(d, '/sunnahfasts'); assert.match(last(d.tg).t, /Off\s+Ṣawm Dāwūd/);
  await say(d, '/dawud shift'); assert.match(last(d.tg).t, /not on yet/); await say(d, '/dawud banana'); assert.match(last(d.tg).t, /\/dawud today/);
});

test('it answers to the names people use, and damaged data is ignored', async () => {
  for (const w of ['dawud', 'Dawood', 'siyaam dawud', 'siyam of prophet dawud', 'ṣawm Dāwūd', 'sawm dawud']) assert.equal(fastTopic(w), 'dawud', w);
  const d = await member(); await say(d, '/sunnahfasts siyaam dawud tomorrow'); assert.ok((await types(d)).includes('dawud@2026-12-31'));
  assert.deepEqual(fastTypesOf({ fast_types: ['dawud', 'dawud@x', 'mt', 'white@2026-01-01'] }).filter((x) => FAST_TYPES[x] || /@2/.test(x)), ['mt', 'white@2026-01-01'].filter((x) => FAST_TYPES[x]));
  assert.equal(upcoming({}, '2026-12-30', 1)[0].kind, 'a Thursday'); await say(d, '/fastinvite dawud'); assert.match(d.tg.out.find((x) => x.photo).t, /Ṣawm Dāwūd/);
});
