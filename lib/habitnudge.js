// Stage 18: habits come to the member. One-tap habit buttons in the daily reminder, a second nudge,
// an evening round, a separate habit time, and "log yesterday" so one forgotten day is not lost.
import { localParts, addDays, computeStreak, days, parseTime } from './util.js';
import { isPremium } from './premium.js';
import { closeoutWindow } from './growth.js';

export const HABIT_COMMANDS = new Set(['/habittime', '/habitnudge']);
const toMin = (hm) => parseInt(hm.slice(0, 2), 10) * 60 + parseInt(hm.slice(3), 10);
const fromMin = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
// "HH:MM" plus minutes, or null when it runs past midnight.
const plus = (hm, min) => { const m = toMin(hm) + min; return m >= 1440 ? null : fromMin(m); };
const inWin = (hm, a, b) => hm >= a && (b === null || hm < b);

// One member's habits for a day, with what is still open.
async function state(chat, user, d, day, withStreak) {
  const hs = await d.db.listHabits(chat);
  const items = [];
  for (const h of hs) {
    const done = await d.db.hasHabitLog(h.id, day);
    items.push({ h, done, streak: withStreak ? computeStreak(await d.db.listHabitDays(h.id), day).current : 0 });
  }
  return { items, left: items.filter((x) => !x.done) };
}
const btn = (kind, x) => [[`Done: ${x.h.title.slice(0, 24)}`, `hb:${kind}:${x.h.id}`]];
const lineOf = (x, showStreak) => `${x.done ? '[x]' : '[ ]'} ${x.h.title}${showStreak && x.streak > 1 ? ` (streak ${days(x.streak)})` : ''}`;

// Appended to the daily reminder. Null when there is nothing to add.
export async function habitReminderBlock(u, d) {
  if (!isPremium(u, d.now) || u.habit_time) return null;
  const { date } = localParts(u.tz, d.now);
  const st = await state(u.chat_id, u, d, date, true);
  if (!st.items.length || !st.left.length) return null;
  return { text: '\n\nHabits today:\n' + st.items.map((x) => lineOf(x, true)).join('\n'), rows: [...st.left.map((x) => btn('t', x)), [['Log yesterday', 'hb:yl']]] };
}

async function sendPanel(chat, user, d, kind, head) {
  const { date } = localParts(user.tz, d.now);
  const day = kind === 'y' ? addDays(date, -1) : date;
  const st = await state(chat, user, d, day, kind === 't');
  if (!st.items.length) return d.tg.send(chat, 'You have no habits yet. Send /addhabit followed by the habit, for example /addhabit Read 10 pages.');
  if (!st.left.length) return d.tg.send(chat, kind === 'y' ? 'Yesterday\'s habits are all logged.' : 'All your habits are done for today. Well done.');
  const rows = st.left.map((x) => btn(kind, x));
  if (kind === 't') rows.push([['Log yesterday', 'hb:yl']]);
  return d.tg.send(chat, `${head}\n${st.items.map((x) => lineOf(x, kind === 't')).join('\n')}`, rows);
}

export async function habitCallback(val, chat, user, d) {
  if (!isPremium(user, d.now)) return d.tg.send(chat, 'Habits are part of Premium. Send /premium.');
  const [k, id] = val.split(':');
  if (k === 'yl') return sendPanel(chat, user, d, 'y', 'Yesterday\'s habits:');
  if (k !== 't' && k !== 'y') return d.tg.send(chat, 'That step has ended. Send /habits.');
  const h = await d.db.getHabit(chat, parseInt(id, 10));
  if (!h) return d.tg.send(chat, 'That habit is gone. Send /habits.');
  const { date } = localParts(user.tz, d.now);
  const day = k === 'y' ? addDays(date, -1) : date;
  if (!(await d.db.hasHabitLog(h.id, day))) await d.db.addHabitLog(chat, h.id, day);
  const st = await state(chat, user, d, day, false);
  if (!st.left.length) return d.tg.send(chat, k === 'y' ? `Logged: ${h.title}. Yesterday is complete.` : `Logged: ${h.title}. All your habits are done for today. Well done.`);
  return d.tg.send(chat, `Logged: ${h.title}. ${st.left.length} left ${k === 'y' ? 'for yesterday' : 'today'}.`, st.left.map((x) => btn(k, x)));
}

