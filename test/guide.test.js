import test from 'node:test';
import assert from 'node:assert/strict';
import { handleUpdate } from '../lib/logic.js';
import { GUIDE } from '../lib/guide.js';
import { mem, bot } from './memdb.js';

const NOW = new Date('2026-12-01T07:00:00Z');
const msg = (id, text) => ({ message: { chat: { id, type: 'private' }, from: { id }, text } });
const cb = (id, data) => ({ callback_query: { id: 'q', from: { id }, message: { chat: { id, type: 'private' } }, data } });
const last = (b) => b.out[b.out.length - 1];

test('every guide page fits in one Telegram message', () => {
  assert.equal(GUIDE.length, 5);
  for (const p of GUIDE) assert.ok(p.length < 3800, p.length + '');
});

test('/guide opens page 1 and the buttons walk through every page', async () => {
  const db = mem(), tg = bot(), d = { db, tg, now: NOW };
  await db.saveUser(1, { name: 'New', onboarded: true });
  await handleUpdate(msg(1, '/guide'), d);
  assert.match(last(tg).t, /1 of 5/);
  assert.deepEqual(last(tg).r, [[['Next', 'gu:1']]]);
  for (let n = 1; n <= 4; n++) {
    await handleUpdate(cb(1, `gu:${n}`), d);
    assert.match(last(tg).t, new RegExp(`${n + 1} of 5`));
  }
  assert.deepEqual(last(tg).r, [[['Back', 'gu:3']]]);
  await handleUpdate(cb(1, 'gu:99'), d);
  assert.match(last(tg).t, /5 of 5/);
});

test('a member who has just finished setup is pointed to the guide', async () => {
  const db = mem(), tg = bot(), d = { db, tg, now: NOW };
  await db.saveUser(2, { name: 'Amina', state: 'time', ctx: { onboarding: true }, tz: 'Africa/Lagos' });
  await handleUpdate(cb(2, 'tm:08:00'), d).catch(() => {});
  await handleUpdate(msg(2, '08:00'), d);
  assert.ok(tg.out.some((m) => /Send \/guide/.test(m.t)));
});
