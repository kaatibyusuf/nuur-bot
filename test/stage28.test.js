import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { bachsClient, bachsHook, modeOf, verifyBachs, PRODUCTS } from '../lib/bachs.js';
import { handleWeb } from '../lib/web.js';
import { handleUpdate } from '../lib/logic.js';
import { mem2 as mem, bot } from './memdb.js';

const NOW = new Date('2026-12-30T10:00:00+01:00'), ADMIN = 99, SECRET = 'whsec_test';
const good = { action: 'join', name: 'Amina Bello', phone: '08031234567', email: 'amina@example.com', goal: null, month: 'Month 3', kind: 'pay', agree: true, website: '' };
const setup = (extra = {}) => ({ db: mem(), tg: bot(), admin: ADMIN, now: NOW, bachs: { mode: 'live', checkout: async (x) => 'https://checkout.bachs.io/c/' + x.id }, group: null, ...extra });
async function post(d, body) {
  const res = { code: 0, body: null, setHeader() {}, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
  await handleWeb({ method: 'POST', headers: { 'content-type': 'application/json' }, body }, res, d);
  return res;
}
const event = (data = {}, over = {}) => ({ id: 'evt_1', type: 'checkout.completed', created_at: NOW.toISOString(), organization_id: 'org_1', data: { checkout_id: 'chk_aaaaaaaa', status: 'completed', payment_status: 'paid', amount: '3000.00', currency: 'NGN', metadata: { app: 'nuur-reading', signup_id: '1', month: 'Month 3' }, ...data }, ...over });
const sign = (raw, t = Math.floor(NOW / 1000), secret = SECRET) => createHmac('sha256', secret).update(`${t}.${raw}`).digest('hex');
const hook = (d, e, { headers, key = 'sk_live_x', secret = SECRET } = {}) => {
  const raw = typeof e === 'string' ? e : JSON.stringify(e), t = Math.floor(NOW / 1000);
  return bachsHook(new Request('https://nuurbot.app/api/bachs', { method: 'POST', body: raw, headers: headers || { 'x-bachs-signature-v2': `t=${t},v1=${sign(raw, t)}` } }), { ...d, secret, key });
};

test('the key chooses sandbox or live, and the product goes with it', async () => {
  assert.equal(modeOf('sk_sandbox_1'), 'sandbox'); assert.equal(modeOf('sk_live_1'), 'live'); assert.equal(modeOf('pk_live_1'), null); assert.equal(bachsClient(''), null);
  for (const [key, host, product] of [['sk_sandbox_1', 'https://sandbox-api.bachs.io', PRODUCTS.sandbox], [' sk_live_1 ', 'https://api.bachs.io', PRODUCTS.live]]) {
    let seen; const b = bachsClient(key, async (u, o) => { seen = { u, o }; return { ok: true, text: async () => '{"checkout_url":"https://checkout.bachs.io/c/abc"}' }; });
    assert.equal(await b.checkout({ id: 7, name: 'A', email: 'a@b.co', month: 'Month 3' }, 'https://nuurbot.app'), 'https://checkout.bachs.io/c/abc');
    assert.equal(seen.u, host + '/v1/checkout-sessions'); assert.equal(seen.o.headers.Authorization, 'Bearer ' + key.trim());
    const body = JSON.parse(seen.o.body);
    assert.deepEqual(body.product_cart, [{ product_id: product, quantity: 1 }]); assert.deepEqual(body.metadata, { app: 'nuur-reading', signup_id: '7', month: 'Month 3' });
    assert.equal(body.success_url, 'https://nuurbot.app/join'); assert.ok(!seen.o.body.includes('phone'));
  }
  assert.notEqual(PRODUCTS.live, PRODUCTS.sandbox);
  const bad = bachsClient('sk_live_1', async () => ({ ok: true, text: async () => '{"checkout_url":"https://bachs.io.evil.com/x"}' }));
  await assert.rejects(bad.checkout({ id: 1 }, 'https://nuurbot.app'), /unexpected checkout address/);
});

test('a signed payment notice marks the signup as paid and tells the owner once', async () => {
  const d = setup(); await post(d, good); d.tg.out.length = 0;
  assert.equal((await hook(d, event())).status, 200); assert.equal((await hook(d, event())).status, 200);
  const s = d.db.sign[0]; assert.ok(s.paid_at); assert.deepEqual([s.pay_ref, s.pay_amount, s.pay_currency], ['chk_aaaaaaaa', '3000.00', 'NGN']);
  assert.equal(d.tg.out.length, 1); assert.match(d.tg.out[0].t, /^Paid: #1 Amina Bello, ₦3,000\nMonth 3/);
});

test('unsigned, altered, old and wrongly signed notices are refused', async () => {
  const d = setup(); await post(d, good);
  const raw = JSON.stringify(event()), t = Math.floor(NOW / 1000), v2 = (x) => ({ headers: { 'x-bachs-signature-v2': x } });
  assert.equal((await hook(d, raw, { headers: {} })).status, 400);
  assert.equal((await hook(d, raw.replace('3000', '1'), v2(`t=${t},v1=${sign(raw, t)}`))).status, 400);
  assert.equal((await hook(d, raw, v2(`t=${t - 301},v1=${sign(raw, t - 301)}`))).status, 400);
  assert.equal((await hook(d, raw, v2(`t=${t},v1=${sign(raw, t, 'other')}`))).status, 400);
  assert.equal((await hook(d, raw, { secret: '' })).status, 503);
  assert.equal(d.db.sign[0].paid_at, null);
  assert.equal((await hook(d, raw, v2(`t=${t},v1=${'0'.repeat(64)},v1=${sign(raw, t)}`))).status, 200, 'either secret works while one is being replaced');
  assert.ok(verifyBachs(raw, (h) => ({ 'x-bachs-timestamp': String(t), 'x-bachs-signature': sign(raw, t) })[h], SECRET, NOW.getTime()), 'older headers');
});

test('notices that are not a paid reading place change nothing', async () => {
  const d = setup(); await post(d, good); d.tg.out.length = 0;
  for (const e of [event({}, { type: 'payout.paid' }), event({ payment_status: 'no_payment_required' }), event({ status: 'open' }), event({ metadata: null }), event({ metadata: { signup_id: '1' } }), event({ metadata: { app: 'nuur-reading', signup_id: '1;drop' } })]) assert.equal((await hook(d, e)).status, 200);
  assert.equal(d.db.sign[0].paid_at, null); assert.equal(d.tg.out.length, 0);
});

test('paying twice, a missing entry and a test payment are all pointed out', async () => {
  const d = setup(); await post(d, good); await hook(d, event()); await hook(d, event({ checkout_id: 'chk_bbbbbbbb' }));
  assert.match(d.tg.out.at(-1).t, /has paid twice[\s\S]*chk_bbbbbbbb/); assert.equal(d.db.sign[0].pay_ref, 'chk_aaaaaaaa');
  await hook(d, event({ metadata: { app: 'nuur-reading', signup_id: '55' }, checkout_id: 'chk_cccccccc' })); assert.match(d.tg.out.at(-1).t, /signup #55 is no longer on the list/);
  const e = setup(); await post(e, good); await hook(e, event(), { key: 'sk_sandbox_x' }); assert.match(e.tg.out.at(-1).t, /^TEST PAYMENT, no real money/);
});

test('if the database is down Bachs is asked to try again', async () => {
  const d = setup(); d.db.settleSignup = async () => { throw new Error('db 500'); };
  const keep = console.error; console.error = () => {};
  try { assert.equal((await hook(d, event())).status, 500); } finally { console.error = keep; }
});

test('coming back from Bachs confirms the payment, and only a paid person sees the group link', async () => {
  const link = 'https://chat.whatsapp.com/abc';
  let answer = { status: 'open', payment_status: 'processing', amount: '3000.00', currency: 'NGN', metadata: { app: 'nuur-reading', signup_id: '1' } };
  const d = setup({ group: link, bachs: { mode: 'live', checkout: async () => 'https://checkout.bachs.io/c/1', session: async () => answer } });
  await post(d, good);
  const ask = (id = 'chk_aaaaaaaa') => post(d, { action: 'paid', checkout_id: id });
  assert.deepEqual((await ask()).body, { paid: false });
  answer = { ...answer, status: 'completed', payment_status: 'succeeded' };
  assert.deepEqual((await ask()).body, { paid: true, month: 'Month 3', group: link });
  assert.deepEqual((await ask()).body, { paid: true, month: 'Month 3', group: link });
  await hook(d, event());
  assert.equal(d.tg.out.filter((m) => /^Paid:/.test(m.t)).length, 1, 'the page and the notice count as one payment');
  assert.ok(!d.tg.out.some((m) => /twice/.test(m.t)));
  for (const id of ['../payouts', 'chk_', null, { a: 1 }]) assert.deepEqual((await ask(id)).body, { paid: false });
});

test('a paid person is not sent to pay again, but nobody else learns that a number is paid', async () => {
  const d = setup(); await post(d, good); await hook(d, event());
  assert.deepEqual((await post(d, good)).body, { ok: true, already: true });
  const other = await post(d, { ...good, email: 'someone@else.com' });
  assert.equal(other.body.already, undefined); assert.equal(d.db.sign[0].email, 'amina@example.com');
});

test('if the payment page cannot open, the details are kept and the owner is told', async () => {
  const keep = console.error; console.error = () => {};
  try {
    for (const bachs of [null, { mode: 'live', checkout: async () => { throw new Error('bachs 500: x'); } }]) {
      const d = setup({ bachs }), r = await post(d, good);
      assert.deepEqual(r.body, { ok: true, pay: null }); assert.equal(d.db.sign.length, 1); assert.match(d.tg.out.at(-1).t, /did not open for #1 Amina Bello/);
    }
  } finally { console.error = keep; }
});

test('a refund can be undone in the list and a new payment then counts', async () => {
  const d = setup(); await post(d, good); await hook(d, event());
  await handleUpdate({ message: { chat: { id: ADMIN, type: 'private' }, from: { id: ADMIN }, text: '/unpaid 1' } }, d);
  assert.equal(d.db.sign[0].paid_at, null);
  await hook(d, event({ checkout_id: 'chk_dddddddd' })); assert.equal(d.db.sign[0].pay_ref, 'chk_dddddddd');
});

test('the waiting list never opens a payment page', async () => {
  const d = setup({ bachs: { mode: 'live', checkout: async () => assert.fail('no') } });
  assert.deepEqual((await post(d, { ...good, kind: 'wait' })).body, { ok: true });
});

test('stage 28 SQL adds the payment columns', () => {
  const sql = readFileSync(new URL('../sql/stage28.sql', import.meta.url), 'utf8');
  for (const c of ['pay_ref', 'pay_amount', 'pay_currency']) assert.ok(sql.includes(`add column if not exists ${c}`));
});