/* ---------- commands ---------- */
export async function habitCommand(cmd, text, chat, user, d) {
  if (!user.onboarded) return d.tg.send(chat, 'Finish setup first. Send /start.');
  if (!isPremium(user, d.now)) return d.tg.send(chat, 'Habit reminders are part of Premium. Send /premium, or /trial for 7 free days.');
  const arg = text.replace(/^\/\S+\s*/, '').trim();
  if (cmd === '/habitnudge') {
    const on = user.habit_nudge === false;
    await d.db.saveUser(chat, { habit_nudge: on });
    return d.tg.send(chat, on ? 'Habit nudges are on. If a habit is still open later in the day, I will send one short reminder, and one more in the evening.' : 'Habit nudges are off. You still get the buttons in your daily reminder. Send /habitnudge to turn them on again.');
  }
  if (!arg) return d.tg.send(chat, user.habit_time ? `Your habit reminder arrives at ${user.habit_time}. Change it with /habittime 21:30, or /habittime reset to put habits back in your daily reminder.` : 'Your habits appear in your daily check-in reminder. To get them at a different time, send for example /habittime 21:30.');
  if (/^reset$/i.test(arg)) { await d.db.saveUser(chat, { habit_time: null }); return d.tg.send(chat, 'Done. Your habits are back in your daily reminder.'); }
  const t = parseTime(arg);
  if (!t) return d.tg.send(chat, 'Send a time like /habittime 21:30 or /habittime 8pm.');
  await d.db.saveUser(chat, { habit_time: t });
  return d.tg.send(chat, `Done. I will send your habits at ${t}, separate from your check-in reminder.`);
}

/* ---------- cron ---------- */
export async function habitCron(u, { db, tg, now }) {
  if (!isPremium(u, now) || u.active === false) return 0;
  const { date, hm } = localParts(u.tz, now);
  const base = u.habit_time || u.remind_time || '06:00';
  const [cStart, cEnd] = closeoutWindow(u);
  const eveStart = plus(cStart, 30);
  const jobs = [];
  if (u.habit_time && inWin(hm, u.habit_time, plus(u.habit_time, 120))) jobs.push(['last_habit', 'Habits today:', 'habit_time']);
  if (u.habit_nudge !== false) {
    const nStart = plus(base, 240);
    if (nStart && nStart < cStart && hm >= nStart && hm < cStart) jobs.push(['last_habit_nudge', null, 'nudge']);
    const habitToday = u.habit_time && (u.last_habit === date || jobs.length > 0);
    if (eveStart && !habitToday && inWin(hm, eveStart, plus(cEnd, 0))) jobs.push(['last_habit_eve', 'Evening habit check. Which habits did you do today?', 'eve']);
  }
  let sent = 0;
  for (const [field, head, kind] of jobs) {
    if (u[field] === date) continue;
    const st = await state(u.chat_id, u, { db }, date, kind !== 'nudge');
    if (!st.items.length || !st.left.length) continue;
    if (!(await db.claim(u.chat_id, field, date))) continue;
    const text = kind === 'nudge' ? `${st.left.length === 1 ? 'One habit is' : `${st.left.length} habits are`} still open today. Tap to log ${st.left.length === 1 ? 'it' : 'them'}.` : `${head}\n${st.items.map((x) => lineOf(x, true)).join('\n')}`;
    try { await tg.send(u.chat_id, text, [...st.left.map((x) => btn('t', x)), [['Log yesterday', 'hb:yl']]]); sent++; }
    catch (e) { await db.saveUser(u.chat_id, { [field]: u[field] ?? null }).catch(() => {}); throw e; }
  }
  return sent;
}
