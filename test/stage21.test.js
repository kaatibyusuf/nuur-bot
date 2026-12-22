import test from 'node:test';
import assert from 'node:assert/strict';
import { handleUpdate, runReminders } from '../lib/logic.js';
import { ramadanDay, fastStats, stage21Cron, iftarSendTime } from '../lib/stage21.js';
import { mem2 as mem, bot } from './memdb.js';

const T = (hm, date = '2027-02-09') => new Date(`${date}T${hm}:00+01:00`);
const msg = (id, text) => ({ message: { chat: { id, type: 'private' }, from: { id }, text } });
const cb = (id, data) => ({ callback_query: { id: 'q', from: { id }, message: { chat: { id, type: 'private' } }, data } });
const last = (b) => b.out[b.out.length - 1];
const PREM = '2028-06-01T00:00:00Z';
const FRIENDS = /grow in deen with your friends by using our Ramadan and fasting companion/;
async function member(id, extra = {}, now = T('06:00')) {
  const db = mem(), tg = bot(), d = { db, tg, now };
  await db.saveUser(id, { onboarded: true, name: 'Amina', tz: 'Africa/Lagos', remind_time: '06:00', ...extra });
  return { db, tg, d };
}

test('the Ramadan day follows the set start date, else the calculated calendar', () => {
  assert.equal(ramadanDay({ ramadan_start: '2027-02-09' }, '2027-02-09'), 1);
  assert.equal(ramadanDay({ ramadan_start: '2027-02-09' }, '2027-02-08'), null);
  assert.equal(ramadanDay({ ramadan_start: '2027-02-09' }, '2027-03-10'), 30);
  assert.equal(ramadanDay({ ramadan_start: '2027-02-09' }, '2027-03-11'), null);
  assert.ok(ramadanDay({}, '2027-02-20') >= 10 && ramadanDay({}, '2027-02-20') <= 14);
  assert.equal(ramadanDay({}, '2027-06-01'), null);
});

test('/ramadan explains itself, counts down, turns on and takes a start date', async () => {
  const { db, tg, d } = await member(1, {}, T('10:00', '2027-01-20'));
  await handleUpdate(msg(1, '/ramadan'), d);
  assert.match(last(tg).t, /expected to begin around 2027-02-08, in 19 days/);
  assert.match(last(tg).t, FRIENDS);
  await handleUpdate(msg(1, '/ramadan on'), d);
  assert.equal(db.users.get(1).ramadan, true);
  assert.match(last(tg).t, /17:45/);
  await handleUpdate(msg(1, '/ramadan start 2027-02-09'), d);
  assert.equal(db.users.get(1).ramadan_start, '2027-02-09');
  await handleUpdate(msg(1, '/ramadan start 2020-01-01'), d);
  assert.match(last(tg).t, /Choose the first day/);
  await handleUpdate(msg(1, '/ramadan off'), d);
  assert.equal(db.users.get(1).ramadan, false);
});

test('the Ramadan evening message carries the du\u02BFa, goes out once, and the buttons log the fast or the qada', async () => {
  const { db, tg, d } = await member(2, { ramadan: true, ramadan_start: '2027-02-09', name: 'Amina Yusuf' });
  const now = T('17:50', '2027-02-10');
  await runReminders({ db, tg, now });
  await runReminders({ db, tg, now: new Date(now.getTime() + 900000) });
  const m = tg.out.filter((x) => x.c === 2 && /Ramadan day 2/.test(x.t));
  assert.equal(m.length, 1);
  assert.match(m[0].t, /Dhahaba az-zama/);
  assert.match(m[0].t, /Did you fast today/);
  assert.match(m[0].t, /day 2, Amina\./);
  d.now = now;
  await handleUpdate(cb(2, 'rm:yes'), d); await handleUpdate(cb(2, 'rm:yes'), d);
  assert.deepEqual(db.users.get(2).fast_log, ['2027-02-10']);
  assert.match(last(tg).t, /Already marked/);
  await handleUpdate(cb(2, 'rm:no'), d);
  assert.match(last(tg).t, /marked this day as fasted/);
  assert.ok(!db.users.get(2).qadha);
  // next day: missed, counted once
  const n2 = T('17:50', '2027-02-11');
  await runReminders({ db, tg, now: n2 });
  d.now = n2;
  await handleUpdate(cb(2, 'rm:no'), d); await handleUpdate(cb(2, 'rm:no'), d);
  assert.equal(db.users.get(2).qadha, 1);
  assert.match(tg.out.filter((x) => /qa/i.test(x.t)).slice(-2)[0].t, /1 day owed/);
});

