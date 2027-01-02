// Stage 34: the Nuur phone app. One address, /api/app, and two ways in:
// a code from the bot for Telegram members (/app), or a 6-digit code by email for everyone else.
// Someone who starts with email gets an account with a number far below any Telegram number, and is kept "inactive", which is what the
// cron job and broadcasts look at, so Telegram is never asked to write to an account that is not there.
// Sessions are random keys sent in the Authorization header. Only their hashes are stored, in the table the website already uses.
import { createHash, createHmac, randomBytes, randomInt } from 'node:crypto';
import { localParts, addDays, computeStreak, validDate, validTz, daysBetween } from './util.js';
import { withFreezes, maybeFreeze } from './extras.js';
import { readingStats, referralReward } from './growth.js';
import { notifyPartner } from './premium.js';
import { FAST_TYPES, fastTypesOf, fastBase, dawudStart } from './features.js';
import { upcoming } from './stage23.js';
import { dashboardData } from './web.js';
import { club, isClub } from './community.js';
import { bachsClient } from './bachs.js';

export const APP_FLOOR = -8e15;              // app-only accounts are below this; no Telegram number is
export const isAppOnly = (id) => Number(id) < APP_FLOOR;
export const CODE_MINUTES = 10, APP_DAYS = 90, MAX_GOALS = 3;
export const PER_EMAIL_HOUR = 5, PER_IP_HOUR = 15, PER_DAY = 90;
const ABC = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const sha = (t) => createHash('sha256').update(t).digest('hex');
// The key keeps a 6-digit code from being worked out from its hash.
const mac = (t) => createHmac('sha256', String(process.env.TELEGRAM_BOT_TOKEN || 'nuur')).update(t).digest('hex');
const isKey = (t) => typeof t === 'string' && /^[A-Za-z0-9_-]{43}$/.test(t);
const oneLine = (s, n) => (typeof s === 'string' ? s.replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n) : '');
export const cleanEmail = (s) => { const e = typeof s === 'string' ? s.trim().toLowerCase() : ''; return e.length <= 120 && /^[^\s@<>",;:()[\]\\]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(e) ? e : null; };
const cleanCode = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const hourAgo = (now) => new Date(now.getTime() - 3600000).toISOString();

/* ---------- in Telegram: /app ---------- */
export const isAppStart = (text) => /^\/start(?:@\w+)?\s+app$/i.test(String(text).trim());
export async function appCommand(chat, user, { db, tg, now }) {
  if (!user || !user.onboarded) return tg.send(chat, 'Finish setup first. Send /start.');
  let c = ''; for (let i = 0; i < 8; i++) c += ABC[randomInt(ABC.length)];
  try { await db.addWebLink(chat, sha('app:' + c), new Date(now.getTime() + CODE_MINUTES * 60000).toISOString()); }
  catch (e) { console.error('app code', e); return tg.send(chat, 'The app code is not available right now. Please try again later.'); }
  const shown = `${c.slice(0, 4)}-${c.slice(4)}`;
  return tg.send(chat, `Your code for the Nuur app:\n\n${shown}\n\nType it in the app within ${CODE_MINUTES} minutes. It works once. Anyone with this code can open your Nuur account, so never send it to anybody, not even someone who says they are from Nuur.`,
    undefined, { inline_keyboard: [[{ text: 'Copy the code', copy_text: { text: shown } }]] });
}

/* ---------- email, through Resend ---------- */
export async function sendCode(email, code, fetcher = fetch) {
  const key = process.env.RESEND_API_KEY, from = process.env.APP_EMAIL_FROM || 'Nuur <hello@nuurbot.app>';
  if (!key) return false;
  const r = await fetcher('https://api.resend.com/emails', {
    method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from, to: [email], subject: `${code} is your Nuur code`, text: `Your Nuur code is ${code}\n\nType it in the app within ${CODE_MINUTES} minutes. If you did not ask for it, you can ignore this email.` })
  });
  if (!r.ok) { console.error('resend', r.status); return false; }
  return true;
}

