import test from 'node:test';
import assert from 'node:assert/strict';
import { handleApp } from '../lib/app.js';
import { mem2 as mem, bot } from './memdb.js';

// Stage 37: today's check-in can be changed in the app.
const NOW = new Date('2027-01-02T10:00:00+01:00'), TODAY = '2027-01-02';
async function start() {
  const db = mem(), tg = bot(), box = [];
  const call = async (body, key, now = NOW) => {
    const res = { code: 0, body: null, setHeader() {}, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
    await handleApp({ method: 'POST', body, headers: { 'content-type': 'application/json', 'x-real-ip': '1.1.1.1', ...(key ? { authorization: 'Bearer ' + key } : {}) } }, res, { db, tg, now, mail: async (to, code) => { box.push(code); return true; } });
    return res;
  };
  await call({ action: 'email_start', email: 'amina@example.com' });
  const key = (await call({ action: 'email_check', email: 'amina@example.com', code: box[0] })).body.session;
  await call({ action: 'profile', name: 'Amina', tz: 'Africa/Lagos' }, key);
  const id = await db.appAccount('amina@example.com');
  return { db, id, act: (action, more = {}, now) => call({ action, ...more }, key, now) };
}

test('an edit changes the priority and the mood, and nothing else', async () => {
  const { db, id, act } = await start();
  await db.saveCheckin(id, '2027-01-01', { priority: 'Write', mood: 3 });
  await act('checkin', { priority: 'Read', mood: 2, prev: 'partly' });
  await db.saveCheckin(id, TODAY, { ...(await db.getCheckin(id, TODAY)), closeout: 'done' });
  const r = await act('checkin_edit', { priority: ' Read  20 pages ', mood: 5, date: TODAY });
  assert.equal(r.code, 200); assert.deepEqual(r.body.today, { priority: 'Read 20 pages', mood: 5, result: 'done' });
  assert.equal(r.body.streak.current, 2); assert.equal(r.body.recent.filter((x) => x.day === TODAY).length, 1);
  const row = await db.getCheckin(id, TODAY);
  assert.equal(row.prev_done, 'partly'); assert.equal(row.closeout, 'done');
});
test('an edit needs a check-in today, both answers, and the day that is on screen', async () => {
  const { db, id, act } = await start();
  assert.equal((await act('checkin_edit', { priority: 'Read', mood: 4, date: TODAY })).body.error, 'day');
  assert.equal(await db.getCheckin(id, TODAY), null, 'an edit never makes a check-in');
  await act('checkin', { priority: 'Read', mood: 4 });
  for (const x of [{ priority: '', mood: 4 }, { priority: 'Read', mood: 9 }, { priority: 'Read' }]) assert.equal((await act('checkin_edit', { ...x, date: TODAY })).body.error, 'checkin');
  const next = new Date(NOW.getTime() + 86400000);
  await act('checkin', { priority: 'Rest', mood: 3 }, next);
  assert.equal((await act('checkin_edit', { priority: 'Old', mood: 1, date: TODAY }, next)).body.error, 'day');
  assert.equal((await db.getCheckin(id, '2027-01-03')).priority, 'Rest'); assert.equal((await db.getCheckin(id, TODAY)).priority, 'Read');
});
