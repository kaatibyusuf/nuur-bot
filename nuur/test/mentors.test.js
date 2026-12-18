import test from 'node:test';
import assert from 'node:assert/strict';
import { handleUpdate, runReminders } from '../lib/logic.js';
import { mem, bot } from './memdb.js';

const ADMIN = 1, NOW = new Date('2026-12-01T07:00:00Z'); // 08:00 Lagos
const PREM = '2027-01-30T00:00:00Z';
const msg = (id, text, reply) => ({ message: { chat: { id, type: 'private' }, from: { id }, text, ...(reply ? { reply_to_message: { text: reply } } : {}) } });
const cb = (id, data) => ({ callback_query: { id: 'q', from: { id }, message: { chat: { id, type: 'private' } }, data } });
const last = (b) => b.out[b.out.length - 1];
const to = (b, c) => b.out.filter((m) => m.c === c);
const setup = async () => {
  const db = mem(), tg = bot(), d = { db, tg, now: NOW, admin: ADMIN };
  await db.saveUser(ADMIN, { name: 'Boss', onboarded: true });
  await db.saveUser(10, { name: 'Zainab', onboarded: true, plan_until: PREM });
  await db.saveUser(11, { name: 'Musa', onboarded: true, plan_until: PREM });
  await db.saveUser(20, { name: 'Imam A', onboarded: true });
  await db.saveUser(21, { name: 'Coach B', onboarded: true });
  return { db, tg, d };
};
const ask = async (d, id, topic, q) => { await handleUpdate(msg(id, '/ask'), d); await handleUpdate(cb(id, 'at:' + topic), d); await handleUpdate(msg(id, q), d); };

test('admin adds mentors, with checks', async () => {
  const { db, tg, d } = await setup();
  await handleUpdate(msg(10, '/addmentor 20 faith'), d);
  assert.match(last(tg).t, /do not know that command/);
  await handleUpdate(msg(ADMIN, '/addmentor 20 faith,cooking'), d);
  assert.match(last(tg).t, /Usage/);
  await handleUpdate(msg(ADMIN, '/addmentor 999 faith'), d);
  assert.match(last(tg).t, /not started Nuur/);
  await handleUpdate(msg(ADMIN, '/addmentor 20 faith,study'), d);
  assert.match(to(tg, ADMIN).pop().t, /Mentor added: Imam A/);
  assert.deepEqual(db.mentors.get(20).topics, ['faith', 'study']);
  assert.ok(to(tg, 20).some((m) => /now a Nuur mentor/.test(m.t)));
  await handleUpdate(msg(ADMIN, '/mentorcap 20 1 2'), d);
  assert.equal(db.mentors.get(20).daily_cap, 1);
  await handleUpdate(msg(ADMIN, '/mentors'), d);
  assert.match(last(tg).t, /Imam A \(20\).*0\/1 questions.*0\/2 sessions/);
  await handleUpdate(msg(ADMIN, '/removementor 20'), d);
  assert.equal(db.mentors.get(20).active, false);
});

