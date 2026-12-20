// Stage 16: evening close-out, reading log, invite rewards, rest days.
import { localParts, addDays, computeStreak, days } from './util.js';
import { withFreezes } from './extras.js';
import { bookFor } from './books.js';
import { outcomes } from './insight.js';
import { tr, langOf } from './i18n.js';

const need = (chat, d) => d.tg.send(chat, 'Finish setup first. Send /start.');
export const MAX_BONUS = 3;
export const REST_PER_MONTH = 2;
export const REF_STREAK = 3;

/* ---------- evening close-out ---------- */
export const closeoutOn = (u) => u.closeout !== false;
// The evening question goes out in a 2-hour window starting at the member's chosen time (default 20:00, set with /closeouttime).
export function closeoutWindow(u) {
  const t = /^(1[6-9]|2[0-2]):[0-5]\d$/.test(u.closeout_time || '') ? u.closeout_time : '20:00';
  const end = String(parseInt(t.slice(0, 2), 10) + 2).padStart(2, '0') + t.slice(2);
  return [t, end];
}
export function closeoutDue(u, now) {
  if (!closeoutOn(u) || u.active === false) return false;
  const { date, hm } = localParts(u.tz, now);
  const [from, to] = closeoutWindow(u);
  return hm >= from && hm < to && u.last_closeout !== date;
}
export async function closeoutCron(u, { db, tg, now }) {
  if (!closeoutDue(u, now)) return 0;
  const { date } = localParts(u.tz, now);
  const c = await db.getCheckin(u.chat_id, date);
  if (!c || c.closeout) return 0;
  if (!(await db.claim(u.chat_id, 'last_closeout', date))) return 0;
  try {
    const first = !u.closeout_seen;
    const L = tr(u), en = langOf(u) === 'en';
    await tg.send(u.chat_id, !en ? L.co(u.name, c.priority) : `Evening check${u.name ? ', ' + u.name : ''}. Did you do today's priority?\n"${c.priority}"${first ? '\n\nI will ask this each evening so your weekly review can show how many priorities you finished. Send /closeout to turn it off.' : ''}`,
      [[[L.coBtn[0], 'co:done'], [L.coBtn[1], 'co:partly'], [L.coBtn[2], 'co:no']]]);
    if (first) await db.saveUser(u.chat_id, { closeout_seen: true });
    return 1;
  } catch (e) { await db.saveUser(u.chat_id, { last_closeout: u.last_closeout ?? null }).catch(() => {}); throw e; }
}
const CO_REPLY = {
  done: 'Well done. Finishing the one thing is how streaks turn into change.',
  partly: 'Partly counts. Tomorrow, make the priority a little smaller so it is finished.',
  no: 'That is fine. Carry it into tomorrow if it still matters. Showing up is the habit.'
};
export async function closeoutCallback(val, chat, user, d) {
  if (!CO_REPLY[val]) return d.tg.send(chat, 'That step has ended.');
  const { date } = localParts(user.tz, d.now);
  const c = await d.db.getPrevCheckin(chat, addDays(date, 1));
  if (!c || c.day < addDays(date, -1)) return d.tg.send(chat, 'That step has ended. Send /checkin.');
  if (c.closeout) return d.tg.send(chat, 'Already noted.');
  await d.db.saveCheckin(chat, c.day, { ...c, closeout: val });
  const week = await d.db.listCheckinsBetween(chat, addDays(date, -6), date);
  const rows = week.filter((x) => x.closeout || x.day === c.day);
  const done = rows.filter((x) => (x.day === c.day ? val : x.closeout) === 'done').length;
  return d.tg.send(chat, `${CO_REPLY[val]}\n\nThis week: ${done} of ${rows.length} priorit${rows.length === 1 ? 'y' : 'ies'} finished.`);
}
export async function closeoutCommand(chat, user, d) {
  const on = !closeoutOn(user);
  await d.db.saveUser(chat, { closeout: on });
  return d.tg.send(chat, on ? 'Evening close-out is on. Around 8pm I will ask whether you did your priority. Send /closeout again to turn it off.' : 'Evening close-out is off. Send /closeout to turn it on again.');
}

