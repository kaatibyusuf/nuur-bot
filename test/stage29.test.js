import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { handleUpdate } from '../lib/logic.js';
import { parseRounds, loadRounds, until, compareMonths } from '../lib/renewals.js';
import { mem2 as mem, bot } from './memdb.js';

const ADMIN = 99, L = (s) => new Date(s + '+01:00');
const file = readFileSync(new URL('../public/register.js', import.meta.url), 'utf8');
// Fixed dates, so these checks do not change when the real months do.
const four = file.replace(/var ROUNDS = \[[\s\S]*?\];/, `var ROUNDS = [
    { month: 'Month 3', opens: '2026-12-01T00:00:00+01:00', closes: '2027-01-01T00:00:00+01:00', price: '' },
    { month: 'Month 4', opens: '2027-01-20T08:00:00+01:00', closes: '2027-02-01T00:00:00+01:00', price: '' }
  ];`);
const ROUNDS = parseRounds(four);
let id = 1;
const row = (name, month, paid, extra = {}) => ({ id: id++, name, month, phone: '+23480' + String(name.length * 1000 + name.charCodeAt(0)).padStart(8, '0'), email: name.toLowerCase() + '@x.co', kind: 'pay', created_at: '2026-12-30T09:00:00Z', paid_at: paid ? '2026-12-30T09:00:00Z' : null, ...extra });
const setup = (now, rows, rounds = ROUNDS) => { const db = mem(); db.sign.push(...rows); return { db, tg: bot(), admin: ADMIN, now, rounds }; };
const run = async (d, text = '/renewals', from = ADMIN) => { await handleUpdate({ message: { chat: { id: from, type: 'private' }, from: { id: from }, text } }, d); return d.tg.out.map((m) => m.t); };
const people = () => [row('Amina', 'Month 3', 1), row('Bilal', 'Month 3', 1), row('Chidi', 'Month 3', 1), row('Dayo', 'Month 3', 1), row('Unpaid', 'Month 3', 0), row('Amina', 'Month 4', 1), row('Bilal', 'Month 4', 0), row('Chidi', 'Month 4', 0, { kind: 'wait' }), row('Newcomer', 'Month 4', 1)];

test('the months are read from the live list on the website', async () => {
  const live = parseRounds(file);
  assert.ok(live.length >= 2);
  live.forEach((r, i) => { assert.ok(!r.closes || r.closes > r.opens, r.month); if (i) assert.ok(!r.opens || r.opens >= live[i - 1].closes, `${r.month} opens before the month above it closes`); });
  assert.equal(ROUNDS[1].grace, 3);
  assert.equal((await loadRounds(async () => ({ ok: true, text: async () => four }))).length, 2);
  const keep = console.error; console.error = () => {};
  try { assert.deepEqual(await loadRounds(async () => { throw new Error('x'); }), []); } finally { console.error = keep; }
  assert.equal(until(L('2027-02-04T00:00:00').getTime()), 'Wednesday 3 February, 11:59 pm');
});

test('while the month is open: who to remind, what they have done so far, and a message to send', async () => {
  const out = await run(setup(L('2027-01-25T10:00:00'), people()));
  assert.match(out[0], /Month 4 renewals\n\nPaid for Month 3: 4\nRenewed: 1\nNot renewed: 3/); assert.match(out[0], /closes on Sunday 31 January, 11:59 pm/);
  assert.match(out[1], /Remind these/); assert.match(out[1], /Bilal  wa\.me\/234\d+  \(filled in the form, not paid\)/); assert.match(out[1], /Chidi .*\(on the waiting list\)/); assert.match(out[1], /Dayo  wa\.me\/234\d+$/m);
  assert.doesNotMatch(out[1], /Amina|Unpaid|Newcomer/);
  assert.match(out[2], /Month 4 is open/); assert.match(out[2], /\/join\n/); assert.doesNotMatch(out[2], /#renew|—/);
});

test('three days of grace, then the list becomes who to remove', async () => {
  const grace = await run(setup(L('2027-02-03T23:58:00'), people()));
  assert.match(grace[0], /Renewals are still open until Wednesday 3 February, 11:59 pm/); assert.match(grace[2], /\/join#renew/);
  const over = await run(setup(L('2027-02-04T00:00:00'), people()));
  assert.match(over[0], /Renewals closed on Wednesday 3 February/); assert.match(over[1], /^Remove these from the WhatsApp group/); assert.equal(over.length, 2);
});

test('before the month opens nobody is chased, and a month with no history says so', async () => {
  const early = await run(setup(L('2027-01-10T10:00:00'), people()), '/renewals 4');
  assert.match(early[0], /not open yet/); assert.equal(early.length, 2);
  assert.match((await run(setup(L('2026-12-30T10:00:00'), people())))[0], /Nobody is marked as paid for Month 2/);
  assert.match((await run(setup(L('2026-12-30T10:00:00'), [], [])))[0], /no signups to compare/);
});

test('a changed number or email still counts as the same reader', () => {
  const a = row('Amina', 'Month 3', 1), b = { ...row('Amina', 'Month 4', 1), phone: '+447700900123' }, c = { ...row('Amina', 'Month 4', 1), email: 'new@x.co' };
  assert.equal(compareMonths([a, b], 'Month 4').renewed, 1); assert.equal(compareMonths([a, c], 'Month 4').renewed, 1);
});

test('everyone renewed, unknown dates, and a long list in several messages', async () => {
  assert.match((await run(setup(L('2027-01-25T10:00:00'), [row('Amina', 'Month 3', 1), row('Amina', 'Month 4', 1)])))[1], /Everyone from Month 3 has renewed/);
  assert.match((await run(setup(L('2027-01-25T10:00:00'), people(), [])))[0], /could not find the dates/);
  const many = Array.from({ length: 300 }, (_, i) => ({ ...row('Reader' + i, 'Month 3', 1), phone: '+23480' + String(i).padStart(8, '0'), email: i + '@x.co' }));
  const out = await run(setup(L('2027-01-25T10:00:00'), many));
  assert.ok(out.length > 4); for (const m of out) assert.ok(m.length < 4096); assert.equal(out.join('\n').match(/wa\.me/g).length, 300);
});

test('nobody but the owner can use it', async () => {
  const d = setup(L('2027-01-25T10:00:00'), people()); await d.db.saveUser(5, { name: 'Nosy', onboarded: true });
  assert.match((await run(d, '/renewals', 5)).at(-1), /do not know that command/);
});

test('the renew link keeps the form open for three days, and only that link does', () => {
  const at = (now, hash) => {
    class Clock extends Date { constructor(...a) { super(...(a.length ? a : [now])); } }
    const window = {}; vm.runInNewContext(four, { window, location: { hash }, Date: Clock, setInterval() {}, document: { querySelectorAll: () => [] } });
    const s = window.NUUR_REG.state(); return [s.open, s.round && s.round.month, !!s.renewUntil];
  };
  assert.deepEqual(at('2027-01-25T10:00:00+01:00', '#renew'), [true, 'Month 4', false]);
  assert.deepEqual(at('2027-02-02T10:00:00+01:00', '#renew'), [true, 'Month 4', true]);
  assert.deepEqual(at('2027-02-02T10:00:00+01:00', ''), [false, null, false]);
  assert.deepEqual(at('2027-02-04T00:00:00+01:00', '#renew'), [false, null, false]);
});