test('a question goes to the mentor for its topic and the answer returns by reply', async () => {
  const { db, tg, d } = await setup();
  await handleUpdate(msg(ADMIN, '/addmentor 20 faith'), d);
  await handleUpdate(msg(ADMIN, '/addmentor 21 business'), d);
  await ask(d, 10, 'faith', 'How do I stay consistent in prayer?');
  const q = to(tg, 20).find((m) => /Question from Zainab/.test(m.t));
  assert.ok(q);
  assert.match(q.t, /Topic: Faith and habits/);
  assert.match(q.t, /Q#1/);
  assert.equal(to(tg, 21).some((m) => /Question from/.test(m.t)), false);
  assert.equal(to(tg, ADMIN).some((m) => /Question from/.test(m.t)), false);
  assert.match(last(tg).t, /Sent to a mentor for Faith and habits/);
  await handleUpdate(msg(10, '/ask again'), d);
  assert.match(last(tg).t, /already asked today/);
  await handleUpdate(msg(21, 'hijack', q.t), d);
  assert.equal(to(tg, 10).some((m) => /Mentor reply/.test(m.t)), false);
  await handleUpdate(msg(20, 'Start with one prayer on time.', q.t), d);
  assert.ok(to(tg, 10).some((m) => /Mentor reply:\n\nStart with one prayer on time\./.test(m.t)));
  assert.equal(db.questions[0].status, 'answered');
  await handleUpdate(msg(20, 'second answer', q.t), d);
  assert.match(last(tg).t, /already answered/);
  assert.equal(to(tg, 10).filter((m) => /Mentor reply/.test(m.t)).length, 1);
});

test('a question given with /ask text asks for the topic, then sends', async () => {
  const { db, tg, d } = await setup();
  await handleUpdate(msg(ADMIN, '/addmentor 21 all'), d);
  await handleUpdate(msg(10, '/ask Is this business idea sound?'), d);
  assert.match(last(tg).t, /about\?/);
  await handleUpdate(cb(10, 'at:business'), d);
  assert.ok(to(tg, 21).some((m) => /Is this business idea sound\?/.test(m.t)));
});

test('daily cap sends the next question to another mentor, then to the admin', async () => {
  const { db, tg, d } = await setup();
  await handleUpdate(msg(ADMIN, '/addmentor 20 faith'), d);
  await handleUpdate(msg(ADMIN, '/addmentor 21 faith'), d);
  await handleUpdate(msg(ADMIN, '/mentorcap 20 1 4'), d);
  await handleUpdate(msg(ADMIN, '/mentorcap 21 1 4'), d);
  await ask(d, 10, 'faith', 'first');
  await ask(d, 11, 'faith', 'second');
  const got = [20, 21].map((c) => to(tg, c).some((m) => /Question from/.test(m.t)));
  assert.deepEqual(got.sort(), [true, true]);
  await db.saveUser(10, { name: 'Zainab', onboarded: true, plan_until: PREM, last_ask: null });
  await ask(d, 10, 'faith', 'third');
  assert.ok(to(tg, ADMIN).some((m) => /third/.test(m.t)));
});

test('with no mentors configured, the admin gets the question as before; with nobody it says so', async () => {
  const { tg, d } = await setup();
  await ask(d, 10, 'study', 'How do I study?');
  assert.ok(to(tg, ADMIN).some((m) => /How do I study\?/.test(m.t)));
  const { tg: tg2, d: d2 } = await setup();
  await handleUpdate(msg(10, '/ask'), { ...d2, admin: null });
  assert.match(last(tg2).t, /not set up yet/);
});

test('/inbox and /answer work for a mentor, not for others', async () => {
  const { tg, d } = await setup();
  await handleUpdate(msg(ADMIN, '/addmentor 20 faith'), d);
  await ask(d, 10, 'faith', 'Please help me');
  await handleUpdate(msg(11, '/inbox'), d);
  assert.match(last(tg).t, /do not know that command/);
  await handleUpdate(msg(20, '/inbox'), d);
  assert.match(last(tg).t, /Q#1 \(Faith and habits\): Please help me/);
  await handleUpdate(msg(20, '/answer 1 Take it slowly.'), d);
  assert.ok(to(tg, 10).some((m) => /Mentor reply:\n\nTake it slowly\./.test(m.t)));
  await handleUpdate(msg(20, '/answer 1 again'), d);
  assert.match(last(tg).t, /already answered/);
  await handleUpdate(msg(20, '/inbox'), d);
  assert.match(last(tg).t, /Nothing is waiting/);
});

test('unanswered questions are nudged at 48 hours and closed at 7 days', async () => {
  const { db, tg, d } = await setup();
  await handleUpdate(msg(ADMIN, '/addmentor 20 faith'), d);
  await ask(d, 10, 'faith', 'Anyone there?');
  const day = (n) => new Date(NOW.getTime() + n * 86400000);
  let r = await runReminders({ db, tg, now: day(1), admin: ADMIN });
  assert.equal(r.mentors, 0);
  r = await runReminders({ db, tg, now: day(2), admin: ADMIN });
  assert.ok(r.mentors >= 1);
  assert.ok(to(tg, 20).some((m) => /Still waiting: Q#1/.test(m.t)));
  assert.ok(to(tg, ADMIN).some((m) => /Q#1 has had no answer/.test(m.t)));
  const n = tg.out.length;
  await runReminders({ db, tg, now: new Date(day(2).getTime() + 3600000), admin: ADMIN });
  assert.equal(tg.out.filter((m) => /Still waiting: Q#1/.test(m.t)).length, 1);
  await runReminders({ db, tg, now: day(8), admin: ADMIN });
  assert.equal(db.questions[0].status, 'expired');
  assert.ok(to(tg, 10).some((m) => /not answered in time/.test(m.t)));
  assert.equal(db.users.get(10).last_ask, null);
  assert.ok(n > 0);
});

test('session: request, accept, contact reaches only the mentor, done', async () => {
  const { db, tg, d } = await setup();
  await handleUpdate(msg(ADMIN, '/addmentor 20 faith'), d);
  await handleUpdate(msg(10, '/session'), d);
  await handleUpdate(cb(10, 'st:faith'), d);
  await handleUpdate(msg(10, 'Building a daily routine'), d);
  assert.match(last(tg).t, /gone to a mentor/);
  const req = to(tg, 20).find((m) => /Session request S#1/.test(m.t));
  assert.match(req.t, /About: Building a daily routine/);
  await handleUpdate(msg(10, '/session'), d);
  assert.match(last(tg).t, /sent to a mentor, waiting/);
  await handleUpdate(msg(11, '/accept 1'), d);
  assert.match(last(tg).t, /do not know that command/);
  await handleUpdate(msg(20, '/accept 1'), d);
  assert.match(to(tg, 20).pop().t, /Accepted/);
  assert.ok(to(tg, 10).some((m) => /accepted your session request/.test(m.t)));
  assert.equal(db.users.get(10).state, 'session_contact');
  await handleUpdate(msg(10, '@zainab_t'), d);
  assert.match(last(tg).t, /Sent to your mentor/);
  assert.ok(to(tg, 20).some((m) => /Contact for S#1 from Zainab: @zainab_t/.test(m.t)));
  assert.equal(to(tg, ADMIN).some((m) => /zainab_t/.test(m.t)), false);
  assert.equal(db.sessions[0].contact_shared, true);
  await handleUpdate(msg(20, '/done 1'), d);
  assert.equal(db.sessions[0].status, 'done');
  assert.ok(to(tg, 10).some((m) => /session is marked complete/.test(m.t)));
});

test('session: one a month, premium only, decline moves to the next mentor, waiting list fills', async () => {
  const { db, tg, d } = await setup();
  await db.saveUser(12, { name: 'Free', onboarded: true });
  await handleUpdate(msg(12, '/session'), d);
  assert.match(last(tg).t, /premium feature/);
  await handleUpdate(msg(ADMIN, '/addmentor 20 faith'), d);
  await handleUpdate(msg(ADMIN, '/addmentor 21 faith'), d);
  await handleUpdate(msg(ADMIN, '/mentorcap 20 5 1'), d);
  await handleUpdate(msg(ADMIN, '/mentorcap 21 5 1'), d);
  await handleUpdate(msg(10, '/session'), d); await handleUpdate(cb(10, 'st:faith'), d); await handleUpdate(msg(10, 'skip'), d);
  assert.equal(db.sessions[0].note, '');
  const first = db.sessions[0].mentor_id;
  await handleUpdate(msg(first, '/decline 1'), d);
  assert.notEqual(db.sessions[0].mentor_id, first);
  assert.equal(db.sessions[0].status, 'requested');
  assert.deepEqual(db.sessions[0].declined_by, [first]);
  const second = db.sessions[0].mentor_id;
  await handleUpdate(msg(11, '/session'), d); await handleUpdate(cb(11, 'st:faith'), d); await handleUpdate(msg(11, 'help'), d);
  assert.equal(db.sessions[1].mentor_id, first);
  await db.saveUser(13, { name: 'Late', onboarded: true, plan_until: PREM });
  await handleUpdate(msg(13, '/session'), d); await handleUpdate(cb(13, 'st:faith'), d); await handleUpdate(msg(13, 'help'), d);
  assert.match(last(tg).t, /fully booked|gone to a mentor/);
  assert.equal(db.sessions[0].status, 'requested');
  await handleUpdate(msg(second, '/done 1'), d);
  assert.match(last(tg).t, /Only an accepted session/);
});

test('a full session list waits, then is placed when a slot opens next month', async () => {
  const { db, tg, d } = await setup();
  await db.saveUser(ADMIN, { name: 'Boss', onboarded: true });
  await handleUpdate(msg(ADMIN, '/addmentor 20 faith'), d);
  await handleUpdate(msg(ADMIN, '/mentorcap 20 5 1'), d);
  const full = (ym) => { for (let i = 0; i < 10; i++) db.sessions.push({ id: 100 + i, member_id: 900 + i, mentor_id: ADMIN, topic: 'other', ym, status: 'accepted', declined_by: [] }); };
  full('2026-12');
  await handleUpdate(msg(10, '/session'), d); await handleUpdate(cb(10, 'st:faith'), d); await handleUpdate(msg(10, 'x'), d);
  const mine = db.sessions.find((s) => s.member_id === 10);
  assert.equal(mine.mentor_id, 20);
  await handleUpdate(msg(11, '/session'), d); await handleUpdate(cb(11, 'st:study'), d); await handleUpdate(msg(11, 'y'), d);
  const waiting = db.sessions.find((s) => s.member_id === 11);
  assert.equal(waiting.status, 'waiting');
  assert.match(last(tg).t, /fully booked/);
  const jan = new Date('2027-01-02T07:00:00Z');
  await runReminders({ db, tg, now: jan, admin: ADMIN });
  assert.equal(db.sessions.find((s) => s.member_id === 11).status, 'requested');
  assert.ok(to(tg, 11).some((m) => /slot opened/.test(m.t)));
});

test('a session request left unanswered for 5 days moves to another mentor', async () => {
  const { db, tg, d } = await setup();
  await handleUpdate(msg(ADMIN, '/addmentor 20 faith'), d);
  await handleUpdate(msg(ADMIN, '/addmentor 21 faith'), d);
  await handleUpdate(msg(10, '/session'), d); await handleUpdate(cb(10, 'st:faith'), d); await handleUpdate(msg(10, 'z'), d);
  const first = db.sessions[0].mentor_id;
  await runReminders({ db, tg, now: new Date(NOW.getTime() + 2 * 86400000), admin: ADMIN });
  assert.ok(to(tg, first).some((m) => /Still waiting: session request S#1/.test(m.t)));
  await runReminders({ db, tg, now: new Date(NOW.getTime() + 6 * 86400000), admin: ADMIN });
  assert.notEqual(db.sessions[0].mentor_id, first);
  assert.ok(db.sessions[0].declined_by.includes(first));
});