/* ---------- reading log ---------- */
const PAGE_ROWS = [[['+5 pages', 'pg:5'], ['+10', 'pg:10'], ['+20', 'pg:20']], [['Undo today', 'pg:reset']]];
export function readingStats(log, date) {
  const l = log && typeof log === 'object' ? log : {};
  const set = new Set(Object.keys(l).filter((k) => l[k] > 0));
  const streak = computeStreak([...set], date).current;
  const ym = date.slice(0, 7);
  let month = 0;
  for (const k of set) if (k.startsWith(ym)) month += l[k];
  return { today: l[date] || 0, month, streak, daysRead: [...set].filter((k) => k.startsWith(ym)).length };
}
function pagesText(user, date) {
  const s = readingStats(user.pages_log, date);
  const b = user.book_phase ? bookFor(user.book_phase, date) : null;
  return `${b ? `Reading: ${b.title} by ${b.author}\n` : ''}Today: ${s.today} page${s.today === 1 ? '' : 's'}\nThis month: ${s.month} pages over ${days(s.daysRead)}\nReading streak: ${days(s.streak)}`;
}
export async function addPages(chat, user, n, d) {
  const { date } = localParts(user.tz, d.now);
  const log = { ...(user.pages_log || {}) };
  log[date] = Math.min(2000, (log[date] || 0) + n);
  const keep = Object.keys(log).sort().slice(-62);
  const trimmed = Object.fromEntries(keep.map((k) => [k, log[k]]));
  const u2 = { ...user, pages_log: trimmed };
  await d.db.saveUser(chat, { pages_log: trimmed });
  return d.tg.send(chat, `Logged ${n} page${n === 1 ? '' : 's'}.\n\n${pagesText(u2, date)}`, PAGE_ROWS);
}
export async function pagesCommand(chat, user, text, d) {
  const arg = text.replace(/^\/\S+\s*/, '').trim();
  if (!arg) return d.tg.send(chat, `${pagesText(user, localParts(user.tz, d.now).date)}\n\nLog pages with the buttons, or send /pages 12.`, PAGE_ROWS);
  const n = /^\d{1,4}$/.test(arg) ? parseInt(arg, 10) : 0;
  if (n < 1 || n > 1000) return d.tg.send(chat, 'Send a number of pages between 1 and 1000, for example /pages 12.');
  return addPages(chat, user, n, d);
}
export async function pagesCallback(val, chat, user, d) {
  if (val === 'reset') {
    const { date } = localParts(user.tz, d.now);
    const log = { ...(user.pages_log || {}) };
    delete log[date];
    await d.db.saveUser(chat, { pages_log: log });
    return d.tg.send(chat, `Today's pages cleared.\n\n${pagesText({ ...user, pages_log: log }, date)}`, PAGE_ROWS);
  }
  const n = parseInt(val, 10);
  if (![5, 10, 20].includes(n)) return d.tg.send(chat, 'That step has ended. Send /pages.');
  return addPages(chat, user, n, d);
}

/* ---------- invite reward: both get a bonus streak freeze ---------- */
// Call after a check-in is saved. `list` is every check-in day, today included.
export async function referralReward(chat, user, list, date, d) {
  try {
    if (!user.referred_by || user.ref_rewarded) return false;
    if (computeStreak(list, date).current < REF_STREAK) return false;
    const inv = await d.db.getUser(user.referred_by);
    await d.db.saveUser(chat, { ref_rewarded: true, bonus_freezes: Math.min(MAX_BONUS, (user.bonus_freezes || 0) + 1) });
    await d.tg.send(chat, `${REF_STREAK} days in a row. You have earned a bonus streak freeze, and so has the person who invited you. It covers one missed day.`);
    if (inv && inv.onboarded && inv.active !== false) {
      await d.db.saveUser(inv.chat_id, { bonus_freezes: Math.min(MAX_BONUS, (inv.bonus_freezes || 0) + 1), ref_rewards: (inv.ref_rewards || 0) + 1 });
      await d.tg.send(inv.chat_id, `${user.name || 'Someone you invited'} has checked in ${REF_STREAK} days in a row. You both earned a bonus streak freeze. It covers one missed day.`).catch(() => {});
    }
    return true;
  } catch { return false; }
}

/* ---------- rest day ---------- */
export const hasRest = (u, date) => Array.isArray(u.freezes) && u.freezes.includes(date) && u.rest_day === date;
export async function restCommand(chat, user, d) {
  const { date } = localParts(user.tz, d.now), ym = date.slice(0, 7);
  if (await d.db.getCheckin(chat, date)) return d.tg.send(chat, 'You already checked in today, so there is nothing to protect.');
  if (hasRest(user, date)) return d.tg.send(chat, 'Today is already a rest day. Your streak is safe. Rest well.');
  const used = user.rest_ym === ym ? user.rest_n || 0 : 0;
  if (used >= REST_PER_MONTH) return d.tg.send(chat, `You have used your ${REST_PER_MONTH} rest days this month. Send /checkin if you can manage one line today.`);
  return d.tg.send(chat, `Take a rest day? Your streak is kept and I will not remind you today. You have ${REST_PER_MONTH - used} left this month. What is the reason?`, [[['Rest day', 'rs:rest'], ['Sick', 'rs:sick'], ['Travelling', 'rs:travel']]]);
}
const REST_REPLY = { rest: 'Rest is part of growth.', sick: 'Rest and recover. Wishing you a quick recovery.', travel: 'Safe travels.' };
export async function restCallback(val, chat, user, d) {
  if (!REST_REPLY[val]) return d.tg.send(chat, 'That step has ended.');
  const { date } = localParts(user.tz, d.now), ym = date.slice(0, 7);
  if (await d.db.getCheckin(chat, date)) return d.tg.send(chat, 'You already checked in today.');
  if (hasRest(user, date)) return d.tg.send(chat, 'Today is already a rest day.');
  const used = user.rest_ym === ym ? user.rest_n || 0 : 0;
  if (used >= REST_PER_MONTH) return d.tg.send(chat, `You have used your ${REST_PER_MONTH} rest days this month.`);
  await d.db.saveUser(chat, { freezes: [...(user.freezes || []), date].slice(-24), rest_day: date, rest_ym: ym, rest_n: used + 1, rest_reason: val });
  const s = computeStreak(withFreezes(await d.db.listDays(chat), { ...user, freezes: [...(user.freezes || []), date] }), date).current;
  return d.tg.send(chat, `${REST_REPLY[val]} Your streak is kept (${days(s)}). I will not remind you today, and you can check in tomorrow as normal.`);
}

/* ---------- routing helpers ---------- */
export const GROWTH_COMMANDS = new Set(['/closeout', '/pages', '/rest']);
export async function growthCommand(cmd, text, chat, user, d) {
  if (!user.onboarded) return need(chat, d);
  if (cmd === '/closeout') return closeoutCommand(chat, user, d);
  if (cmd === '/pages') return pagesCommand(chat, user, text, d);
  return restCommand(chat, user, d);
}
export { outcomes };
