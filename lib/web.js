// Stage 26: the web dashboard. A member sends /dashboard, gets a private link that works once within 10 minutes, and is signed in
// on that browser for 30 days. There are no passwords. The page only reads: check-ins and changes still happen in Telegram.
import { createHash, randomBytes } from 'node:crypto';
import { localParts, addDays, computeStreak, dayName, pauseDays, isPaused } from './util.js';
import { withFreezes, freezesLeft } from './extras.js';
import { readingStats } from './growth.js';
import { bookFor } from './books.js';
import { outcomes } from './insight.js';
import { khatmStatus } from './stage19.js';
import { upcoming } from './stage23.js';
import { isPremium } from './premium.js';
import { submitSignup, submitForget, confirmPayment } from './signup.js';
import { bachsClient } from './bachs.js';
import { wall } from './community.js';
import { adminData, addIncome, removeIncome, countStep, isOwner } from './admin.js';

export const LINK_MINUTES = 10;
export const SESSION_DAYS = 30;
export const COOKIE = '__Host-nuur';
export const WEEKS = 12;
const webUrl = () => (process.env.WEB_URL || 'https://nuurbot.app').replace(/\/+$/, '');
const hashOf = (t) => createHash('sha256').update(t).digest('hex');
const newToken = () => randomBytes(32).toString('base64url');
const isToken = (t) => typeof t === 'string' && /^[A-Za-z0-9_-]{43}$/.test(t);

/* ---------- in Telegram ---------- */
export const isDashboardStart = (text) => /^\/start(?:@\w+)?\s+(dashboard|signup)$/i.test(String(text).trim());

// Makes a one-time sign-in address. Throws if the database refuses.
export async function dashboardLink(chat, { db, now }, page = 'dashboard') {
  const token = newToken();
  await db.addWebLink(chat, hashOf(token), new Date(now.getTime() + LINK_MINUTES * 60000).toISOString());
  return `${webUrl()}/${page}#t=${token}`;
}
export const linkButton = (url) => ({ inline_keyboard: [[{ text: 'Open my dashboard', url }]] });

export async function dashboardCommand(chat, user, text, { db, tg, now }) {
  if (!user || !user.onboarded) return tg.send(chat, 'Finish setup first. Send /start.');
  if (/^\/dashboard(?:@\w+)?\s+(signout|sign out|logout|off)$/i.test(text.trim())) {
    await db.deleteWebKeys(chat);
    return tg.send(chat, 'Your dashboard is signed out on every device. Send /dashboard for a new link.');
  }
  let url;
  try { url = await dashboardLink(chat, { db, now }); }
  catch (e) { console.error('dashboard link', e); return tg.send(chat, 'The dashboard is not available right now. Please try again later.'); }
  // The key sits after the #, which browsers never send to a server, so it stays out of logs and link previews cannot use it up.
  return tg.send(chat, `Here is your dashboard: your streak, check-ins, goals and reading in one place.\n\nThe button works once, for ${LINK_MINUTES} minutes. It is private to you, so please do not forward it.\n\nTo sign out everywhere, send /dashboard signout.`,
    undefined, linkButton(url));
}

// The owner's page. The same kind of link, but only ADMIN_CHAT_ID ever gets one, and the server checks again on every request.
export async function ownerPage(cmd, chat, { db, tg, now, admin }) {
  if (cmd !== '/admin' || !isOwner(chat, admin)) return false;
  const user = await db.getUser(chat);
  if (!user || !user.onboarded) { await tg.send(chat, 'Finish setup first. Send /start, then /admin.'); return true; }
  let url;
  try { url = await dashboardLink(chat, { db, now }, 'admin'); }
  catch (e) { console.error('admin link', e); await tg.send(chat, 'The admin page is not available right now. Please try again later.'); return true; }
  await tg.send(chat, `Your admin page: sales, drop-offs and projections.\n\nThe button works once, for ${LINK_MINUTES} minutes. The page shows names and phone numbers, so do not forward it. To sign out everywhere, send /dashboard signout.`, undefined, { inline_keyboard: [[{ text: 'Open the admin page', url }]] });
  return true;
}

/* ---------- what the page shows ---------- */
const weekStart = (date) => addDays(date, -((new Date(date + 'T00:00:00Z').getUTCDay() + 6) % 7));

