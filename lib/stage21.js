// Stage 21: the Ramadan and fasting companion.
// Free: an evening Ramadan message before iftar with a one-tap "did you fast", /fastlog, the /qadha tracker,
// fasting buddies (/fastfriends) and a check the evening of a Sunnah fast you said you would keep.
// Premium: a suhoor nudge (/suhoor) and fasting stats (/faststats).
import { localParts, addDays, daysBetween, days, validDate, parseTime } from './util.js';
import { hijri, fastKind, fastTypesOf, fastCallback, FRIENDS_LINE } from './features.js';
import { isPremium } from './premium.js';
import { prayerTimes } from './prayer.js';
import { weekStart } from './stage17.js';
import { khatmStatus, RAMADAN_2027_START } from './stage19.js';

export const STAGE21_COMMANDS = new Set(['/ramadan', '/fastlog', '/qadha', '/suhoor', '/faststats', '/fastfriends']);
const argOf = (text) => text.replace(/^\/\S+[ \t]*/, '').replace(/[ \t]+/g, ' ').trim();
const toMin = (hm) => parseInt(hm.slice(0, 2), 10) * 60 + parseInt(hm.slice(3), 10);
const fromMin = (m) => { const x = ((m % 1440) + 1440) % 1440; return String(Math.floor(x / 60)).padStart(2, '0') + ':' + String(x % 60).padStart(2, '0'); };
const MAX_BUDDIES = 8, MAX_LOG = 400, MAX_QADHA = 400;
const DUA = 'Dhahaba az-zama\u02BEu wabtallatil-\u02BFur\u016Bqu wa thabatal-ajru in sh\u0101\u02BE All\u0101h.\nThe thirst is gone, the veins are moist, and the reward is confirmed, if Allah wills.';
const first = (u) => String((u && u.name) || '').trim().split(/\s+/)[0] || 'A friend';
const gate = async (chat, user, d) => { if (!user.onboarded) { await d.tg.send(chat, 'Finish setup first. Send /start.'); return false; } return true; };
const premiumGate = async (chat, user, d, what) => {
  if (!(await gate(chat, user, d))) return false;
  if (!isPremium(user, d.now)) { await d.tg.send(chat, `${what} is part of Premium. Send /premium, or /trial for 7 free days.`); return false; }
  return true;
};

/* ---------- Ramadan calendar ---------- */
// The day of Ramadan (1 to 30) for a local date, or null. A date the member set with /ramadan start wins over the calculated calendar.
export function ramadanDay(user, date) {
  if (user && user.ramadan_start) { const n = daysBetween(user.ramadan_start, date) + 1; return n >= 1 && n <= 30 ? n : null; }
  const h = hijri(date);
  return h.m === 9 ? Math.min(h.d, 30) : null;
}
// Local HH:MM for the evening Ramadan message: 20 minutes before Maghrib when the member set a location, else 17:45.
export function iftarSendTime(user, date) {
  if (user.lat != null && user.lng != null) {
    const m = prayerTimes(date, +user.lat, +user.lng).maghrib;
    if (m) return fromMin(toMin(localParts(user.tz, m).hm) - 20);
  }
  return '17:45';
}
const fajrLocal = (user, date) => {
  if (user.lat == null || user.lng == null) return null;
  const f = prayerTimes(date, +user.lat, +user.lng).fajr;
  return f ? localParts(user.tz, f).hm : null;
};

/* ---------- fast log, statistics ---------- */
const logOf = (u) => (Array.isArray(u.fast_log) ? u.fast_log : []);
export async function markFast(chat, user, date, d) {
  const log = logOf(user);
  if (log.includes(date)) return { log, added: false };
  const next = [...log, date].sort().slice(-MAX_LOG);
  await d.db.saveUser(chat, { fast_log: next });
  return { log: next, added: true };
}
export function fastStats(log, date) {
  const set = new Set(log);
  const from30 = addDays(date, -29);
  const last30 = log.filter((x) => x >= from30 && x <= date).length;
  const month = log.filter((x) => x.slice(0, 7) === date.slice(0, 7) && x <= date).length;
  const weeks = [...new Set(log.map(weekStart))].sort();
  let cur = 0, best = 0, run = 0, prev = null;
  for (const w of weeks) { run = prev && addDays(prev, 7) === w ? run + 1 : 1; if (run > best) best = run; prev = w; }
  const set2 = new Set(weeks);
  let w = weekStart(date);
  if (!set2.has(w)) w = addDays(w, -7);
  while (set2.has(w)) { cur++; w = addDays(w, -7); }
  return { total: set.size, last30, month, weeks: cur, bestWeeks: best };
}