// Google's reviewers cannot receive a code, so one address, set only in Vercel, has a fixed one. It opens an ordinary test account.
// Guessing it is limited like every other code: five tries for each request, five requests an hour.
export function reviewer(env = process.env) {
  const email = cleanEmail(env.REVIEW_EMAIL), code = String(env.REVIEW_CODE || '').trim();
  return email && /^\d{6}$/.test(code) ? { email, code } : null;
}

/* ---------- what the app shows ---------- */
export async function appData(user, db, now) {
  const chat = user.chat_id, base = await dashboardData(user, db, now), date = base.date;
  const [active, today, prev, email] = await Promise.all([db.listGoals(chat, 'active'), db.getCheckin(chat, date), db.getPrevCheckin(chat, date), db.appEmail(chat)]);
  const types = fastTypesOf(user), st = readingStats(user.pages_log, date);
  return {
    ...base, tz: user.tz, telegram: !isAppOnly(chat), email,
    today: today ? { priority: today.priority || '', mood: today.mood || null } : null,
    yesterday: prev && daysBetween(prev.day, date) === 1 && !prev.closeout ? prev.priority || '' : null,
    goals: { ...base.goals, active: active.map((g) => ({ id: g.id, title: g.title, deadline: g.deadline || null })), max: MAX_GOALS },
    pages: { ...base.pages, today: st.today, week: [6, 5, 4, 3, 2, 1, 0].map((i) => Number((user.pages_log || {})[addDays(date, -i)]) || 0) },
    fasts: {
      on: user.fast === true, logged: base.fasts.logged,
      types: Object.entries(FAST_TYPES).map(([id, name]) => ({ id, name: name[0].toUpperCase() + name.slice(1), on: types.some((t) => fastBase(t) === id) })),
      dawud: dawudStart(types),
      next: upcoming(user, date, 12)
    }
  };
}

