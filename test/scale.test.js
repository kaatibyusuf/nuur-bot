import test from 'node:test';
import assert from 'node:assert/strict';
import { handleUpdate, runReminders } from '../lib/logic.js';
import { processUpdate } from '../lib/guard.js';
import { capacityAlert } from '../lib/mentors.js';
import { tg as realTg } from '../lib/telegram.js';
import { mem, bot } from './memdb.js';

const NOW = new Date('2026-12-01T07:00:00Z'); // 08:00 Lagos, Tuesday
const PREM = '2027-01-30T00:00:00Z';
const msg = (id, text, uid) => ({ ...(uid ? { update_id: uid } : {}), message: { chat: { id, type: 'private' }, from: { id }, text } });
const cb = (id, data) => ({ callback_query: { id: 'q', from: { id }, message: { chat: { id, type: 'private' } }, data } });
const last = (b) => b.out[b.out.length - 1];
const crowd = async (db, n, extra = {}) => { for (let i = 1; i <= n; i++) await db.saveUser(1000 + i, { name: 'U' + i, onboarded: true, remind_time: '07:30', ...extra }); };

test('reminders go out in parallel batches no wider than the limit', async () => {
  const db = mem();
  await crowd(db, 40);
  let inflight = 0, peak = 0;
  const tg = { out: [], answer: async () => {}, send: async (c, t, r) => { inflight++; peak = Math.max(peak, inflight); await new Promise((x) => setTimeout(x, 5)); inflight--; tg.out.push({ c, t, r }); } };
  const r = await runReminders({ db, tg, now: NOW, concurrency: 8 });
  assert.equal(r.reminded, 40);
  assert.equal(r.skipped, 0);
  assert.ok(peak > 1 && peak <= 8, 'peak ' + peak);
});

test('a spent time budget stops the run, and later runs finish the job without anyone getting two', async () => {
  const db = mem(), tg = bot();
  await crowd(db, 20);
  let ticks = 0;
  const clock = () => (ticks++) * 10000;
  const r1 = await runReminders({ db, tg, now: NOW, concurrency: 4, budgetMs: 25000, clock });
  assert.equal(r1.reminded, 8);
  assert.equal(r1.skipped, 12);
  let total = r1.reminded;
  for (let i = 1; i <= 4; i++) { ticks = 0; total += (await runReminders({ db, tg, now: new Date(NOW.getTime() + i * 900000), concurrency: 4, budgetMs: 25000, clock })).reminded; }
  assert.equal(total, 20);
  const got = tg.out.map((m) => m.c);
  assert.equal(new Set(got).size, 20);
});

test('two overlapping runs never send the same reminder twice', async () => {
  const db = mem(), tg = bot();
  await crowd(db, 30);
  await Promise.all([runReminders({ db, tg, now: NOW }), runReminders({ db, tg, now: NOW }), runReminders({ db, tg, now: NOW })]);
  const got = tg.out.map((m) => m.c);
  assert.equal(got.length, 30);
  assert.equal(new Set(got).size, 30);
});

test('a failed send gives the reminder back so the next run retries; a blocked member is switched off', async () => {
  const db = mem(), out = [];
  await crowd(db, 3);
  let fail = true;
  const tg = { out, answer: async () => {}, send: async (c, t, r) => { if (c === 1001 && fail) { fail = false; throw new Error('network'); } if (c === 1002) { const e = new Error('blocked'); e.code = 403; throw e; } out.push({ c, t, r }); } };
  const r1 = await runReminders({ db, tg, now: NOW });
  assert.equal(r1.reminded, 1);
  assert.equal(db.users.get(1001).last_reminded, null);
  assert.equal(db.users.get(1002).active, false);
  const r2 = await runReminders({ db, tg, now: new Date(NOW.getTime() + 900000) });
  assert.equal(r2.reminded, 1);
  assert.deepEqual(out.map((m) => m.c).sort(), [1001, 1003]);
});

test('the Friday review is also claimed once', async () => {
  const db = mem(), tg = bot();
  const FRI = new Date('2026-12-04T17:30:00Z');
  await db.saveUser(1, { name: 'A', onboarded: true, remind_time: '23:00' });
  for (const d of ['2026-12-03', '2026-12-04']) await db.saveCheckin(1, d, { priority: 'p', mood: 3 });
  await Promise.all([runReminders({ db, tg, now: FRI }), runReminders({ db, tg, now: FRI })]);
  assert.equal(tg.out.filter((m) => /Your week/.test(m.t)).length, 1);
});

test('/board reads the standings in one call, whatever the size of the challenge', async () => {
  const db = mem(), tg = bot(), d = { db, tg, now: NOW, admin: 1 };
  await db.saveUser(1, { name: 'Boss', onboarded: true, plan_until: PREM });
  await handleUpdate(msg(1, '/newchallenge 21 Test run'), d);
  for (let i = 1; i <= 60; i++) {
    const id = 2000 + i;
    await db.saveUser(id, { name: 'M' + String(i).padStart(2, '0'), onboarded: true, plan_until: PREM });
    await db.joinChallenge(1, id);
    for (let k = 0; k < i % 5; k++) await db.saveCheckin(id, `2026-12-0${1 + (k % 1)}`, { priority: 'x', mood: 3 });
  }
  const me = 2060;
  let reads = 0;
  for (const k of ['getUser', 'listCheckinsBetween', 'listChallengeMembers']) { const f = db[k]; db[k] = async (...a) => { reads++; return f(...a); }; }
  await handleUpdate(msg(me, '/board'), d);
  const before = reads;
  assert.match(last(tg).t, /Test run/);
  assert.match(last(tg).t, /1\. /);
  assert.match(last(tg).t, /10\. /);
  assert.doesNotMatch(last(tg).t, /\n11\. /);
  assert.match(last(tg).t, /\.\.\.\n\d+\. You: \d/);
  assert.ok(before <= 3, 'reads ' + before);
  await handleUpdate(msg(9999, '/board'), d);
});

