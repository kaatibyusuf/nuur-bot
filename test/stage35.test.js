import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { handleUpdate } from '../lib/logic.js';
import { handleApp } from '../lib/app.js';
import { handleWeb } from '../lib/web.js';
import { bachsClient, bachsHook, PREMIUM_APP } from '../lib/bachs.js';
import { mediumLink, standing, registration, board } from '../lib/community.js';
import { parseRounds } from '../lib/renewals.js';
import { mem2 as mem, bot } from './memdb.js';

const NOW = new Date('2027-01-10T10:00:00+01:00'), OPEN = new Date('2027-01-26T10:00:00+01:00'), ADMIN = '99';
const ROUNDS = parseRounds(readFileSync(new URL('../public/register.js', import.meta.url), 'utf8'));
const LONG = 'It taught me to ask a book questions before I open it.';
const tap = (id, data) => ({ callback_query: { id: 'q', from: { id }, data, message: { chat: { id, type: 'private' } } } });
const msg = (id, text) => ({ message: { chat: { id, type: 'private' }, from: { id }, text } });
const pays = () => { const made = []; return { made, sellsPremium: true, mode: 'live', checkout: async (s) => { made.push(s); return 'https://pay.bachs.io/x'; }, premium: async (chat, who) => { made.push({ chat, ...who }); return 'https://pay.bachs.io/p'; } }; };
const fresh = () => { const box = []; return { db: mem(), tg: bot(), now: NOW, box, admin: ADMIN, bachs: pays(), mail: async (to, code) => { box.push(code); return true; } }; };
async function call(d, body, key, now = d.now) {
  const res = { code: 0, body: null, setHeader() {}, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
  await handleApp({ method: 'POST', body, headers: { 'x-real-ip': '1', 'content-type': 'application/json', ...(key ? { authorization: 'Bearer ' + key } : {}) } }, res, { db: d.db, tg: d.tg, now, mail: d.mail, admin: d.admin, bachs: d.bachs, loadRounds: async () => ROUNDS, group: 'https://chat.whatsapp.com/abc' });
  return res;
}
async function person(d, e, name = 'Amina') {
  await call(d, { action: 'email_start', email: e });
  const key = (await call(d, { action: 'email_check', email: e, code: d.box.at(-1) })).body.session;
  await call(d, { action: 'profile', name, tz: 'Africa/Lagos' }, key); return key;
}
const paid = (d, e, month = 'Month 3', phone = '+2348030000001') => d.db.sign.push({ id: d.db.sign.length + 1, name: 'Amina', email: e, phone, month, kind: 'pay', paid_at: '2026-12-30T10:00:00Z', created_at: '2026-12-30T10:00:00Z' });

test('someone who has not paid sees when they can join, and nothing members wrote', async () => {
  const d = fresh(), key = await person(d, 'a@b.co'), r = await call(d, { action: 'club_home' }, key);
  assert.equal(r.code, 200); assert.equal(r.body.member, false); assert.equal(r.body.shelf, undefined); assert.equal(r.body.group, undefined); assert.equal(r.body.board, undefined);
  assert.deepEqual([r.body.registration.month, r.body.registration.open, r.body.registration.opens], ['Month 4', false, 'Monday 25 January']);
  for (const a of ['club_post', 'club_board', 'club_report']) assert.equal((await call(d, { action: a, kind: 'note', book: 'X', body: LONG, on: true, name: 'Me', id: 1 }, key)).code, 403, a);
  assert.equal((await call(d, { action: 'club_home' })).code, 401);
});
test('a stranger joins from the app: waiting list before it opens, payment page after, and the place opens when Bachs reports it', async () => {
  const d = fresh(), key = await person(d, 'new@b.co'), form = { action: 'club_join', name: 'Zainab', phone: '08031234567', agree: true };
  assert.deepEqual((await call(d, form, key)).body, { waiting: true }); assert.equal(d.bachs.made.length, 0);
  assert.equal((await call(d, { ...form, phone: '12' }, key, OPEN)).body.error, 'phone'); assert.equal((await call(d, { ...form, agree: false }, key, OPEN)).body.error, 'agree');
  const r = await call(d, form, key, OPEN); assert.equal(r.body.pay, 'https://pay.bachs.io/x'); assert.equal(d.bachs.made[0].email, 'new@b.co'); assert.equal(d.bachs.made[0].month, 'Month 4');
  assert.equal((await call(d, { action: 'club_home' }, key, OPEN)).body.member, false, 'not before the payment');
  Object.assign(d.db.sign.find((x) => x.email === 'new@b.co'), { paid_at: OPEN.toISOString() });
  const h = await call(d, { action: 'club_home' }, key, OPEN); assert.equal(h.body.member, true); assert.equal(h.body.month, 'Month 4'); assert.equal(h.body.group, 'https://chat.whatsapp.com/abc');
  assert.equal((await call(d, form, key, OPEN)).body.error, 'already');
});
test('a Telegram member who paid on the website proves the email; an address that is somebody else’s is refused', async () => {
  const d = fresh(); paid(d, 'paid@b.co'); await d.db.saveUser(7, { name: 'Bilal', onboarded: true });
  await handleUpdate(msg(7, '/app'), d); const code = /([A-Z0-9]{4}-[A-Z0-9]{4})/.exec(d.tg.out.at(-1).t)[1], key = (await call(d, { action: 'telegram', code })).body.session;
  assert.equal((await call(d, { action: 'club_home' }, key)).body.email, null); assert.equal((await call(d, { action: 'club_join', name: 'Bilal', phone: '08031234567', agree: true }, key)).body.error, 'email_first');
  await call(d, { action: 'email_start', email: 'paid@b.co' });
  assert.equal((await call(d, { action: 'club_email', email: 'paid@b.co', code: '12' }, key)).code, 401);
  const r = await call(d, { action: 'club_email', email: 'paid@b.co', code: d.box.at(-1) }, key); assert.equal(r.body.member, true); assert.equal(r.body.book, 'How to Read a Book');
  const other = await person(d, 'other@b.co'); await call(d, { action: 'email_start', email: 'paid@b.co' });
  assert.equal((await call(d, { action: 'club_email', email: 'paid@b.co', code: d.box.at(-1) }, other)).body.error, 'email_taken');
});
test('a note is private, then shared only after the writer agrees and the owner approves, and can be taken back', async () => {
  const d = fresh(); paid(d, 'a@b.co'); paid(d, 'c@b.co', 'Month 3', '+2348030000002'); const key = await person(d, 'a@b.co'), two = await person(d, 'c@b.co', 'Maryam');
  const shelf = async () => (await call(d, { action: 'club_home' }, two)).body.shelf, n = d.tg.out.length;
  assert.equal((await call(d, { action: 'club_post', kind: 'note', book: '', body: LONG }, key)).body.error, 'book'); assert.equal((await call(d, { action: 'club_post', kind: 'note', book: 'X', body: 'ok' }, key)).body.error, 'short');
  await call(d, { action: 'club_post', kind: 'note', book: 'How to Read a Book', body: LONG }, key); assert.equal(d.tg.out.length, n, 'the owner never sees a private note'); assert.equal((await shelf()).length, 0);
  const again = await call(d, { action: 'club_post', kind: 'note', book: 'how to read a book!', body: LONG + ' Twice.', share: true }, key); assert.equal(again.body.mine.length, 1, 'one note for each book'); assert.equal(again.body.mine[0].status, 'waiting');
  const id = again.body.mine[0].id; assert.ok(d.db.posts[0].agreed_at); assert.equal((await shelf()).length, 0);
  await handleUpdate(tap(7, `cp:a${id}`), d); assert.equal((await shelf()).length, 0, 'only the owner can approve');
  await handleUpdate(tap(99, `cp:a${id}`), d); const seen = await shelf(); assert.equal(seen.length, 1); assert.deepEqual(Object.keys(seen[0]).sort(), ['body', 'book', 'by', 'id', 'kind', 'link', 'name']);
  await call(d, { action: 'club_share', id, share: false }, two); assert.equal((await shelf()).length, 1, 'not somebody else’s to change'); await call(d, { action: 'club_remove', id }, two); assert.equal(d.db.posts.length, 1);
  await call(d, { action: 'club_share', id, share: false }, key); assert.equal((await shelf()).length, 0); assert.ok(d.db.posts[0].withdrawn_at);
  await handleUpdate(tap(99, `cp:a${id}`), d); assert.equal((await shelf()).length, 0, 'an old Approve button cannot bring it back'); assert.match(d.tg.out.at(-1).t, /taken that back/);
  await call(d, { action: 'club_remove', id }, key); assert.equal(d.db.posts.length, 0);
});
test('a shared review with a Medium link reaches the website wall; other links are refused', async () => {
  const d = fresh(); paid(d, 'a@b.co'); const key = await person(d, 'a@b.co'), post = (link) => call(d, { action: 'club_post', kind: 'review', body: LONG, link, share: true, name: 'A. Reader' }, key);
  for (const x of ['https://evil.com/medium.com', 'https://medium.com.evil.co/a', 'https://a@medium.com/x', 'javascript:alert(1)', 'https://medium.com']) assert.equal(mediumLink(x), false, x);
  assert.equal(mediumLink('medium.com/@me/post?source=x'), 'https://medium.com/@me/post'); assert.equal(mediumLink(''), null);
  assert.equal((await post('https://evil.com/x')).body.error, 'link'); await post('https://me.medium.com/a-post');
  const look = async () => { const res = { setHeader() {}, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } }; await handleWeb({ method: 'GET', url: '/api/web?view=wall', headers: {} }, res, { db: d.db, bachs: null }); return res.body.posts; };
  assert.deepEqual(await look(), []); await handleUpdate(msg(99, '/posts'), d); await handleUpdate(tap(99, 'cp:a1'), d);
  assert.deepEqual(await look(), [{ kind: 'review', book: '', body: LONG, link: 'https://me.medium.com/a-post', name: 'A. Reader' }]);
  await call(d, { action: 'club_report', id: 1 }, key); assert.match(d.tg.out.at(-1).t, /reported review #1/); await handleUpdate(tap(99, 'cp:d1'), d); assert.deepEqual(await look(), []);
});
test('the leaderboard is by choice, ranks days and never shows pages', async () => {
  const log = (n, p) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`2027-01-${String(10 - i).padStart(2, '0')}`, p]));
  const b = board([{ chat_id: 1, club_alias: 'Fast', pages_log: { '2027-01-09': 400, '2026-12-31': 50 } }, { chat_id: 2, club_alias: 'Steady', pages_log: log(5, 2) }, { chat_id: 3, club_alias: 'None', pages_log: {} }], 2, '2027-01-10');
  assert.deepEqual(b, [{ name: 'Steady', days: 5, streak: 5, me: true }, { name: 'Fast', days: 1, streak: 1, me: false }]);
  const d = fresh(); paid(d, 'a@b.co'); const key = await person(d, 'a@b.co'); await call(d, { action: 'pages', n: 5 }, key);
  assert.deepEqual((await call(d, { action: 'club_home' }, key)).body.board, { on: false, name: '', list: [] });
  const r = await call(d, { action: 'club_board', on: true, name: ' Quiet  Reader ' }, key); assert.equal(r.body.board.list[0].name, 'Quiet Reader'); assert.equal(JSON.stringify(r.body.board).includes('pages'), false);
  const id = [...d.db.users.values()].find((u) => u.club_alias).chat_id; await handleUpdate(tap(99, `cp:n${id}`), d); assert.equal((await call(d, { action: 'club_home' }, key)).body.board.on, false);
});
test('a place lasts until renewals for the next month close, and renewing readers get three more days', () => {
  const t = (s) => Date.parse(s + '+01:00');
  assert.equal(standing(ROUNDS, ['Month 3'], t('2027-02-05T10:00:00')).member, true); assert.equal(standing(ROUNDS, ['Month 3'], t('2027-02-06T00:00:00')).member, false); assert.equal(standing(ROUNDS, [], t('2027-01-05T10:00:00')).member, false);
  assert.equal(registration(ROUNDS, ['Month 3'], t('2027-02-04T10:00:00')).month, 'Month 4'); assert.equal(registration(ROUNDS, [], t('2027-02-04T10:00:00')).month, 'Month 5'); assert.equal(registration(ROUNDS, ['Month 4'], t('2027-01-26T10:00:00')).open, false);
});

