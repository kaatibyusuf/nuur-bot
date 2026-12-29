import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { handleUpdate } from '../lib/logic.js';
import { handleWeb, dashboardData, COOKIE } from '../lib/web.js';
import { db as realDb } from '../lib/db.js';
import { mem2 as mem, bot } from './memdb.js';

const NOW = new Date('2026-12-30T08:00:00+01:00');
const later = (min) => new Date(NOW.getTime() + min * 60000);
const msg = (id, text) => ({ message: { chat: { id, type: 'private' }, from: { id }, text } });
const setup = async (id = 1, name = 'Amina', extra = {}) => { const db = mem(), tg = bot(); await db.saveUser(id, { name, onboarded: true, ...extra }); return { db, tg, now: NOW }; };
const button = (tg) => tg.out.at(-1).mk.inline_keyboard[0][0];
const tokenIn = (tg) => button(tg).url.split('#t=')[1];
async function call(db, now, { method = 'GET', body, cookie, type = 'application/json' } = {}) {
  const res = { code: 0, body: null, headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
  await handleWeb({ method, headers: { ...(cookie ? { cookie } : {}), ...(method === 'POST' ? { 'content-type': type } : {}) }, body }, res, { db, now });
  return res;
}
const signIn = async (d, id = 1, now = d.now) => { await handleUpdate(msg(id, '/dashboard'), d); const r = await call(d.db, now, { method: 'POST', body: { action: 'signin', token: tokenIn(d.tg) } }); return { r, cookie: (r.headers['Set-Cookie'] || '').split(';')[0] }; };

test('/dashboard sends a private button, and only a hash of its key is stored', async () => {
  const d = await setup();
  await handleUpdate(msg(1, '/dashboard'), d);
  assert.match(button(d.tg).url, /^https:\/\/nuurbot\.app\/dashboard#t=[A-Za-z0-9_-]{43}$/);
  assert.ok(!d.tg.out.at(-1).t.includes(tokenIn(d.tg)));
  assert.equal(d.db.web.length, 1);
  assert.ok(!JSON.stringify(d.db.web).includes(tokenIn(d.tg)));
  await handleUpdate(msg(1, '/start dashboard'), d);
  assert.match(button(d.tg).url, /#t=/);
  assert.equal(d.db.web.length, 1, 'a new link replaces the old one');
});

test('someone who has not finished setup gets no link', async () => {
  const d = { db: mem(), tg: bot(), now: NOW };
  await handleUpdate(msg(5, '/start dashboard'), d);
  assert.match(d.tg.out.at(-1).t, /What should I call you/);
  await handleUpdate(msg(5, 'Bilal'), d); await handleUpdate(msg(5, '/dashboard'), d);
  assert.equal(d.db.web.length, 0);
});

test('a link signs in once, within ten minutes, and sets a safe cookie', async () => {
  const d = await setup();
  await handleUpdate(msg(1, '/dashboard'), d);
  const body = { action: 'signin', token: tokenIn(d.tg) };
  const ok = await call(d.db, later(9), { method: 'POST', body });
  assert.equal(ok.code, 200); assert.equal(ok.body.name, 'Amina');
  const c = ok.headers['Set-Cookie'];
  for (const x of ['HttpOnly', 'Secure', 'SameSite=Lax', 'Path=/']) assert.ok(c.includes(x), x);
  assert.ok(!/Domain/i.test(c)); assert.ok(c.startsWith(COOKIE + '='));
  assert.equal(ok.headers['Cache-Control'], 'private, no-store');
  assert.equal((await call(d.db, later(9), { method: 'POST', body })).code, 401, 'second use');
  await handleUpdate(msg(1, '/dashboard'), d);
  assert.equal((await call(d.db, later(11), { method: 'POST', body: { action: 'signin', token: tokenIn(d.tg) } })).code, 401, 'too late');
});

test('the cookie opens only its own member, lasts 30 days, and signing out ends it', async () => {
  const d = await setup(); await d.db.saveUser(2, { name: 'Bilal', onboarded: true });
  const a = await signIn(d, 1), b = await signIn(d, 2);
  assert.equal((await call(d.db, NOW, { cookie: 'x=1; ' + a.cookie })).body.name, 'Amina');
  assert.equal((await call(d.db, NOW, { cookie: b.cookie })).body.name, 'Bilal');
  assert.equal((await call(d.db, later(60 * 24 * 29), { cookie: a.cookie })).code, 200);
  assert.equal((await call(d.db, later(60 * 24 * 31), { cookie: a.cookie })).code, 401);
  assert.equal((await call(d.db, NOW, { method: 'POST', cookie: a.cookie, body: { action: 'signout' } })).code, 200);
  assert.equal((await call(d.db, NOW, { cookie: a.cookie })).code, 401);
  assert.equal((await call(d.db, NOW, { cookie: b.cookie })).code, 200, 'the other member stays in');
});

test('/dashboard signout and /delete end every session', async () => {
  const d = await setup();
  const one = await signIn(d), two = await signIn(d);
  await handleUpdate(msg(1, '/dashboard signout'), d);
  for (const x of [one, two]) assert.equal((await call(d.db, NOW, { cookie: x.cookie })).code, 401);
  const three = await signIn(d);
  await d.db.deleteAll(1);
  assert.equal(d.db.web.length, 0);
  assert.equal((await call(d.db, NOW, { cookie: three.cookie })).code, 401);
});

test('no cookie, made-up keys, forms from other sites and odd requests are refused', async () => {
  const d = await setup(); await handleUpdate(msg(1, '/dashboard'), d);
  const token = tokenIn(d.tg);
  assert.equal((await call(d.db, NOW)).code, 401);
  for (const c of ['1', 'A'.repeat(43), token]) assert.equal((await call(d.db, NOW, { cookie: `${COOKIE}=${c}` })).code, 401, c);
  for (const t of [undefined, null, 1, '', { a: 1 }, 'A'.repeat(43), '*'.repeat(43)]) assert.equal((await call(d.db, NOW, { method: 'POST', body: { action: 'signin', token: t } })).code, 401);
  assert.equal((await call(d.db, NOW, { method: 'POST', type: 'text/plain', body: JSON.stringify({ action: 'signin', token }) })).code, 415);
  assert.equal((await call(d.db, NOW, { method: 'POST', body: '{bad' })).code, 400);
  assert.equal((await call(d.db, NOW, { method: 'POST', body: null })).code, 400);
  assert.equal((await call(d.db, NOW, { method: 'DELETE' })).code, 405);
});

test('the numbers match the bot, and private notes and ids never leave the server', async () => {
  const d = await setup(1, 'Amina', { journal: [{ d: '2026-12-01', t: 'SECRET NOTE' }], lat: 7.6, lng: 5.2, pages_log: { '2026-12-29': 12, '2026-11-02': 40 }, freezes: ['2026-12-27'], book_phase: 'faith', books_read: 2, fast_log: ['2026-12-28'], remind_prayer: 'fajr' });
  for (const [day, prev, mood] of [['2026-12-26', null, 3], ['2026-12-28', 'yes', 4], ['2026-12-29', 'no', 5]]) await d.db.saveCheckin(1, day, { priority: 'P ' + day, prev_done: prev, mood });
  await d.db.addGoal(1, 'Read more', '2027-03-01'); await d.db.addHabit(1, 'Walk');
  await handleUpdate(msg(1, '/progress'), d);
  const v = await dashboardData(await d.db.getUser(1), d.db, NOW);
  assert.match(d.tg.out.at(-1).t, new RegExp(`Streak: ${v.streak.current} days`));
  assert.equal(v.streak.current, 4); assert.equal(v.streak.total, 3); assert.equal(v.streak.today, false);
  assert.deepEqual(v.held, ['2026-12-27']);
  assert.deepEqual(v.recent.map((r) => [r.day, r.result]), [['2026-12-29', null], ['2026-12-28', 'no'], ['2026-12-26', 'yes']]);
  assert.equal(v.mood.average, 4); assert.equal(v.pages.month, 12); assert.equal(v.fasts.logged, 1); assert.equal(v.reminder, 'after Fajr');
  assert.equal(new Date(v.from + 'T00:00:00Z').getUTCDay(), 1, 'the calendar starts on a Monday');
  assert.deepEqual(v.habits, [], 'habits belong to Premium');
  assert.doesNotMatch(JSON.stringify(v), /SECRET|chat_id|lat"|lng"|journal|web_keys/);
  await d.db.saveUser(1, { plan_until: '2027-02-01T00:00:00Z' });
  const p = await dashboardData(await d.db.getUser(1), d.db, NOW);
  assert.deepEqual(p.habits, [{ title: 'Walk', week: 0 }]); assert.equal(p.plan.premium, true);
});

test('a member with nothing yet still gets a page', async () => {
  const d = await setup();
  const v = await dashboardData(await d.db.getUser(1), d.db, NOW);
  assert.equal(v.streak.current, 0); assert.deepEqual(v.recent, []); assert.equal(v.mood, null); assert.equal(v.book, null);
});

test('if the table is missing the bot says so kindly', async () => {
  const d = await setup();
  d.db.addWebLink = async () => { throw new Error('db 404'); };
  const quiet = console.error; console.error = () => {};
  try { await handleUpdate(msg(1, '/dashboard'), d); } finally { console.error = quiet; }
  assert.match(d.tg.out.at(-1).t, /not available right now/);
});

test('the real database calls take a link in one request, so two taps cannot both win', async () => {
  const keep = globalThis.fetch, seen = [];
  process.env.SUPABASE_URL ||= 'https://x.test'; process.env.SUPABASE_SERVICE_KEY ||= 'k';
  globalThis.fetch = async (u, o = {}) => { seen.push([o.method || 'GET', String(u).split('/rest/v1')[1], o.headers.Prefer]); return { ok: true, text: async () => '[{"chat_id":7}]' }; };
  try {
    assert.equal(await realDb.takeWebLink('ab', NOW.toISOString()), 7);
    assert.equal(await realDb.getWebSession('ab', NOW.toISOString()), 7);
  } finally { globalThis.fetch = keep; }
  assert.equal(seen[0][0], 'DELETE'); assert.match(seen[0][1], /hash=eq\.ab&kind=eq\.link&expires_at=gt\./); assert.equal(seen[0][2], 'return=representation');
  assert.match(seen[1][1], /kind=eq\.session&expires_at=gt\./);
});

test('the SQL locks the table to the server and is safe to run again', () => {
  const sql = readFileSync(new URL('../sql/stage26.sql', import.meta.url), 'utf8');
  assert.match(sql, /enable row level security/); assert.match(sql, /revoke all on web_keys from anon, authenticated/);
  assert.match(sql, /create table if not exists web_keys/); assert.doesNotMatch(sql, /create policy/);
});