/* ---------- changes ---------- */
const bad = (error) => ({ status: 400, json: { error } });
const ACTIONS = {
  async checkin(b, user, d) {
    const chat = user.chat_id, { date } = localParts(user.tz, d.now);
    const priority = oneLine(b.priority, 280), mood = [1, 2, 3, 4, 5].includes(b.mood) ? b.mood : null;
    const prev = ['yes', 'partly', 'no'].includes(b.prev) ? b.prev : null;
    if (!priority || !mood) return bad('checkin');
    if (await d.db.getCheckin(chat, date)) return null; // already done, here or in Telegram: the first one stands
    const before = await d.db.getPrevCheckin(chat, date);
    const auto = before && before.closeout && daysBetween(before.day, date) === 1 ? (before.closeout === 'done' ? 'yes' : before.closeout) : null;
    await d.db.saveCheckin(chat, date, { priority, mood, prev_done: auto || (before ? prev : null) });
    const list = await d.db.listDays(chat);
    await maybeFreeze(chat, user, date, d.db, list);
    if (!isAppOnly(chat)) {
      // A check-in question still open in Telegram would ask again, so it is closed.
      if (['yd', 'mood', 'priority'].includes(user.state)) await d.db.saveUser(chat, { state: 'idle', ctx: {} });
      await Promise.resolve(notifyPartner(chat, user, d)).catch(() => {});
      await referralReward(chat, user, list, date, d);
    }
    return null;
  },
  // Today's answer can be put right, like /edit in Telegram. The day, the streak and yesterday's answer stay as they are.
  async checkin_edit(b, user, d) {
    const chat = user.chat_id, { date } = localParts(user.tz, d.now);
    const priority = oneLine(b.priority, 280), mood = [1, 2, 3, 4, 5].includes(b.mood) ? b.mood : null;
    if (!priority || !mood) return bad('checkin');
    const c = b.date === date ? await d.db.getCheckin(chat, date) : null;
    if (!c) return bad('day'); // midnight has passed since the app opened it
    await d.db.saveCheckin(chat, date, { priority, mood, prev_done: c.prev_done ?? null, ...(c.closeout ? { closeout: c.closeout } : {}) });
    return null;
  },
  async goal_add(b, user, d) {
    const title = oneLine(b.title, 120), { date } = localParts(user.tz, d.now);
    const deadline = b.deadline == null || b.deadline === '' ? null : b.deadline;
    if (!title) return bad('title');
    if (deadline !== null && !(typeof deadline === 'string' && validDate(deadline) && deadline >= date)) return bad('deadline');
    if ((await d.db.listGoals(user.chat_id, 'active')).length >= MAX_GOALS) return bad('goals_full');
    await d.db.addGoal(user.chat_id, title, deadline);
    return null;
  },
  async goal_done(b, user, d) {
    if (!Number.isSafeInteger(b.id)) return bad('goal');
    const g = await d.db.getGoal(user.chat_id, b.id);
    if (!g) return bad('goal');
    if (g.status === 'active') await d.db.setGoalDone(user.chat_id, b.id, d.now.toISOString());
    return null;
  },
  async goal_drop(b, user, d) { if (!Number.isSafeInteger(b.id)) return bad('goal'); await d.db.deleteGoal(user.chat_id, b.id); return null; },
  async pages(b, user, d) {
    const { date } = localParts(user.tz, d.now), log = { ...(user.pages_log || {}) };
    if (b.undo === true) delete log[date];
    else { if (!Number.isInteger(b.n) || b.n < 1 || b.n > 1000) return bad('pages'); log[date] = Math.min(2000, (log[date] || 0) + b.n); }
    await d.db.saveUser(user.chat_id, { pages_log: Object.fromEntries(Object.keys(log).sort().slice(-62).map((k) => [k, log[k]])) });
    return null;
  },
  async fasts(b, user, d) {
    const { date } = localParts(user.tz, d.now);
    if (typeof b.on === 'boolean') { await d.db.saveUser(user.chat_id, { fast: b.on }); return null; }
    if (!Object.hasOwn(FAST_TYPES, String(b.type)) || typeof b.want !== 'boolean') return bad('fast');
    const rest = fastTypesOf(user).filter((t) => fastBase(t) !== b.type);
    const add = b.type === 'dawud' ? `dawud@${b.start === 'today' ? date : addDays(date, 1)}` : b.type;
    await d.db.saveUser(user.chat_id, { fast_types: b.want ? [...rest, add] : rest, ...(b.want ? { fast: true } : {}) });
    return null;
  },
  async profile(b, user, d) {
    const name = oneLine(b.name, 40);
    if (!name || name.startsWith('/')) return bad('name');
    if (!validTz(b.tz)) return bad('tz');
    await d.db.saveUser(user.chat_id, { name, tz: b.tz });
    return null;
  }
};

/* ---------- /api/app ---------- */
const bearer = (req) => { const m = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(String((req.headers && req.headers.authorization) || '')); return m ? m[1] : null; };
const ipOf = (req) => String((req.headers && (req.headers['x-real-ip'] || String(req.headers['x-forwarded-for'] || '').split(',')[0])) || 'none').trim();

