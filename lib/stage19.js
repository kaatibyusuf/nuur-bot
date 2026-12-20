// Stage 19: /pause, /edit, habit rates in the Friday review, Khatm planner, Adhkar reminders,
// smart reminder-time suggestion and /language (Hausa, Yoruba, Pidgin).
import { localParts, addDays, daysBetween, validDate, computeStreak, days, parseTime, isPaused } from './util.js';
import { LANG_NAMES, tr } from './i18n.js';

export const STAGE19_COMMANDS = new Set(['/pause', '/edit', '/khatm', '/adhkar', '/language']);
const argOf = (text) => text.replace(/^\/\S+[ \t]*/, '').trim();
const need = (chat, d) => d.tg.send(chat, 'Finish setup first. Send /start.');
const toMin = (hm) => parseInt(hm.slice(0, 2), 10) * 60 + parseInt(hm.slice(3), 10);
const fromMin = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

/* ---------- /pause ---------- */
export const MAX_PAUSE = 30;
export const MAX_PAUSE_PREMIUM = 60;
const maxPause = (u, now) => (u.plan_until && new Date(u.plan_until) > now ? MAX_PAUSE_PREMIUM : MAX_PAUSE);
async function pauseCommand(chat, user, text, d) {
  const { date } = localParts(user.tz, d.now);
  const arg = argOf(text);
  const on = isPaused(user, date);
  if (/^(off|end|stop|resume)$/i.test(arg)) {
    if (!on) return d.tg.send(chat, 'You are not on a pause.');
    const yesterday = addDays(date, -1);
    const patch = user.pause_from <= yesterday ? { pause_until: yesterday } : { pause_from: null, pause_until: null };
    await d.db.saveUser(chat, patch);
    return d.tg.send(chat, 'Pause ended. Your streak was held. Send /checkin whenever you are ready.');
  }
  if (!arg) {
    if (on) return d.tg.send(chat, `You are paused through ${user.pause_until}. Your streak is held and I will not send reminders. I will message you on ${addDays(user.pause_until, 1)}. Send /pause off to end it early.`);
    return d.tg.send(chat, `Travelling, unwell or on a break? Send /pause 7 to hold your streak and stop reminders for 7 days. You can pause up to ${maxPause(user, d.now)} days. This is separate from your two rest days a month.`);
  }
  const n = /^\d{1,3}$/.test(arg) ? parseInt(arg, 10) : 0;
  const mx = maxPause(user, d.now);
  if (n < 1 || n > mx) return d.tg.send(chat, `Send a number of days from 1 to ${mx}, for example /pause 7.${mx < MAX_PAUSE_PREMIUM ? ' Premium members can pause for up to 60 days.' : ''}`);
  const until = addDays(date, n - 1);
  await d.db.saveUser(chat, { pause_from: date, pause_until: until });
  return d.tg.send(chat, `Paused for ${days(n)}, through ${until}. Your streak is held and I will stay quiet. I will send one message on ${addDays(until, 1)}. Rest well.`);
}

/* ---------- /edit ---------- */
// Resend the whole row so the edit works whether the store merges or replaces.
const put = (d, chat, date, c, patch) => d.db.saveCheckin(chat, date, { priority: c.priority, prev_done: c.prev_done ?? null, mood: c.mood ?? null, ...(c.closeout ? { closeout: c.closeout } : {}), ...patch });
const MOOD_EDIT = [[['1', 'ed:s1'], ['2', 'ed:s2'], ['3', 'ed:s3'], ['4', 'ed:s4'], ['5', 'ed:s5']]];
async function editCommand(chat, user, text, d) {
  const { date } = localParts(user.tz, d.now);
  const c = await d.db.getCheckin(chat, date);
  if (!c) return d.tg.send(chat, 'You have not checked in today. Send /checkin first.');
  const arg = argOf(text).replace(/\s+/g, ' ').slice(0, 280);
  if (arg) {
    await put(d, chat, date, c, { priority: arg });
    return d.tg.send(chat, `Updated. Today's priority: ${arg}`);
  }
  return d.tg.send(chat, `Today's check-in\nPriority: ${c.priority}\nMood: ${c.mood || 'not set'}\n\nWhat do you want to change? You can also send /edit followed by the new priority.`, [[['Change priority', 'ed:p'], ['Change mood', 'ed:m']]]);
}
export async function editCallback(val, chat, user, d) {
  const { date } = localParts(user.tz, d.now);
  const c = await d.db.getCheckin(chat, date);
  if (!c) return d.tg.send(chat, 'That step has ended. Send /checkin.');
  if (val === 'p') {
    await d.db.saveUser(chat, { state: 'edit_priority', ctx: {} });
    return d.tg.send(chat, `Current priority: ${c.priority}\n\nType the new one in one line.`);
  }
  if (val === 'm') return d.tg.send(chat, 'How are you feeling today? 1 is low, 5 is great.', MOOD_EDIT);
  const n = /^s([1-5])$/.exec(val);
  if (!n) return d.tg.send(chat, 'That step has ended. Send /edit.');
  await put(d, chat, date, c, { mood: +n[1] });
  return d.tg.send(chat, `Mood updated to ${n[1]}.`);
}
export async function editState(chat, user, text, d) {
  const { date } = localParts(user.tz, d.now);
  const c = await d.db.getCheckin(chat, date);
  await d.db.saveUser(chat, { state: 'idle', ctx: {} });
  if (!c) return d.tg.send(chat, 'You have not checked in today. Send /checkin first.');
  const p = text.replace(/\s+/g, ' ').slice(0, 280);
  await put(d, chat, date, c, { priority: p });
  return d.tg.send(chat, `Updated. Today's priority: ${p}`);
}

