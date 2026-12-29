import test from 'node:test';
import assert from 'node:assert/strict';
import { handleUpdate, runReminders } from '../lib/logic.js';
import { unfinishedDue, nudgeText, trialOffer, inviteOffer } from '../lib/nudges.js';
import { mem, bot } from './memdb.js';

const msg = (id, text) => ({ message: { chat: { id, type: 'private' }, from: { id }, text } });
const cb = (id, data) => ({ callback_query: { id: 'q', from: { id }, message: { chat: { id, type: 'private' } }, data } });
const T0 = new Date('2026-12-04T07:30:00Z');
const at = (min) => new Date(T0.getTime() + min * 60000);

async function member(id, extra = {}) {
  const db = mem(), tg = bot();
  await db.saveUser(id, { onboarded: true, active: true, name: 'Aisha', tz: 'Africa/Lagos', remind_time: '06:00', ...extra });
  return { db, tg, d: (now) => ({ db, tg, now, botLink: 'https://t.me/NuurGrowthBot' }) };
}

test('starting a check-in records when it started', async () => {
  const { db, d } = await member(1);
  await handleUpdate(msg(1, '/checkin'), d(T0));
  assert.equal(db.users.get(1).ctx.started, T0.toISOString());
});

test('someone who started and stopped is nudged once, after an hour', async () => {
  const { db, tg, d } = await member(2);
  await handleUpdate(msg(2, '/checkin'), d(T0));
  await handleUpdate(cb(2, 'mood:4'), d(T0));
  await runReminders(d(at(30)));
  assert.ok(!tg.out.some((m) => /have not finished/.test(m.t)), 'too early');
  await runReminders(d(at(70)));
  const n = tg.out.filter((m) => /have not finished/.test(m.t));
  assert.equal(n.length, 1);
  assert.match(n[0].t, /counts once you type your priority/);
  assert.deepEqual(n[0].r, [[['Finish my check-in', 'go']]]);
  assert.equal(db.users.get(2).ctx.nudged, true);
  await runReminders(d(at(100)));
  assert.equal(tg.out.filter((m) => /have not finished/.test(m.t)).length, 1, 'only once');
});

test('nobody is nudged after finishing, or long after the day they started', async () => {
  const a = await member(3);
  await handleUpdate(msg(3, '/checkin'), a.d(T0));
  await handleUpdate(cb(3, 'mood:4'), a.d(T0));
  await handleUpdate(msg(3, 'Finish my chapter'), a.d(at(10)));
  await runReminders(a.d(at(80)));
  assert.ok(!a.tg.out.some((m) => /have not finished/.test(m.t)));
  assert.equal(unfinishedDue({ state: 'priority', ctx: { started: T0.toISOString() } }, at(500)), false);
  assert.equal(unfinishedDue({ state: 'idle', ctx: { started: T0.toISOString() } }, at(80)), false);
});

test('tapping Finish my check-in restarts the check-in and allows a later nudge', async () => {
  const { db, d } = await member(4);
  await handleUpdate(msg(4, '/checkin'), d(T0));
  await db.saveUser(4, { ctx: { ...db.users.get(4).ctx, nudged: true } });
  await handleUpdate(cb(4, 'go'), d(at(75)));
  assert.equal(db.users.get(4).ctx.nudged, undefined);
  assert.equal(db.users.get(4).ctx.started, at(75).toISOString());
});

test('the fifth check-in offers the free trial, the tenth offers an invite link', async () => {
  const { db, tg, d } = await member(5);
  for (let i = 1; i <= 10; i++) {
    const day = new Date(Date.UTC(2026, 11, i, 7, 30));
    await handleUpdate(msg(5, '/checkin'), d(day));
    if (i > 1) await handleUpdate(cb(5, 'yd:yes'), d(day));
    await handleUpdate(cb(5, 'mood:4'), d(day));
    await handleUpdate(msg(5, `Priority ${i}`), d(day));
    const texts = tg.out.map((m) => m.t);
    if (i === 5) assert.ok(texts.some((t) => t === trialOffer()));
    if (i < 5) assert.ok(!texts.some((t) => t === trialOffer()));
  }
  const inv = tg.out.filter((m) => /Know someone who would gain/.test(m.t));
  assert.equal(inv.length, 1);
  assert.match(inv[0].t, /start=ref_5/);
});

test('no trial offer for premium members or those who already used the trial', async () => {
  const p = await member(6, { trial_used: true });
  for (let i = 1; i <= 5; i++) {
    const day = new Date(Date.UTC(2026, 11, i, 7, 30));
    await handleUpdate(msg(6, '/checkin'), p.d(day));
    if (i > 1) await handleUpdate(cb(6, 'yd:yes'), p.d(day));
    await handleUpdate(cb(6, 'mood:4'), p.d(day));
    await handleUpdate(msg(6, `P${i}`), p.d(day));
  }
  assert.ok(!p.tg.out.some((m) => m.t === trialOffer()));
});

test('the wording is plain and has no em dashes', () => {
  for (const t of [nudgeText('Aisha'), trialOffer(), inviteOffer('https://t.me/x?start=ref_1')]) assert.doesNotMatch(t, /—/);
  assert.match(nudgeText(''), /^You started/);
});
