// Stage 34: the Nuur phone app. One address, /api/app, and two ways in:
// a code from the bot for Telegram members (/app), or a 6-digit code by email for everyone else.
// Someone who starts with email gets an account with a number far below any Telegram number, and is kept "inactive", which is what the
// cron job and broadcasts look at, so Telegram is never asked to write to an account that is not there.
// Sessions are random keys sent in the Authorization header. Only their hashes are stored, in the table the website already uses.
import { createHash, createHmac, randomBytes, randomInt } from 'node:crypto';
import { localParts, addDays, computeStreak, validDate, validTz, daysBetween, isPaused, pauseDays } from './util.js';
import { withFreezes, maybeFreeze } from './extras.js';
import { readingStats, referralReward, closeoutOn, closeoutWindow, hasRest, REST_PER_MONTH } from './growth.js';
import { outcomes } from './insight.js';
import { MAX_PAUSE, MAX_PAUSE_PREMIUM } from './stage19.js';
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
const weekOf = (log, date) => [6, 5, 4, 3, 2, 1, 0].map((i) => Number((log || {})[addDays(date, -i)]) || 0);
const maxPause = (u, now) => (u.plan_until && new Date(u.plan_until) > now ? MAX_PAUSE_PREMIUM : MAX_PAUSE);
const restsUsed = (u, date) => (u.rest_ym === date.slice(0, 7) ? Math.min(REST_PER_MONTH, u.rest_n || 0) : 0);

// One month of the calendar: what was written each day, and the days that were held by a rest, a freeze or a pause.
export async function historyMonth(user, db, now, month) {
  const { date } = localParts(user.tz, now), today = date.slice(0, 7);
  const m = typeof month === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(month) && month <= today ? month : today;
  const from = `${m}-01`, next = `${addDays(from, 31).slice(0, 7)}-01`, to = addDays(next, -1);
  // The first day of the next month is read too: its answer says how the last day of this one went.
  const [rows, list] = await Promise.all([db.listCheckinsBetween(user.chat_id, from, next), db.listDays(user.chat_id)]);
  const how = new Map(outcomes(rows).map((o) => [o.day, o.v])), done = new Set(list);
  return {
    month: m, today: date, first: list.length ? list.reduce((a, b) => (a < b ? a : b)).slice(0, 7) : today,
    days: rows.filter((r) => r.day <= to).map((r) => ({ day: r.day, priority: r.priority || '', mood: r.mood || null, result: how.get(r.day) || null })),
    held: [...new Set([...(user.freezes || []), ...pauseDays(user)])].filter((x) => x >= from && x <= to && x <= date && !done.has(x)).sort()
  };
}