export async function dashboardData(user, db, now) {
  const chat = user.chat_id, { date } = localParts(user.tz, now);
  const from = addDays(weekStart(date), -7 * (WEEKS - 1));
  const premium = isPremium(user, now);
  const [list, recent, goals, habits] = await Promise.all([
    db.listDays(chat),
    db.listCheckinsBetween(chat, addDays(date, -29), date),
    db.listGoals(chat),
    premium ? db.listHabits(chat) : []
  ]);
  const weekAgo = addDays(date, -6);
  const habitRows = await Promise.all(habits.map(async (h) => ({ title: h.title, week: new Set((await db.listHabitDays(h.id)).filter((x) => x >= weekAgo && x <= date)).size })));
  const s = computeStreak(withFreezes(list, user), date);
  const done = new Set(list);
  const held = [...new Set([...(user.freezes || []), ...pauseDays(user)])].filter((x) => x >= from && x <= date && !done.has(x)).sort();
  const result = new Map(outcomes(recent).map((o) => [o.day, o.v]));
  const moods = recent.map((c) => c.mood).filter(Boolean);
  const pages = readingStats(user.pages_log, date), quran = readingStats(user.quran_log, date), kh = khatmStatus(user, date);
  const book = user.book_phase ? bookFor(user.book_phase, date) : null;
  const next = upcoming(user, date, 1)[0] || null;
  return {
    name: user.name || '', date, from,
    streak: { current: s.current, longest: s.longest, total: list.length, today: done.has(date), freezes: freezesLeft(user, date) + (user.bonus_freezes || 0), paused: isPaused(user, date) ? user.pause_until : null },
    days: list.filter((x) => x >= from && x <= date).sort(), held,
    recent: recent.slice(-7).reverse().map((c) => ({ day: c.day, weekday: dayName(c.day), mood: c.mood || null, priority: c.priority || '', result: result.get(c.day) || null })),
    mood: moods.length ? { average: Math.round(10 * moods.reduce((a, b) => a + b, 0) / moods.length) / 10, count: moods.length } : null,
    focus: user.focus && user.focus_week === weekStart(date) ? user.focus : '',
    goals: { active: goals.filter((g) => g.status === 'active').map((g) => ({ title: g.title, deadline: g.deadline || null })), done: goals.filter((g) => g.status === 'done').length },
    book: book ? { title: book.title, author: book.author, finished: user.book_read === date.slice(0, 7) } : null,
    booksRead: user.books_read || 0,
    pages: { month: pages.month, streak: pages.streak },
    quran: { month: quran.month, streak: quran.streak, khatm: kh ? { read: kh.read, pct: kh.pct, end: kh.end, state: kh.state } : null },
    fasts: { logged: Array.isArray(user.fast_log) ? user.fast_log.length : 0, next: user.fast === true ? next : null },
    habits: habitRows,
    plan: { premium, until: premium ? localParts(user.tz, new Date(user.plan_until)).date : null },
    reminder: user.remind_prayer ? `after ${user.remind_prayer[0].toUpperCase()}${user.remind_prayer.slice(1)}` : user.remind_time ? `at ${String(user.remind_time).slice(0, 5)}` : null
  };
}

/* ---------- /api/web ---------- */
const cookieOf = (req) => {
  for (const p of String((req.headers && req.headers.cookie) || '').split(';')) { const i = p.indexOf('='); if (i > 0 && p.slice(0, i).trim() === COOKIE) return p.slice(i + 1).trim(); }
  return null;
};
const setCookie = (res, value, seconds) => res.setHeader('Set-Cookie', `${COOKIE}=${value}; Path=/; Max-Age=${seconds}; HttpOnly; Secure; SameSite=Lax`);

export async function handleWeb(req, res, { db, tg = null, admin = null, now = new Date(), bachs = bachsClient(), group = /^https:\/\//.test(process.env.READING_GROUP_URL || '') ? process.env.READING_GROUP_URL.trim() : null, rounds = null }) {
  const reply = (code, body) => res.status(code).json(body);
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  const who = async () => { const c = cookieOf(req); return isToken(c) ? db.getWebSession(hashOf(c), now.toISOString()) : null; };
  try {
    if (req.method === 'GET') {
      const view = new URL(req.url || '/', 'http://x').searchParams.get('view');
      if (view === 'wall') { res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=300'); return reply(200, { posts: await wall(db) }); }
      const c = cookieOf(req), chat = await who();
      if (view === 'admin') {
        if (chat == null) return reply(401, { error: 'signed_out' });
        if (!isOwner(chat, admin)) return reply(403, { error: 'owner' });
        return reply(200, await adminData({ db, now, rounds }));
      }
      const user = chat == null ? null : await db.getUser(chat);
      if (!user || !user.onboarded) { if (c) setCookie(res, '', 0); return reply(401, { error: 'signed_out' }); }
      return reply(200, await dashboardData(user, db, now));
    }
    if (req.method !== 'POST') { res.setHeader('Allow', 'GET, POST'); return reply(405, { error: 'method' }); }
    // Only JSON is accepted: another website cannot send that here without the browser asking first, and we never say yes.
    if (!/^application\/json\b/i.test(String(req.headers['content-type'] || ''))) return reply(415, { error: 'json_only' });
    let body; try { body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body; } catch { return reply(400, { error: 'bad_request' }); }
    if (body && body.action === 'signin') {
      const chat = isToken(body.token) ? await db.takeWebLink(hashOf(body.token), now.toISOString()) : null;
      const user = chat == null ? null : await db.getUser(chat);
      if (!user || !user.onboarded) return reply(401, { error: 'link' });
      const session = newToken();
      await db.addWebSession(chat, hashOf(session), new Date(now.getTime() + SESSION_DAYS * 86400000).toISOString());
      await db.purgeWebKeys(now.toISOString()).catch(() => {});
      setCookie(res, session, SESSION_DAYS * 86400);
      return reply(200, await dashboardData(user, db, now));
    }
    if (body && body.action === 'signout') {
      const c = cookieOf(req);
      if (isToken(c)) await db.deleteWebKey(hashOf(c));
      setCookie(res, '', 0);
      return reply(200, { ok: true });
    }
    if (body && (body.action === 'income' || body.action === 'income_remove')) {
      const chat = await who();
      if (chat == null) return reply(401, { error: 'signed_out' });
      if (!isOwner(chat, admin)) return reply(403, { error: 'owner' });
      const r = await (body.action === 'income' ? addIncome : removeIncome)(body, { db, now });
      return reply(r.status, r.json);
    }
    const act = { step: countStep, join: submitSignup, forget: submitForget, paid: confirmPayment }[body && typeof body.action === 'string' && ['step', 'join', 'forget', 'paid'].includes(body.action) ? body.action : ''];
    if (act) {
      const r = await act(body, { db, tg, admin, now, bachs, group, site: webUrl() });
      return reply(r.status, r.json);
    }
    return reply(400, { error: 'bad_request' });
  } catch (e) { console.error('web', e); return reply(500, { error: 'server' }); }
}