test('day one says Ramadan Mubarak, and nothing is sent outside Ramadan or with the companion off', async () => {
  const a = await member(3, { ramadan: true, ramadan_start: '2027-02-09' });
  await runReminders({ db: a.db, tg: a.tg, now: T('17:50', '2027-02-09') });
  assert.match(a.tg.out.find((x) => x.c === 3).t, /Ramadan Mubarak/);
  const b = await member(4, { ramadan: true, ramadan_start: '2027-02-09' });
  await runReminders({ db: b.db, tg: b.tg, now: T('17:50', '2027-03-20') });
  assert.equal(b.tg.out.filter((x) => x.c === 4).length, 0);
  const c = await member(5, { ramadan: false, ramadan_start: '2027-02-09' });
  await runReminders({ db: c.db, tg: c.tg, now: T('17:50', '2027-02-12') });
  assert.equal(c.tg.out.filter((x) => x.c === 5).length, 0);
});

test('with a location, the message is timed 20 minutes before Maghrib', () => {
  const t = iftarSendTime({ tz: 'Africa/Lagos', lat: 6.5, lng: 3.4 }, '2027-02-10');
  assert.match(t, /^18:/);
  assert.equal(iftarSendTime({ tz: 'Africa/Lagos' }, '2027-02-10'), '17:45');
});

test('/qadha tracks days owed and made up', async () => {
  const { db, tg, d } = await member(6);
  await handleUpdate(msg(6, '/qadha'), d);
  assert.match(last(tg).t, /Send \/qadha 6/);
  await handleUpdate(msg(6, '/qadha 6'), d);
  assert.match(last(tg).t, /still owed: 6/);
  await handleUpdate(msg(6, '/qadha done'), d); await handleUpdate(msg(6, '/qadha done 2'), d);
  assert.equal(db.users.get(6).qadha, 3); assert.equal(db.users.get(6).qadha_done, 3);
  await handleUpdate(msg(6, '/qadha add 2'), d);
  assert.equal(db.users.get(6).qadha, 5);
  await handleUpdate(msg(6, '/qadha done 99'), d);
  assert.equal(db.users.get(6).qadha, 0);
  assert.match(last(tg).t, /list is clear/);
  await handleUpdate(msg(6, '/qadha done'), d);
  assert.match(last(tg).t, /no qa/);
  await handleUpdate(msg(6, '/qadha 9999'), d);
  assert.match(last(tg).t, /most I can track/);
});

test('/fastlog logs today, yesterday or a date once, and refuses the future', async () => {
  const { db, tg, d } = await member(7, {}, T('10:00', '2027-02-10'));
  await handleUpdate(msg(7, '/fastlog'), d); await handleUpdate(msg(7, '/fastlog'), d);
  assert.match(last(tg).t, /already in your log/);
  await handleUpdate(msg(7, '/fastlog yesterday'), d);
  await handleUpdate(msg(7, '/fastlog 2027-02-12'), d);
  assert.match(last(tg).t, /not happened yet/);
  await handleUpdate(msg(7, '/fastlog nonsense'), d);
  assert.match(last(tg).t, /Send \/fastlog/);
  assert.deepEqual(db.users.get(7).fast_log, ['2027-02-09', '2027-02-10']);
});