/* ---------- habit rates for the Friday review (Premium) ---------- */
export async function habitRates(db, chat, date) {
  const from = addDays(date, -6);
  const out = [];
  for (const h of await db.listHabits(chat)) {
    const set = new Set((await db.listHabitDays(h.id)).filter((x) => x >= from && x <= date));
    out.push({ title: h.title, n: set.size });
  }
  return out;
}

/* ---------- Khatm planner ---------- */
export const RAMADAN_2027_START = '2027-02-08'; // expected; the real start depends on the moon sighting
const PAGES = 604;
export function khatmStatus(user, date) {
  const k = user && user.khatm;
  if (!k || !k.start || !k.days) return null;
  const end = addDays(k.start, k.days - 1);
  const log = user.quran_log || {};
  let read = 0;
  for (const [x, n] of Object.entries(log)) if (x >= k.start && x <= end) read += n;
  read = Math.min(PAGES, read);
  const perDay = Math.ceil(PAGES / k.days);
  const elapsed = daysBetween(k.start, date) + 1;
  const today = log[date] || 0;
  const s = { k, end, read, perDay, today, elapsed, pct: Math.round((read / PAGES) * 100) };
  if (elapsed < 1) return { ...s, state: 'before', startsIn: -elapsed + 1 };
  if (read >= PAGES) return { ...s, state: 'done' };
  if (date > end) return { ...s, state: 'over', left: PAGES - read };
  const expected = Math.min(PAGES, Math.ceil((PAGES * elapsed) / k.days));
  return { ...s, state: 'run', expected, delta: read - expected, left: k.days - elapsed };
}
export function khatmText(user, date) {
  const s = khatmStatus(user, date);
  if (!s) return '';
  const head = `Khatm plan: ${s.k.days} days from ${s.k.start}, about ${s.perDay} pages a day.`;
  if (s.state === 'before') return `${head}\nIt starts in ${days(s.startsIn)}.`;
  if (s.state === 'done') return `${head}\nYou have read all ${PAGES} pages. Alhamdulillah. May Allah accept your khatm.`;
  if (s.state === 'over') return `${head}\nThe plan window has ended. You read ${s.read} of ${PAGES} pages, ${s.left} to go. Keep going, or start a new plan with /khatm.`;
  const pos = s.delta >= 0 ? (s.delta ? `${s.delta} page${s.delta === 1 ? '' : 's'} ahead of plan.` : 'On plan.') : `${-s.delta} page${s.delta === -1 ? '' : 's'} to read today to be on plan.`;
  return `${head}\nDay ${s.elapsed} of ${s.k.days}. Read ${s.read} of ${PAGES} pages (${s.pct}%). ${pos}\n${days(s.left)} left after today.`;
}
async function khatmCommand(chat, user, text, d) {
  const { date } = localParts(user.tz, d.now);
  const arg = argOf(text);
  if (!arg) {
    const t = khatmText(user, date);
    return d.tg.send(chat, t ? `${t}\n\nLog pages with /quran. Change the plan with /khatm 30, or stop it with /khatm off.` : `Plan a khatm. Send /khatm 30 to finish the Qur'an in 30 days starting today, or /khatm ramadan for Ramadan 2027. Send /khatm 30 2027-02-08 to pick the start date. Pages you log with /quran are counted automatically. ${PAGES} pages in total.`);
  }
  if (/^(off|stop|clear)$/i.test(arg)) { await d.db.saveUser(chat, { khatm: null }); return d.tg.send(chat, 'Khatm plan removed. Your /quran log is untouched.'); }
  let n, start = date, note = '';
  if (/^ramadan(\s+2027)?$/i.test(arg)) {
    n = 30; start = RAMADAN_2027_START;
    note = '\n\nRamadan 2027 is expected to begin around 8 February, depending on the moon sighting. If it begins on another day, send /khatm 30 with the date, for example /khatm 30 2027-02-09.';
  } else {
    const m = /^(\d{1,3})(?:\s+(\d{4}-\d{2}-\d{2}))?$/.exec(arg);
    if (!m) return d.tg.send(chat, 'Send for example /khatm 30, /khatm 30 2027-02-08 or /khatm ramadan.');
    n = parseInt(m[1], 10);
    if (m[2]) { if (!validDate(m[2])) return d.tg.send(chat, 'That date is not valid. Use the form 2027-02-08.'); start = m[2]; }
  }
  if (n < 5 || n > 60) return d.tg.send(chat, 'Choose between 5 and 60 days.');
  if (start < addDays(date, -7)) return d.tg.send(chat, 'The start date is too far in the past. Pick a start from the last week onward.');
  if (daysBetween(date, start) > 400) return d.tg.send(chat, 'That start date is too far ahead.');
  const k = { start, days: n };
  await d.db.saveUser(chat, { khatm: k });
  return d.tg.send(chat, `Plan saved.\n\n${khatmText({ ...user, khatm: k }, date)}${note}\n\nLog pages with /quran.`);
}

