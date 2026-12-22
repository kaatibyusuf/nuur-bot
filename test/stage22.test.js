import test from 'node:test';
import assert from 'node:assert/strict';
import { handleUpdate, runReminders } from '../lib/logic.js';
import { ramadanSpan, longestRun, ramadanStats, inviteSvg, dareSvg, wrappedRamadanSvg } from '../lib/stage22.js';
import { parseRef, parseRefSrc } from '../lib/extras.js';
import { mem2 as mem, bot } from './memdb.js';

const T = (hm, date = '2027-03-11') => new Date(`${date}T${hm}:00+01:00`);
const msg = (id, text) => ({ message: { chat: { id, type: 'private' }, from: { id }, text } });
const last = (b) => b.out[b.out.length - 1];
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
const RAM = { ramadan: true, ramadan_start: '2027-02-09' };
async function member(id, extra = {}, now = T('10:00')) {
  const db = mem(), tg = bot(), d = { db, tg, now };
  tg.photo = async (c, png, cap) => { tg.out.push({ c, t: cap, photo: png }); };
  await db.saveUser(id, { onboarded: true, name: 'Amina Yusuf', tz: 'Africa/Lagos', remind_time: '06:00', ...extra });
  return { db, tg, d };
}

test('invite links accept an optional source tag and keep it', () => {
  assert.equal(parseRef('/start ref_123'), 123);
  assert.equal(parseRef('/start ref_123_dare'), 123);
  assert.equal(parseRef('/start ref_123_x'), null);
  assert.equal(parseRefSrc('/start ref_123_dare'), 'dare');
  assert.equal(parseRefSrc('/start ref_123'), 'link');
  assert.equal(parseRefSrc('/start fb_123'), null);
});

test('/fastinvite sends a PNG and a fasting-buddy link, with no numbers about the member', async () => {
  const { tg, d } = await member(1, { fast_log: ['2027-02-10', '2027-02-11'] });
  await handleUpdate(msg(1, '/fastinvite'), d);
  const p = tg.out.find((x) => x.photo);
  assert.ok(p && Buffer.from(p.photo).subarray(0, 4).equals(PNG));
  assert.match(p.t, /start=fb_1\b/);
  assert.match(last(tg).t, /shows no numbers about you/);
  assert.doesNotMatch(inviteSvg('Amina Yusuf', true), />\d+</);
});

test('/dare sends a PNG with a tagged referral link', async () => {
  const { tg, d } = await member(2);
  await handleUpdate(msg(2, '/dare'), d);
  const p = tg.out.find((x) => x.photo);
  assert.ok(p && Buffer.from(p.photo).subarray(0, 4).equals(PNG));
  assert.match(p.t, /start=ref_2_dare\b/);
  assert.match(last(tg).t, /bonus streak freeze/);
  assert.match(dareSvg('Amina'), /7 days/);
});

test('a friend who opens a dare link or a fast invite is credited to the right card', async () => {
  const { db, tg, d } = await member(3);
  await handleUpdate(msg(10, '/start ref_3_dare'), { ...d });
  assert.equal(db.users.get(10).referred_by, 3);
  assert.equal(db.users.get(10).ref_src, 'dare');
  await handleUpdate(msg(11, '/start fb_3'), { ...d });
  assert.equal(db.users.get(11).referred_by, 3);
  assert.equal(db.users.get(11).ref_src, 'fastinvite');
  assert.ok(db.users.get(3).fast_buddies.includes(11));
  await handleUpdate(msg(12, '/start ref_3'), { ...d });
  assert.equal(db.users.get(12).ref_src, 'link');
});

test('the Ramadan span, longest run and stats are worked out from the fast log', () => {
  const u = { ...RAM, fast_log: ['2027-02-09', '2027-02-10', '2027-02-11', '2027-02-14', '2027-03-10', '2026-12-01'] };
  const sp = ramadanSpan(u, '2027-03-11');
  assert.deepEqual([sp.from, sp.to, sp.len], ['2027-02-09', '2027-03-10', 30]);
  assert.equal(longestRun(u.fast_log.filter((x) => x.startsWith('2027-02'))), 3);
  const s = ramadanStats(u, '2027-03-11', ['2027-02-09', '2027-02-10', '2026-01-01']);
  assert.equal(s.fasts, 5); assert.equal(s.longest, 3); assert.equal(s.span, 30); assert.equal(s.checkins, 2);
  assert.equal(ramadanSpan({}, '2027-06-01'), null);
  assert.match(wrappedRamadanSvg(s, 'Amina Yusuf'), /fasts kept/);
});

test('/ramadanwrapped says so when nothing is logged, and sends the card when fasts exist', async () => {
  const { tg, d } = await member(4, { ...RAM, fast_log: [] });
  await handleUpdate(msg(4, '/ramadanwrapped'), d);
  assert.match(last(tg).t, /no fasts logged/);
  const m = await member(5, { ...RAM, fast_log: ['2027-02-09', '2027-02-10'] });
  await handleUpdate(msg(5, '/ramadanwrapped'), m.d);
  const p = m.tg.out.find((x) => x.photo);
  assert.ok(p && Buffer.from(p.photo).subarray(0, 4).equals(PNG));
  assert.match(p.t, /2 fasts kept, longest run 2 days/);
  assert.match(p.t, /start=ref_5_wrap\b/);
  assert.match(last(m.tg).t, /Share it only if it helps/);
});

test('on Eid morning the wrapped is offered once, only to members who logged fasts', async () => {
  const a = await member(6, { ...RAM, fast_log: ['2027-02-09'] });
  const now = T('09:30');
  await runReminders({ db: a.db, tg: a.tg, now });
  await runReminders({ db: a.db, tg: a.tg, now: new Date(now.getTime() + 900000) });
  assert.equal(a.tg.out.filter((x) => /Eid Mubarak/.test(x.t || '')).length, 1);
  const b = await member(7, { ...RAM, fast_log: [] });
  await runReminders({ db: b.db, tg: b.tg, now });
  assert.equal(b.tg.out.filter((x) => /Eid Mubarak/.test(x.t || '')).length, 0);
  const c = await member(8, { ...RAM, fast_log: ['2027-02-09'] });
  await runReminders({ db: c.db, tg: c.tg, now: T('09:30', '2027-03-05') });
  assert.equal(c.tg.out.filter((x) => /Eid Mubarak/.test(x.t || '')).length, 0);
});

test('/sharecards lists the cards and needs setup first', async () => {
  const { tg, d } = await member(9);
  await handleUpdate(msg(9, '/sharecards'), d);
  assert.match(last(tg).t, /\/fastinvite[\s\S]*\/dare[\s\S]*\/ramadanwrapped/);
  const n = bot(); const db = mem();
  await db.saveUser(20, { onboarded: false });
  await handleUpdate(msg(20, '/dare'), { db, tg: n, now: T('10:00') });
  assert.doesNotMatch(String(last(n) && last(n).t), /Forward the picture/);
});