test('fasting buddies: the link joins both sides, they see only fasted or planning, and leaving works', async () => {
  const { db, tg, d } = await member(10, { name: 'Amina Yusuf' }, T('10:00', '2027-02-10'));
  await db.saveUser(11, { onboarded: true, name: 'Bola', tz: 'Africa/Lagos' });
  await handleUpdate(msg(10, '/fastfriends'), d);
  assert.match(last(tg).t, FRIENDS);
  assert.match(last(tg).t, /\?start=fb_10/);
  await handleUpdate(msg(11, '/start fb_10'), d);
  assert.deepEqual(db.users.get(10).fast_buddies, [11]);
  assert.deepEqual(db.users.get(11).fast_buddies, [10]);
  assert.ok(tg.out.some((x) => x.c === 10 && /joined you as a fasting buddy/.test(x.t)));
  assert.match(tg.out.filter((x) => x.c === 11).pop().t, /now fasting buddies/);
  await handleUpdate(msg(11, '/fastlog'), { ...d, now: T('10:00', '2027-02-10') });
  await handleUpdate(msg(10, '/fastfriends'), d);
  assert.match(last(tg).t, /Bola: fasted today/);
  await handleUpdate(msg(10, '/fastfriends leave'), d);
  assert.deepEqual(db.users.get(10).fast_buddies, []);
  assert.deepEqual(db.users.get(11).fast_buddies, []);
});

test('a new member who opens a buddy link is paired and still gets the normal welcome', async () => {
  const { db, tg, d } = await member(12, { name: 'Zainab' });
  await handleUpdate(msg(13, '/start fb_12'), d);
  assert.deepEqual(db.users.get(12).fast_buddies, [13]);
  assert.match(last(tg).t, /What should I call you/);
  assert.match(last(tg).t, /fasting buddies/);
  assert.equal(db.users.get(13).state, 'name');
});

test('a buddy link to yourself, to a stranger who never joined, or past the limit does nothing', async () => {
  const { db, tg, d } = await member(14);
  await handleUpdate(msg(14, '/start fb_14'), d);
  assert.ok(!db.users.get(14).fast_buddies);
  await handleUpdate(msg(15, '/start fb_999'), d);
  assert.ok(!db.users.get(15).fast_buddies);
  await db.saveUser(16, { onboarded: true, name: 'Full', tz: 'Africa/Lagos', fast_buddies: [1, 2, 3, 4, 5, 6, 7, 8] });
  await handleUpdate(msg(17, '/start fb_16'), d);
  assert.deepEqual(db.users.get(16).fast_buddies.length, 8);
});

test('buddies are told once when a member plans a Sunnah fast', async () => {
  const WED = new Date('2026-12-02T19:30:00Z');
  const { db, tg, d } = await member(20, { fast: true, last_fast: '2026-12-03', fast_buddies: [21], name: 'Amina Yusuf' }, WED);
  await db.saveUser(21, { onboarded: true, name: 'Bola', tz: 'Africa/Lagos', fast_buddies: [20] });
  await handleUpdate(cb(20, 'fs:yes'), d); await handleUpdate(cb(20, 'fs:yes'), d);
  assert.equal(tg.out.filter((x) => x.c === 21 && /plans to fast tomorrow/.test(x.t)).length, 1);
  assert.match(tg.out.find((x) => x.c === 21).t, /Amina plans/);
});

test('evening check after a Sunnah fast you said yes to: logged on Yes, once a day', async () => {
  const THU = new Date('2026-12-03T18:30:00+01:00');
  const { db, tg, d } = await member(22, { fast_yes: '2026-12-03' }, THU);
  await runReminders({ db, tg, now: THU }); await runReminders({ db, tg, now: new Date(THU.getTime() + 900000) });
  assert.equal(tg.out.filter((x) => x.c === 22 && /keep your fast/.test(x.t)).length, 1);
  await handleUpdate(cb(22, 'fc:yes'), d); await handleUpdate(cb(22, 'fc:yes'), d);
  assert.deepEqual(db.users.get(22).fast_log, ['2026-12-03']);
  const x = await member(23, { fast_yes: '2026-12-03' }, new Date('2026-12-03T10:00:00+01:00'));
  await runReminders({ db: x.db, tg: x.tg, now: new Date('2026-12-03T10:00:00+01:00') });
  assert.equal(x.tg.out.filter((y) => y.c === 23).length, 0);
});

