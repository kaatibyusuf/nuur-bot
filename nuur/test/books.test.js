import test from 'node:test';
import assert from 'node:assert/strict';
import { handleUpdate, runReminders } from '../lib/logic.js';
import { bookFor, PHASES, PHASE_KEYS } from '../lib/books.js';
import { mem, bot } from './memdb.js';

const msg = (id, text) => ({ message: { chat: { id, type: 'private' }, from: { id }, text } });
const cb = (id, data) => ({ callback_query: { id: 'q', from: { id }, message: { chat: { id, type: 'private' } }, data } });
const last = (b) => b.out[b.out.length - 1];
const FIRST = new Date('2026-12-01T09:30:00Z'); // 10:30 Lagos, 1 Dec

test('/books asks for a phase, then gives this month\'s book', async () => {
  const db = mem(), tg = bot(), d = { db, tg, now: FIRST };
  await db.saveUser(1, { name: 'A', onboarded: true });
  await handleUpdate(msg(1, '/books'), d);
  assert.match(last(tg).t, /Which phase/);
  assert.equal(last(tg).r.length, 5);
  await handleUpdate(cb(1, 'bk:faith'), d);
  assert.match(last(tg).t, /Your book for December \(Faith and character\)/);
  assert.equal(db.users.get(1).book_phase, 'faith');
  await handleUpdate(msg(1, '/books'), d);
  assert.match(last(tg).t, /Your book for December/);
});

test('the book changes each month and cycles through the phase list', () => {
  const seen = new Set();
  for (let m = 1; m <= 6; m++) seen.add(bookFor('start', `2027-${String(m).padStart(2, '0')}-01`).title);
  assert.equal(seen.size, 6);
  assert.equal(bookFor('start', '2027-01-01').title, bookFor('start', '2027-07-01').title);
  for (const k of PHASE_KEYS) assert.ok(PHASES[k].books.length >= 6);
});

test('the monthly book goes out once on the 1st, in the member\'s own time, to opted-in members only', async () => {
  const db = mem(), tg = bot();
  await db.saveUser(1, { name: 'In', onboarded: true, book_phase: 'lead', remind_time: '23:00', last_book: '2026-11' });
  await db.saveUser(2, { name: 'Out', onboarded: true, remind_time: '23:00' });
  const r = await runReminders({ db, tg, now: FIRST });
  assert.equal(r.books, 1);
  assert.equal(tg.out.filter((m) => /Your book for December/.test(m.t)).length, 1);
  assert.equal(tg.out.filter((m) => m.c === 2 && /book/i.test(m.t)).length, 0);
  const r2 = await runReminders({ db, tg, now: new Date(FIRST.getTime() + 900000) });
  assert.equal(r2.books, 0);
  const r3 = await runReminders({ db, tg, now: new Date('2026-12-02T09:30:00Z') });
  assert.equal(r3.books, 0);
});

test('a failed book send is retried on the next run; a member who stops gets nothing', async () => {
  const db = mem(), out = []; let fail = false;
  await db.saveUser(1, { name: 'In', onboarded: true, book_phase: 'start', remind_time: '23:00', last_book: '2026-11' });
  await db.saveUser(3, { name: 'Gone', onboarded: true, book_phase: 'start', remind_time: '23:00', last_book: '2026-11' });
  const tg = { out, answer: async () => {}, send: async (c, t, r) => { if (fail) { fail = false; throw new Error('net'); } out.push({ c, t, r }); } };
  await handleUpdate(cb(3, 'bk:off'), { db, tg, now: FIRST });
  out.length = 0; fail = true;
  const r1 = await runReminders({ db, tg, now: FIRST });
  assert.equal(r1.books, 0);
  const r2 = await runReminders({ db, tg, now: new Date(FIRST.getTime() + 900000) });
  assert.equal(r2.books, 1);
  assert.deepEqual(out.filter((m) => /Your book/.test(m.t)).map((m) => m.c), [1]);
});

import { channelPostText } from '../lib/books.js';

test('book messages carry the club link as a button, and the channel gets one searchable post a month', async () => {
  const db = mem(), tg = bot(), d = { db, tg, now: FIRST };
  await db.saveUser(1, { name: 'A', onboarded: true });
  await handleUpdate(cb(1, 'bk:start'), d);
  assert.match(last(tg).t, /t\.me\/\+VasQth0oOow0NTY0/);
  assert.equal(last(tg).mk.inline_keyboard[0][0].url, 'https://t.me/+VasQth0oOow0NTY0');
  const post = channelPostText('2026-12-01');
  for (const k of PHASE_KEYS) { const b = bookFor(k, '2026-12-01'); assert.ok(post.includes(`${b.title} by ${b.author}`)); }
  assert.match(post, /#[A-Za-z0-9]+ #(Startingout|Buildingdiscipline|Faithandcharacter|Leadingandearning)/);

  await db.saveUser(99, { name: 'Boss', onboarded: true, remind_time: '23:00' });
  const sent = [];
  const tg2 = { out: sent, answer: async () => {}, send: async (c, t) => { sent.push({ c, t }); } };
  const r1 = await runReminders({ db, tg: tg2, now: FIRST, admin: 99, bookChannel: '@kaatibbookclub' });
  const r2 = await runReminders({ db, tg: tg2, now: new Date(FIRST.getTime() + 900000), admin: 99, bookChannel: '@kaatibbookclub' });
  assert.equal(r1.channelPosts, 1);
  assert.equal(r2.channelPosts, 0);
  assert.equal(sent.filter((m) => m.c === '@kaatibbookclub').length, 1);
  const r3 = await runReminders({ db, tg: tg2, now: new Date('2026-12-02T09:30:00Z'), admin: 99, bookChannel: '@kaatibbookclub' });
  assert.equal(r3.channelPosts, 0);
  const r4 = await runReminders({ db, tg: tg2, now: new Date('2027-01-01T09:30:00Z'), admin: 99, bookChannel: '' });
  assert.equal(r4.channelPosts, 0);
});
