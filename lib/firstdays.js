// Stage 25: the first three days. Most members who stop, stop before their fourth check-in, so this file looks after that stretch:
// 1. a short progress note after check-ins 1, 2 and 3, with a card at the third,
// 2. a reminder of its own before the first, second and third check-in,
// 3. one message, once, to someone who pressed Start and left setup halfway.
import { localParts, daysBetween } from './util.js';
import { langOf } from './i18n.js';
import { cardFrame, cardLine } from './stage22.js';
import { renderSvgPng } from './stage17.js';
import { dashboardLink, linkButton, LINK_MINUTES } from './web.js';

const first = (name) => String(name || '').trim().split(/\s+/)[0].slice(0, 20);
const comma = (name) => (first(name) ? `, ${first(name)}` : '');

/* ---------- after a check-in ---------- */
export function pathNote(count, name) {
  if (count === 1) return `● ○ ○  1 of 3\n\nYou have started${comma(name)}. The next one is the one that matters most, so keep it small.`;
  if (count === 2) return `● ● ○  2 of 3\n\nYou came back${comma(name)}. One more and your first three are done.`;
  if (count === 3) return `● ● ●  3 of 3\n\nYour first three are done${comma(name)}. From here it is the same small step: one priority, one minute.\n\nSend /guide when you want to see what else Nuur can do.`;
  return null;
}
export function threeSvg(name) {
  const n = first(name);
  const dots = [0, 1, 2].map((i) => `<circle cx="${152 + i * 170}" cy="300" r="60" fill="#F6CB5B"/><path d="M${126 + i * 170} 302l18 18 34-38" fill="none" stroke="#0E1A2B" stroke-width="13" stroke-linecap="round" stroke-linejoin="round"/>`).join('');
  return cardFrame('My first three', dots + cardLine(560, '3 check-ins', 140) + cardLine(690, 'done.', 140) + (n ? cardLine(800, n, 64, '#F6CB5B', 700) : '') + cardLine(910, 'One priority. One minute.', 48, '#F7F2E7', 600), 'Start yours today.');
}
export async function afterFirstThree(chat, user, count, { db, tg, now }) {
  const text = pathNote(count, user.name);
  if (!text) return false;
  if (count === 1) { // a new member's own page has something on it from this moment
    let url = null;
    try { url = await dashboardLink(chat, { db, now }); } catch { /* the note still goes out without the button */ }
    if (url) { await tg.send(chat, `${text}\n\nYou now have a page of your own on the website. The button works for ${LINK_MINUTES} minutes, and /dashboard gets you a new one any time.`, undefined, linkButton(url)); return true; }
  }
  if (count === 3 && user.cards !== false && tg.photo) {
    try { await tg.photo(chat, renderSvgPng(threeSvg(user.name)), text); return true; } catch (e) { if (e.code === 403) throw e; }
  }
  await tg.send(chat, text);
  return true;
}

/* ---------- the reminder before check-ins 1, 2 and 3 ---------- */
// Days after joining on which someone with no check-in yet gets the special wording. On other days the usual reminder goes out.
const NEVER_DAYS = [1, 3, 7, 14, 30];
// Returns the text, or null to use the usual reminder. Members who chose another language keep their translated reminder.
export async function firstReminder(u, prev, gap, prompt, date, { db }) {
  if (langOf(u) !== 'en') return null;
  if (!prev) {
    if (!u.created_at) return null;
    const age = daysBetween(localParts(u.tz, new Date(u.created_at)).date, date);
    return NEVER_DAYS.includes(age) ? `Your first check-in is still waiting${comma(u.name)}.\n\nSay how you feel from 1 to 5, then name one thing that matters today. It takes about a minute.` : null;
  }
  if (gap > 2) return null;
  const n = (await db.listDays(u.chat_id)).length;
  if (n === 1) return `Time for check-in 2 of 3${comma(u.name)}.\n\n${gap === 2 ? 'Yesterday slipped by, and that is fine. ' : ''}One small thing is enough today.\n\nToday's prompt: ${prompt}`;
  if (n === 2) return `Time for check-in 3 of 3${comma(u.name)}.\n\n${gap === 2 ? 'Yesterday slipped by, and that is fine. ' : ''}This one completes your first three.\n\nToday's prompt: ${prompt}`;
  return null;
}

/* ---------- setup left halfway ---------- */
export const SETUP_AFTER_HOURS = 3;
export const SETUP_MAX_DAYS = 45;
const SETUP_PER_RUN = 25;
export const setupText = (name) => `You are almost set up${comma(name)}.\n\nTwo quick answers, then your first check-in. The whole thing takes about a minute.`;
export async function runSetupNudges({ db, tg, now }) {
  if (!db.listUnfinishedSetups) return 0;
  let sent = 0;
  for (const u of await db.listUnfinishedSetups()) {
    if (sent >= SETUP_PER_RUN) break;
    if (!u.created_at || u.last_setup_nudge) continue;
    const hours = (now.getTime() - Date.parse(u.created_at)) / 3600000;
    if (hours < SETUP_AFTER_HOURS || hours > SETUP_MAX_DAYS * 24) continue;
    const { date, hm } = localParts(u.tz || 'Africa/Lagos', now);
    if (hm < '09:00' || hm >= '21:00') continue;
    const fresh = await db.getUser(u.chat_id);
    if (!fresh || fresh.onboarded || !(await db.claim(u.chat_id, 'last_setup_nudge', date))) continue;
    try { await tg.send(u.chat_id, setupText(u.name), [[['Finish setup', 'su:go']]]); sent++; }
    catch (e) { await db.saveUser(u.chat_id, e.code === 403 ? { active: false } : { last_setup_nudge: null }).catch(() => {}); }
  }
  return sent;
}