/* ---------- buddies ---------- */
export const parseBuddyRef = (text) => { const m = /^\/start(?:@\w+)?\s+fb_(\d{1,15})$/i.exec(String(text).trim()); return m ? Number(m[1]) : null; };
const buddiesOf = (u) => (Array.isArray(u.fast_buddies) ? u.fast_buddies : []);
// Link two members as fasting buddies, both ways. Returns the inviter's record, or null.
export async function linkBuddies(chat, other, d) {
  if (!other || other === chat) return null;
  const o = await d.db.getUser(other);
  if (!o || !o.onboarded) return null;
  const me = (await d.db.getUser(chat)) || {};
  const mine = buddiesOf(me), theirs = buddiesOf(o);
  if (mine.includes(other) && theirs.includes(chat)) return o;
  if (mine.length >= MAX_BUDDIES || theirs.length >= MAX_BUDDIES) return null;
  await d.db.saveUser(chat, { fast_buddies: [...new Set([...mine, other])] });
  await d.db.saveUser(other, { fast_buddies: [...new Set([...theirs, chat])] });
  try { await d.tg.send(other, `${me.name ? first(me) : 'A friend'} joined you as a fasting buddy. Send /fastfriends to see how your buddies are doing.`); } catch { /* the invite still stands */ }
  return o;
}
async function buddyRows(user, date, d) {
  const out = [];
  for (const id of buddiesOf(user)) {
    const b = await d.db.getUser(id);
    if (!b) continue;
    const bd = localParts(b.tz || user.tz, d.now).date;
    const state = logOf(b).includes(bd) ? 'fasted today' : b.fast_yes === addDays(bd, 1) ? 'fasting tomorrow' : null;
    out.push({ name: first(b), state });
  }
  return out;
}
async function buddyLine(user, date, d) {
  const rows = await buddyRows(user, date, d);
  if (!rows.length) return '';
  const done = rows.filter((r) => r.state === 'fasted today').length;
  return `${done} of your ${rows.length} fasting buddies ${rows.length === 1 ? 'has' : 'have'} marked a fast today.`;
}
async function tellBuddies(user, text, d) {
  for (const id of buddiesOf(user)) { try { await d.tg.send(id, text); } catch { /* a buddy who left Telegram is skipped */ } }
}
async function friendsCommand(chat, user, text, d) {
  const { date } = localParts(user.tz, d.now);
  const arg = argOf(text);
  if (/^(leave|off)$/i.test(arg)) {
    for (const id of buddiesOf(user)) {
      const b = await d.db.getUser(id);
      if (b) await d.db.saveUser(id, { fast_buddies: buddiesOf(b).filter((x) => x !== chat) });
    }
    await d.db.saveUser(chat, { fast_buddies: [] });
    return d.tg.send(chat, 'You have left all your fasting buddies. They are not told who left. Your invite link still works.');
  }
  const link = `${d.botLink || 'https://t.me/NuurGrowthBot'}?start=fb_${chat}`;
  const rows = await buddyRows(user, date, d);
  const list = rows.length ? rows.map((r) => `${r.name}: ${r.state || 'nothing marked yet'}`).join('\n') : 'No buddies yet.';
  return d.tg.send(chat, `${FRIENDS_LINE}\n\nSend this link to a friend. When they open it, you become fasting buddies: you see only whether each other fasted, and you are told when a buddy plans a Sunnah fast.\n${link}\n\nYour fasting buddies (${rows.length} of ${MAX_BUDDIES}):\n${list}\n\nSend /fastinvite for a picture you can forward. Send /fastfriends leave to leave them all.`);
}

