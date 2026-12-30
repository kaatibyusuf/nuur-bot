import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { adminData, paymentsOf, anchorOf } from '../lib/admin.js';
import { parseRounds } from '../lib/renewals.js';
import { handleWeb } from '../lib/web.js';
import { handleUpdate } from '../lib/logic.js';
import { mem2 as mem, bot } from './memdb.js';

const NOW = new Date('2026-12-30T18:00:00+01:00'), ADMIN = 99;
const rounds = parseRounds(readFileSync(new URL('../public/register.js', import.meta.url), 'utf8'));
const setup = () => { const db = mem(); db.today = '2026-12-30'; db.nowIso = NOW.toISOString(); return { db, tg: bot(), admin: ADMIN, now: NOW, rounds, bachs: null, group: null }; };
async function call(d, { method = 'GET', url = '/api/web?view=admin', body, cookie } = {}) {
  const res = { code: 0, body: null, h: {}, setHeader(k, v) { this.h[k] = v; }, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
  await handleWeb({ method, url, headers: { 'content-type': 'application/json', cookie }, body }, res, d); return res;
}
const say = (d, id, text) => handleUpdate({ message: { chat: { id, type: 'private' }, from: { id }, text } }, d);
async function signIn(d, id) {
  await d.db.saveUser(id, { name: 'U' + id, onboarded: true });
  await say(d, id, id === ADMIN ? '/admin' : '/dashboard');
  const url = d.tg.out.at(-1).mk.inline_keyboard[0][0].url, r = await call(d, { method: 'POST', url: '/api/web', body: { action: 'signin', token: url.split('#t=')[1] } });
  return { url, cookie: r.h['Set-Cookie'].split(';')[0] };
}
const person = (id, over = {}) => ({ id, month: 'Month 3', kind: 'pay', name: 'P' + id, phone: '+23480000000' + (10 + id), email: `p${id}@x.co`, goal: null, created_at: '2026-12-29T10:00:00Z', paid_at: null, pay_ref: null, pay_amount: null, pay_currency: null, ...over });
const paid = (id, at, over = {}) => person(id, { paid_at: at, pay_ref: 'chk_' + id, pay_amount: '3000.00', pay_currency: 'NGN', ...over });

test('only the owner can open the page, add income or remove it', async () => {
  const d = setup();
  assert.equal((await call(d)).code, 401);
  const member = await signIn(d, 5); assert.match(member.url, /\/dashboard#t=/);
  for (const o of [{}, { method: 'POST', url: '/api/web', body: { action: 'income', amount: 5, day: '2026-12-01', source: 'xx' } }, { method: 'POST', url: '/api/web', body: { action: 'income_remove', id: 1 } }]) {
    const r = await call(d, { ...o, cookie: member.cookie }); assert.equal(r.code, 403); assert.deepEqual(r.body, { error: 'owner' });
    assert.equal((await call({ ...d, admin: null }, { ...o, cookie: member.cookie })).code, 403, 'no owner set means nobody gets in');
  }
  assert.equal((await call(d, { method: 'POST', url: '/api/web', body: { action: 'income', amount: 5, day: '2026-12-01', source: 'xx' } })).code, 401);
  assert.equal(d.db.income.length, 0);
  await say(d, 5, '/admin'); assert.match(d.tg.out.at(-1).t, /do not know that command/);
  const me = await signIn(d, ADMIN); assert.match(me.url, /\/admin#t=/);
  assert.equal((await call(d, { cookie: me.cookie })).code, 200);
  assert.ok((await call(d, { url: '/api/web', cookie: me.cookie })).body.streak, 'the member dashboard still works for the owner');
});

test('money is added up from every source, by Lagos day, and estimates are marked', async () => {
  const d = setup();
  d.db.sign.push(paid(1, '2026-12-30T08:00:00Z'), paid(2, '2026-12-29T23:30:00Z'), paid(3, '2026-12-20T08:00:00Z'), person(4, { paid_at: '2026-12-28T08:00:00Z' }), paid(5, '2026-12-28T08:00:00Z', { pay_currency: 'USD', pay_amount: '5' }), person(6));
  await d.db.addCodes([{ code: 'A', days: 30, note: 'sale: a@b.co', created_at: '2026-12-27T08:00:00Z' }, { code: 'B', days: 30, note: null, created_at: '2026-12-27T08:00:00Z' }]);
  await d.db.addIncome({ day: '2026-11-01', amount: 150000, source: 'Selar, Month 1' });
  const { sales: s, drop, plan } = await adminData(d);
  assert.deepEqual([s.reading, s.premium, s.other, s.total], [12000, 5000, 150000, 167000]);
  assert.equal(s.estimated, 8000); assert.equal(s.foreign, 1);
  assert.equal(s.today, 6000, 'half past midnight in Lagos is already the 30th'); assert.equal(s.week, 14000); assert.equal(s.lastWeek, 3000);
  assert.equal(s.daily.length, 30); assert.deepEqual(s.daily.at(-1), { day: '2026-12-30', amount: 6000, sales: 2 });
  assert.equal(s.daily.reduce((a, x) => a + x.amount, 0), 17000);
  assert.deepEqual(s.months, [{ month: 'Month 3', forms: 6, paid: 5, waiting: 0, revenue: 12000, before: 0, renewed: 0 }]);
  assert.equal(drop.month, 'Month 3'); assert.equal(drop.open, true); assert.equal(drop.closes, 'Thursday 31 December, 11:59 pm');
  assert.deepEqual(drop.unpaid.map((x) => x.id), [6]); assert.equal(drop.lost, 3000); assert.equal(drop.renewals, null);
  assert.deepEqual([plan.readers, plan.fresh, plan.renewal, plan.premium], [5, null, null, 1]);
  assert.deepEqual(plan.anchor, { n: 4, ym: '2027-02' });
});

test('someone who tried twice and paid once is not chased, and renewals compare months', async () => {
  const d = setup();
  for (let i = 1; i <= 12; i++) d.db.sign.push(paid(i, '2026-12-29T08:00:00Z'));
  d.db.sign.push(person(13, { email: 'p1@x.co' }), person(14, { kind: 'wait', month: 'Month 4' }));
  assert.equal((await adminData(d)).drop.unpaidCount, 0);
  d.now = new Date('2027-01-26T10:00:00+01:00');
  for (let i = 1; i <= 9; i++) d.db.sign.push(paid(20 + i, '2027-01-26T08:00:00Z', { month: 'Month 4', phone: d.db.sign[i - 1].phone }));
  d.db.sign.push(paid(40, '2027-01-26T08:00:00Z', { month: 'Month 4' }));
  const r = await adminData(d);
  assert.equal(r.drop.month, 'Month 4'); assert.equal(r.drop.renewals.renewed, 9); assert.deepEqual(r.drop.renewals.missing.map((x) => x.id), [10, 11, 12]);
  assert.deepEqual([r.plan.readers, r.plan.fresh, r.plan.renewal], [10, 1, 75]);
  assert.equal(r.sales.months.find((m) => m.month === 'Month 4').waiting, 1);
});

test('page visits are totals only, and forms are compared from when counting began', async () => {
  const d = setup(); d.db.sign.push(paid(1, '2026-12-29T12:00:00Z'));
  assert.equal((await adminData(d)).drop.join, null);
  const step = (s) => call(d, { method: 'POST', url: '/api/web', body: { action: 'step', step: s, name: 'x', phone: '1' } });
  assert.equal((await step('open')).code, 200); await step('open'); await step('start');
  for (const bad of ['paid', '', null, { a: 1 }]) assert.equal((await step(bad)).code, 400);
  assert.deepEqual(Object.keys(d.db.steps[0]).sort(), ['day', 'first_at', 'n', 'step']);
  d.db.sign.push(person(2, { created_at: '2026-12-30T17:30:00Z' }));
  assert.deepEqual((await adminData(d)).drop.join, { since: '2026-12-30', steps: [2, 1, 1, 0] });
  d.db.bumpStep = async () => { throw new Error('db 404'); };
  const keep = console.error; console.error = () => {}; try { assert.equal((await step('open')).code, 200); } finally { console.error = keep; }
});

test('income is checked, cleaned and can be removed', async () => {
  const d = setup(), { cookie } = await signIn(d, ADMIN), add = (b) => call(d, { method: 'POST', url: '/api/web', cookie, body: { action: 'income', amount: '150,000', day: '2026-11-01', source: ' Selar,  Month 1 ', ...b } });
  assert.equal((await add()).code, 200); assert.deepEqual(d.db.income[0], { id: 1, day: '2026-11-01', amount: 150000, source: 'Selar, Month 1' });
  for (const [k, v] of [['amount', '0'], ['amount', 'abc'], ['amount', '-5'], ['amount', ''], ['amount', '1e12'], ['day', '2026-12-31'], ['day', '2026-02-30'], ['day', 'x'], ['day', null], ['source', ' '], ['source', null]]) { const r = await add({ [k]: v }); assert.equal(r.code, 422, `${k} ${v}`); assert.ok(r.body.fields[k]); }
  assert.equal((await call(d, { method: 'POST', url: '/api/web', cookie, body: { action: 'income_remove', id: 1 } })).code, 200); assert.equal(d.db.income.length, 0);
  assert.equal((await call(d, { method: 'POST', url: '/api/web', cookie, body: { action: 'income_remove', id: '1&id=gt.0' } })).code, 400);
});

test('the page still opens when the new tables are missing', async () => {
  const d = setup(); d.db.sign.push(paid(1, '2026-12-30T08:00:00Z')); const no = async () => { throw new Error('db 404'); };
  Object.assign(d.db, { listIncome: no, listSteps: no, adminDropoff: no, listSaleCodes: no });
  const keep = console.error; console.error = () => {}; try { const r = await adminData(d); assert.equal(r.setup, true); assert.equal(r.sales.total, 3000); assert.equal(r.drop.bot, null); } finally { console.error = keep; }
  const e = setup(); const r = await adminData({ ...e, rounds: [] }); assert.equal(r.sales.total, 0); assert.equal(r.plan.readers, 0); assert.deepEqual(anchorOf([], '2026-12-30'), { n: 0, ym: '2026-12' });
  assert.deepEqual(paymentsOf([], [], []), { list: [], foreign: 0 });
});

test('the page is private and the SQL locks what it adds', () => {
  const page = readFileSync(new URL('../public/admin.html', import.meta.url), 'utf8'), js = readFileSync(new URL('../public/admin.js', import.meta.url), 'utf8'), sql = readFileSync(new URL('../sql/stage31.sql', import.meta.url), 'utf8');
  assert.match(page, /noindex/); assert.ok(!/innerHTML|insertAdjacent/.test(js)); assert.ok(!/href="\/admin"/.test(readFileSync(new URL('../public/index.html', import.meta.url), 'utf8')));
  for (const t of ['income', 'page_steps', 'signups', 'web_keys']) { assert.ok(sql.includes(`alter table ${t} enable row level security`)); assert.ok(sql.includes(`revoke all on ${t} from anon, authenticated`)); }
  for (const f of ['bump_step(text)', 'admin_dropoff()']) assert.ok(sql.includes(`revoke all on function ${f} from public, anon, authenticated`));
});