const notice = (d, data) => { const raw = JSON.stringify({ type: 'checkout.completed', data }), t = String(Math.floor(NOW / 1000)), sig = createHmac('sha256', 's').update(`${t}.${raw}`).digest('hex'); return bachsHook(new Request('https://x/api/bachs', { method: 'POST', body: raw, headers: { 'x-bachs-timestamp': t, 'x-bachs-signature': sig } }), { db: d.db, tg: d.tg, admin: ADMIN, secret: 's', key: 'sk_live_x', now: NOW }); };
test('Premium: the button asks for an email, opens Bachs, and the payment adds 30 days once', async () => {
  const d = fresh(); await d.db.saveUser(7, { name: 'Bilal', onboarded: true, plan_until: '2027-01-15T09:00:00.000Z' });
  for (const t of ['/premium', '/start premium']) { await handleUpdate(msg(7, t), d); assert.ok(JSON.stringify(d.tg.out.at(-1)).includes('prempay:go'), t); }
  await handleUpdate(tap(7, 'prempay:go'), d); assert.match(d.tg.out.at(-1).t, /Which email/); await handleUpdate(msg(7, 'nope'), d); assert.match(d.tg.out.at(-1).t, /does not look like/);
  await handleUpdate(msg(7, 'me@b.co'), d); assert.deepEqual(d.bachs.made[0], { chat: 7, email: 'me@b.co', name: 'Bilal' }); assert.equal((await d.db.getUser(7)).state, 'idle');
  const data = { checkout_id: 'chk_abc12345', status: 'completed', payment_status: 'paid', amount: 5000, currency: 'NGN', metadata: { app: PREMIUM_APP, chat_id: '7' } };
  assert.equal((await notice(d, { ...data, payment_status: 'failed' })).status, 200); assert.equal((await d.db.getUser(7)).plan_until, '2027-01-15T09:00:00.000Z');
  await notice(d, data); await notice(d, data); assert.equal((await d.db.getUser(7)).plan_until, '2027-02-14T09:00:00.000Z', 'added to the days left, once');
  assert.equal(d.tg.out.filter((x) => /Your payment of ₦5,000 has arrived/.test(x.t)).length, 1); assert.equal((await d.db.listSaleCodes()).length, 1);
});
test('without a Premium product, codes work as before; the product id is checked', async () => {
  const d = fresh(); d.bachs = null; await d.db.saveUser(7, { name: 'B', onboarded: true }); await handleUpdate(msg(7, '/premium'), d); assert.match(d.tg.out.at(-1).t, /redeem CODE/); assert.ok(!JSON.stringify(d.tg.out.at(-1)).includes('prempay'));
  assert.equal(bachsClient('sk_live_x', fetch, '').sellsPremium, false); assert.equal(bachsClient('sk_live_x', fetch, 'prod_abcdef123').sellsPremium, true);
  let sent; const c = bachsClient('sk_live_x', async (u, o) => { sent = JSON.parse(o.body); return new Response(JSON.stringify({ checkout_url: 'https://pay.bachs.io/1' })); }, 'prod_abcdef123');
  await c.premium(7, { email: 'a@b.co', name: 'A' }, 'https://t.me/x'); assert.equal(sent.product_cart[0].product_id, 'prod_abcdef123'); assert.deepEqual(sent.metadata, { app: PREMIUM_APP, chat_id: '7' });
});
test('the SQL runs twice and does what the code expects', async (t) => {
  let PGlite; try { ({ PGlite } = await import('@electric-sql/pglite')); } catch { return t.skip('pglite not installed'); }
  const p = new PGlite(), q = async (s, a) => (await p.query(s, a)).rows, sql = (n) => readFileSync(new URL(`../sql/stage${n}.sql`, import.meta.url), 'utf8');
  await p.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create table users(chat_id bigint primary key, pages_log jsonb, plan_until timestamptz); create table checkins(chat_id bigint references users, day date, priority text, mood int, prev_done text, closeout text, primary key(chat_id, day));
    create table goals(id serial, chat_id bigint references users, title text); create table web_keys(hash text, chat_id bigint); create table signups(id serial, email text, month text, paid_at timestamptz);`);
  await p.exec(sql(34)); await p.exec(sql(35)); await p.exec(sql(35));
  const a = Number((await q(`select app_account('a@a.co') v`))[0].v); await p.exec(`insert into users(chat_id) values(${a}),(7); insert into signups(email,month,paid_at) values('A@a.co','Month 3',now()),('a@a.co','Month 4',null)`);
  assert.deepEqual(await q('select club_months($1) m', [a]), [{ m: 'Month 3' }]); assert.equal(Number((await q(`select club_claim('a@a.co',7) v`))[0].v), a); assert.equal(Number((await q(`select club_claim('n@a.co',7) v`))[0].v), 7);
  await p.exec(`update users set club_board=true, club_alias='Q' where chat_id=${a}; insert into club_posts(chat_id,kind,book_key,body,name) values(${a},'note','x','b','n'),(${a},'note','y','b','n'),(7,'note','x','mine','n')`);
  assert.equal((await q(`select * from club_readers(array['Month 3'])`)).length, 1); assert.equal((await q(`select * from club_readers(array['Month 4'])`)).length, 0);
  await p.query('select app_link($1,7)', [a]); assert.deepEqual((await q('select book_key k, body b from club_posts order by 1')), [{ k: 'x', b: 'mine' }, { k: 'y', b: 'b' }]); assert.equal((await q('select club_alias v from users'))[0].v, 'Q');
  const pay = async (ref, chat = 7) => (await q(`select premium_paid($1,$2,'5000','NGN',30,'2027-01-10T00:00Z') v`, [ref, chat]))[0].v; assert.equal((await pay('r1')).toISOString(), '2027-02-09T00:00:00.000Z'); assert.equal(await pay('r1'), null); assert.equal((await pay('r2')).toISOString(), '2027-03-11T00:00:00.000Z'); assert.equal(await pay('r3', 5), null);
  await p.exec('delete from checkins; delete from users'); assert.equal((await q('select count(*)::int n from club_posts'))[0].n, 0);
});