/* ---------- Adhkar reminders ---------- */
const AD_DEF = { m: '06:30', e: '17:30' };
const adStreak = (log, date) => computeStreak(Object.keys(log || {}).filter((k) => log[k] && (log[k].m || log[k].e)), date).current;
export const adhkarKind = { m: 'morning', e: 'evening' };
async function adhkarCommand(chat, user, text, d) {
  const { date } = localParts(user.tz, d.now);
  const arg = argOf(text);
  const set = (patch, msg) => d.db.saveUser(chat, patch).then(() => d.tg.send(chat, msg));
  if (!arg) {
    const m = user.adhkar_morning, e = user.adhkar_evening;
    if (!m && !e) return d.tg.send(chat, 'Adhkar reminders send a short nudge for your morning and evening adhkar, with one tap to mark them done and a streak. Send /adhkar on to start (morning 06:30, evening 17:30), then change the times with /adhkar morning 5:45 or /adhkar evening 17:15.');
    return d.tg.send(chat, `Morning: ${m || 'off'}. Evening: ${e || 'off'}.\nAdhkar streak: ${days(adStreak(user.adhkar_log, date))}.\n\nChange with /adhkar morning 5:45, /adhkar evening 17:15, /adhkar morning off, or /adhkar off.`);
  }
  if (/^on$/i.test(arg)) return set({ adhkar_morning: user.adhkar_morning || AD_DEF.m, adhkar_evening: user.adhkar_evening || AD_DEF.e }, `Adhkar reminders are on. Morning at ${user.adhkar_morning || AD_DEF.m}, evening at ${user.adhkar_evening || AD_DEF.e}. Change them with /adhkar morning 5:45 or /adhkar evening 17:15.`);
  if (/^off$/i.test(arg)) return set({ adhkar_morning: null, adhkar_evening: null }, 'Adhkar reminders are off.');
  const m = /^(morning|evening)\s+(.+)$/i.exec(arg);
  if (!m) return d.tg.send(chat, 'Send /adhkar on, /adhkar off, /adhkar morning 5:45 or /adhkar evening 17:15.');
  const field = m[1].toLowerCase() === 'morning' ? 'adhkar_morning' : 'adhkar_evening';
  if (/^off$/i.test(m[2])) return set({ [field]: null }, `${m[1][0].toUpperCase() + m[1].slice(1).toLowerCase()} adhkar reminder is off.`);
  const t = parseTime(m[2]);
  if (!t) return d.tg.send(chat, 'Send a time like 5:45 or 17:15.');
  return set({ [field]: t }, `Done. ${m[1][0].toUpperCase() + m[1].slice(1).toLowerCase()} adhkar reminder at ${t}.`);
}
export async function adhkarCallback(val, chat, user, d) {
  if (val !== 'm' && val !== 'e') return d.tg.send(chat, 'That step has ended.');
  const { date } = localParts(user.tz, d.now);
  const log = { ...(user.adhkar_log || {}) };
  log[date] = { ...(log[date] || {}), [val]: 1 };
  const trimmed = Object.fromEntries(Object.keys(log).sort().slice(-62).map((k) => [k, log[k]]));
  await d.db.saveUser(chat, { adhkar_log: trimmed });
  return d.tg.send(chat, `${val === 'm' ? 'Morning' : 'Evening'} adhkar done. May Allah accept it.\nAdhkar streak: ${days(adStreak(trimmed, date))}.`);
}
// Sends the morning or evening nudge once a day, within two hours after the chosen time.
export async function adhkarCron(u, { db, tg, now }) {
  if (u.active === false || (!u.adhkar_morning && !u.adhkar_evening)) return 0;
  const { date, hm } = localParts(u.tz, now);
  let sent = 0;
  for (const [k, field, claim] of [['m', 'adhkar_morning', 'last_adhkar_m'], ['e', 'adhkar_evening', 'last_adhkar_e']]) {
    const t = u[field];
    if (!t || u[claim] === date) continue;
    const diff = toMin(hm) - toMin(t);
    if (diff < 0 || diff >= 120) continue;
    if (u.adhkar_log && u.adhkar_log[date] && u.adhkar_log[date][k]) continue;
    if (!(await db.claim(u.chat_id, claim, date))) continue;
    try {
      await tg.send(u.chat_id, `Time for your ${adhkarKind[k]} adhkar${u.name ? ', ' + u.name : ''}.`, [[['Done', `ad:${k}`]]]);
      sent++;
    } catch (e) { await db.saveUser(u.chat_id, { [claim]: u[claim] ?? null }).catch(() => {}); throw e; }
  }
  return sent;
}

