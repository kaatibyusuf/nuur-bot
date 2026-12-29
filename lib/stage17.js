// Stage 17: shareable streak card, weekly focus, evening close-out time, private journal, Qur'an pages log,
// CSV export and owner retention stats.
import { fileURLToPath } from 'node:url';
import { khatmText } from './stage19.js';
import { Resvg } from '@resvg/resvg-js';
import { localParts, addDays, computeStreak, days, parseTime } from './util.js';
import { withFreezes } from './extras.js';
import { readingStats } from './growth.js';

export { FONT_FILES };
export const STAGE17_COMMANDS = new Set(['/share', '/focus', '/closeouttime', '/journal', '/quran', '/exportcsv']);
const need = (chat, d) => d.tg.send(chat, 'Finish setup first. Send /start.');
const argOf = (text) => text.replace(/^\/\S+\s*/, '').replace(/[ \t]+/g, ' ').trim();

/* ---------- shareable streak card (PNG) ---------- */
const FONT_FILES = ['600', '700', '800'].map((w) => fileURLToPath(new URL(`./fonts/lex-latin-${w}.ttf`, import.meta.url)));
const esc = (s) => String(s).replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#39;' }[c]));
// Nuur's mark on its tile, for the foot of every card.
export const logoTile = (y, tile) => `<rect x="92" y="${y}" width="84" height="84" rx="19" fill="${tile}"/><g transform="translate(110.5 ${y + 21}) scale(0.2833)" fill="none" stroke-width="30"><path d="M151 100V0" stroke="#F0A92A"/><path d="M15 148V49A34 34 0 0 1 83 49V99A34 34 0 0 0 151 99" stroke="#FFF3D1"/></g>`;
export function cardSvg(n, name) {
  const nm = esc((name || '').slice(0, 24));
  const size = String(n).length >= 4 ? 220 : String(n).length === 3 ? 260 : 320;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350" viewBox="0 0 1080 1350">
<rect width="1080" height="1350" fill="#1B6B67"/>
<path d="M0 1350V1250L180 1190L360 1260L560 1170L780 1255L940 1185L1080 1250V1350Z" fill="#0F4744"/>
<path d="M0 1350V1295L240 1250L460 1300L680 1255L900 1300L1080 1270V1350Z" fill="#0B3836"/>
<circle cx="880" cy="320" r="80" fill="#F0A92A"/><circle cx="880" cy="320" r="42" fill="#D9951C"/>
<text x="92" y="150" font-family="Lexend" font-weight="700" font-size="48" fill="#0E1A2B">Nuur, daily:</text>
<text x="84" y="${size > 260 ? 560 : 540}" font-family="Lexend" font-weight="800" font-size="${size}" fill="#FFFFFF">${n}</text>
<text x="92" y="700" font-family="Lexend" font-weight="800" font-size="104" fill="#FFFFFF">${n === 1 ? 'day in a row' : 'days in a row'}</text>
${nm ? `<text x="92" y="820" font-family="Lexend" font-weight="600" font-size="64" fill="#F0A92A">${nm}</text>` : ''}
<text x="92" y="920" font-family="Lexend" font-weight="600" font-size="44" fill="#FFFFFF">One minute a day. One priority at a time.</text>
${logoTile(1130, '#0E1A2B')}
<text x="198" y="1190" font-family="Lexend" font-weight="800" font-size="54" fill="#FFFFFF">Nuur</text>
<text x="988" y="1190" text-anchor="end" font-family="Lexend" font-weight="600" font-size="34" fill="#FFFFFF">t.me/NuurGrowthBot</text>
</svg>`;
}
export function renderSvgPng(svg) {
  const r = new Resvg(svg, { font: { fontFiles: FONT_FILES, loadSystemFonts: false, defaultFontFamily: 'Lexend' } });
  return r.render().asPng();
}
export function renderCard(n, name) {
  const r = new Resvg(cardSvg(n, name), { font: { fontFiles: FONT_FILES, loadSystemFonts: false, defaultFontFamily: 'Lexend' } });
  return r.render().asPng();
}
async function shareCommand(chat, user, d) {
  const { date } = localParts(user.tz, d.now);
  const list = await d.db.listDays(chat);
  const s = computeStreak(withFreezes(list, user), date).current;
  if (s < 1) return d.tg.send(chat, 'Your card shows your streak, so check in first. Send /checkin.');
  const link = `${d.botLink || 'https://t.me/NuurGrowthBot'}?start=ref_${chat}`;
  const caption = `${days(s)} in a row on Nuur.\nJoin me: ${link}`;
  if (!d.tg.photo) return d.tg.send(chat, caption);
  return d.tg.photo(chat, renderCard(s, user.name), caption);
}

/* ---------- weekly focus ---------- */
export function weekStart(date) {
  const dt = new Date(date + 'T00:00:00Z');
  return addDays(date, -((dt.getUTCDay() + 6) % 7));
}
// The focus for the week that `date` falls in, or ''.
export function focusFor(user, date) {
  return user && user.focus && user.focus_week === weekStart(date) ? user.focus : '';
}
export const focusLine = (user, date) => { const f = focusFor(user, date); return f ? `This week's focus: ${f}` : ''; };
async function focusCommand(chat, user, text, d) {
  const { date } = localParts(user.tz, d.now);
  const arg = argOf(text);
  if (!arg) {
    const f = focusFor(user, date);
    return d.tg.send(chat, f ? `This week's focus: ${f}\n\nI show it when you check in and in your Friday review. Send /focus clear to remove it, or /focus new words to change it.` : 'You have no focus for this week. Pick one theme, for example /focus Finish my thesis chapter. I will show it each time you check in until Sunday night.');
  }
  if (/^(clear|off|none)$/i.test(arg)) { await d.db.saveUser(chat, { focus: null, focus_week: null }); return d.tg.send(chat, 'Focus cleared.'); }
  const f = arg.slice(0, 100);
  await d.db.saveUser(chat, { focus: f, focus_week: weekStart(date) });
  return d.tg.send(chat, `This week's focus is set: ${f}\n\nIt stays until Sunday night.`);
}

/* ---------- evening close-out time ---------- */
async function closeoutTimeCommand(chat, user, text, d) {
  const arg = argOf(text);
  if (!arg) return d.tg.send(chat, `Your evening question arrives from ${user.closeout_time || '20:00'}, for about two hours. Change it with /closeouttime 21:00 (any time from 16:00 to 22:00), or /closeouttime reset.`);
  if (/^reset$/i.test(arg)) { await d.db.saveUser(chat, { closeout_time: null }); return d.tg.send(chat, 'Back to the default, from 20:00.'); }
  const t = parseTime(arg);
  if (!t || t < '16:00' || t > '22:00') return d.tg.send(chat, 'Send a time from 16:00 to 22:00, for example /closeouttime 21:00.');
  await d.db.saveUser(chat, { closeout_time: t });
  return d.tg.send(chat, `Done. I will ask about your priority from ${t}. Send /closeout to turn the question off.`);
}

/* ---------- private journal ---------- */
export const JOURNAL_MAX = 60;
async function journalCommand(chat, user, text, d) {
  const { date } = localParts(user.tz, d.now);
  const arg = text.replace(/^\/\S+[ \t]*/, '').trim();
  const list = Array.isArray(user.journal) ? user.journal : [];
  if (/^clear$/i.test(arg)) { await d.db.saveUser(chat, { journal: [] }); return d.tg.send(chat, 'Your journal has been cleared.'); }
  if (!arg) {
    if (!list.length) return d.tg.send(chat, 'Your journal is empty. Write an entry with /journal and your words, for example /journal Today I finally started the chapter. Entries are private to you.');
    return d.tg.send(chat, 'Your last entries:\n\n' + list.slice(-5).reverse().map((e) => `${e.d}\n${e.t}`).join('\n\n') + `\n\n${list.length} saved. /journal clear erases them all. /export includes them.`);
  }
  const next = [...list, { d: date, t: arg.slice(0, 600) }].slice(-JOURNAL_MAX);
  await d.db.saveUser(chat, { journal: next });
  return d.tg.send(chat, `Saved to your journal (${next.length} entries). Only you can see it.`);
}

/* ---------- Qur'an pages log ---------- */
const QROWS = [[['+1 page', 'qr:1'], ['+2', 'qr:2'], ['+5', 'qr:5']], [['Undo today', 'qr:reset']]];
const qText = (user, date) => {
  const s = readingStats(user.quran_log, date);
  return `Today: ${s.today} page${s.today === 1 ? '' : 's'}\nThis month: ${s.month} pages over ${days(s.daysRead)}\nQur'an streak: ${days(s.streak)}`;
};
async function addQuran(chat, user, n, d) {
  const { date } = localParts(user.tz, d.now);
  const log = { ...(user.quran_log || {}) };
  log[date] = Math.min(604, (log[date] || 0) + n);
  const keep = Object.keys(log).sort().slice(-62);
  const trimmed = Object.fromEntries(keep.map((k) => [k, log[k]]));
  await d.db.saveUser(chat, { quran_log: trimmed });
  { const u2 = { ...user, quran_log: trimmed }; const kh = khatmText(u2, date); return d.tg.send(chat, `Logged ${n} page${n === 1 ? '' : 's'}. May Allah accept it.\n\n${qText(u2, date)}${kh ? '\n\n' + kh : ''}`, QROWS); }
}
async function quranCommand(chat, user, text, d) {
  const arg = argOf(text);
  if (!arg) { const dt = localParts(user.tz, d.now).date, kh = khatmText(user, dt); return d.tg.send(chat, `${qText(user, dt)}${kh ? '\n\n' + kh : ''}\n\nLog pages with the buttons, or send /quran 3.`, QROWS); }
  const n = /^\d{1,3}$/.test(arg) ? parseInt(arg, 10) : 0;
  if (n < 1 || n > 604) return d.tg.send(chat, 'Send a number of pages between 1 and 604, for example /quran 3.');
  return addQuran(chat, user, n, d);
}
export async function quranCallback(val, chat, user, d) {
  if (val === 'reset') {
    const { date } = localParts(user.tz, d.now);
    const log = { ...(user.quran_log || {}) };
    delete log[date];
    await d.db.saveUser(chat, { quran_log: log });
    return d.tg.send(chat, `Today's pages cleared.\n\n${qText({ ...user, quran_log: log }, date)}`, QROWS);
  }
  const n = parseInt(val, 10);
  if (![1, 2, 5].includes(n)) return d.tg.send(chat, 'That step has ended. Send /quran.');
  return addQuran(chat, user, n, d);
}

/* ---------- CSV export ---------- */
const cell = (v) => {
  let s = v == null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // stop spreadsheets running a cell as a formula
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
};
export function buildCsv(rows) {
  const head = 'date,mood,priority,yesterday_done,evening_closeout';
  return '\ufeff' + [head, ...rows.map((r) => [r.day, r.mood, r.priority, r.prev_done, r.closeout].map(cell).join(','))].join('\r\n') + '\r\n';
}
async function csvCommand(chat, user, d) {
  const rows = await d.db.listCheckins(chat);
  if (!rows.length) return d.tg.send(chat, 'You have no check-ins yet.');
  if (!d.tg.document) return d.tg.send(chat, 'File export is not available right now. Send /export for text.');
  return d.tg.document(chat, Buffer.from(buildCsv(rows), 'utf8'), `nuur-checkins-${localParts(user.tz, d.now).date}.csv`, `${rows.length} check-ins. Open it in Excel or Google Sheets.`);
}

/* ---------- routing ---------- */
export async function stage17Command(cmd, text, chat, user, d) {
  if (!user.onboarded) return need(chat, d);
  switch (cmd) {
    case '/share': return shareCommand(chat, user, d);
    case '/focus': return focusCommand(chat, user, text, d);
    case '/closeouttime': return closeoutTimeCommand(chat, user, text, d);
    case '/journal': return journalCommand(chat, user, text, d);
    case '/quran': return quranCommand(chat, user, text, d);
    default: return csvCommand(chat, user, d);
  }
}

/* ---------- owner retention (admin only) ---------- */
// rows: [{chat_id, day}] over the window. Cohort = members whose first check-in in the window falls in the last 30 days.
export function retention(rows, today) {
  const by = new Map();
  for (const r of rows) { if (!by.has(r.chat_id)) by.set(r.chat_id, new Set()); by.get(r.chat_id).add(r.day); }
  const cutoff = addDays(today, -30);
  let n1 = 0, k1 = 0, n7 = 0, k7 = 0, n14 = 0, once = 0, few = 0, cohort = 0;
  for (const set of by.values()) {
    const ds = [...set].sort();
    const first = ds[0];
    if (first < cutoff) continue;
    cohort++;
    const age = Math.round((new Date(today) - new Date(first)) / 86400000);
    if (age >= 1) { n1++; if (set.has(addDays(first, 1))) k1++; }
    if (age >= 7) { n7++; if (ds.some((x) => x >= addDays(first, 7))) k7++; }
    if (age >= 14) { n14++; if (ds.length === 1) once++; else if (ds.length <= 3) few++; }
  }
  const pct = (a, b) => (b ? Math.round((a / b) * 100) + '%' : 'n/a');
  return { cohort, d1: pct(k1, n1), d1n: n1, d7: pct(k7, n7), d7n: n7, once: pct(once, n14), few: pct(few, n14), n14 };
}
export async function retentionCommand(chat, d) {
  if (!d.admin || chat !== d.admin) return false;
  if (!d.db.checkinRows) { await d.tg.send(chat, 'Retention needs database support that is not available.'); return true; }
  const today = localParts('Africa/Lagos', d.now).date;
  const r = retention(await d.db.checkinRows(addDays(today, -75), today), today);
  await d.tg.send(chat, [
    `Retention, members whose first check-in was in the last 30 days (${r.cohort})`,
    '',
    `Day 1: ${r.d1} came back the next day (of ${r.d1n})`,
    `Day 7: ${r.d7} checked in again a week or more later (of ${r.d7n})`,
    `Of members 14+ days in (${r.n14}): ${r.once} checked in once, ${r.few} two or three times`,
    '',
    'A check-in before 75 days ago is not seen, so a long-lost member who returns counts as new.'
  ].join('\n'));
  return true;
}