export async function handleApp(req, res, { db, tg, now = new Date(), mail = sendCode, review = reviewer(), admin = null, bachs = bachsClient(), loadRounds = undefined, group = /^https:\/\//.test(process.env.READING_GROUP_URL || '') ? process.env.READING_GROUP_URL.trim() : null }) {
  const reply = (code, body) => res.status(code).json(body);
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  const d = { db, tg, now }, iso = now.toISOString();
  const open = async (chat) => { const s = randomBytes(32).toString('base64url'); await db.addWebSession(chat, sha(s), new Date(now.getTime() + APP_DAYS * 86400000).toISOString()); await db.purgeWebKeys(iso).catch(() => {}); return s; };
  // An email account exists before it has a name. Until then the app is told to ask for one.
  const view = async (chat) => { const u = await db.getUser(chat); return !u ? null : u.onboarded ? appData(u, db, now) : { setup: true }; };
  try {
    const key = bearer(req), chat = key ? await db.getWebSession(sha(key), iso) : null;
    if (req.method === 'GET') {
      const v = chat == null ? null : await view(chat);
      return v ? reply(200, v) : reply(401, { error: 'signed_out' });
    }
    if (req.method !== 'POST') { res.setHeader('Allow', 'GET, POST'); return reply(405, { error: 'method' }); }
    if (!/^application\/json\b/i.test(String(req.headers['content-type'] || ''))) return reply(415, { error: 'json_only' });
    let b; try { b = typeof req.body === 'string' ? JSON.parse(req.body) : req.body; } catch { b = null; }
    if (!b || typeof b !== 'object' || typeof b.action !== 'string') return reply(400, { error: 'bad_request' });

    if (b.action === 'email_start') {
      const email = cleanEmail(b.email); if (!email) return reply(400, { error: 'email' });
      const ip = mac('ip:' + ipOf(req)), n = await db.appCodeCounts(email, ip, hourAgo(now), new Date(now.getTime() - 86400000).toISOString());
      if (n.email >= PER_EMAIL_HOUR || n.ip >= PER_IP_HOUR || n.day >= PER_DAY) return reply(429, { error: 'wait' });
      const fixed = review && review.email === email, code = fixed ? review.code : String(randomInt(1000000)).padStart(6, '0');
      await db.addAppCode({ email, ip, hash: mac(`${email}|${code}`), expires_at: new Date(now.getTime() + CODE_MINUTES * 60000).toISOString(), created_at: iso });
      return (fixed || (await mail(email, code))) ? reply(200, { ok: true }) : reply(503, { error: 'mail' });
    }
    if (b.action === 'email_check') {
      const email = cleanEmail(b.email), code = String(b.code || '').replace(/\D/g, '');
      if (!email || code.length !== 6 || !(await db.takeAppCode(email, mac(`${email}|${code}`), iso))) return reply(401, { error: 'code' });
      const id = await db.appAccount(email);
      if (!(await db.getUser(id))) await db.saveUser(id, { active: false, onboarded: false, state: 'idle', ctx: {} });
      return reply(200, { session: await open(id), data: await view(id) });
    }
    if (b.action === 'telegram') {
      const code = cleanCode(b.code);
      const to = code.length === 8 ? await db.takeWebLink(sha('app:' + code), iso) : null, user = to == null ? null : await db.getUser(to);
      if (!user || !user.onboarded) return reply(401, { error: 'code' });
      // Signed in with email already: this joins the two accounts, and everything moves to the Telegram one.
      if (chat != null && isAppOnly(chat)) await db.linkAppAccount(chat, to);
      return reply(200, { session: await open(to), data: await view(to) });
    }

    if (chat == null) return reply(401, { error: 'signed_out' });
    if (b.action === 'signout') { await db.deleteWebKey(sha(key)); return reply(200, { ok: true }); }
    const user = await db.getUser(chat);
    if (!user) return reply(401, { error: 'signed_out' });
    if (b.action === 'delete_account') {
      if (b.confirm !== true) return reply(400, { error: 'confirm' });
      await db.deleteApp(chat); await db.deleteAll(chat);
      return reply(200, { ok: true });
    }
    if (!user.onboarded && b.action !== 'profile') return reply(409, { error: 'setup' });
    if (isClub(b.action)) {
      const c = await club(b, user, { db, tg, now, admin, bachs, loadRounds, group, review, cleanEmail, mac, isAppOnly, site: (process.env.WEB_URL || 'https://www.nuurbot.app').replace(/\/+$/, '') });
      return reply(c.status, c.json);
    }
    if (!Object.hasOwn(ACTIONS, b.action)) return reply(400, { error: 'bad_request' });
    const r = await ACTIONS[b.action](b, user, d);
    if (r) return reply(r.status, r.json);
    if (!user.onboarded) await db.saveUser(chat, { onboarded: true });
    return reply(200, await view(chat));
  } catch (e) { console.error('app', e); return reply(500, { error: 'server' }); }
}