/* ---------- smart time suggestion ---------- */
export const recordTime = (user, started) => {
  if (!started) return undefined;
  const hm = localParts(user.tz, new Date(started)).hm;
  return [...(Array.isArray(user.checkin_times) ? user.checkin_times : []), hm].slice(-14);
};
export function suggestedTime(user, date) {
  const t = Array.isArray(user.checkin_times) ? user.checkin_times : [];
  if (t.length < 7 || user.remind_prayer) return null;
  if (user.time_suggest && daysBetween(user.time_suggest, date) < 30) return null;
  const m = t.map(toMin).sort((a, b) => a - b);
  const med = m[Math.floor(m.length / 2)];
  const rounded = Math.min(1425, Math.round(med / 15) * 15);
  if (Math.abs(rounded - toMin(user.remind_time || '06:00')) < 120) return null;
  return fromMin(rounded);
}
export async function maybeSuggestTime(chat, user, times, d) {
  const { date } = localParts(user.tz, d.now);
  const sug = suggestedTime({ ...user, checkin_times: times }, date);
  if (!sug) return false;
  await d.db.saveUser(chat, { time_suggest: date });
  await d.tg.send(chat, `You usually check in around ${sug}, but your reminder arrives at ${user.remind_time}. Move your reminder to ${sug}?`, [[[`Yes, use ${sug}`, `ts:${sug}`], ['No, keep it', 'ts:no']]]);
  return true;
}
export async function timeCallback(val, chat, user, d) {
  if (val === 'no') return d.tg.send(chat, `Kept at ${user.remind_time}. I will not ask again for a month.`);
  const t = /^\d{2}:\d{2}$/.test(val) ? parseTime(val) : null;
  if (!t) return d.tg.send(chat, 'That step has ended. Send /time to change your reminder.');
  await d.db.saveUser(chat, { remind_time: t, checkin_times: [] });
  return d.tg.send(chat, `Done. Your reminder is now at ${t}.`);
}

/* ---------- /language ---------- */
const LANG_ROWS = [[['English', 'lg:en'], ['Hausa', 'lg:ha']], [['Yorùbá', 'lg:yo'], ['Pidgin', 'lg:pcm']]];
async function languageCommand(chat, user, text, d) {
  const arg = argOf(text).toLowerCase();
  const alias = { english: 'en', hausa: 'ha', yoruba: 'yo', 'yorùbá': 'yo', pidgin: 'pcm' };
  const code = LANG_NAMES[arg] ? arg : alias[arg];
  if (code) return setLang(code, chat, user, d);
  return d.tg.send(chat, `Choose the language for your daily prompt, questions and main buttons. Now: ${LANG_NAMES[user.lang] || 'English'}.\n\nCommands and long messages stay in English.`, LANG_ROWS);
}
async function setLang(code, chat, user, d) {
  if (!LANG_NAMES[code]) return d.tg.send(chat, 'That step has ended. Send /language.');
  await d.db.saveUser(chat, { lang: code });
  return d.tg.send(chat, tr({ lang: code }).set);
}
export const langCallback = (val, chat, user, d) => setLang(val, chat, user, d);

/* ---------- routing ---------- */
export async function stage19Command(cmd, text, chat, user, d) {
  if (!user.onboarded) return need(chat, d);
  switch (cmd) {
    case '/pause': return pauseCommand(chat, user, text, d);
    case '/edit': return editCommand(chat, user, text, d);
    case '/khatm': return khatmCommand(chat, user, text, d);
    case '/adhkar': return adhkarCommand(chat, user, text, d);
    default: return languageCommand(chat, user, text, d);
  }
}