/* ---------- commands ---------- */
async function ramadanCommand(chat, user, text, d) {
  const { date } = localParts(user.tz, d.now);
  const arg = argOf(text);
  const n = ramadanDay(user, date);
  if (/^on$/i.test(arg)) {
    await d.db.saveUser(chat, { ramadan: true });
    return d.tg.send(chat, `The Ramadan companion is on. During Ramadan I send one message in the evening before iftar, at ${iftarSendTime(user, date)}${user.lat == null ? ' (send /prayer to share your location and I will time it to Maghrib)' : ', 20 minutes before Maghrib'}, with the du\u02BFa for breaking the fast and one tap to mark your fast. A day you missed is added to your /qadha count.\n\n${FRIENDS_LINE} Send /fastfriends.`);
  }
  if (/^off$/i.test(arg)) { await d.db.saveUser(chat, { ramadan: false }); return d.tg.send(chat, 'The Ramadan companion is off. Send /ramadan on to turn it back on.'); }
  const m = /^start\s+(\d{4}-\d{2}-\d{2})$/i.exec(arg);
  if (m) {
    if (!validDate(m[1])) return d.tg.send(chat, 'That date is not valid. Use the form 2027-02-09.');
    if (m[1] < addDays(date, -35) || daysBetween(date, m[1]) > 400) return d.tg.send(chat, 'Choose the first day of Ramadan, within the next year or the last 5 weeks.');
    await d.db.saveUser(chat, { ramadan_start: m[1] });
    return d.tg.send(chat, `Ramadan is set to begin on ${m[1]} for you. Send /ramadan start again if the moon sighting changes it.`);
  }
  if (/^(clear|auto)$/i.test(arg)) { await d.db.saveUser(chat, { ramadan_start: null }); return d.tg.send(chat, 'Back to the calculated calendar.'); }
  if (arg) return d.tg.send(chat, 'Send /ramadan, /ramadan on, /ramadan off, or /ramadan start 2027-02-09 to set the first day when the moon is sighted.');
  const start = user.ramadan_start || RAMADAN_2027_START;
  const where = n ? `It is day ${n} of Ramadan.` : date < start ? `Ramadan is expected to begin around ${start}, in ${days(daysBetween(date, start))}, depending on the moon sighting.` : 'Ramadan is not on right now.';
  return d.tg.send(chat, `${where}\n\nThe Ramadan companion is ${user.ramadan === true ? 'on' : 'off'}.\n\nIt sends an evening message before iftar with the du\u02BFa and a one-tap "did you fast", counts missed days in /qadha, and shows how your fasting buddies are doing. Premium adds a /suhoor nudge and /faststats.\n\n${FRIENDS_LINE}\n\n/ramadan on, /qadha, /fastlog, /fastfriends`);
}

async function fastlogCommand(chat, user, text, d) {
  const { date } = localParts(user.tz, d.now);
  const arg = argOf(text).toLowerCase();
  let day = date;
  if (arg === 'yesterday') day = addDays(date, -1);
  else if (arg) { if (!validDate(arg)) return d.tg.send(chat, 'Send /fastlog for today, /fastlog yesterday, or a date like /fastlog 2027-02-09.'); day = arg; }
  if (day > date) return d.tg.send(chat, 'That day has not happened yet.');
  if (day < addDays(date, -120)) return d.tg.send(chat, 'Choose a day from the last 120 days.');
  const r = await markFast(chat, user, day, d);
  return d.tg.send(chat, r.added ? `Logged a fast for ${day}. Barakallahu feek.\nFasts logged: ${r.log.length}.` : `${day} is already in your log. Fasts logged: ${r.log.length}.`);
}

async function qadhaCommand(chat, user, text, d) {
  const owed = user.qadha || 0, done = user.qadha_done || 0;
  const arg = argOf(text).toLowerCase();
  const save = (patch, msg) => d.db.saveUser(chat, patch).then(() => d.tg.send(chat, msg));
  const line = (o, k) => `Qa\u1E0D\u0101\u02BE days still owed: ${o}. Made up so far: ${k}.`;
  if (!arg) return d.tg.send(chat, owed || done ? `${line(owed, done)}\n\nSend /qadha done after you make up a day, /qadha add 2 for more days owed, or /qadha 6 to set the number owed.` : 'Track the fasts you owe. Send /qadha 6 if you owe 6 days. Send /qadha done each time you make one up. A Ramadan day you mark as missed is added for you.');
  let m;
  if ((m = /^(\d{1,4})$/.exec(arg))) { const n = +m[1]; if (n > MAX_QADHA) return d.tg.send(chat, `The most I can track is ${MAX_QADHA} days.`); return save({ qadha: n }, `Saved. ${line(n, done)}`); }
  if ((m = /^add(?:\s+(\d{1,3}))?$/.exec(arg))) { const n = Math.min(MAX_QADHA, owed + (m[1] ? +m[1] : 1)); return save({ qadha: n }, `Added. ${line(n, done)}`); }
  if ((m = /^done(?:\s+(\d{1,3}))?$/.exec(arg))) {
    if (!owed) return d.tg.send(chat, 'You have no qa\u1E0D\u0101\u02BE days on the list. Send /qadha 6 to set how many you owe.');
    const k = Math.min(owed, m[1] ? +m[1] : 1);
    const left = owed - k;
    return save({ qadha: left, qadha_done: done + k }, `${k === 1 ? 'A day made up' : `${k} days made up`}. Barakallahu feek.\n${line(left, done + k)}${left === 0 ? '\nAlhamdulillah, your list is clear.' : ''}`);
  }
  if (arg === 'reset') return save({ qadha: 0, qadha_done: 0 }, 'Your qa\u1E0D\u0101\u02BE count is cleared.');
  return d.tg.send(chat, 'Send /qadha, /qadha 6, /qadha add 2, /qadha done, or /qadha reset.');
}

