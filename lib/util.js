export function validTz(tz) {
  if (typeof tz !== 'string' || tz.length < 3 || tz.length > 60) return false;
  try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return true; } catch { return false; }
}

export function localParts(tz, now = new Date()) {
  const f = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  });
  const o = {};
  for (const p of f.formatToParts(now)) o[p.type] = p.value;
  const wd = new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'short' }).format(now);
  return { date: `${o.year}-${o.month}-${o.day}`, hm: `${o.hour}:${o.minute}`, wd };
}

export function parseTime(s) {
  const m = /^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/i.exec(String(s).trim());
  if (!m) return null;
  let h = +m[1]; const min = m[2] ? +m[2] : 0; const ap = m[3] && m[3].toLowerCase();
  if (min > 59) return null;
  if (ap) { if (h < 1 || h > 12) return null; if (ap === 'pm' && h < 12) h += 12; if (ap === 'am' && h === 12) h = 0; }
  else if (h > 23) return null;
  return String(h).padStart(2, '0') + ':' + String(min).padStart(2, '0');
}

export function addDays(date, n) {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

export function computeStreak(days, today) {
  const set = new Set(days);
  let cur = 0;
  let d = set.has(today) ? today : addDays(today, -1);
  while (set.has(d)) { cur++; d = addDays(d, -1); }
  const sorted = [...set].sort();
  let longest = 0, run = 0, prev = null;
  for (const x of sorted) {
    run = prev && addDays(prev, 1) === x ? run + 1 : 1;
    if (run > longest) longest = run;
    prev = x;
  }
  return { current: cur, longest };
}

export function validDate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + 'T00:00:00Z');
  return !isNaN(d) && d.toISOString().slice(0, 10) === s;
}
export const daysBetween = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);
const DAYN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const dayName = (date) => DAYN[new Date(date + 'T00:00:00Z').getUTCDay()];
export const days = (n) => `${n} day${n === 1 ? '' : 's'}`;

// Stage 19: a member's /pause window. pause_from..pause_until are local dates, both inclusive.
export const isPaused = (u, date) => !!(u && u.pause_from && u.pause_until && date >= u.pause_from && date <= u.pause_until);
export function pauseDays(u) {
  if (!u || !u.pause_from || !u.pause_until) return [];
  const out = [];
  for (let d = u.pause_from, i = 0; d <= u.pause_until && i < 61; d = addDays(d, 1), i++) out.push(d);
  return out;
}