// Joining an email account to Telegram moves check-ins, goals and pages in the database. The rest is brought along here. Telegram's own choice wins.
export function joined(from, to, date) {
  const p = {}, trim = (o) => Object.fromEntries(Object.keys(o).sort().slice(-62).map((k) => [k, o[k]]));
  for (const k of ['quran_log', 'adhkar_log']) if (from[k] && Object.keys(from[k]).length) p[k] = trim({ ...from[k], ...(to[k] || {}) });
  if (from.freezes && from.freezes.length) p.freezes = [...new Set([...(to.freezes || []), ...from.freezes])].sort().slice(-24);
  for (const k of ['adhkar_morning', 'adhkar_evening']) if (from[k] && !to.adhkar_morning && !to.adhkar_evening) p[k] = from[k];
  if (isPaused(from, date) && !isPaused(to, date)) { p.pause_from = from.pause_from; p.pause_until = from.pause_until; }
  if (from.rest_ym) {
    const mine = restsUsed(from, date), theirs = restsUsed(to, date);
    if (mine) { p.rest_ym = date.slice(0, 7); p.rest_n = Math.min(REST_PER_MONTH, mine + theirs); }
    if (hasRest(from, date)) p.rest_day = date;
  }
  return p;
}
export async function appData(user, db, now) {
  const chat = user.chat_id, base = await dashboardData(user, db, now), date = base.date;
  const [active, today, prev, email] = await Promise.all([db.listGoals(chat, 'active'), db.getCheckin(chat, date), db.getPrevCheckin(chat, date), db.appEmail(chat)]);
  const types = fastTypesOf(user), st = readingStats(user.pages_log, date), quran = readingStats(user.quran_log, date);
  const adhkar = (user.adhkar_log || {})[date] || {}, paused = isPaused(user, date);
  return {
    ...base, tz: user.tz, telegram: !isAppOnly(chat), email,
    today: today ? { priority: today.priority || '', mood: today.mood || null, result: today.closeout || null } : null,
    yesterday: prev && daysBetween(prev.day, date) === 1 && !prev.closeout ? prev.priority || '' : null,
    goals: { ...base.goals, active: active.map((g) => ({ id: g.id, title: g.title, deadline: g.deadline || null })), max: MAX_GOALS },
    pages: { ...base.pages, today: st.today, week: weekOf(user.pages_log, date) },
    quran: { ...base.quran, today: quran.today, week: weekOf(user.quran_log, date) },
    adhkar: {
      morning: user.adhkar_morning || null, evening: user.adhkar_evening || null, today: [adhkar.m ? 'm' : null, adhkar.e ? 'e' : null].filter(Boolean),
      streak: computeStreak(Object.entries(user.adhkar_log || {}).filter(([, v]) => v && (v.m || v.e)).map(([k]) => k), date).current
    },
    evening: { on: closeoutOn(user), at: closeoutWindow(user)[0] },
    pause: { from: paused ? user.pause_from : null, until: paused ? user.pause_until : null, max: maxPause(user, now) },
    rest: { today: hasRest(user, date), left: REST_PER_MONTH - restsUsed(user, date), month: REST_PER_MONTH },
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
// Only one pause is stored, so a second one would forget the first and break the streak it held. The earlier days are kept as held days.
const keepHeld = (user, date) => {
  const old = pauseDays(user).filter((x) => x < date).slice(-20);
  return old.length ? { freezes: [...new Set([...(user.freezes || []), ...old])].sort().slice(-24) } : {};
};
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
  // Did today's priority get done? The answer can be changed until midnight, and Telegram then does not ask again.
  async closeout(b, user, d) {
    if (typeof b.on === 'boolean') { await d.db.saveUser(user.chat_id, { closeout: b.on }); return null; }
    if (!['done', 'partly', 'no'].includes(b.value)) return bad('closeout');
    const { date } = localParts(user.tz, d.now), c = b.date === date ? await d.db.getCheckin(user.chat_id, date) : null;
    if (!c) return bad('day');
    await d.db.saveCheckin(user.chat_id, date, { ...c, closeout: b.value });
    return null;
  },
  async rest(b, user, d) {
    const chat = user.chat_id, { date } = localParts(user.tz, d.now);
    if (!['rest', 'sick', 'travel'].includes(b.reason)) return bad('rest');
    if (hasRest(user, date)) return null;
    if (await d.db.getCheckin(chat, date)) return bad('rest_done');
    const used = restsUsed(user, date);
    if (used >= REST_PER_MONTH) return bad('rest_used');
    await d.db.saveUser(chat, { freezes: [...new Set([...(user.freezes || []), date])].slice(-24), rest_day: date, rest_ym: date.slice(0, 7), rest_n: used + 1, rest_reason: b.reason });
    return null;
  },
  async pause(b, user, d) {
    const chat = user.chat_id, { date } = localParts(user.tz, d.now), on = isPaused(user, date);
    if (b.off === true) {
      if (on) { const y = addDays(date, -1); await d.db.saveUser(chat, user.pause_from <= y ? { pause_until: y } : { pause_from: null, pause_until: null }); }
      return null;
    }
    if (!Number.isInteger(b.days) || b.days < 1 || b.days > maxPause(user, d.now)) return bad('pause');
    const until = addDays(date, b.days - 1);
    // Changing a pause that is running keeps the days it has already held.
    await d.db.saveUser(chat, on && daysBetween(user.pause_from, until) < 61 ? { pause_until: until } : { pause_from: date, pause_until: until, ...keepHeld(user, date) });
    return null;
  },
  async quran(b, user, d) {
    const { date } = localParts(user.tz, d.now), log = { ...(user.quran_log || {}) };
    if (b.undo === true) delete log[date];
    else { if (!Number.isInteger(b.n) || b.n < 1 || b.n > 604) return bad('quran'); log[date] = Math.min(604, (log[date] || 0) + b.n); }
    await d.db.saveUser(user.chat_id, { quran_log: Object.fromEntries(Object.keys(log).sort().slice(-62).map((k) => [k, log[k]])) });
    return null;
  },
  // { which: 'm', done: true } ticks the morning. { morning: '06:30' } or { morning: null } sets or stops a reminder.
  async adhkar(b, user, d) {
    const { date } = localParts(user.tz, d.now), patch = {};
    for (const k of ['morning', 'evening']) if (k in b) {
      if (b[k] !== null && !(typeof b[k] === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(b[k]))) return bad('time');
      patch[`adhkar_${k}`] = b[k];
    }
    if ('which' in b) {
      if (!['m', 'e'].includes(b.which) || typeof b.done !== 'boolean') return bad('adhkar');
      const log = { ...(user.adhkar_log || {}) }, day = { ...(log[date] || {}) };
      if (b.done) day[b.which] = 1; else delete day[b.which];
      if (Object.keys(day).length) log[date] = day; else delete log[date];
      patch.adhkar_log = Object.fromEntries(Object.keys(log).sort().slice(-62).map((k) => [k, log[k]]));
    }
    if (!Object.keys(patch).length) return bad('adhkar');
    await d.db.saveUser(user.chat_id, patch);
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
      if (chat != null && isAppOnly(chat)) {
        const from = await db.getUser(chat), patch = from ? joined(from, user, localParts(user.tz, now).date) : {};
        await db.linkAppAccount(chat, to);
        if (Object.keys(patch).length) await db.saveUser(to, patch);
      }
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
    if (b.action === 'history') return reply(200, await historyMonth(user, db, now, b.month));
    if (!Object.hasOwn(ACTIONS, b.action)) return reply(400, { error: 'bad_request' });
    const r = await ACTIONS[b.action](b, user, d);
    if (r) return reply(r.status, r.json);
    if (!user.onboarded) await db.saveUser(chat, { onboarded: true });
    return reply(200, await view(chat));
  } catch (e) { console.error('app', e); return reply(500, { error: 'server' }); }
}