async function suhoorCommand(chat, user, text, d) {
  if (!(await premiumGate(chat, user, d, 'The suhoor nudge'))) return;
  const arg = argOf(text);
  if (!arg) return d.tg.send(chat, user.suhoor ? `Suhoor nudge: ${user.suhoor}. It arrives on Ramadan days (with the companion on) and on a Sunnah fast day you said yes to. Change it with /suhoor 4:30 or turn it off with /suhoor off.` : 'The suhoor nudge wakes you for suhoor on Ramadan days and on a Sunnah fast day you said yes to. Set the time, for example /suhoor 4:30. Send /prayer to share your location and I will also tell you Fajr.');
  if (/^off$/i.test(arg)) { await d.db.saveUser(chat, { suhoor: null }); return d.tg.send(chat, 'Suhoor nudge is off.'); }
  const t = parseTime(arg);
  if (!t) return d.tg.send(chat, 'Send a time, for example /suhoor 4:30 or /suhoor 04:30.');
  if (t >= '09:00') return d.tg.send(chat, 'Choose a time before 09:00.');
  await d.db.saveUser(chat, { suhoor: t });
  return d.tg.send(chat, `Suhoor nudge set for ${t}.`);
}

async function statsCommand(chat, user, d) {
  if (!(await premiumGate(chat, user, d, 'Fasting stats'))) return;
  const { date } = localParts(user.tz, d.now);
  const s = fastStats(logOf(user), date);
  if (!s.total) return d.tg.send(chat, 'Nothing logged yet. Mark a fast with /fastlog, or with the buttons Nuur sends.');
  return d.tg.send(chat, `Fasts logged: ${s.total}. This month: ${s.month}. Last 30 days: ${s.last30}.\nWeeks in a row with a fast: ${s.weeks} (best ${s.bestWeeks}).\nQa\u1E0D\u0101\u02BE days still owed: ${user.qadha || 0}.`);
}

export async function stage21Command(cmd, text, chat, user, d) {
  if (!(await gate(chat, user, d))) return;
  switch (cmd) {
    case '/ramadan': return ramadanCommand(chat, user, text, d);
    case '/fastlog': return fastlogCommand(chat, user, text, d);
    case '/qadha': return qadhaCommand(chat, user, text, d);
    case '/suhoor': return suhoorCommand(chat, user, text, d);
    case '/faststats': return statsCommand(chat, user, d);
    case '/fastfriends': return friendsCommand(chat, user, text, d);
    default: return null;
  }
}

/* ---------- callbacks ---------- */
// fs: the evening-before reminder. Counts the intention as before, then tells fasting buddies once.
export async function fastIntentCallback(val, chat, user, d) {
  const fresh = val === 'yes' && !!user.last_fast && user.fast_yes !== user.last_fast;
  await fastCallback(val, chat, user, d);
  if (fresh && buddiesOf(user).length) await tellBuddies(user, `${first(user)} plans to fast tomorrow. Make your niyyah with them? Send /fasting to get the reminder.`, d);
}
// rm: the Ramadan evening message. The date marked is the day the message was sent.
export async function ramadanCallback(val, chat, user, d) {
  const day = user.last_ramadan;
  if (!day || !['yes', 'no'].includes(val)) return d.tg.send(chat, 'That step has ended. Send /ramadan.');
  const miss = Array.isArray(user.fast_miss) ? user.fast_miss : [];
  if (val === 'yes') {
    if (miss.includes(day)) return d.tg.send(chat, 'You marked this day as missed. Send /fastlog if that was a mistake.');
    const r = await markFast(chat, user, day, d);
    return d.tg.send(chat, r.added ? `Barakallahu feek. Fast marked for ${day}. May Allah accept it.\nFasts logged: ${r.log.length}.` : 'Already marked. Barakallahu feek.');
  }
  if (miss.includes(day) || logOf(user).includes(day)) return d.tg.send(chat, miss.includes(day) ? 'Already noted.' : 'You marked this day as fasted. Send /fastlog if that was a mistake.');
  const owed = Math.min(MAX_QADHA, (user.qadha || 0) + 1);
  await d.db.saveUser(chat, { fast_miss: [...miss, day].slice(-60), qadha: owed });
  return d.tg.send(chat, `Noted. I added it to your qa\u1E0D\u0101\u02BE list: ${owed} day${owed === 1 ? '' : 's'} owed. Make it up when you can and send /qadha done.\nMay Allah accept from you and ease it for you.`);
}
// fc: the evening check after a Sunnah fast the member said yes to.
export async function fastCheckCallback(val, chat, user, d) {
  const day = user.last_fastcheck;
  if (!day || !['yes', 'no'].includes(val)) return d.tg.send(chat, 'That step has ended. Send /fastlog to log a fast.');
  if (val === 'no') return d.tg.send(chat, 'Noted. Every intention counts, and tomorrow is another chance. Send /fasting to keep the reminders.');
  const r = await markFast(chat, user, day, d);
  return d.tg.send(chat, r.added ? `Barakallahu feek. Fast marked for ${day}.\nFasts logged: ${r.log.length}.` : 'Already marked. Barakallahu feek.');
}

