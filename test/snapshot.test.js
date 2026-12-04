import test from 'node:test';
import assert from 'node:assert/strict';
import { runReminders } from '../lib/logic.js';
import { weekNumbers, snapshotText } from '../lib/snapshot.js';
import { milestoneCard } from '../lib/features.js';
import { mem2, bot } from './memdb.js';

const MON = new Date('2026-12-07T08:30:00Z'); // Monday 09:30 Lagos
const stats = { active: 10, joined7: 3, referred: 2, premium: 1, trials: 1, codesIssued: 4, codesUsed: 2 };

test('weekNumbers counts check-ins, people and people with three or more', () => {
  const rows = [1, 1, 1, 2, 2, 3].map((c, i) => ({ chat_id: c, day: '2026-12-0' + (1 + (i % 6)) }));
  assert.deepEqual(weekNumbers(rows), { checkins: 6, people: 3, three: 1 });
});

test('snapshot text compares with the week before and has no em-dashes', () => {
  const t = snapshotText({ date: '2026-12-07', now: { checkins: 30, people: 8, three: 5 }, prior: { checkins: 20, people: 8, three: 6 }, s: stats });
  assert.match(t, /Finished check-ins: 30 \(\+10 on the week before\)/);
  assert.match(t, /Members who checked in: 8 \(same as the week before\)/);
  assert.match(t, /3 or more check-ins: 5 \(50% of 10 active; -1/);
  assert.doesNotMatch(t, /—/);
});

test('owner gets one snapshot on Monday morning, and none on other days', async () => {
  const db = mem2(), tg = bot();
  await db.saveUser(99, { onboarded: true, active: true, name: 'Owner', tz: 'Africa/Lagos' });
  for (const day of ['2026-11-30', '2026-12-01', '2026-12-02']) await db.saveCheckin(99, day, { priority: 'x', mood: 3 });
  const r1 = await runReminders({ db, tg, now: MON, admin: 99 });
  const r2 = await runReminders({ db, tg, now: new Date(MON.getTime() + 15 * 60000), admin: 99 });
  assert.equal(r1.snapshot, 1);
  assert.equal(r2.snapshot, 0);
  assert.equal(tg.out.filter((m) => /weekly snapshot/.test(m.t)).length, 1);
  const tue = await runReminders({ db, tg, now: new Date('2026-12-08T08:30:00Z'), admin: 99 });
  assert.equal(tue.snapshot, 0);
});

test('milestone card carries the personal invite link', async () => {
  const tg = bot();
  await milestoneCard(7, { name: 'Ada' }, 7, { tg, botLink: 'https://t.me/NuurGrowthBot', siteUrl: 'https://nuur-bot.vercel.app' });
  assert.match(tg.out[0].t, /https:\/\/t\.me\/NuurGrowthBot\?start=ref_7/);
});
