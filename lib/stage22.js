// Stage 22: share cards. The bot makes a picture worth sending: a fasting invitation, a 7-day dare and a Ramadan wrapped.
// Every card goes only to the member, who chooses whether to forward it. Invitations carry no numbers; the wrapped card does,
// so it comes with a short note that sharing is the member's choice. Links carry a source tag (ref_src) so each card can be counted.
import { localParts, addDays } from './util.js';
import { renderSvgPng } from './stage17.js';
import { ramadanDay } from './stage21.js';
import { fastTopic } from './stage23.js';

export const STAGE22_COMMANDS = new Set(['/fastinvite', '/dare', '/ramadanwrapped', '/sharecards']);
const esc = (s) => String(s).replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#39;' }[c]));
const gate = async (chat, user, d) => { if (!user.onboarded) { await d.tg.send(chat, 'Finish setup first. Send /start.'); return false; } return true; };
const BOT = (d) => d.botLink || 'https://t.me/NuurGrowthBot';

/* ---------- card frame (flat Nuur colours, same family as the streak card) ---------- */
function frame(kicker, lines, foot) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350" viewBox="0 0 1080 1350">
<rect width="1080" height="1350" fill="#0E1A2B"/>
<text x="92" y="170" font-family="Lexend" font-weight="600" font-size="46" fill="#F6CB5B">${esc(kicker)}</text>
${lines}
<rect x="92" y="1040" width="896" height="4" fill="#12706A"/>
<text x="92" y="1120" font-family="Lexend" font-weight="600" font-size="42" fill="#F7F2E7">${esc(foot)}</text>
<rect x="92" y="1170" width="84" height="84" rx="20" fill="#12706A"/>
<path d="M114 1230V1210A20 20 0 0 1 154 1210V1230" fill="none" stroke="#F7F2E7" stroke-width="8" stroke-linecap="round"/>
<circle cx="134" cy="1214" r="6" fill="#F6CB5B"/>
<text x="198" y="1230" font-family="Lexend" font-weight="800" font-size="54" fill="#F7F2E7">Nuur</text>
<text x="988" y="1230" text-anchor="end" font-family="Lexend" font-weight="600" font-size="34" fill="#F7F2E7">t.me/NuurGrowthBot</text>
</svg>`;
}
const L = (y, text, size, fill = '#F7F2E7', w = 800) => `<text x="92" y="${y}" font-family="Lexend" font-weight="${w}" font-size="${size}" fill="${fill}">${esc(text)}</text>`;
const who = (name) => String(name || '').trim().split(/\s+/)[0].slice(0, 20);

// The line under the name on an invitation for a particular Sunnah fast.
const TOPIC_LINE = { mt: 'Mondays and Thursdays.', white: 'The White Days.', arafah: 'The Day of Arafah.', ashura: "Tasu'a and Ashura.", shawwal: 'Six days of Shawwal.' };
const TOPIC_ASK = { mt: 'fasting Mondays and Thursdays', white: 'fasting the White Days', arafah: 'fasting the Day of Arafah', ashura: "fasting Tasu'a and Ashura", shawwal: 'fasting the six days of Shawwal' };
export function inviteSvg(name, ramadan, topic = null) {
  const n = who(name);
  const second = topic && TOPIC_LINE[topic] ? TOPIC_LINE[topic] : ramadan ? 'Keep each other going.' : 'Mondays, Thursdays and the White Days.';
  return frame(ramadan && !topic ? 'Ramadan, together' : 'Sunnah fasts, together',
    L(430, 'Fast with', 150) + L(580, 'me.', 150) +
    (n ? L(720, n, 72, '#F6CB5B', 700) : '') +
    L(840, second, 44, '#F7F2E7', 600) +
    L(910, 'Make the niyyah together.', 44, '#F7F2E7', 600),
    'One tap to join me.');
}
export function dareSvg(name) {
  const n = who(name);
  return frame('A 7-day dare',
    L(420, '7 days.', 170) + L(580, 'One check-in', 110) + L(700, 'a day.', 110) +
    (n ? L(810, n, 64, '#F6CB5B', 700) : '') +
    L(910, 'Can you keep up with me?', 48, '#F7F2E7', 600),
    'Takes one minute a day.');
}
export function wrappedRamadanSvg(s, name) {
  const n = who(name);
  return frame('Ramadan wrapped',
    L(470, String(s.fasts), 230) + L(570, s.fasts === 1 ? 'fast kept' : 'fasts kept', 80) +
    (n ? L(650, n, 54, '#F6CB5B', 700) : '') +
    L(770, `Longest run: ${s.longest} day${s.longest === 1 ? '' : 's'}`, 52, '#F7F2E7', 700) +
    L(845, `Days of Ramadan: ${s.span}`, 52, '#F7F2E7', 700) +
    (s.checkins ? L(920, `Check-ins in Ramadan: ${s.checkins}`, 52, '#F7F2E7', 700) : '') +
    L(1000, 'May Allah accept it.', 44, '#F6CB5B', 600),
    'Grow in deen with friends.');
}

/* ---------- Ramadan span and stats ---------- */
// The first and last local dates of the Ramadan that ended on or just before `date` (or is running), found by scanning back.
export function ramadanSpan(user, date) {
  let to = null, from = null;
  for (let i = 0; i <= 62; i++) {
    const x = addDays(date, -i);
    if (ramadanDay(user, x)) { if (!to) to = x; from = x; } else if (to) break;
  }
  return to ? { from, to, len: ramadanDay(user, to) } : null;
}
export function longestRun(dates) {
  const s = [...new Set(dates)].sort();
  let best = 0, run = 0, prev = null;
  for (const x of s) { run = prev && addDays(prev, 1) === x ? run + 1 : 1; best = Math.max(best, run); prev = x; }
  return best;
}
export function ramadanStats(user, date, checkinDays = []) {
  const sp = ramadanSpan(user, date);
  if (!sp) return null;
  const log = (Array.isArray(user.fast_log) ? user.fast_log : []).filter((x) => x >= sp.from && x <= sp.to);
  const span = Math.round((Date.parse(sp.to + 'T00:00:00Z') - Date.parse(sp.from + 'T00:00:00Z')) / 86400000) + 1;
  return { from: sp.from, to: sp.to, span, fasts: log.length, longest: longestRun(log), checkins: checkinDays.filter((x) => x >= sp.from && x <= sp.to).length };
}

/* ---------- commands ---------- */
async function send(d, chat, svg, caption) {
  if (!d.tg.photo) return d.tg.send(chat, caption);
  return d.tg.photo(chat, renderSvgPng(svg), caption);
}
async function inviteCommand(chat, user, text, d) {
  if (!(await gate(chat, user, d))) return;
  const { date } = localParts(user.tz, d.now);
  const word = String(text || '').replace(/^\/\S+[ \t]*/, '').trim();
  const topic = word ? fastTopic(word) : null;
  if (word && !topic) return d.tg.send(chat, 'Send /fastinvite for a general invitation, or name the fast: /fastinvite mondays, /fastinvite white, /fastinvite arafah, /fastinvite ashura, /fastinvite shawwal.');
  const ram = !topic && !!ramadanDay(user, date);
  const link = `${BOT(d)}?start=fb_${chat}`;
  await send(d, chat, inviteSvg(user.name, ram, topic), `${topic ? `Will you join me ${TOPIC_ASK[topic]}` : ram ? 'Fasting Ramadan together' : 'Fasting the Sunnah days together'}? Join me on Nuur. We see only whether each other fasted.\n${link}`);
  return d.tg.send(chat, 'Forward the picture above to a friend or post it as your status. The link joins them to you as fasting buddies. It shows no numbers about you.');
}
async function dareCommand(chat, user, d) {
  if (!(await gate(chat, user, d))) return;
  const link = `${BOT(d)}?start=ref_${chat}_dare`;
  await send(d, chat, dareSvg(user.name), `I am checking in on Nuur every day for 7 days. Can you keep up with me?\n${link}`);
  return d.tg.send(chat, 'Forward the picture above to a friend. When they check in 3 days in a row, you both earn a bonus streak freeze.');
}
async function wrappedCommand(chat, user, d) {
  if (!(await gate(chat, user, d))) return;
  const { date } = localParts(user.tz, d.now);
  const sp = ramadanSpan(user, date);
  const days = sp ? (await d.db.listCheckinsBetween(chat, sp.from, sp.to)).map((c) => c.day) : [];
  const s = ramadanStats(user, date, days);
  if (!s || !s.fasts) return d.tg.send(chat, 'There are no fasts logged for Ramadan yet. Mark them with /fastlog, or with the buttons in the evening Ramadan message.');
  const link = `${BOT(d)}?start=ref_${chat}_wrap`;
  await send(d, chat, wrappedRamadanSvg(s, user.name), `My Ramadan on Nuur: ${s.fasts} fast${s.fasts === 1 ? '' : 's'} kept, longest run ${s.longest} day${s.longest === 1 ? '' : 's'}. May Allah accept it from all of us.\n${link}`);
  return d.tg.send(chat, 'This card shows your own numbers. Share it only if it helps someone else begin, and keep your intention for Allah. It stays private if you do not forward it.');
}
async function listCommand(chat, user, d) {
  if (!(await gate(chat, user, d))) return;
  return d.tg.send(chat, 'Cards you can send to friends. Each one is made only for you and goes nowhere unless you forward it.\n\n/fastinvite - invite a friend to fast with you. No numbers on it. Name a fast to invite them to it: /fastinvite mondays, white, arafah, ashura or shawwal.\n/dare - a 7-day check-in dare. You both earn a streak freeze when they check in 3 days running.\n/ramadanwrapped - your Ramadan in one picture, after Ramadan.\n/share - your streak card.');
}
export async function stage22Command(cmd, text, chat, user, d) {
  if (!user) return d.tg.send(chat, 'Finish setup first. Send /start.');
  switch (cmd) {
    case '/fastinvite': return inviteCommand(chat, user, text, d);
    case '/dare': return dareCommand(chat, user, d);
    case '/ramadanwrapped': return wrappedCommand(chat, user, d);
    case '/sharecards': return listCommand(chat, user, d);
    default: return null;
  }
}

/* ---------- Eid morning: offer the Ramadan wrapped once ---------- */
export async function stage22Cron(u, { db, tg, now }) {
  try {
    if (!u.onboarded || u.active === false || !u.ramadan) return 0;
    const { date, hm } = localParts(u.tz, now);
    if (hm < '09:00' || hm >= '12:00' || ramadanDay(u, date) || !ramadanDay(u, addDays(date, -1))) return 0;
    if (!Array.isArray(u.fast_log) || !u.fast_log.length) return 0;
    if (!(await db.claim(u.chat_id, 'last_wrapped', date))) return 0;
    await tg.send(u.chat_id, 'Eid Mubarak. Taqabbalallahu minna wa minkum.\nYour Ramadan wrapped is ready. Send /ramadanwrapped to see it and send it to a friend if you wish.');
    return 1;
  } catch { return 0; }
}