test('processUpdate drops a repeated update_id', async () => {
  const db = mem(), tg = bot(), d = { db, tg, now: NOW };
  await db.saveUser(5, { name: 'Dup', onboarded: true });
  assert.equal(await processUpdate(msg(5, '/progress', 77), d), 'ok');
  const n = tg.out.length;
  assert.equal(await processUpdate(msg(5, '/progress', 77), d), 'duplicate');
  assert.equal(tg.out.length, n);
  assert.equal(await processUpdate(msg(5, '/progress', 78), d), 'ok');
});

test('processUpdate handles one member at a time and releases the lock', async () => {
  const db = mem();
  let inflight = 0, peak = 0;
  const tg = { out: [], answer: async () => {}, send: async (c, t) => { inflight++; peak = Math.max(peak, inflight); await new Promise((x) => setTimeout(x, 25)); inflight--; tg.out.push({ c, t }); } };
  const d = { db, tg, now: NOW, sleep: () => new Promise((x) => setTimeout(x, 40)) };
  await db.saveUser(6, { name: 'Tap', onboarded: true });
  await Promise.all([processUpdate(msg(6, '/progress'), d), processUpdate(msg(6, '/progress'), d), processUpdate(msg(6, '/progress'), d)]);
  assert.equal(tg.out.length, 3);
  assert.equal(peak, 1);
  assert.equal(db.users.get(6).lock_until, null);
});

test('processUpdate does not wait for new members, and does not get stuck behind a stale lock', async () => {
  const db = mem(), tg = bot();
  let slept = 0;
  const d = { db, tg, now: NOW, sleep: async () => { slept++; } };
  await processUpdate(msg(7, '/start'), d);
  assert.equal(slept, 0);
  assert.match(last(tg).t, /Welcome to Nuur/);
  await db.saveUser(8, { name: 'Stuck', onboarded: true, lock_until: '2099-01-01T00:00:00.000Z' });
  await processUpdate(msg(8, '/progress'), d);
  assert.equal(slept, 3);
  assert.match(last(tg).t, /Streak:/);
});

test('processUpdate still handles the update when the database guard fails', async () => {
  const db = mem(), tg = bot();
  db.markUpdate = async () => { throw new Error('down'); };
  db.lockUser = async () => { throw new Error('down'); };
  await db.saveUser(9, { name: 'Safe', onboarded: true });
  await processUpdate(msg(9, '/progress', 1), { db, tg, now: NOW });
  assert.match(last(tg).t, /Streak:/);
});

test('Telegram rate limit (429) is retried once after the wait it asks for', async () => {
  const realFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url) => { calls.push(url); return { json: async () => (calls.length === 1 ? { ok: false, error_code: 429, description: 'Too Many Requests', parameters: { retry_after: 0.01 } } : { ok: true, result: { message_id: 1 } }) }; };
  process.env.TELEGRAM_BOT_TOKEN = 'test';
  try { const r = await realTg.send(1, 'hi'); assert.equal(r.message_id, 1); assert.equal(calls.length, 2); }
  finally { globalThis.fetch = realFetch; }
});

test('capacity: /stats shows mentor load, and the admin is alerted once a day when mentors are nearly full', async () => {
  const db = mem(), tg = bot();
  const LATE = new Date('2026-12-01T08:30:00Z'); // 09:30 Lagos
  const d = { db, tg, now: LATE, admin: 1 };
  await db.saveUser(1, { name: 'Boss', onboarded: true });
  await db.saveUser(20, { name: 'Imam', onboarded: true });
  await handleUpdate(msg(1, '/addmentor 20 faith'), d);
  await handleUpdate(msg(1, '/mentorcap 20 5 2'), d);
  assert.equal(await capacityAlert(d), 0);
  for (let i = 0; i < 2; i++) db.sessions.push({ id: 50 + i, member_id: 900 + i, mentor_id: 20, topic: 'faith', ym: '2026-12', status: 'accepted', declined_by: [] });
  for (let i = 0; i < 10; i++) db.sessions.push({ id: 70 + i, member_id: 800 + i, mentor_id: 1, topic: 'faith', ym: '2026-12', status: 'accepted', declined_by: [] });
  await handleUpdate(msg(1, '/stats'), d);
  assert.match(last(tg).t, /Sessions this month: 12 of 12 slots/);
  assert.match(last(tg).t, /Active mentors: 1/);
  assert.equal(await capacityAlert(d), 1);
  assert.match(last(tg).t, /Mentor capacity needs attention/);
  assert.equal(await capacityAlert(d), 0);
  assert.equal(await capacityAlert({ ...d, now: new Date('2026-12-02T08:30:00Z') }), 1);
});

test('capacity alert waits until 09:00 Lagos and fires for a request stuck three days', async () => {
  const db = mem(), tg = bot();
  await db.saveUser(1, { name: 'Boss', onboarded: true });
  db.sessions.push({ id: 1, member_id: 5, mentor_id: null, topic: 'faith', ym: '2026-12', status: 'waiting', declined_by: [], requested_at: '2026-11-27T08:00:00.000Z' });
  assert.equal(await capacityAlert({ db, tg, admin: 1, now: new Date('2026-12-01T07:00:00Z') }), 0);
  assert.equal(await capacityAlert({ db, tg, admin: 1, now: new Date('2026-12-01T08:30:00Z') }), 1);
});
