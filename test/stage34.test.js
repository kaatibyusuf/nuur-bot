import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { handleUpdate, runReminders } from '../lib/logic.js';
import { handleApp, cleanEmail, isAppOnly, sendCode } from '../lib/app.js';
import { mem2 as mem, bot } from './memdb.js';

const NOW = new Date('2027-01-01T10:00:00+01:00');
const min = (n) => new Date(NOW.getTime() + n * 60000), day = (n) => min(n * 1440);
const msg = (id, text) => ({ message: { chat: { id, type: 'private' }, from: { id }, text } });
const fresh = () => { const box = []; return { db: mem(), tg: bot(), now: NOW, box, mail: async (to, code) => { box.push({ to, code }); return true; } }; };
async function call(d, { method = 'POST', body, key, now = d.now, ip = '1.1.1.1', type = 'application/json', mail = d.mail } = {}) {
  const res = { code: 0, body: null, headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
  await handleApp({ method, body, headers: { 'x-real-ip': ip, ...(key ? { authorization: 'Bearer ' + key } : {}), ...(method === 'POST' ? { 'content-type': type } : {}) } }, res, { db: d.db, tg: d.tg, now, mail });
  return res;
}
const act = (d, key, action, extra = {}, now) => call(d, { key, now, body: { action, ...extra } });
const email = async (d, e = 'amina@example.com', now = d.now) => { await call(d, { now, body: { action: 'email_start', email: e } }); return (await call(d, { now, body: { action: 'email_check', email: e, code: d.box.at(-1).code } })); };
const joined = async (d, e, now) => { const r = await email(d, e, now), key = r.body.session; await act(d, key, 'profile', { name: 'Amina', tz: 'Africa/Lagos' }, now); return key; };
const member = async (d, id = 7, extra = {}) => { await d.db.saveUser(id, { name: 'Bilal', onboarded: true, ...extra }); await handleUpdate(msg(id, '/app'), d); return /([A-Z0-9]{4}-[A-Z0-9]{4})/.exec(d.tg.out.at(-1).t)[1]; };

test('a new person signs up with email, gives a name, and checks in', async () => {
  const d = fresh(), r = await email(d);
  assert.equal(r.code, 200); assert.deepEqual(r.body.data, { setup: true }); assert.match(d.box[0].code, /^\d{6}$/);
  assert.ok(!JSON.stringify(d.db.appCodes).includes(d.box[0].code), 'only a hash of the code is kept');
  const key = r.body.session;
  assert.equal((await act(d, key, 'checkin', { priority: 'Read', mood: 4 })).code, 409, 'not before setup');
  assert.equal((await act(d, key, 'profile', { name: '', tz: 'Africa/Lagos' })).body.error, 'name');
  assert.equal((await act(d, key, 'profile', { name: 'Amina', tz: 'Nowhere/Town' })).body.error, 'tz');
  const p = await act(d, key, 'profile', { name: ' Amina\n', tz: 'Africa/Lagos' });
  assert.equal(p.body.name, 'Amina'); assert.equal(p.body.telegram, false); assert.equal(p.body.email, 'amina@example.com'); assert.equal(p.body.today, null);
  const c = await act(d, key, 'checkin', { priority: 'Read  10 pages', mood: 4 });
  assert.deepEqual(c.body.today, { priority: 'Read 10 pages', mood: 4, result: null }); assert.equal(c.body.streak.current, 1);
  assert.equal((await call(d, { method: 'GET', key })).body.streak.today, true);
  assert.equal(d.tg.out.length, 0, 'nothing is sent to Telegram');
});
test('email codes: one use, ten minutes, five tries, newest only', async () => {
  const d = fresh(), e = 'a@b.co', start = (now) => call(d, { now, body: { action: 'email_start', email: e } }), check = (code, now) => call(d, { now, body: { action: 'email_check', email: e, code } });
  await start(); const one = d.box.at(-1).code; assert.equal((await check(one, min(11))).code, 401);
  assert.equal((await check(one)).code, 200); assert.equal((await check(one)).code, 401);
  await start(min(1)); const two = d.box.at(-1).code, wrong = two === '000000' ? '111111' : '000000';
  for (let i = 0; i < 5; i++) assert.equal((await check(wrong, min(2))).code, 401);
  assert.equal((await check(two, min(2))).code, 401, 'locked after five');
  await start(min(3)); const old = d.box.at(-1).code; await start(min(4)); if (old !== d.box.at(-1).code) assert.equal((await check(old, min(5))).code, 401);
});
test('asking for codes is limited by address, by connection and by day', async () => {
  const d = fresh(), go = (e, ip = '1.1.1.1') => call(d, { ip, body: { action: 'email_start', email: e } });
  for (let i = 0; i < 5; i++) assert.equal((await go('x@y.com')).code, 200);
  assert.equal((await go('x@y.com')).code, 429);
  for (let i = 0; i < 10; i++) await go(`n${i}@y.com`);
  assert.equal((await go('new@y.com')).code, 429, 'same connection'); assert.equal((await go('new@y.com', '2.2.2.2')).code, 200);
  for (let i = 0; i < 80; i++) await go(`m${i}@y.com`, '3.3.3.' + i);
  assert.equal((await go('last@y.com', '4.4.4.4')).code, 429, 'the daily total');
});
test('bad addresses, bad requests and a failed email', async () => {
  for (const x of ['', 'a', 'a@b', 'a b@c.com', 'a@b.com,c@d.com', 'a@b.com>\nBcc: x@y.z', null, 5, {}]) assert.equal(cleanEmail(x), null);
  assert.equal(cleanEmail(' Me@Example.COM '), 'me@example.com');
  const d = fresh();
  assert.equal((await call(d, { body: { action: 'email_start', email: 'a@b.co' }, mail: async () => false })).code, 503);
  assert.equal((await call(d, { body: '{nope' })).code, 400); assert.equal((await call(d, { body: { action: 'x' }, type: 'text/plain' })).code, 415);
  assert.equal((await call(d, { method: 'PUT' })).code, 405); assert.equal((await call(d, { method: 'GET' })).code, 401);
  assert.equal((await act(d, null, 'checkin', { priority: 'x', mood: 3 })).code, 401);
  const key = await joined(d, 'z@z.co'); for (const a of ['constructor', '__proto__', 'nope']) assert.equal((await act(d, key, a)).code, 400);
});
test('a Telegram member signs in with /app, once, and sees the same account', async () => {
  const d = fresh(); await d.db.saveCheckin(7, '2026-12-31', { priority: 'Write', mood: 3 });
  const code = await member(d);
  assert.ok(!JSON.stringify(d.db.web).includes(code.replace('-', '')));
  assert.equal((await call(d, { now: min(11), body: { action: 'telegram', code } })).code, 401);
  const r = await call(d, { body: { action: 'telegram', code: code.toLowerCase().replace('-', ' ') } });
  assert.equal(r.code, 200); assert.equal(r.body.data.name, 'Bilal'); assert.equal(r.body.data.telegram, true); assert.equal(r.body.data.yesterday, 'Write');
  assert.equal((await call(d, { body: { action: 'telegram', code } })).code, 401, 'once');
  const c = await act(d, r.body.session, 'checkin', { priority: 'Read', mood: 5, prev: 'yes' }); assert.equal(c.body.streak.current, 2);
  await handleUpdate(msg(7, '/checkin'), d); assert.match(d.tg.out.at(-1).t, /already checked in today/);
  await act(d, r.body.session, 'checkin', { priority: 'Other', mood: 1 }); assert.equal((await d.db.getCheckin(7, '2027-01-01')).priority, 'Read', 'the first one stands');
  await handleUpdate(msg(7, '/dashboard signout'), d); assert.equal((await call(d, { method: 'GET', key: r.body.session })).code, 401, 'signing out in Telegram covers the app');
});
test('/start app gives a code, a website link is not an app code, and setup comes first', async () => {
  const d = fresh(); await handleUpdate(msg(9, '/app'), d); assert.match(d.tg.out.at(-1).t, /\/start/); assert.equal(d.db.web.length, 0);
  await member(d); await handleUpdate(msg(7, '/start app'), d); assert.match(d.tg.out.at(-1).t, /Your code for the Nuur app/);
  await handleUpdate(msg(7, '/dashboard'), d); const t = d.tg.out.at(-1).mk.inline_keyboard[0][0].url.split('#t=')[1];
  assert.equal((await call(d, { body: { action: 'telegram', code: t } })).code, 401);
});
test('joining: an email account moves into the Telegram one', async () => {
  const d = fresh(), key = await joined(d, 'amina@example.com', day(-1));
  await act(d, key, 'checkin', { priority: 'Yesterday in the app', mood: 4 }, day(-1)); await act(d, key, 'goal_add', { title: 'Read 12 books' }); await act(d, key, 'pages', { n: 12 }); await act(d, key, 'checkin', { priority: 'App today', mood: 2 });
  await d.db.saveCheckin(7, '2027-01-01', { priority: 'Telegram today', mood: 5 });
  const r = await act(d, key, 'telegram', { code: await member(d) });
  assert.equal(r.code, 200); const x = r.body.data;
  assert.equal(x.name, 'Bilal'); assert.equal(x.email, 'amina@example.com'); assert.equal(x.streak.current, 2); assert.equal(x.today.priority, 'Telegram today'); assert.equal(x.goals.active[0].title, 'Read 12 books'); assert.equal(x.pages.today, 12);
  assert.equal((await call(d, { method: 'GET', key })).code, 401, 'the old key is gone');
  assert.equal((await email(d, 'amina@example.com', min(3))).body.data.name, 'Bilal', 'email now opens the joined account');
});
test('a signed-in Telegram member who enters another code does not merge two Telegram accounts', async () => {
  const d = fresh(), a = (await call(d, { body: { action: 'telegram', code: await member(d, 7) } })).body.session;
  await d.db.saveCheckin(7, '2026-12-30', { priority: 'Mine', mood: 3 });
  const r = await act(d, a, 'telegram', { code: await member(d, 8) }); assert.equal(r.body.data.streak.total, 0); assert.ok(d.db.users.has(7));
});
test('goals: three at most, dates checked, and only your own', async () => {
  const d = fresh(), a = await joined(d, 'a@a.co'), b = await joined(d, 'b@b.co');
  for (const t of ['One', 'Two']) await act(d, a, 'goal_add', { title: t });
  const r = await act(d, a, 'goal_add', { title: 'Three', deadline: '2027-03-01' }); assert.equal(r.body.goals.active.length, 3); assert.equal(r.body.goals.active[2].deadline, '2027-03-01');
  assert.equal((await act(d, a, 'goal_add', { title: 'Four' })).body.error, 'goals_full');
  for (const x of ['2026-01-01', '2027-02-30', 'soon', 5]) assert.equal((await act(d, b, 'goal_add', { title: 'x', deadline: x })).body.error, 'deadline');
  const id = r.body.goals.active[0].id;
  assert.equal((await act(d, b, 'goal_done', { id })).code, 400); await act(d, b, 'goal_drop', { id });
  assert.equal((await act(d, a, 'goal_done', { id })).body.goals.done, 1); assert.equal((await act(d, a, 'goal_drop', { id: r.body.goals.active[1].id })).body.goals.active.length, 1);
  assert.equal((await act(d, a, 'goal_done', { id: '1;drop' })).code, 400);
});
test('pages and fasts', async () => {
  const d = fresh(), k = await joined(d, 'a@a.co');
  await act(d, k, 'pages', { n: 10 }); const pg = (await act(d, k, 'pages', { n: 5 })).body.pages; assert.equal(pg.today, 15); assert.deepEqual(pg.week, [0, 0, 0, 0, 0, 0, 15]);
  for (const n of [0, -5, 1.5, 1001, '7', null]) assert.equal((await act(d, k, 'pages', { n })).code, 400);
  assert.equal((await act(d, k, 'pages', { undo: true })).body.pages.today, 0);
  let f = (await act(d, k, 'fasts', { type: 'white', want: false })).body.fasts; assert.equal(f.on, false); assert.ok(f.next.length); assert.ok(!f.next.some((x) => /White/.test(x.kind)));
  f = (await act(d, k, 'fasts', { type: 'dawud', want: true, start: 'tomorrow' })).body.fasts; assert.equal(f.on, true); assert.equal(f.dawud, '2027-01-02'); assert.equal(f.next[0].date, '2027-01-02'); assert.ok(f.types.find((x) => x.id === 'dawud').on);
  f = (await act(d, k, 'fasts', { type: 'dawud', want: false })).body.fasts; assert.equal(f.dawud, null); assert.equal((await act(d, k, 'fasts', { on: false })).body.fasts.on, false);
  assert.equal((await act(d, k, 'fasts', { type: 'constructor', want: true })).code, 400);
});
test('reminders never go to an email account, and deleting removes everything', async () => {
  const d = fresh(), k = await joined(d, 'a@a.co'), id = [...d.db.users.keys()][0]; assert.ok(isAppOnly(id));
  await runReminders({ db: d.db, tg: d.tg, now: new Date('2027-01-01T20:00:00+01:00') }); assert.equal(d.tg.out.length, 0);
  assert.equal((await act(d, k, 'delete_account')).body.error, 'confirm'); assert.equal((await act(d, k, 'delete_account', { confirm: true })).code, 200);
  assert.equal(d.db.users.size, 0); assert.equal(d.db.acc.size, 0); assert.equal((await call(d, { method: 'GET', key: k })).code, 401);
  const k2 = await joined(d, 'c@c.co'); await act(d, k2, 'signout'); assert.equal((await call(d, { method: 'GET', key: k2 })).code, 401);
  const k3 = await joined(d, 'e@e.co'); assert.equal((await call(d, { method: 'GET', key: k3, now: day(91) })).code, 401, 'ninety days');
});
test('the email goes out through Resend, and no key means no email', async () => {
  const was = process.env.RESEND_API_KEY; delete process.env.RESEND_API_KEY; assert.equal(await sendCode('a@b.co', '123456', () => { throw new Error('called'); }), false);
  process.env.RESEND_API_KEY = 'k'; let seen; assert.equal(await sendCode('a@b.co', '123456', async (u, o) => { seen = [u, JSON.parse(o.body)]; return { ok: true }; }), true);
  assert.equal(seen[0], 'https://api.resend.com/emails'); assert.deepEqual(seen[1].to, ['a@b.co']); assert.ok(!/—/.test(seen[1].text)); if (was) process.env.RESEND_API_KEY = was; else delete process.env.RESEND_API_KEY;
});
test('the SQL: accounts, codes and joining work in Postgres, and the public cannot call them', async (t) => {
  let PGlite; try { ({ PGlite } = await import('@electric-sql/pglite')); } catch { return t.skip('pglite not installed'); }
  const p = new PGlite(), q = async (s, a) => (await p.query(s, a)).rows;
  await p.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create table users(chat_id bigint primary key, pages_log jsonb); create table checkins(chat_id bigint references users, day date, priority text, mood int, prev_done text, closeout text, primary key(chat_id, day));
    create table goals(id serial, chat_id bigint references users, title text); create table web_keys(hash text, chat_id bigint);`);
  const sql = readFileSync(new URL('../sql/stage34.sql', import.meta.url), 'utf8'); await p.exec(sql); await p.exec(sql);
  const id = Number((await q(`select app_account('a@a.co') v`))[0].v); assert.ok(isAppOnly(id) && Number.isSafeInteger(id)); assert.equal(Number((await q(`select app_account('a@a.co') v`))[0].v), id); assert.notEqual(Number((await q(`select app_account('b@a.co') v`))[0].v), id);
  const take = async (h, at = '2027-01-01T10:05Z') => (await q('select app_take_code($1,$2,$3) v', ['a@a.co', h, at]))[0].v, add = (h) => p.query(`insert into app_codes(email,ip,hash,expires_at) values('a@a.co','i',$1,'2027-01-01T10:10Z')`, [h]);
  assert.equal(await take('h'), false); await add('h'); assert.equal(await take('h', '2027-01-01T10:11Z'), false); assert.equal(await take('x'), false); assert.equal(await take('h'), true); assert.equal(await take('h'), false);
  await add('g'); for (let i = 0; i < 5; i++) await take('x'); assert.equal(await take('g'), false);
  await p.exec(`insert into users values(${id},'{"2027-01-01":5,"2026-12-31":9}'),(7,'{"2027-01-01":20}'); insert into checkins values(${id},'2026-12-31','old',3,null,null),(${id},'2027-01-01','app',3,null,null),(7,'2027-01-01','tg',5,null,null); insert into goals(chat_id,title) values(${id},'g')`);
  await p.query('select app_link($1,7)', [id]);
  assert.deepEqual((await q('select priority from checkins where chat_id=7 order by day')).map((x) => x.priority), ['old', 'tg']); assert.deepEqual((await q('select pages_log v from users'))[0].v, { '2027-01-01': 20, '2026-12-31': 9 });
  assert.equal((await q('select count(*)::int n from goals where chat_id=7'))[0].n, 1); assert.equal((await q('select count(*)::int n from users'))[0].n, 1);
  await assert.rejects(p.query('select app_link(7,8)')); 
  await p.exec('set role anon'); for (const s of [`select app_account('z@z.z')`, 'select * from app_codes', 'select * from app_accounts', 'select app_link(1,2)']) await assert.rejects(p.query(s)); 
  await p.exec('reset role; set role service_role'); await q(`select app_account('z@z.z')`);
});
