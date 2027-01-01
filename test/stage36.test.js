import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { handleUpdate } from '../lib/logic.js';
import { handleApp, reviewer } from '../lib/app.js';
import { submitForget } from '../lib/signup.js';
import { parseRounds } from '../lib/renewals.js';
import { mem2 as mem, bot } from './memdb.js';

const NOW = new Date('2027-01-10T10:00:00+01:00'), ROUNDS = parseRounds(readFileSync(new URL('../public/register.js', import.meta.url), 'utf8'));
const REVIEW = { email: 'review@nuurbot.app', code: '482915' }, TEXT = 'It taught me to ask questions first.';
const fresh = () => { const box = []; return { db: mem(), tg: bot(), now: NOW, admin: '99', box, review: REVIEW, mail: async (to, code) => { box.push({ to, code }); return true; } }; };
async function call(d, body, key) {
  const res = { code: 0, setHeader() {}, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
  await handleApp({ method: 'POST', body, headers: { 'x-real-ip': '1', 'content-type': 'application/json', ...(key ? { authorization: 'Bearer ' + key } : {}) } }, res, { db: d.db, tg: d.tg, now: d.now, mail: d.mail, admin: d.admin, review: d.review, bachs: null, loadRounds: async () => ROUNDS, group: null });
  return res;
}
const signIn = async (d, email, code) => { await call(d, { action: 'email_start', email }); const r = await call(d, { action: 'email_check', email, code: code || d.box.at(-1).code }); if (r.code === 200 && r.body.data.setup) await call(d, { action: 'profile', name: email[0].toUpperCase(), tz: 'Africa/Lagos' }, r.body.session); return r.body.session; };

test('the review account signs in with its own code, every time, without an email, and sees the paid pages', async () => {
  const d = fresh();
  for (let i = 0; i < 3; i++) assert.ok(await signIn(d, REVIEW.email, REVIEW.code)); assert.equal(d.box.length, 0);
  const key = await signIn(d, REVIEW.email, REVIEW.code), h = await call(d, { action: 'club_home' }, key); assert.equal(h.body.member, true); assert.equal(h.body.month, 'Month 3');
  assert.equal((await call(d, { action: 'club_post', kind: 'note', book: 'X', body: TEXT }, key)).code, 200);
});
test('the fixed code opens nobody else’s account, guesses are limited, and it is off unless it is set up properly', async () => {
  const d = fresh(); await call(d, { action: 'email_start', email: 'a@b.co' }); if (d.box[0].code !== REVIEW.code) assert.equal((await call(d, { action: 'email_check', email: 'a@b.co', code: REVIEW.code })).code, 401);
  const key = await signIn(d, 'c@b.co'); assert.equal((await call(d, { action: 'club_home' }, key)).body.member, false);
  await call(d, { action: 'email_start', email: REVIEW.email }); for (let i = 0; i < 5; i++) await call(d, { action: 'email_check', email: REVIEW.email, code: '000000' }); assert.equal((await call(d, { action: 'email_check', email: REVIEW.email, code: REVIEW.code })).code, 401);
  for (const e of [{}, { REVIEW_EMAIL: 'a@b.co' }, { REVIEW_EMAIL: 'a@b.co', REVIEW_CODE: '123' }, { REVIEW_EMAIL: 'bad', REVIEW_CODE: '123456' }]) assert.equal(reviewer(e), null);
  assert.deepEqual(reviewer({ REVIEW_EMAIL: 'A@b.co', REVIEW_CODE: ' 123456 ' }), { email: 'a@b.co', code: '123456' });
});
test('hiding a reader takes their posts and name away for you only, and can be undone', async () => {
  const d = fresh(); for (const [i, e] of ['a@b.co', 'c@b.co'].entries()) d.db.sign.push({ id: i + 1, name: 'x', email: e, phone: String(i), month: 'Month 3', paid_at: 'x', created_at: 'x' });
  const a = await signIn(d, 'a@b.co'), c = await signIn(d, 'c@b.co');
  await call(d, { action: 'pages', n: 3 }, a); await call(d, { action: 'club_board', on: true, name: 'Writer' }, a); await call(d, { action: 'club_post', kind: 'note', book: 'X', body: TEXT, share: true }, a); d.db.posts[0].status = 'approved';
  const see = async (k) => (await call(d, { action: 'club_home' }, k)).body, by = (await see(c)).shelf[0].by; assert.match(by, /^[a-f0-9]{16}$/);
  const r = (await call(d, { action: 'club_hide', by }, c)).body; assert.deepEqual([r.shelf.length, r.hidden, r.board.list.some((x) => x.name === 'Writer')], [0, 1, false]); assert.equal((await see(a)).shelf.length, 1);
  assert.equal((await call(d, { action: 'club_hide', by }, a)).code, 400, 'not yourself'); assert.equal((await call(d, { action: 'club_hide', by: "x' or 1" }, c)).code, 400);
  assert.equal((await call(d, { action: 'club_hide', show: true }, c)).body.shelf.length, 1);
});
test('an account can be deleted on request, by the owner only', async () => {
  const d = fresh(); await signIn(d, 'gone@b.co'); const id = d.db.acc.get('gone@b.co'), msg = (who, text) => handleUpdate({ message: { chat: { id: who, type: 'private' }, from: { id: who }, text } }, d);
  await submitForget({ contact: 'gone@b.co' }, d); assert.match(d.tg.out.at(-1).t, /\/removeaccount gone@b\.co/);
  await d.db.saveUser(7, { onboarded: true }); await msg(7, '/removeaccount gone@b.co'); assert.ok(d.db.users.get(id));
  await msg(99, '/removeaccount other@b.co'); assert.match(d.tg.out.at(-1).t, /No Nuur account/); await msg(99, '/removeaccount gone@b.co'); assert.equal(d.db.users.get(id), undefined); assert.equal(d.db.acc.has('gone@b.co'), false);
});
