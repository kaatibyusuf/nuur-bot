import test from 'node:test';
import assert from 'node:assert/strict';
import { handleUpdate } from '../lib/logic.js';
import { NIYYAHS, niyyahLine } from '../lib/niyyah.js';
import { GUIDE } from '../lib/guide.js';
import { mem, bot } from './memdb.js';

const NOW = new Date('2026-12-01T07:00:00Z');
const msg = (id, text) => ({ message: { chat: { id, type: 'private' }, from: { id }, text } });
const cb = (id, data) => ({ callback_query: { id: 'q', from: { id }, message: { chat: { id, type: 'private' } }, data } });

async function member(id) {
  const db = mem(), tg = bot(), d = { db, tg, now: NOW };
  await db.saveUser(id, { onboarded: true, name: 'Amina', tz: 'Africa/Lagos', remind_time: '06:00' });
  return { db, tg, d };
}

test('niyyah is off by default and a check-in sends no niyyah line', async () => {
  const { tg, d } = await member(1);
  await handleUpdate(msg(1, '/checkin'), d);
  await handleUpdate(cb(1, 'mood:4'), d);
  await handleUpdate(msg(1, 'Finish chapter one'), d);
  assert.ok(!tg.out.some((m) => /Niyyah for today/.test(m.t)));
});

test('/niyyah turns the reminder on and off, and a check-in then sends it', async () => {
  const { db, tg, d } = await member(2);
  await handleUpdate(msg(2, '/niyyah'), d);
  assert.equal(db.users.get(2).niyyah, true);
  assert.match(tg.out[tg.out.length - 1].t, /Niyyah is on/);
  await handleUpdate(msg(2, '/checkin'), d);
  await handleUpdate(cb(2, 'mood:3'), d);
  await handleUpdate(msg(2, 'Write the proposal'), d);
  const m = tg.out[tg.out.length - 1].t;
  assert.match(m, /Niyyah for today: "Write the proposal"/);
  await handleUpdate(msg(2, '/niyyah'), d);
  assert.equal(db.users.get(2).niyyah, false);
  assert.match(tg.out[tg.out.length - 1].t, /Niyyah is off/);
});

test('niyyah lines rotate by day, have no em-dashes and the guide still fits', () => {
  assert.notEqual(niyyahLine('x', '2026-12-01'), niyyahLine('x', '2026-12-02'));
  for (const l of NIYYAHS) assert.ok(!l.includes('—') && l.length < 200);
  for (const p of GUIDE) assert.ok(p.length < 3800);
});

test('/niyyah before setup is refused', async () => {
  const db = mem(), tg = bot(), d = { db, tg, now: NOW };
  await db.saveUser(3, { onboarded: false, state: 'time' });
  await handleUpdate(msg(3, '/niyyah'), d);
  assert.match(tg.out[tg.out.length - 1].t, /Finish setup first/);
});
