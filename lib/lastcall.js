// Stage 32: reminders that arrive. Three things live here:
// 1. the time a reminder can really go out (not inside quiet hours, not so late that the day ends first),
// 2. what happens to today's reminder when someone changes their time,
// 3. the last call: one evening message to someone who has been checking in and has not done so today.
import { localParts, computeStreak, daysBetween, isPaused } from './util.js';
import { withFreezes } from './extras.js';
import { inQuiet } from './features.js';
import { hasRest } from './growth.js';

export const LATEST = '23:15';      // reminders go out every 15 minutes, so anything later could miss the day
export const LAST_CALL = '20:30';
const LAST_END = '23:45', AFTER = 120, GAP_DAYS = 3;
const toMin = (hm) => { const [h, m] = String(hm).split(':').map(Number); return h * 60 + m; };
const toHm = (n) => `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;

// Quiet hours move a reminder to the moment they end, as /quiet promises.
export function sendTime(u) {
  const t = String(u.remind_time || '06:00').slice(0, 5), hm = inQuiet(u, t) ? u.quiet.split('-')[1] : t;
  return hm > LATEST ? LATEST : hm;
}

// After a change of time: does a reminder still come today? If so, today's earlier one no longer counts.
export async function retime(chat, user, { db, now }) {
  const { date, hm } = localParts(user.tz, now), at = sendTime(user);
  if (await db.getCheckin(chat, date)) return { today: false, done: true, at };
  if (at <= hm) return { today: false, done: false, at };
  if (user.last_reminded === date) await db.saveUser(chat, { last_reminded: null });
  return { today: true, done: false, at };
}
export const retimeText = (r) => (r.today ? 'The first one comes today.' : r.done ? 'You have already checked in today, so the first one comes tomorrow.' : 'That time has passed today, so the first one comes tomorrow. You can still send /checkin now.');

/* ---------- the last call ---------- */
export function lastCallAt(u) {
  let t = Math.max(toMin(LAST_CALL), toMin(sendTime(u)) + AFTER);
  const latest = toMin(LAST_END) - 30;
  if (t > latest) { t = latest; if (t < toMin(sendTime(u)) + 45) return null; } // the reminder itself was late enough
  if (inQuiet(u, toHm(t))) { const q = toMin(u.quiet.split('-')[0]) - 30; if (q < toMin('18:00') || q < toMin(sendTime(u)) + 45) return null; t = q; }
  return toHm(t);
}
export function lastCallDue(u, now) {
  if (u.active === false || u.lastcall === false) return false;
  const { date, hm } = localParts(u.tz, now), at = lastCallAt(u);
  if (!at || hm < at || hm >= LAST_END || inQuiet(u, hm)) return false;
  if (u.last_call === date || u.last_nudge === date || hasRest(u, date) || isPaused(u, date)) return false;
  // Someone halfway through a check-in is already reminded about that.
  return !(u.ctx && u.ctx.started && u.ctx.nudged && localParts(u.tz, new Date(u.ctx.started)).date === date);
}
export function lastCallText(name, streak) {
  const n = String(name || '').trim().split(/\s+/)[0];
  return `${n ? `${n}, you` : 'You'} have not checked in yet today.\n\n${streak > 1 ? `Your streak is ${streak} days. ` : ''}It takes about a minute: how you feel, then one priority.\n\nTo stop this evening message, send /lastcall off.`;
}
export async function lastCallCron(u, { db, tg, now }) {
  if (!lastCallDue(u, now)) return 0;
  const { date } = localParts(u.tz, now);
  if (await db.getCheckin(u.chat_id, date)) return 0;
  // Only for people who are checking in. Someone away for longer gets the comeback messages, not a message every night.
  const prev = await db.getPrevCheckin(u.chat_id, date);
  if (!prev || daysBetween(prev.day, date) > GAP_DAYS) return 0;
  if (!(await db.claim(u.chat_id, 'last_call', date))) return 0;
  try {
    const streak = computeStreak(withFreezes(await db.listDays(u.chat_id), u), date).current;
    await tg.send(u.chat_id, lastCallText(u.name, streak), [[['Check in now', 'go']]]);
    return 1;
  } catch (e) { await db.saveUser(u.chat_id, { last_call: u.last_call ?? null }).catch(() => {}); throw e; }
}
export async function lastCallCommand(chat, user, text, { db, tg }) {
  const arg = text.replace(/^\S+\s*/, '').trim().toLowerCase();
  if (arg === 'on' || arg === 'off') {
    await db.saveUser(chat, { lastcall: arg === 'on' });
    return tg.send(chat, arg === 'on' ? 'The evening message is on. It comes only on a day you have not checked in.' : 'The evening message is off. Your daily reminder stays on. Send /lastcall on to bring it back.');
  }
  const at = lastCallAt(user);
  return tg.send(chat, `The evening message is ${user.lastcall === false ? 'off' : 'on'}. On a day you have not checked in, it reminds you once${at ? `, around ${at}` : ''}.\n\nSend /lastcall off or /lastcall on to change it.`);
}
