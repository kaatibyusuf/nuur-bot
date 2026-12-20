// Pure helpers: how well priorities were finished, and what the month says about the member.
import { dayName } from './util.js';

const SCORE = { yes: 1, done: 1, partly: 0.5, no: 0 };

// One outcome per check-in day. The evening close-out wins. Otherwise the answer given the next morning
// ("did you do yesterday's priority?") is credited to the previous check-in.
export function outcomes(checkins) {
  const rows = [...checkins].sort((a, b) => a.day.localeCompare(b.day));
  const map = new Map();
  rows.forEach((r, i) => {
    if (SCORE[r.closeout] !== undefined) map.set(r.day, r.closeout === 'done' ? 'yes' : r.closeout);
    if (i > 0 && SCORE[r.prev_done] !== undefined && !map.has(rows[i - 1].day)) map.set(rows[i - 1].day, r.prev_done);
  });
  return rows.filter((r) => map.has(r.day)).map((r) => ({ day: r.day, v: map.get(r.day), mood: r.mood || null }));
}

export function closeoutLine(checkins) {
  const rows = checkins.filter((c) => SCORE[c.closeout] !== undefined);
  if (!rows.length) return '';
  const done = rows.filter((c) => c.closeout === 'done').length;
  return `Evening close-out: you finished ${done} of ${rows.length} priorit${rows.length === 1 ? 'y' : 'ies'}`;
}

const bar = (p) => '▰'.repeat(Math.round(p * 5)) + '▱'.repeat(5 - Math.round(p * 5));
const pct = (x) => Math.round(x * 100);

// Extra lines for the premium monthly report: best day of the week, and priority completion week by week.
export function monthlyExtras(checkins) {
  const out = [];
  const o = outcomes(checkins);
  if (o.length >= 6) {
    const by = {};
    for (const r of o) { const k = dayName(r.day); (by[k] = by[k] || []).push(SCORE[r.v]); }
    const rows = Object.entries(by).filter(([, a]) => a.length >= 2).map(([d, a]) => ({ d, n: a.length, s: a.reduce((x, y) => x + y, 0) / a.length }));
    rows.sort((x, y) => y.s - x.s || y.n - x.n);
    if (rows.length >= 2 && rows[0].s - rows[rows.length - 1].s >= 0.2) out.push(`Best day for finishing priorities: ${rows[0].d} (${pct(rows[0].s)}%). Hardest: ${rows[rows.length - 1].d} (${pct(rows[rows.length - 1].s)}%)`);
  }
  const moods = checkins.filter((c) => c.mood);
  if (moods.length >= 8) {
    const by = {};
    for (const c of moods) { const k = dayName(c.day); (by[k] = by[k] || []).push(c.mood); }
    const rows = Object.entries(by).filter(([, a]) => a.length >= 2).map(([d, a]) => ({ d, m: a.reduce((x, y) => x + y, 0) / a.length }));
    rows.sort((x, y) => y.m - x.m);
    if (rows.length >= 2 && rows[0].m - rows[rows.length - 1].m >= 1) out.push(`Best mood day: ${rows[0].d} (${rows[0].m.toFixed(1)}). Lowest: ${rows[rows.length - 1].d} (${rows[rows.length - 1].m.toFixed(1)})`);
  }
  const wk = [[], [], [], []];
  for (const r of o) { const d = +r.day.slice(8); wk[d <= 7 ? 0 : d <= 14 ? 1 : d <= 21 ? 2 : 3].push(SCORE[r.v]); }
  const lines = wk.map((a, i) => (a.length >= 2 ? `Week ${i + 1} ${bar(a.reduce((x, y) => x + y, 0) / a.length)} ${pct(a.reduce((x, y) => x + y, 0) / a.length)}%` : null)).filter(Boolean);
  if (lines.length >= 2) out.push('Priorities finished, week by week:', ...lines);
  return out;
}
