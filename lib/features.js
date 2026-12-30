// Optional extras, all off unless a member turns them on: fasting reminders, a daily wird, a book log, a kindness count,
// quiet hours, a circle summary, a Sunday goal check, milestone cards and /health.
import { daysBetween, localParts, addDays, parseTime, days } from './util.js';
import { bookFor } from './books.js';
import { isPremium } from './premium.js';

const toMin = (hm) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5));
const onOff = (v) => (v ? 'on' : 'off');
const need = (chat, d) => d.tg.send(chat, 'Finish setup first. Send /start.');

/* ---------- quiet hours ---------- */
export function parseQuiet(text) {
  const m = /^\s*(\S+)\s*(?:-|to)\s*(\S+)\s*$/i.exec(text);
  if (!m) return null;
  const a = parseTime(m[1]), b = parseTime(m[2]);
  return a && b && a !== b ? `${a}-${b}` : null;
}
export function inQuiet(u, hm) {
  if (!u.quiet || !/^\d\d:\d\d-\d\d:\d\d$/.test(u.quiet)) return false;
  const [a, b] = u.quiet.split('-');
  return a < b ? hm >= a && hm < b : hm >= a || hm < b;
}
export async function quietCommand(chat, user, text, d) {
  const arg = text.replace(/^\/\S+\s*/, '').trim();
  if (!arg) return d.tg.send(chat, user.quiet ? `Quiet hours are ${user.quiet.replace('-', ' to ')}. I will not message you then. Send /quiet off to remove them, or /quiet 22:00-05:00 to change them.` : 'Quiet hours are off. To stop messages during certain hours, send for example /quiet 22:00-05:00.');
  if (/^(off|none|clear)$/i.test(arg)) { await d.db.saveUser(chat, { quiet: null }); return d.tg.send(chat, 'Quiet hours removed.'); }
  const q = parseQuiet(arg);
  if (!q) return d.tg.send(chat, 'I could not read that. Send two times, for example /quiet 22:00-05:00, or /quiet off.');
  await d.db.saveUser(chat, { quiet: q });
  const clash = inQuiet({ quiet: q }, user.remind_time || '06:00');
  return d.tg.send(chat, `Quiet hours set: ${q.replace('-', ' to ')}. I will not message you then.${clash ? ` Your reminder time ${user.remind_time} falls inside them, so it will arrive when they end.` : ''}`);
}