test('suhoor and fasting stats are Premium; the nudge arrives on Ramadan days and on a fast you said yes to, once', async () => {
  const free = await member(30);
  for (const c of ['/suhoor 4:30', '/faststats']) { await handleUpdate(msg(30, c), free.d); assert.match(last(free.tg).t, /part of Premium/); }
  const { db, tg, d } = await member(31, { plan_until: PREM, ramadan: true, ramadan_start: '2027-02-09' });
  await handleUpdate(msg(31, '/suhoor 4:30'), d);
  assert.equal(db.users.get(31).suhoor, '04:30');
  await handleUpdate(msg(31, '/suhoor 11:00'), d);
  assert.match(last(tg).t, /before 09:00/);
  const now = T('04:40', '2027-02-12');
  await runReminders({ db, tg, now }); await runReminders({ db, tg, now: new Date(now.getTime() + 900000) });
  assert.equal(tg.out.filter((x) => x.c === 31 && /Suhoor time/.test(x.t)).length, 1);
  const off = await member(32, { plan_until: PREM, suhoor: '04:30' });
  await runReminders({ db: off.db, tg: off.tg, now: T('04:40', '2027-02-12') });
  assert.equal(off.tg.out.filter((x) => x.c === 32).length, 0);
  const fast = await member(33, { plan_until: PREM, suhoor: '04:30', fast_yes: '2026-12-03' });
  assert.equal(await stage21Cron(fast.db.users.get(33), { db: fast.db, tg: fast.tg, now: new Date('2026-12-03T04:40:00+01:00') }), 1);
  const lapsed = await member(34, { plan_until: '2020-01-01T00:00:00Z', suhoor: '04:30', fast_yes: '2026-12-03' });
  assert.equal(await stage21Cron(lapsed.db.users.get(34), { db: lapsed.db, tg: lapsed.tg, now: new Date('2026-12-03T04:40:00+01:00') }), 0);
});

test('fasting stats count totals, the month, 30 days and weeks in a row', async () => {
  const s = fastStats(['2027-02-01', '2027-02-04', '2027-02-08', '2027-02-11', '2027-01-04'], '2027-02-12');
  assert.equal(s.total, 5); assert.equal(s.month, 4); assert.equal(s.last30, 4);
  assert.equal(s.weeks, 2); assert.equal(s.bestWeeks, 2);
  const { tg, d } = await member(35, { plan_until: PREM, fast_log: ['2027-02-08', '2027-02-11'], qadha: 3 }, T('10:00', '2027-02-12'));
  await handleUpdate(msg(35, '/faststats'), d);
  assert.match(last(tg).t, /Fasts logged: 2/);
  assert.match(last(tg).t, /still owed: 3/);
});

test('/fasting, /help and the guide mention the friends line and the new commands', async () => {
  const { tg, d } = await member(40);
  await handleUpdate(msg(40, '/fasting'), d);
  assert.match(last(tg).t, FRIENDS);
  await handleUpdate(msg(40, '/help'), d);
  for (const c of ['/ramadan', '/fastfriends', '/fastlog', '/qadha', '/suhoor', '/faststats']) assert.ok(last(tg).t.includes(c), c);
});

test('members who have not finished setup are sent to /start', async () => {
  const db = mem(), tg = bot();
  await db.saveUser(50, { onboarded: false, state: 'name' });
  for (const c of ['/ramadan', '/qadha 3', '/fastlog', '/fastfriends']) { await handleUpdate(msg(50, c), { db, tg, now: T('10:00') }); assert.match(last(tg).t, /\/start/); }
});
