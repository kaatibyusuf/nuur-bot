import test from 'node:test';
import assert from 'node:assert/strict';
import { adminBroadcast, broadcastCallback, runBroadcasts } from '../lib/broadcast.js';
import { mem2 as mem, bot } from './memdb.js';
const now = new Date('2026-12-29T17:00:00+01:00');
async function setup() {
  const db = mem(), tg = bot(), d = { db, tg, now, admin: 1, sleep: async () => {} };
  const u = (id, x = {}) => db.saveUser(id, { onboarded: true, active: true, name: 'M' + id, tz: 'Africa/Lagos', ...x });
  await u(1); await db.saveCheckin(1, '2026-12-29', { mood: 4 });
  await u(2); await db.saveCheckin(2, '2026-12-22', { mood: 4 });              // exactly 7 days ago: still active
  await u(3); await db.saveCheckin(3, '2026-12-21', { mood: 4 });              // quiet
  await u(4); await db.saveCheckin(4, '2026-12-02', { mood: 4 });              // quiet
  await u(5, { created_at: '2026-12-05T10:00:00Z' });                          // never
  await u(6, { created_at: '2026-12-29T08:00:00Z' });                          // joined today: left alone
  await u(7, { active: false });
  await u(8, { pause_from: '2026-12-20', pause_until: '2027-01-05' }); await db.saveCheckin(8, '2026-12-10', { mood: 3 }); // paused: left alone
  return { db, tg, d };
}
const got = (tg, text) => tg.out.filter((m) => m.t === text).map((m) => m.c).sort();
test('the preview offers both win-back groups with their sizes', async () => {
  const { tg, d } = await setup();
  await adminBroadcast('/broadcast', '/broadcast Hello', 1, d);
  const b = tg.out.at(-1).r.flat();
  assert.deepEqual(b.map((x) => x[1]), ['bc:all', 'bc:prem', 'bc:quiet', 'bc:never', 'bc:no']);
  assert.equal(b[2][0], 'Quiet 7 days (2)'); assert.equal(b[3][0], 'Never checked in (1)');
});
for (const [val, ids] of [['quiet', [3, 4]], ['never', [5]]]) test(`${val} reaches only that group, once, with a Check in button`, async () => {
  const { tg, d, db } = await setup();
  await adminBroadcast('/broadcast', '/broadcast Hello', 1, d);
  await broadcastCallback(val, 1, d); await runBroadcasts(d);
  assert.deepEqual(got(tg, 'Hello'), ids);
  assert.ok(tg.out.filter((m) => m.t === 'Hello').every((m) => m.r[0][0][1] === 'go'));
  assert.equal((await db.latestBroadcast()).done, true);
});
test('everyone still gets a plain message with no button', async () => {
  const { tg, d } = await setup();
  await adminBroadcast('/broadcast', '/broadcast Hello', 1, d); await broadcastCallback('all', 1, d);
  assert.deepEqual(got(tg, 'Hello'), [1, 2, 3, 4, 5, 6, 8]);
  assert.ok(tg.out.filter((m) => m.t === 'Hello').every((m) => !m.r));
});
test('only the admin can send', async () => {
  const { tg, d } = await setup(); await broadcastCallback('quiet', 3, d); assert.equal(tg.out.length, 0);
});