/* ---------- cron ---------- */
export function ramadanMessage(user, n, extra = []) {
  const head = n === 1 ? `Ramadan Mubarak${user.name ? ', ' + first(user) : ''}. Day 1 of Ramadan.` : `Ramadan day ${n}${user.name ? ', ' + first(user) : ''}. Iftar is close.`;
  return [head, `When you break your fast:\n${DUA}`, ...extra.filter(Boolean), 'Did you fast today?'].join('\n\n');
}
export function stage21Due(u) {
  return u.ramadan === true || !!u.suhoor || !!u.fast_yes;
}
export async function stage21Cron(u, { db, tg, now }) {
  if (u.active === false || !u.onboarded || !stage21Due(u)) return 0;
  const { date, hm } = localParts(u.tz, now);
  let sent = 0;
  const n = ramadanDay(u, date);
  const d = { db, tg, now };
  if (u.ramadan === true && n) {
    const t = iftarSendTime(u, date), diff = toMin(hm) - toMin(t);
    if (diff >= 0 && diff < 120 && (await db.claim(u.chat_id, 'last_ramadan', date))) {
      try {
        const ks = u.khatm ? khatmStatus(u, date) : null;
        const kline = ks && ks.state === 'run' ? `Qur'an plan: day ${ks.elapsed} of ${ks.k.days}, ${ks.delta >= 0 ? (ks.delta ? `${ks.delta} page${ks.delta === 1 ? '' : 's'} ahead` : 'on plan') : `${-ks.delta} page${ks.delta === -1 ? '' : 's'} behind`}. Log pages with /quran.` : '';
        await tg.send(u.chat_id, ramadanMessage(u, n, [kline, await buddyLine(u, date, d), n === 1 ? FRIENDS_LINE + ' Send /fastfriends.' : '']), [[['Yes, I fasted', 'rm:yes'], ['No, I missed it', 'rm:no']]]);
        sent++;
      } catch (e) { await db.saveUser(u.chat_id, { last_ramadan: u.last_ramadan ?? null }).catch(() => {}); throw e; }
    }
  }
  if (u.suhoor && isPremium(u, now) && (n && u.ramadan === true || u.fast_yes === date) && toMin(hm) - toMin(u.suhoor) >= 0 && toMin(hm) - toMin(u.suhoor) < 90) {
    if (await db.claim(u.chat_id, 'last_suhoor', date)) {
      try {
        const fajr = fajrLocal(u, date);
        await tg.send(u.chat_id, `Suhoor time${u.name ? ', ' + first(u) : ''}. Eat something, drink water and hold your niyyah for today's fast.${fajr ? ` Fajr is at ${fajr}.` : ''}`);
        sent++;
      } catch (e) { await db.saveUser(u.chat_id, { last_suhoor: u.last_suhoor ?? null }).catch(() => {}); throw e; }
    }
  }
  if (u.fast_yes === date && !n && !logOf(u).includes(date) && hm >= '17:30' && hm < '21:00' && fastKind(date, fastTypesOf(u))) {
    if (await db.claim(u.chat_id, 'last_fastcheck', date)) {
      try { await tg.send(u.chat_id, 'Did you keep your fast today?', [[['Yes, alhamdulillah', 'fc:yes'], ['Not today', 'fc:no']]]); sent++; }
      catch (e) { await db.saveUser(u.chat_id, { last_fastcheck: u.last_fastcheck ?? null }).catch(() => {}); throw e; }
    }
  }
  return sent;
}