/* ---------- fasting reminders ---------- */
export function hijri(date) {
  const [y, m, d] = date.split('-').map(Number);
  const o = {};
  for (const p of new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', { day: 'numeric', month: 'numeric', year: 'numeric', timeZone: 'UTC' }).formatToParts(new Date(Date.UTC(y, m - 1, d, 12)))) o[p.type] = p.value;
  return { m: Number(o.month), d: Number(o.day) };
}
// The Sunnah fasts a member can choose. Mondays and Thursdays, the White Days, Arafah and Tasu'a/Ashura are on unless the member turns them off;
// the six days of Shawwal and the fast of Dawud (one day on, one day off) are opt-in. The fast of Dawud is kept in the member's list with the
// day it counts from, as dawud@2026-12-31, so every place that asks about a fast knows which days are theirs.
export const FAST_TYPES = { mt: 'Mondays and Thursdays', white: 'the White Days (13th to 15th of each Hijri month)', arafah: 'the Day of Arafah', ashura: "Tasu'a and Ashura (9th and 10th of Muharram)", shawwal: 'six days of Shawwal', dawud: 'Ṣawm Dāwūd (one day on, one day off)' };
export const DAWUD = 'a day of Ṣawm Dāwūd';
export const dawudStart = (types) => { const x = (types || []).find((t) => /^dawud@\d{4}-\d{2}-\d{2}$/.test(t)); return x ? x.slice(6) : null; };
export const fastBase = (t) => String(t).split('@')[0];
export const FAST_DEFAULT = ['mt', 'white', 'arafah', 'ashura'];
export const fastTypesOf = (u) => (u && Array.isArray(u.fast_types) ? u.fast_types.filter((x) => (fastBase(x) === 'dawud' ? dawudStart([x]) : FAST_TYPES[x])) : FAST_DEFAULT);
const isShawwalDay = (date) => { const h = hijri(date); return h.m === 10 && h.d >= 2; };
// How many of the six days of Shawwal the log holds for the Shawwal that contains `date` or ended in the last 60 days.
export function shawwalCount(log, date) {
  const from = addDays(date, -59);
  return new Set((Array.isArray(log) ? log : []).filter((x) => x >= from && x <= date && isShawwalDay(x))).size;
}
// A Sunnah fast the next day, or null. Never Ramadan, Eid, or the days of tashreeq. `types` limits which fasts count; `log` lets the
// six days of Shawwal stop once six are logged.
export function fastKind(date, types = FAST_DEFAULT, log = null) {
  const h = hijri(date);
  if (h.m === 9 || (h.m === 10 && h.d === 1) || (h.m === 12 && h.d >= 10 && h.d <= 13)) return null;
  const on = new Set(types);
  const wd = new Date(date + 'T12:00:00Z').getUTCDay();
  const parts = [];
  // With the fast of Dawud on, the weekly and monthly fasts are named only when they fall on a fasting day, so the rest days stay rest days.
  // Arafah, Tasu'a and Ashura come once a year and are still mentioned.
  const start = dawudStart(types), mine = !!start && date >= start && daysBetween(start, date) % 2 === 0;
  if (start && !mine) for (const k of ['mt', 'white', 'shawwal']) on.delete(k);
  if (on.has('mt') && wd === 1) parts.push('a Monday');
  if (on.has('mt') && wd === 4) parts.push('a Thursday');
  if (on.has('white') && h.d >= 13 && h.d <= 15) parts.push(`one of the White Days (the ${h.d}th of the Hijri month)`);
  if (on.has('arafah') && h.m === 12 && h.d === 9) parts.push('the Day of Arafah (if you are not on Hajj)');
  if (on.has('ashura') && h.m === 1 && h.d === 9) parts.push("Tasu'a, the 9th of Muharram");
  if (on.has('ashura') && h.m === 1 && h.d === 10) parts.push('Ashura, the 10th of Muharram');
  if (on.has('shawwal') && isShawwalDay(date) && !(log && shawwalCount(log, date) >= 6)) parts.push('a day of Shawwal, for the six days of Shawwal');
  if (mine) parts.push(DAWUD);
  return parts.length ? parts.join(' and ') : null;
}
export const FRIENDS_LINE = 'You can now grow in deen with your friends by using our Ramadan and fasting companion.';
export async function fastingCommand(chat, user, d) {
  const on = user.fast !== true;
  await d.db.saveUser(chat, { fast: on });
  return d.tg.send(chat, on
    ? 'Fasting reminders are on. In the evening before a Sunnah fast (Mondays, Thursdays and the White Days), I will send a short reminder. Dates are calculated, so follow your local moon sighting if it differs. Send /fasting again to turn them off.\n\n' + FRIENDS_LINE + ' Send /fastfriends to invite a friend, or /ramadan for the Ramadan companion.'
    : 'Fasting reminders are off. Send /fasting to turn them on again.');
}

/* ---------- daily wird ---------- */
export async function wirdCommand(chat, user, d) {
  const { date } = localParts(user.tz, d.now);
  if (!user.wird) {
    await d.db.saveUser(chat, { state: 'wird_target', ctx: {} });
    return d.tg.send(chat, 'What is your daily wird? Keep it small and steady, for example "1 page of Qur\'an" or "10 minutes of dhikr". Type it in one line.');
  }
  const done = user.wird_last === date;
  return d.tg.send(chat, `Your wird: ${user.wird}\nStreak: ${days(user.wird_streak || 0)} (best ${days(user.wird_best || 0)})\nToday: ${done ? 'done' : 'not yet'}`,
    [...(done ? [] : [[['Mark done today', 'wd:done']]]), [['Change wird', 'wd:chg'], ['Turn off', 'wd:off']]]);
}
export async function wirdTarget(chat, user, text, d) {
  const t = text.replace(/\s+/g, ' ').trim().slice(0, 60);
  if (!t) return d.tg.send(chat, 'Type your wird in one line, for example 1 page of Qur\'an.');
  await d.db.saveUser(chat, { wird: t, wird_last: null, wird_streak: 0, state: 'idle', ctx: {} });
  return d.tg.send(chat, `Your wird is "${t}". Mark it done each day with /wird. After your check-in I will ask whether you have done it.`);
}
export async function wirdCallback(val, chat, user, d) {
  const { date } = localParts(user.tz, d.now);
  if (val === 'off') { await d.db.saveUser(chat, { wird: null, wird_last: null, wird_streak: 0 }); return d.tg.send(chat, 'Wird removed. Send /wird to set a new one.'); }
  if (val === 'chg') { await d.db.saveUser(chat, { state: 'wird_target', ctx: {} }); return d.tg.send(chat, 'Type your new wird in one line.'); }
  if (val !== 'done' || !user.wird) return d.tg.send(chat, 'That step has ended. Send /wird.');
  if (user.wird_last === date) return d.tg.send(chat, `Already marked today. Streak: ${days(user.wird_streak || 1)}.`);
  const streak = user.wird_last === addDays(date, -1) ? (user.wird_streak || 0) + 1 : 1;
  await d.db.saveUser(chat, { wird_last: date, wird_streak: streak, wird_best: Math.max(user.wird_best || 0, streak) });
  return d.tg.send(chat, `Wird marked. Streak: ${days(streak)}. May Allah accept it.`);
}
export async function wirdAsk(chat, user, date, d) {
  if (!user.wird || user.wird_last === date) return;
  await d.tg.send(chat, `Have you done your wird today?\n${user.wird}`, [[['Done', 'wd:done']]]);
}

/* ---------- book log ---------- */
export async function readCommand(chat, user, d) {
  const { date } = localParts(user.tz, d.now);
  const b = user.book_phase ? bookFor(user.book_phase, date) : null;
  if (!b) return d.tg.send(chat, 'Choose a book phase first with /books, then come back to log your reading.');
  const ym = date.slice(0, 7);
  const finished = user.book_read === ym;
  const note = user.book_note_ym === ym && user.book_note ? `\nYour takeaway: ${user.book_note}` : '';
  return d.tg.send(chat, `This month's book: ${b.title} by ${b.author}\n${finished ? 'You have finished it.' : 'Not finished yet.'}${note}\nBooks finished with Nuur: ${user.books_read || 0}`,
    [[...(finished ? [] : [['I finished it', 'rd:done']]), ['Add a takeaway', 'rd:note']]]);
}
export async function readCallback(val, chat, user, d) {
  const { date } = localParts(user.tz, d.now), ym = date.slice(0, 7);
  if (!user.book_phase) return d.tg.send(chat, 'Choose a book phase first with /books.');
  if (val === 'note') { await d.db.saveUser(chat, { state: 'takeaway', ctx: {} }); return d.tg.send(chat, 'Type one line you want to remember from this book.'); }
  if (val !== 'done') return d.tg.send(chat, 'That step has ended. Send /read.');
  if (user.book_read === ym) return d.tg.send(chat, 'Already marked as finished.');
  const n = (user.books_read || 0) + 1;
  await d.db.saveUser(chat, { book_read: ym, books_read: n });
  return d.tg.send(chat, `Marked as finished. Books finished with Nuur: ${n}. Send /read to add a takeaway.`);
}
export async function takeawayText(chat, user, text, d) {
  const t = text.replace(/\s+/g, ' ').trim().slice(0, 200);
  if (!t) return d.tg.send(chat, 'Type one line you want to remember.');
  const { date } = localParts(user.tz, d.now);
  await d.db.saveUser(chat, { book_note: t, book_note_ym: date.slice(0, 7), state: 'idle', ctx: {} });
  return d.tg.send(chat, 'Saved. Send /read to see it.');
}

/* ---------- kindness count ---------- */
export async function kindCommand(chat, user, d) {
  const ym = localParts(user.tz, d.now).date.slice(0, 7);
  const n = (user.kind_ym === ym ? user.kind_n || 0 : 0) + 1, total = (user.kind_total || 0) + 1;
  await d.db.saveUser(chat, { kind_ym: ym, kind_n: n, kind_total: total });
  return d.tg.send(chat, `Logged. May Allah accept it.\nGood deeds logged this month: ${n}. Total: ${total}.`);
}

/* ---------- simple on/off settings ---------- */
const TOGGLES = {
  '/goalcheck': ['goalcheck', 'Sunday goal check is on. On Sunday evenings I will ask whether your goals moved this week, if you have active goals. Send /goalcheck again to turn it off.', 'Sunday goal check is off. Send /goalcheck to turn it on again.', false],
  '/circlesummary': ['circlesum', 'Circle summary is on. Each evening I will tell you how many people in your circle have checked in. Send /circlesummary again to turn it off.', 'Circle summary is off. Send /circlesummary to turn it on again.', false],
  '/cards': ['cards', 'Milestone cards are on. At 7, 30, 100 and 365 days you get a card you can share.', 'Milestone cards are off. Send /cards to turn them on again.', true]
};
export async function toggleCommand(cmd, chat, user, d) {
  const [field, onMsg, offMsg, dflt] = TOGGLES[cmd];
  const cur = user[field] === undefined || user[field] === null ? dflt : user[field] === true;
  await d.db.saveUser(chat, { [field]: !cur });
  return d.tg.send(chat, !cur ? onMsg : offMsg);
}
export const FEATURE_COMMANDS = new Set(['/quiet', '/fasting', '/wird', '/read', '/kind', '/health', ...Object.keys(TOGGLES)]);

export async function featureCommand(cmd, text, chat, user, d) {
  if (!user.onboarded) return need(chat, d);
  switch (cmd) {
    case '/quiet': return quietCommand(chat, user, text, d);
    case '/fasting': return fastingCommand(chat, user, d);
    case '/wird': return wirdCommand(chat, user, d);
    case '/read': return readCommand(chat, user, d);
    case '/kind': return kindCommand(chat, user, d);
    case '/health': return healthCommand(chat, user, d);
    default: return toggleCommand(cmd, chat, user, d);
  }
}
export function featureState(state, text, chat, user, d) {
  if (state === 'wird_target') return wirdTarget(chat, user, text, d);
  if (state === 'takeaway') return takeawayText(chat, user, text, d);
  return null;
}

/* ---------- /health ---------- */
export async function healthCommand(chat, user, d) {
  const { date, hm } = localParts(user.tz, d.now);
  const lines = [
    `Reminder time: ${user.remind_prayer ? `after ${user.remind_prayer}` : user.remind_time}`,
    `Timezone: ${user.tz} (it is ${hm} there now)`,
    `Messages from Nuur: ${user.active === false ? 'stopped (send any message to resume)' : 'active'}`,
    `Last reminder sent: ${user.last_reminded || 'none yet'}`,
    `Evening message if you have not checked in: ${onOff(user.lastcall !== false)}`,
    `Quiet hours: ${user.quiet ? user.quiet.replace('-', ' to ') : 'off'}`,
    `Premium: ${isPremium(user, d.now) ? 'until ' + user.plan_until.slice(0, 10) : 'not active'}`,
    '',
    `Weekly review ${onOff(user.weekly !== false)}, niyyah ${onOff(user.niyyah === true)}, fasting reminders ${onOff(user.fast === true)}, Sunday goal check ${onOff(user.goalcheck === true)}, circle summary ${onOff(user.circlesum === true)}, milestone cards ${onOff(user.cards !== false)}.`,
    '',
    'If reminders do not make a sound: open this chat, tap the name at the top, and check Notifications are on and not muted. Then check your phone settings for Telegram and make sure battery saver is not blocking it. Send /time to change your reminder time.'
  ];
  void date;
  return d.tg.send(chat, lines.join('\n'));
}

/* ---------- milestone cards ---------- */
export const MILESTONES = [7, 30, 100, 365];
export function cardUrl(base, n, name) {
  return `${base}/card?d=${n}&n=${encodeURIComponent((name || '').slice(0, 24))}`;
}
export async function milestoneCard(chat, user, streak, d) {
  if (user.cards === false || !MILESTONES.includes(streak)) return;
  const base = d.siteUrl || 'https://nuur-bot.vercel.app';
  await d.tg.send(chat, `${days(streak)} in a row. Well done${user.name ? ', ' + user.name : ''}.\n\nHere is your card. Open it, save the image and share it if you like:\n${cardUrl(base, streak, user.name)}\n\nKnow someone who should start? Your invite link:\n${(d.botLink || 'https://t.me/NuurGrowthBot')}?start=ref_${chat}\n\nSend /cards to turn these off.`);
}

/* ---------- cron ---------- */
export function featuresDue(u, now) {
  if (u.fast !== true && u.goalcheck !== true && u.circlesum !== true) return false;
  const { hm, wd } = localParts(u.tz, now);
  return (u.fast === true && hm >= '19:00' && hm < '22:00') || (u.goalcheck === true && wd === 'Sun' && hm >= '18:00' && hm < '20:00') || (u.circlesum === true && !!u.circle_id && hm >= '20:00' && hm < '22:00');
}
export async function featuresCron(u, { db, tg, now }) {
  let sent = 0;
  const { date, hm, wd } = localParts(u.tz, now);
  if (u.fast === true && hm >= '19:00' && hm < '22:00') {
    const tomorrow = addDays(date, 1), kind = fastKind(tomorrow, fastTypesOf(u), u.fast_log);
    if (kind && (await db.claim(u.chat_id, 'last_fast', tomorrow))) {
      try { await tg.send(u.chat_id, `Tomorrow is ${kind}, a Sunnah day to fast.${/Shawwal/.test(kind) ? ` Six days of Shawwal logged so far: ${shawwalCount(u.fast_log, date)} of 6.` : ''} Do you intend to fast?`, [[['Yes, I am fasting', 'fs:yes'], ['Not tomorrow', 'fs:no']]]); sent++; }
      catch (e) { await db.saveUser(u.chat_id, { last_fast: u.last_fast ?? null }).catch(() => {}); throw e; }
    }
  }
  if (u.goalcheck === true && wd === 'Sun' && hm >= '18:00' && hm < '20:00') {
    const goals = (await db.listGoals(u.chat_id)).filter((g) => g.status === 'active');
    if (goals.length && (await db.claim(u.chat_id, 'last_goalcheck', date))) {
      try { await tg.send(u.chat_id, `Weekly goal check${u.name ? ', ' + u.name : ''}. Did you move your goals forward this week?`, [[['Yes', 'gc:yes'], ['Partly', 'gc:partly'], ['No', 'gc:no']]]); sent++; }
      catch (e) { await db.saveUser(u.chat_id, { last_goalcheck: u.last_goalcheck ?? null }).catch(() => {}); throw e; }
    }
  }
  if (u.circlesum === true && u.circle_id && hm >= '20:00' && hm < '22:00') {
    const members = await db.listCircleMembers(u.circle_id);
    if (members.length > 1 && (await db.claim(u.chat_id, 'last_circlesum', date))) {
      try {
        let n = 0;
        for (const m of members) if (await db.getCheckin(m.chat_id, localParts(m.tz || u.tz, now).date)) n++;
        const c = await db.getCircle(u.circle_id);
        const mine = await db.getCheckin(u.chat_id, date);
        await tg.send(u.chat_id, `${c && c.name ? `"${c.name}"` : 'Your circle'} tonight: ${n} of ${members.length} have checked in today.${mine ? '' : '\n\nYou are still to check in. Send /checkin.'}`);
        sent++;
      } catch (e) { await db.saveUser(u.chat_id, { last_circlesum: u.last_circlesum ?? null }).catch(() => {}); throw e; }
    }
  }
  return sent;
}

export const GOALCHECK_REPLY = {
  yes: 'Well done. Keep the same pace this week.',
  partly: 'Progress counts. Pick one goal and name its next small step.',
  no: 'That is fine. Choose the smallest next step for one goal and do it tomorrow. /goals shows them.'
};
export async function fastCallback(val, chat, user, d) {
  if (val === 'no') return d.tg.send(chat, 'Noted. Send /fasting to turn these reminders off.');
  if (val !== 'yes' || !user.last_fast) return d.tg.send(chat, 'That step has ended.');
  if (user.fast_yes === user.last_fast) return d.tg.send(chat, 'Already marked. Make your niyyah tonight.');
  const n = (user.fasts || 0) + 1;
  await d.db.saveUser(chat, { fast_yes: user.last_fast, fasts: n });
  return d.tg.send(chat, `Barakallahu feek. Make your niyyah tonight and eat suhoor.\nSunnah fasts marked with Nuur: ${n}.`);
}
export async function goalCheckCallback(val, chat, d) {
  return d.tg.send(chat, GOALCHECK_REPLY[val] || 'That step has ended.');
}
