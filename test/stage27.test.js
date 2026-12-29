import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { handleUpdate } from '../lib/logic.js';
import { handleWeb } from '../lib/web.js';
import { normPhone, normEmail, signupCsv, GOALS, HOURLY_CAP } from '../lib/signup.js';
import { mem2 as mem, bot } from './memdb.js';

const NOW = new Date('2027-01-21T10:00:00+01:00'), ADMIN = 99;
const msg = (id, text) => ({ message: { chat: { id, type: 'private' }, from: { id }, text } });
const cb = (id, data) => ({ callback_query: { id: 'q', from: { id }, message: { chat: { id, type: 'private' } }, data } });
const setup = () => ({ db: mem(), tg: bot(), admin: ADMIN, now: NOW, bachs: { mode: 'live', checkout: async (x) => 'https://checkout.bachs.io/c/' + x.id } });
const good = { action: 'join', name: 'Amina Bello', phone: '0803 123 4567', email: 'Amina@Example.com ', goal: 'habit', month: 'Month 4', kind: 'pay', agree: true, website: '' };
async function post(d, body) {
  const res = { code: 0, body: null, setHeader() {}, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
  await handleWeb({ method: 'POST', headers: { 'content-type': 'application/json' }, body }, res, d);
  return res;
}
const say = async (d, text, id = ADMIN) => { await handleUpdate(msg(id, text), d); return d.tg.out.at(-1).t; };

test('phone numbers become one form, and wrong ones are refused', () => {
  for (const x of ['08031234567', '0803-123-4567', '+2348031234567', '2348031234567', '+234 0803 123 4567', '00234 803 123 4567']) assert.equal(normPhone(x), '+2348031234567', x);
  assert.equal(normPhone('+44 7700 900123'), '+447700900123');
  for (const x of ['', '0803', '12345678901', '+2341234', 'call me', null, {}, '+0123456789']) assert.equal(normPhone(x), null, String(x));
  assert.equal(normEmail(' A@B.co '), 'a@b.co');
  for (const x of ['a@b', 'a b@c.com', '', 'a@b.com,c@d.com', 5]) assert.equal(normEmail(x), null);
});

test('a good form is saved and the owner is told', async () => {
  const d = setup(), r = await post(d, good);
  assert.deepEqual([r.code, r.body], [200, { ok: true, pay: 'https://checkout.bachs.io/c/1' }]);
  const s = d.db.sign[0];
  assert.deepEqual([s.name, s.phone, s.email, s.goal, s.month, s.kind, s.paid_at], ['Amina Bello', '+2348031234567', 'amina@example.com', 'habit', 'Month 4', 'pay', null]);
  assert.ok(s.agreed_at);
  assert.equal(d.tg.out.length, 1); assert.equal(d.tg.out[0].c, ADMIN); assert.match(d.tg.out[0].t, /New signup #1: Amina Bello/);
});

test('signing up twice updates the first entry, never adds a second, and never changes a paid one', async () => {
  const d = setup(); await post(d, { ...good, kind: 'wait' });
  const again = await post(d, { ...good, phone: '+2348031234567', email: 'new@example.com' });
  assert.equal(again.body.pay, 'https://checkout.bachs.io/c/1');
  assert.equal(d.db.sign.length, 1); assert.equal(d.db.sign[0].email, 'new@example.com'); assert.equal(d.db.sign[0].kind, 'pay');
  assert.equal(d.tg.out.length, 1, 'one notice');
  await say(d, '/paid 1'); await post(d, { ...good, name: 'Someone Else' });
  assert.equal(d.db.sign[0].name, 'Amina Bello');
  await post(d, { ...good, month: 'Month 5' }); assert.equal(d.db.sign.length, 2);
});

test('missing or wrong answers are named, and nothing is saved', async () => {
  const d = setup(), r = await post(d, { ...good, name: ' ', phone: '1', email: 'x', agree: 'yes' });
  assert.equal(r.code, 422); assert.deepEqual(Object.keys(r.body.fields).sort(), ['agree', 'email', 'name', 'phone']);
  assert.equal((await post(d, { ...good, month: 'Month <b>' })).code, 400);
  assert.equal((await post(d, { ...good, website: 'http://spam' })).code, 200, 'a machine is not told');
  assert.equal(d.db.sign.length, 0); assert.equal(d.tg.out.length, 0);
  await post(d, { ...good, goal: 'constructor', name: 'A\u202eB\nC' });
  assert.equal(d.db.sign[0].goal, null); assert.equal(d.db.sign[0].name, 'A B C');
});

test('a flood stops at the hourly cap, and a Telegram problem does not lose a signup', async () => {
  const d = setup();
  for (let i = 0; i < HOURLY_CAP; i++) d.db.sign.push({ id: i, created_at: NOW.toISOString(), phone: 'x' + i, month: 'Month 4' });
  assert.equal((await post(d, good)).code, 429);
  const e = setup(); e.tg.send = async () => { throw new Error('down'); };
  const keep = console.error; console.error = () => {};
  try { assert.equal((await post(e, good)).code, 200); } finally { console.error = keep; }
  assert.equal(e.db.sign.length, 1);
});

test('the owner can list, mark, undo, export and delete; nobody else can', async () => {
  const d = setup(); d.tg.document = async (c, bytes, name) => { d.tg.out.push({ c, t: name, csv: bytes.toString() }); };
  assert.match(await say(d, '/signups'), /No signups yet/);
  await post(d, good); await post(d, { ...good, name: '=HYPERLINK("x")', phone: '08099999999', email: 'b@b.com' }); await post(d, { ...good, name: 'Cee', phone: '08088888888', kind: 'wait' });
  const t = await say(d, '/signups');
  assert.match(t, /Month 4 signups: 3\nPaid: 0\nNot paid yet: 2\nWaiting list: 1/); assert.match(t, /#1 Amina Bello, \+2348031234567/);
  assert.match(await say(d, '/paid 1 #3 77'), /Marked as paid: #1 Amina Bello, #3 Cee\.\nNot found: #77/);
  assert.match(await say(d, '/signups'), /Paid: 2\nNot paid yet: 1/);
  assert.match(await say(d, '/unpaid 3'), /Marked as not paid: #3/);
  await say(d, '/signups csv'); const csv = d.tg.out.at(-1);
  assert.equal(csv.t, 'nuur-signups-month-4.csv'); assert.match(csv.csv, /"'=HYPERLINK/); assert.match(csv.csv, /'\+2348031234567/); assert.match(csv.csv, /Build a daily reading habit,paid/);
  assert.match(await say(d, '/removesignup 1'), /Deleted for good: #1/); assert.equal(d.db.sign.length, 2);
  assert.match(await say(d, '/paid'), /for example \/paid 12/);
  await d.db.saveUser(5, { name: 'Nosy', onboarded: true });
  for (const c of ['/signups', '/paid 2', '/removesignup 2']) assert.match(await say(d, c, 5), /do not know that command/);
  assert.equal(d.db.sign.length, 2); assert.equal(d.db.sign[0].paid_at, null);
});

test('a long list still fits in one Telegram message', async () => {
  const d = setup();
  for (let i = 1; i <= 120; i++) d.db.sign.push({ id: i, created_at: NOW.toISOString(), name: 'N'.repeat(60), phone: '+234803' + String(1000000 + i), email: 'a@b.co', month: 'Month 4', kind: i % 2 ? 'pay' : 'wait', paid_at: null });
  const t = await say(d, '/signups'); assert.ok(t.length < 4096, String(t.length)); assert.match(t, /and 35 earlier/);
});

test('a deletion request reaches the owner and gives nothing away to the sender', async () => {
  const d = setup(); await post(d, good); d.tg.out.length = 0;
  const known = await post(d, { action: 'forget', contact: '0803 123 4567' }), unknown = await post(d, { action: 'forget', contact: 'no@one.com' });
  assert.deepEqual([known.code, known.body], [unknown.code, unknown.body]);
  assert.match(d.tg.out[0].t, /\+2348031234567[\s\S]*#1 Amina Bello[\s\S]*\/removesignup 1/); assert.match(d.tg.out[1].t, /Nothing on the list matches/);
  assert.equal(d.db.sign.length, 1, 'only the owner deletes');
  assert.equal((await post(d, { action: 'forget', contact: 'hello' })).code, 422);
});

test('a new member from the website gets a dashboard button with their first check-in, and it works', async () => {
  const d = setup();
  for (const u of [msg(1, '/start signup'), msg(1, 'Bilal'), cb(1, 'tz:Africa/Lagos'), cb(1, 'rt:06:00'), cb(1, 'mood:4'), msg(1, 'Read 5 pages')]) await handleUpdate(u, d);
  const last = d.tg.out.at(-1);
  assert.match(last.t, /1 of 3[\s\S]*page of your own/);
  const r = await post(d, { action: 'signin', token: last.mk.inline_keyboard[0][0].url.split('#t=')[1] });
  assert.equal(r.code, 200); assert.equal(r.body.name, 'Bilal'); assert.equal(r.body.streak.total, 1);
  await handleUpdate(msg(1, '/start signup'), d); assert.match(d.tg.out.at(-1).t, /Here is your dashboard/);
});

test('the first check-in note still goes out if the link cannot be made', async () => {
  const d = setup(); d.db.addWebLink = async () => { throw new Error('db 404'); };
  await d.db.saveUser(1, { name: 'A', onboarded: true });
  for (const u of [msg(1, '/checkin'), cb(1, 'mood:4'), msg(1, 'Read')]) await handleUpdate(u, d);
  assert.match(d.tg.out.at(-1).t, /1 of 3/); assert.equal(d.tg.out.at(-1).mk, undefined);
});

test('the form offers the same goals the server knows, and the SQL locks the table', () => {
  const page = readFileSync(new URL('../public/join.html', import.meta.url), 'utf8');
  const shown = [...page.matchAll(/name="goal" value="(\w+)"><span>([^<]+)</g)].map((m) => [m[1], m[2]]);
  assert.deepEqual(Object.fromEntries(shown), GOALS);
  const sql = readFileSync(new URL('../sql/stage27.sql', import.meta.url), 'utf8');
  for (const t of ['web_keys', 'signups']) { assert.ok(sql.includes(`alter table ${t} enable row level security`)); assert.ok(sql.includes(`revoke all on ${t} from anon, authenticated`)); }
  assert.match(sql, /unique \(phone, month\)/);
  assert.ok(signupCsv([]).startsWith('\ufeffnumber,'));
});
