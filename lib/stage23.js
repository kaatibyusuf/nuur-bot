// Stage 23: Sunnah fasts beyond Ramadan. One place to choose which Sunnah fasts Nuur reminds you of (/sunnahfasts):
// Mondays and Thursdays, the White Days, the Day of Arafah, Tasu'a and Ashura, and the six days of Shawwal.
// The evening reminder, the one-tap "I am fasting", the fast log and fasting buddies all come from stages 21 and 22; this stage adds the choice,
// the calendar of what is coming, the Shawwal count, and invitations for a particular fast (/fastinvite mondays).
import { localParts, addDays } from './util.js';
import { hijri, fastKind, fastTypesOf, shawwalCount, FAST_TYPES, FAST_DEFAULT } from './features.js';

export const STAGE23_COMMANDS = new Set(['/sunnahfasts', '/fastplan']);
const ALIAS = {
  mt: 'mt', monday: 'mt', mondays: 'mt', thursday: 'mt', thursdays: 'mt', weekly: 'mt', mondaythursday: 'mt',
  white: 'white', whitedays: 'white', bid: 'white', ayyamulbid: 'white',
  arafah: 'arafah', arafat: 'arafah',
  ashura: 'ashura', ashuraa: 'ashura', tasua: 'ashura', tasuaashura: 'ashura', muharram: 'ashura',
  shawwal: 'shawwal', six: 'shawwal', sixshawwal: 'shawwal'
};
export const fastTopic = (word) => ALIAS[String(word || '').toLowerCase().replace(/[^a-z]/g, '')] || null;
const argOf = (text) => text.replace(/^\/\S+[ \t]*/, '').replace(/[ \t]+/g, ' ').trim();
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const label = (date) => `${WD[new Date(date + 'T12:00:00Z').getUTCDay()]} ${date}`;
const gate = async (chat, user, d) => { if (!user.onboarded) { await d.tg.send(chat, 'Finish setup first. Send /start.'); return false; } return true; };

// The next Sunnah fasts in the member's own list, from tomorrow, as [{date, kind}].
export function upcoming(user, date, n = 6, horizon = 400) {
  const types = fastTypesOf(user), out = [];
  const special = (k) => /Arafah|Tasu|Ashura|Shawwal/.test(k);
  for (let i = 1; i <= horizon && out.length < n; i++) {
    const x = addDays(date, i), k = fastKind(x, types, user.fast_log);
    if (k && (i <= 14 || special(k))) out.push({ date: x, kind: k });
  }
  return out;
}
function statusText(user, date) {
  const types = fastTypesOf(user);
  const rows = Object.entries(FAST_TYPES).map(([k, name]) => `${types.includes(k) ? 'On ' : 'Off'}  ${name}`).join('\n');
  const up = upcoming(user, date).map((u) => `${label(u.date)}: ${u.kind}`).join('\n') || 'Nothing in your list soon.';
  const h = hijri(date), inShawwal = h.m === 10;
  const sw = types.includes('shawwal') ? `\n\nSix days of Shawwal: ${shawwalCount(user.fast_log, date)} of 6 logged.` : '';
  return `Your Sunnah fasts. Reminders are ${user.fast === true ? 'on' : 'off'}.\n\n${rows}\n\nComing up:\n${up}${sw}${inShawwal && !types.includes('shawwal') ? '\n\nIt is Shawwal now. Send /sunnahfasts shawwal on to be reminded of the six days.' : ''}\n\nTurn one on or off: /sunnahfasts mondays off, /sunnahfasts arafah on, /sunnahfasts shawwal on. Send /sunnahfasts reset for the usual list. Dates are calculated; follow your local moon sighting if it differs.`;
}

async function sunnahCommand(chat, user, text, d) {
  if (!(await gate(chat, user, d))) return;
  const { date } = localParts(user.tz, d.now);
  const arg = argOf(text).toLowerCase();
  if (!arg) return d.tg.send(chat, statusText(user, date));
  if (/^(reset|default)$/.test(arg)) { await d.db.saveUser(chat, { fast_types: null, fast: true }); return d.tg.send(chat, `Back to the usual list: ${FAST_DEFAULT.map((k) => FAST_TYPES[k]).join('; ')}. Reminders are on.`); }
  if (/^off$/.test(arg)) { await d.db.saveUser(chat, { fast: false }); return d.tg.send(chat, 'Sunnah fast reminders are off. Send /sunnahfasts on to turn them back on.'); }
  if (/^on$/.test(arg)) { await d.db.saveUser(chat, { fast: true }); return d.tg.send(chat, 'Sunnah fast reminders are on. Send /sunnahfasts to see the list.'); }
  const m = /^(\S+)(?:\s+(on|off))?$/.exec(arg);
  const k = m && fastTopic(m[1]);
  if (!k) return d.tg.send(chat, 'Send /sunnahfasts to see your list. To change it: /sunnahfasts mondays off, /sunnahfasts white on, /sunnahfasts arafah on, /sunnahfasts ashura on, /sunnahfasts shawwal on.');
  const cur = fastTypesOf(user), has = cur.includes(k);
  const want = m[2] ? m[2] === 'on' : !has;
  const next = want ? [...new Set([...cur, k])] : cur.filter((x) => x !== k);
  await d.db.saveUser(chat, { fast_types: next, ...(want ? { fast: true } : {}) });
  const msg = `${FAST_TYPES[k][0].toUpperCase()}${FAST_TYPES[k].slice(1)}: ${want ? 'on' : 'off'}.`;
  const nu = upcoming({ ...user, fast_types: next }, date, 1)[0];
  return d.tg.send(chat, `${msg}${want ? ' I will remind you the evening before.' : ''}${nu ? `\nNext in your list: ${label(nu.date)}, ${nu.kind}.` : ''}`);
}

export async function stage23Command(cmd, text, chat, user, d) {
  if (!user) return d.tg.send(chat, 'Finish setup first. Send /start.');
  return sunnahCommand(chat, user, text, d);
}
