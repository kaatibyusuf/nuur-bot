// Stage 35: the reading community inside the phone app, for people who have paid.
// Who has paid is read from the signups of the website form. The app account and the signup meet through an email address that was checked with a code.
// Nothing a member writes is seen by anybody else until the writer says "you may share this" AND the owner approves it.
import { createHmac } from 'node:crypto';
import { localParts } from './util.js';
import { readingStats } from './growth.js';
import { loadRounds, until } from './renewals.js';
import { submitSignup, normEmail } from './signup.js';
import { READING_PRICE, isOwner } from './admin.js';

const DAY = 86400000;
const BOOKS = { 'Month 3': 'How to Read a Book' }; // the book each month reads, filled in for the reader. Add a line for each new month.
const numberOf = (m) => Number((/\d+/.exec(m) || [0])[0]);
const bad = (error, status = 400) => ({ status, json: { error } });
const line = (s, n) => (typeof s === 'string' ? s.normalize('NFC').replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e\u2066-\u2069]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n) : '');
const prose = (s, n) => (typeof s === 'string' ? s.normalize('NFC').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f\u200b-\u200f\u2028-\u202e\u2066-\u2069]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, n) : '');
export const NOTE_MAX = 1500, NOTE_MIN = 20;
export const bookKey = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

// Only Medium addresses, so that the community never points people at a page nobody has looked at.
export function mediumLink(v) {
  const s = line(v, 300);
  if (!s) return null;
  try { const u = new URL(/^https?:\/\//i.test(s) ? s : 'https://' + s); return /^https?:$/.test(u.protocol) && /^([a-z0-9-]+\.)?medium\.com$/.test(u.hostname) && u.pathname.length > 1 && !u.username && !u.port ? `https://${u.hostname}${u.pathname}` : false; }
  catch { return false; }
}

let kept = null; // the months, read again every ten minutes
export async function rounds(load = loadRounds, now = Date.now()) {
  if (!kept || now - kept.at > 600000) { const list = await load(); if (list.length) kept = { at: now, list }; }
  return kept ? kept.list : [];
}

// A place lasts until renewals for the next month have closed, the same rule as /renewals.
export function placeEnds(list, month) { const next = list.find((r) => r.month === `Month ${numberOf(month) + 1}`); return next && next.closes ? next.closes + next.grace * DAY : null; }
export function standing(list, months, t) {
  const last = [...months].sort((a, b) => numberOf(a) - numberOf(b)).at(-1) || null, end = last ? placeEnds(list, last) : null;
  return { month: last, member: !!last && (!end || t < end) };
}
// What can be joined now. Someone who paid for the month before has a few more days.
export function registration(list, months, t) {
  for (const r of list) {
    const paid = months.includes(r.month), renew = r.closes && t >= r.closes && t < r.closes + r.grace * DAY && months.includes(`Month ${numberOf(r.month) - 1}`);
    if (r.closes && t >= r.closes && !renew) continue;
    const open = !!r.opens && t >= r.opens;
    return { month: r.month, open: open && !paid, paid, closes: open && r.closes ? until(renew ? r.closes + r.grace * DAY : r.closes) : null, opens: !open && r.opens ? until(r.opens + 60000).split(',')[0] : null, price: READING_PRICE };
  }
  return null;
}

const mine = (p) => ({ id: p.id, kind: p.kind, book: p.book, body: p.body, link: p.link || null, name: p.name, share: p.share, status: p.status });
// A short scrambled name for a writer, so that somebody can hide them without learning which account it is.
export const tag = (chat, mac) => mac(`by:${chat}`).slice(0, 16);
const shown = (p, mac) => ({ by: tag(p.chat_id, mac), id: p.id, kind: p.kind, book: p.book, body: p.body, link: p.link || null, name: p.name });

// Days read this month come first, then the streak. Page counts are never shown, so nobody is pushed to read faster than they can think.
export function board(readers, chat, date) {
  const month = date.slice(0, 7);
  return readers.map((u) => { const log = u.pages_log || {}; return { name: u.club_alias, days: Object.keys(log).filter((d) => d.startsWith(month) && d <= date && Number(log[d]) > 0).length, streak: readingStats(log, date).streak, me: Number(u.chat_id) === Number(chat) }; })
    .filter((x) => x.days || x.me).sort((a, b) => b.days - a.days || b.streak - a.streak || a.name.localeCompare(b.name)).slice(0, 100);
}

// The months someone has paid for. The account Google reviews the app with is treated as paid, so that they can see every page.
async function monthsOf(chat, d, list) {
  const months = await d.db.clubMonths(chat);
  if (!d.review || (await d.db.appEmail(chat)) !== d.review.email) return months;
  const t = d.now.getTime(), last = list.filter((r) => r.opens && t >= r.opens).at(-1);
  return last ? [...new Set([...months, last.month])] : months;
}

async function home(user, d) {
  const { db, now } = d, chat = user.chat_id, t = now.getTime(), { date } = localParts(user.tz, now);
  const list = await rounds(d.loadRounds, t);
  if (!list.length) return bad('later', 503);
  const [months, email, posts] = await Promise.all([monthsOf(chat, d, list), db.appEmail(chat), db.listPosts(chat)]);
  const s = standing(list, months, t), out = { member: s.member, month: s.month, email, name: user.name || '', registration: registration(list, months, t), canPay: !!d.bachs, mine: posts.map(mine) };
  if (!s.member) return { status: 200, json: out };
  const live = list.filter((r) => { const e = placeEnds(list, r.month); return !e || t < e; }).map((r) => r.month);
  const [shelf, readers] = await Promise.all([db.listShelf(60), db.clubReaders([...new Set([...live, s.month])])]);
  const hidden = new Set(user.club_hidden || []);
  return { status: 200, json: { ...out, group: d.group || null, book: BOOKS[s.month] || '', hidden: hidden.size, shelf: shelf.filter((p) => !hidden.has(tag(p.chat_id, d.mac))).map((p) => shown(p, d.mac)), board: { on: user.club_board === true, name: user.club_alias || '', list: board(readers.filter((r) => !hidden.has(tag(r.chat_id, d.mac))), chat, date) } } };
}

const KIND = { note: 'Book note', review: 'Review' };
async function tellOwner(p, d) {
  if (!d.admin || !d.tg) return;
  const text = `${KIND[p.kind]} #${p.id} from ${p.name}${p.book ? `\nBook: ${p.book}` : ''}${p.link ? `\nArticle: ${p.link}` : ''}\n\n${p.body}\n\nThey agreed to share it. If you approve, readers see it in the app and it goes on your reviews wall at nuurbot.app/readers.`;
  await d.tg.send(d.admin, text, [[['Approve', `cp:a${p.id}`], ['Decline', `cp:d${p.id}`]]]).catch((e) => console.error('post notice failed', e.message));
}

const ACTIONS = {
  // Saving again for the same book replaces the first one, and a shared one goes back to the owner to be read.
  async club_post(b, user, d) {
    if (!Object.hasOwn(KIND, String(b.kind))) return bad('post');
    const body = prose(b.body, NOTE_MAX), book = line(b.book, 120), name = line(b.name, 40) || line(user.name, 40), link = b.kind === 'review' ? mediumLink(b.link) : null;
    if (b.kind === 'note' && !book) return bad('book');
    if (body.length < NOTE_MIN) return bad('short');
    if (link === false) return bad('link');
    const share = b.share === true, at = d.now.toISOString();
    if ((await d.db.listPosts(user.chat_id)).length >= 200) return bad('later');
    const p = await d.db.savePost({ chat_id: user.chat_id, kind: b.kind, book, book_key: bookKey(book), body, link, name, share, agreed_at: share ? at : null, withdrawn_at: null, status: share ? 'waiting' : 'private', updated_at: at });
    if (share) await tellOwner(p, d);
    return null;
  },
  async club_remove(b, user, d) { if (!Number.isSafeInteger(b.id)) return bad('post'); await d.db.deletePost(user.chat_id, b.id); return null; },
  async club_share(b, user, d) {
    if (!Number.isSafeInteger(b.id) || typeof b.share !== 'boolean') return bad('post');
    const at = d.now.toISOString(), p = await d.db.patchPost(b.id, b.share ? { share: true, agreed_at: at, withdrawn_at: null, status: 'waiting' } : { share: false, withdrawn_at: at, status: 'private' }, { chat_id: user.chat_id, share: !b.share });
    if (p && b.share) await tellOwner(p, d);
    return null;
  },
  async club_board(b, user, d) {
    if (b.on !== true) { await d.db.saveUser(user.chat_id, { club_board: false }); return null; }
    const name = line(b.name, 24);
    if (name.length < 2) return bad('name');
    await d.db.saveUser(user.chat_id, { club_board: true, club_alias: name });
    if (name !== user.club_alias && d.admin && d.tg) await d.tg.send(d.admin, `${line(user.name, 40)} is on the reading leaderboard as “${name}”.`, [[['Take this name off', `cp:n${user.chat_id}`]]]).catch(() => {});
    return null;
  },
  async club_hide(b, user, d) {
    const old = user.club_hidden || [];
    if (b.show === true) { await d.db.saveUser(user.chat_id, { club_hidden: [] }); return null; }
    if (!/^[a-f0-9]{16}$/.test(String(b.by)) || b.by === tag(user.chat_id, d.mac)) return bad('post');
    await d.db.saveUser(user.chat_id, { club_hidden: [...new Set([...old, b.by])].slice(-500) });
    return null;
  },
  async club_report(b, user, d) {
    const p = Number.isSafeInteger(b.id) ? await d.db.getPost(b.id) : null;
    if (p && p.status === 'approved' && d.admin && d.tg) await d.tg.send(d.admin, `A reader reported ${KIND[p.kind].toLowerCase()} #${p.id} from ${p.name}:\n\n${p.body}`, [[['Take it down', `cp:d${p.id}`], ['Keep it', `cp:a${p.id}`]]]).catch(() => {});
    return { status: 200, json: { ok: true } };
  }
};
const ANYONE = new Set(['club_remove', 'club_share']); // your own words stay yours after your place ends; sharing again is checked below

export const isClub = (action) => typeof action === 'string' && /^club_[a-z]+$/.test(action);
export async function club(b, user, d) {
  const { db, now } = d, chat = user.chat_id;
  if (b.action === 'club_home') return home(user, d);
  // Proves an email address, so that a place paid for with it opens here.
  if (b.action === 'club_email') {
    const email = d.cleanEmail(b.email), code = String(b.code || '').replace(/\D/g, '');
    if (!email || code.length !== 6 || !(await db.takeAppCode(email, d.mac(`${email}|${code}`), now.toISOString()))) return bad('code', 401);
    const owner = await db.clubClaim(email, chat);
    if (Number(owner) !== Number(chat)) {
      if (!d.isAppOnly(owner) || d.isAppOnly(chat)) return bad('email_taken', 409);
      await db.linkAppAccount(owner, chat); // the same person started with email before: both become one account
    }
    return home(await db.getUser(chat), d);
  }
  const t = now.getTime(), list = await rounds(d.loadRounds, t);
  if (!list.length) return bad('later', 503);
  const months = await monthsOf(chat, d, list);
  if (b.action === 'club_join') {
    const r = registration(list, months, t), email = await db.appEmail(chat);
    if (!email || !normEmail(email)) return bad('email_first', 409);
    if (!r) return bad('closed', 409);
    if (r.paid) return bad('already', 409);
    const wait = !r.open;
    if (!wait && !d.bachs) return bad('later', 503);
    const s = await submitSignup({ name: b.name, phone: b.phone, email, goal: b.goal, agree: b.agree, month: r.month, kind: wait ? 'wait' : 'pay' }, { db, tg: d.tg, admin: d.admin, now, bachs: d.bachs, site: d.site });
    if (s.json.fields) return bad(s.json.fields.name ? 'name' : s.json.fields.phone ? 'phone' : s.json.fields.agree ? 'agree' : 'email');
    if (s.status !== 200) return bad('later', s.status);
    return { status: 200, json: wait ? { waiting: true } : s.json.already ? { already: true } : s.json.pay ? { pay: s.json.pay } : { error: 'later' } };
  }
  if (!Object.hasOwn(ACTIONS, b.action)) return bad('bad_request');
  const member = standing(list, months, t).member;
  if (!member && !(ANYONE.has(b.action) && b.share !== true)) return bad('members', 403);
  const r = await ACTIONS[b.action](b, user, d);
  return r || home(await db.getUser(chat), d);
}

/* ---------- the owner, in Telegram ---------- */
export async function postCallback(val, chat, { db, tg, admin }) {
  if (!isOwner(chat, admin)) return;
  const [, what, id] = /^([adn])(-?\d{1,17})$/.exec(val) || [];
  if (what === 'n') { await db.saveUser(Number(id), { club_board: false, club_alias: null }); return tg.send(chat, 'That name is off the leaderboard. They can choose another.'); }
  if (!what) return;
  // Only something its writer still wants to share can be approved.
  const p = await db.patchPost(Number(id), { status: what === 'a' ? 'approved' : 'declined' }, { share: true });
  return tg.send(chat, !p ? 'The writer has taken that back, so it is not shown anywhere.' : what === 'a' ? `#${p.id} is approved. Readers can see it in the app and at nuurbot.app/readers.` : `#${p.id} is not shown anywhere. ${p.name} can still see it.`);
}
export async function postsCommand(cmd, chat, { db, tg, admin }) {
  if (cmd !== '/posts' || !isOwner(chat, admin)) return false;
  const list = await db.waitingPosts();
  if (!list.length) await tg.send(chat, 'No notes or reviews are waiting for you.');
  for (const p of list.slice(0, 10)) await tellOwner(p, { admin, tg });
  if (list.length > 10) await tg.send(chat, `${list.length - 10} more are waiting. Send /posts again after these.`);
  return true;
}

// For the reviews wall on the website: approved, still shared, and nothing that says who the account is.
export const wall = async (db) => (await db.listShelf(60)).map(({ kind, book, body, link, name }) => ({ kind, book, body, link: link || null, name }));
