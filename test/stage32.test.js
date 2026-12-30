import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { handleUpdate, runReminders } from '../lib/logic.js';
import { lastCallAt, sendTime } from '../lib/lastcall.js';
import { mem2 as mem, bot } from './memdb.js';

const at = (hm, day = 28) => new Date(`2026-12-${day}T${hm}:00+01:00`);
async function member(p = {}, days = ['25', '26', '27']) {
  const d = { db: mem(), tg: bot() };
  await d.db.saveUser(1, { name: 'Sumayyah', onboarded: true, created_at: '2026-12-01T08:00:00Z', weekly: false, remind_time: '06:00', ...p });
  for (const x of days) await d.db.saveCheckin(1, '2026-12-' + x, { priority: 'p', mood: 4 });
  return d;
}
const say = (d, text, now) => handleUpdate({ message: { chat: { id: 1, type: 'private' }, from: { id: 1 }, text } }, { ...d, now });
// Runs the cron every 15 minutes and returns [time, first line] for each message.
async function run(d, from, to, day = 28) {
  const out = [];
  for (let m = from * 60; m < to * 60; m += 15) {
    const hm = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`, n = d.tg.out.length;
    await runReminders({ ...d, now: at(hm, day) }); for (const x of d.tg.out.slice(n)) out.push([hm, x.t]);
  }
  return out;
}
const times = (r) => r.map((x) => x[0]);

test('moving the time to later the same day brings a reminder that day', async () => {
  const d = await member(); assert.deepEqual(times(await run(d, 0, 12)), ['06:00']);
  await say(d, '/time', at('12:00')); await say(d, '7pm', at('12:01'));
  assert.match(d.tg.out.at(-1).t, /set to 19:00\. The first one comes today/);
  assert.equal(times(await run(d, 12.25, 20))[0], '19:00');
});

test('moving it to a time that has passed says so, and does not remind twice', async () => {
  const d = await member(); await run(d, 0, 12); await say(d, '/time', at('12:00')); await say(d, '7am', at('12:01'));
  assert.match(d.tg.out.at(-1).t, /has passed today, so the first one comes tomorrow/);
  assert.deepEqual(await run(d, 12.25, 20), []);
  const e = await member({}, ['27', '28']); await say(e, '/time', at('12:00')); await say(e, '7pm', at('12:01')); assert.match(e.tg.out.at(-1).t, /already checked in today/);
  assert.ok((await run(e, 12.25, 24)).every((x) => !/check-in/.test(x[1])));
});

test('a time set by hand replaces a prayer reminder, and says so', async () => {
  const d = await member({ remind_prayer: 'fajr', lat: 7.6, lng: 5.2 }); await run(d, 0, 12);
  await say(d, '/time', at('12:00')); await say(d, '7pm', at('12:01'));
  assert.match(d.tg.out.at(-1).t, /replaces your reminder after Fajr/); assert.equal((await d.db.getUser(1)).remind_prayer, null);
  assert.equal(times(await run(d, 12.25, 20))[0], '19:00');
});

test('late times and quiet hours no longer swallow the reminder', async () => {
  assert.deepEqual(times(await run(await member({ remind_time: '23:50' }), 0, 24)), ['23:15']);
  assert.equal(times(await run(await member({ remind_time: '22:30', quiet: '22:00-06:00' }), 0, 12))[0], '06:00');
  assert.equal(sendTime({ remind_time: '05:00', quiet: '22:00-06:00' }), '06:00'); assert.equal(sendTime({ remind_time: '09:00', quiet: '22:00-06:00' }), '09:00');
  const d = await member(); await say(d, '/time', at('12:00')); await say(d, '23:50', at('12:01')); assert.match(d.tg.out.at(-1).t, /arrive at 23:15/);
});

test('one evening message on a day without a check-in, with the right streak', async () => {
  const d = await member(); const r = await run(d, 0, 24);
  assert.deepEqual(times(r), ['06:00', '20:30']); assert.match(r[1][1], /Sumayyah, you have not checked in yet today[\s\S]*3 days[\s\S]*\/lastcall off/);
  assert.equal(d.tg.out.at(-1).r[0][0][1], 'go');
  const e = await member({}, ['25', '26']); const s = await run(e, 20, 24); assert.equal(s.length, 1); assert.ok(!/streak/i.test(s[0][1]), 'no streak is claimed after a missed day');
});

test('nobody is chased who has checked in, stopped, paused, turned it off or been away', async () => {
  for (const [p, days] of [[{}, ['27', '28']], [{ lastcall: false }], [{ pause_from: '2026-12-27', pause_until: '2026-12-30' }], [{}, ['20']], [{}, []], [{ last_call: '2026-12-28' }], [{ last_nudge: '2026-12-28' }], [{ active: false }]]) {
    const d = await member({ last_reminded: '2026-12-28', ...p }, days || ['26', '27']);
    assert.deepEqual((await run(d, 20.25, 24)).filter((x) => /not checked in yet today/.test(x[1])), [], JSON.stringify(p) + days);
  }
});

test('the evening message keeps to quiet hours and leaves room after a late reminder', () => {
  assert.equal(lastCallAt({ remind_time: '06:00' }), '20:30'); assert.equal(lastCallAt({ remind_time: '19:30' }), '21:30'); assert.equal(lastCallAt({ remind_time: '22:00' }), '23:15');
  assert.equal(lastCallAt({ remind_time: '23:00' }), null); assert.equal(lastCallAt({ remind_time: '06:00', quiet: '20:00-05:00' }), '19:30'); assert.equal(lastCallAt({ remind_time: '19:15', quiet: '20:00-05:00' }), null);
});

test('it can be turned off, and a missing column never stops other messages', async () => {
  const d = await member(); await say(d, '/lastcall off', at('09:00')); assert.equal((await d.db.getUser(1)).lastcall, false);
  await say(d, '/lastcall', at('09:01')); assert.match(d.tg.out.at(-1).t, /is off/); await say(d, '/lastcall on', at('09:02')); assert.equal((await d.db.getUser(1)).lastcall, true);
  const claim = d.db.claim; d.db.claim = async (c, f, v) => { if (f === 'last_call') throw new Error('db 400'); return claim(c, f, v); };
  await d.db.saveUser(1, { last_reminded: '2026-12-28' }); const keep = console.error; console.error = () => {};
  try { const r = await runReminders({ ...d, now: at('20:30') }); assert.equal(r.lastcalls, 0); assert.equal((await d.db.getUser(1)).active, true); } finally { console.error = keep; }
  assert.match(readFileSync(new URL('../sql/stage32.sql', import.meta.url), 'utf8'), /add column if not exists lastcall boolean not null default true/);
});
