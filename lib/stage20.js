// Stage 20 (Premium): Nuur Wrapped card, habit stats, journal search and reflection, goal coach, extra reminders,
// partner nudge, circle board, /repeat and templates, PDF year review and habit export.
import { localParts, addDays, computeStreak, days, dayName, parseTime } from './util.js';
import { isPremium } from './premium.js';
import { withFreezes } from './extras.js';
import { renderSvgPng, weekStart } from './stage17.js';

export const STAGE20_COMMANDS = new Set(['/wrapped', '/habitstats', '/coach', '/reminders', '/nudge', '/circleboard', '/template', '/yearreview', '/exporthabits', '/reflect']);
const argOf = (text) => text.replace(/^\/\S+[ \t]*/, '').replace(/[ \t]+/g, ' ').trim();
const toMin = (hm) => parseInt(hm.slice(0, 2), 10) * 60 + parseInt(hm.slice(3), 10);
const esc = (s) => String(s).replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#39;' }[c]));
const gate = async (chat, user, d, what) => {
  if (!user.onboarded) { await d.tg.send(chat, 'Finish setup first. Send /start.'); return false; }
  if (!isPremium(user, d.now)) { await d.tg.send(chat, `${what} is part of Premium. Send /premium, or /trial for 7 free days.`); return false; }
  return true;
};

/* ---------- Nuur Wrapped ---------- */
export function wrappedStats({ checkins, habitDays, quranPages, freezes = [], from, to }) {
  const dayList = checkins.map((c) => c.day);
  const moods = checkins.map((c) => c.mood).filter(Boolean);
  const inRange = freezes.filter((x) => x >= from && x <= to);
  return {
    n: checkins.length,
    longest: computeStreak([...dayList, ...inRange], to).longest,
    mood: moods.length ? (moods.reduce((a, b) => a + b, 0) / moods.length).toFixed(1) : null,
    done: checkins.filter((c) => c.closeout === 'done').length,
    habits: habitDays,
    quran: quranPages
  };
}
export function wrappedSvg(s, name, label) {
  const rows = [[s.n, s.n === 1 ? 'check-in' : 'check-ins'], [s.longest, s.longest === 1 ? 'day, longest streak' : 'days, longest streak']];
  if (s.done) rows.push([s.done, s.done === 1 ? 'priority finished' : 'priorities finished']);
  if (s.habits) rows.push([s.habits, s.habits === 1 ? 'habit ticked' : 'habits ticked']);
  if (s.quran) rows.push([s.quran, s.quran === 1 ? 'page of Qur\'an' : 'pages of Qur\'an']);
  if (s.mood && rows.length < 5) rows.push([s.mood, 'average mood out of 5']);
  const body = rows.slice(0, 5).map(([v, l], i) => `<text x="92" y="${390 + i * 150}" font-family="Lexend" font-weight="800" font-size="104" fill="#FFFFFF">${esc(v)}</text><text x="${92 + String(v).length * 66 + 36}" y="${390 + i * 150}" font-family="Lexend" font-weight="600" font-size="44" fill="#F0A92A">${esc(l)}</text>`).join('\n');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350" viewBox="0 0 1080 1350">
<rect width="1080" height="1350" fill="#1B6B67"/>
<path d="M0 1350V1250L180 1190L360 1260L560 1170L780 1255L940 1185L1080 1250V1350Z" fill="#0F4744"/>
<path d="M0 1350V1295L240 1250L460 1300L680 1255L900 1300L1080 1270V1350Z" fill="#0B3836"/>
<circle cx="900" cy="140" r="70" fill="#F0A92A"/><circle cx="900" cy="140" r="36" fill="#D9951C"/>
<text x="92" y="150" font-family="Lexend" font-weight="800" font-size="72" fill="#FFFFFF">Nuur Wrapped</text>
<text x="92" y="228" font-family="Lexend" font-weight="600" font-size="48" fill="#F0A92A">${esc(label)}${name ? ', ' + esc(name.slice(0, 20)) : ''}</text>
${body}
<rect x="92" y="1130" width="84" height="84" rx="20" fill="#0E1A2B"/>
<path d="M114 1190V1170A20 20 0 0 1 154 1170V1190" fill="none" stroke="#FFFFFF" stroke-width="8" stroke-linecap="round"/>
<circle cx="134" cy="1174" r="6" fill="#F0A92A"/>
<text x="198" y="1190" font-family="Lexend" font-weight="800" font-size="54" fill="#FFFFFF">Nuur</text>
<text x="988" y="1190" text-anchor="end" font-family="Lexend" font-weight="600" font-size="34" fill="#FFFFFF">t.me/NuurGrowthBot</text>
</svg>`;
}
async function habitDayCount(db, chat, from, to) {
  let n = 0;
  for (const h of await db.listHabits(chat)) n += new Set((await db.listHabitDays(h.id)).filter((x) => x >= from && x <= to)).size;
  return n;
}
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
async function wrappedCommand(chat, user, text, d) {
  if (!(await gate(chat, user, d, 'Nuur Wrapped'))) return;
  const { date } = localParts(user.tz, d.now);
  const year = /^year$/i.test(argOf(text));
  const from = year ? `${date.slice(0, 4)}-01-01` : `${date.slice(0, 7)}-01`;
  const label = year ? date.slice(0, 4) : `${MONTHS[+date.slice(5, 7) - 1]} ${date.slice(0, 4)}`;
  const checkins = await d.db.listCheckinsBetween(chat, from, date);
  if (!checkins.length) return d.tg.send(chat, 'There are no check-ins in that period yet. Check in first with /checkin.');
  const q = user.quran_log || {};
  const quranPages = year ? 0 : Object.entries(q).filter(([k]) => k >= from && k <= date).reduce((a, [, v]) => a + v, 0);
  const s = wrappedStats({ checkins, habitDays: await habitDayCount(d.db, chat, from, date), quranPages, freezes: user.freezes || [], from, to: date });
  const link = `${d.botLink || 'https://t.me/NuurGrowthBot'}?start=ref_${chat}`;
  const caption = `My ${label} on Nuur: ${s.n} check-in${s.n === 1 ? '' : 's'}, longest streak ${days(s.longest)}.\nJoin me: ${link}`;
  if (!d.tg.photo) return d.tg.send(chat, caption);
  return d.tg.photo(chat, renderSvgPng(wrappedSvg(s, user.name, label)), caption);
}

/* ---------- habit stats ---------- */
export function habitGrid(logDays, date) {
  const set = new Set(logDays);
  const cells = [];
  for (let i = 27; i >= 0; i--) cells.push(set.has(addDays(date, -i)));
  const rows = [];
  for (let r = 0; r < 4; r++) rows.push(cells.slice(r * 7, r * 7 + 7).map((x) => (x ? '■' : '□')).join(' '));
  return { rows, count: cells.filter(Boolean).length };
}
export function moodLink(logDays, checkins) {
  const set = new Set(logDays);
  const a = [], b = [];
  for (const c of checkins) if (c.mood) (set.has(c.day) ? a : b).push(c.mood);
  if (a.length < 5 || b.length < 5) return '';
  const avg = (x) => x.reduce((p, q) => p + q, 0) / x.length;
  const da = avg(a), db = avg(b);
  if (Math.abs(da - db) < 0.3) return '';
  return `On days you did it your mood averages ${da.toFixed(1)}, against ${db.toFixed(1)} on other days.`;
}
async function habitStatsCommand(chat, user, d) {
  if (!(await gate(chat, user, d, 'Habit stats'))) return;
  const { date } = localParts(user.tz, d.now);
  const hs = await d.db.listHabits(chat);
  if (!hs.length) return d.tg.send(chat, 'You have no habits yet. Send /addhabit followed by the habit.');
  const from = addDays(date, -27);
  const checkins = await d.db.listCheckinsBetween(chat, from, date);
  for (const h of hs.slice(0, 5)) {
    const all = [...new Set(await d.db.listHabitDays(h.id))];
    const recent = all.filter((x) => x >= from && x <= date);
    const g = habitGrid(recent, date);
    const byDay = {};
    for (const x of recent) byDay[dayName(x)] = (byDay[dayName(x)] || 0) + 1;
    const top = Object.entries(byDay).sort((p, q) => q[1] - p[1]);
    const best = top.length && top[0][1] >= 2 && (top.length === 1 || top[0][1] > top[1][1]) ? `Best day: ${top[0][0]} (${top[0][1]} times).` : '';
    const parts = [`${h.title}`, `Last 28 days, oldest first:`, ...g.rows, `${g.count} of 28 days. Current streak: ${days(computeStreak(all, date).current)}.`, best, moodLink(recent, checkins)].filter(Boolean);
    await d.tg.send(chat, parts.join('\n'));
  }
}

/* ---------- journal search, summary and weekly reflection ---------- */
const REFLECT = [
  'What is one thing this week taught you?', 'Who made your week easier, and have you thanked them?', 'What drained you this week, and what will you change?',
  'What are you proud of from the last seven days?', 'What did you avoid, and what is one small step toward it?', 'What do you want to be true by next Sunday?',
  'What did you learn about yourself this week?', 'Where did you spend time that matched your values?', 'What are you grateful for tonight?',
  'What would you tell a friend who had your week?', 'What deserves more of your attention next week?', 'What do you need to forgive or let go of?'
];
export const reflectPrompt = (date) => REFLECT[Math.floor(Date.parse(weekStart(date) + 'T00:00:00Z') / 604800000) % REFLECT.length];
export async function journalPremium(chat, user, text, d) {
  if (!(await gate(chat, user, d, 'Journal search and summary'))) return;
  const list = Array.isArray(user.journal) ? user.journal : [];
  const m = /^\/journal(?:@\S+)?\s+(search|summary)\b\s*(.*)$/is.exec(text);
  if (!list.length) return d.tg.send(chat, 'Your journal is empty. Write an entry with /journal and your words.');
  if (m[1].toLowerCase() === 'search') {
    const q = m[2].trim().toLowerCase();
    if (q.length < 2) return d.tg.send(chat, 'Send /journal search followed by a word, for example /journal search patience.');
    const hits = list.filter((e) => e.t.toLowerCase().includes(q));
    if (!hits.length) return d.tg.send(chat, `No entries mention "${q.slice(0, 40)}".`);
    return d.tg.send(chat, `${hits.length} entr${hits.length === 1 ? 'y mentions' : 'ies mention'} "${q.slice(0, 40)}":\n\n` + hits.slice(-5).reverse().map((e) => `${e.d}\n${e.t.length > 300 ? e.t.slice(0, 297) + '...' : e.t}`).join('\n\n') + (hits.length > 5 ? `\n\nShowing the latest 5 of ${hits.length}.` : ''));
  }
  const { date } = localParts(user.tz, d.now);
  const ym = date.slice(0, 7);
  const mine = list.filter((e) => e.d.startsWith(ym));
  const words = mine.reduce((a, e) => a + e.t.split(/\s+/).filter(Boolean).length, 0);
  return d.tg.send(chat, `Your journal this month\nEntries: ${mine.length} on ${new Set(mine.map((e) => e.d)).size} days\nWords written: ${words}\nAll time: ${list.length} entries, since ${list[0].d}\n\nSearch with /journal search word.`);
}
async function reflectCommand(chat, user, d) {
  if (!(await gate(chat, user, d, 'The weekly reflection'))) return;
  const on = user.reflect !== true;
  await d.db.saveUser(chat, { reflect: on });
  return d.tg.send(chat, on ? 'Weekly reflection is on. On Sunday evening I will send one question. Answer it with /journal and your words.' : 'Weekly reflection is off.');
}

/* ---------- goal coach ---------- */
async function activeGoals(chat, d) { return (await d.db.listGoals(chat)).filter((g) => g.status === 'active'); }
async function coachCommand(chat, user, text, d) {
  if (!(await gate(chat, user, d, 'The goal coach'))) return;
  const { date } = localParts(user.tz, d.now);
  const wk = weekStart(date);
  const goals = await activeGoals(chat, d);
  const coach = { ...(user.coach || {}) };
  const arg = argOf(text);
  const m = /^(\d)\s+(.+)$/.exec(arg);
  if (m) {
    const g = goals[+m[1] - 1];
    if (!g) return d.tg.send(chat, 'That goal number does not exist. Send /coach to see your goals.');
    coach[g.id] = { ...(coach[g.id] || {}), step: m[2].slice(0, 140), week: wk, asked: false, done: (coach[g.id] || {}).done || 0 };
    await d.db.saveUser(chat, { coach });
    return d.tg.send(chat, `This week's step for "${g.title}": ${coach[g.id].step}\n\nOn Sunday evening I will ask whether you did it.`);
  }
  if (!goals.length) return d.tg.send(chat, 'You have no active goals. Add one with /addgoal, then plan its weekly step here.');
  const lines = goals.map((g, i) => {
    const c = coach[g.id];
    const left = g.deadline ? Math.ceil((Date.parse(g.deadline) - Date.parse(date)) / 604800000) : null;
    const tail = left === null ? '' : left > 0 ? `, ${left} week${left === 1 ? '' : 's'} left` : ', due now';
    const step = c && c.week === wk ? `This week: ${c.step}` : 'No step set this week';
    return `${i + 1}. ${g.title}${tail}\n   ${step}${c && c.done ? ` (${c.done} week${c.done === 1 ? '' : 's'} done so far)` : ''}`;
  });
  return d.tg.send(chat, `Your goals\n\n${lines.join('\n\n')}\n\nSet a step with /coach 1 and your step, for example /coach 1 Write two pages.`);
}
export async function coachCallback(val, chat, user, d) {
  const [k, id] = val.split(':');
  const coach = { ...(user.coach || {}) };
  const c = coach[id];
  if (!c || (k !== 'y' && k !== 'n') || c.answered === c.week) return d.tg.send(chat, 'That step has ended. Send /coach.');
  coach[id] = { ...c, answered: c.week, done: (c.done || 0) + (k === 'y' ? 1 : 0) };
  await d.db.saveUser(chat, { coach });
  return d.tg.send(chat, k === 'y' ? 'Well done. Small steps, finished, are how goals move. Set next week\'s step with /coach.' : 'That is fine. Make next week\'s step smaller so it gets done. Set it with /coach.');
}

/* ---------- extra reminders ---------- */
const MAX_EXTRA = 3;
async function remindersCommand(chat, user, text, d) {
  if (!(await gate(chat, user, d, 'Extra reminders'))) return;
  const list = Array.isArray(user.extra_reminders) ? user.extra_reminders : [];
  const arg = argOf(text);
  const add = /^add\s+(\S+)\s+(.+)$/i.exec(arg);
  const del = /^(?:del|delete|remove)\s+(\d)$/i.exec(arg);
  if (add) {
    const t = parseTime(add[1]);
    if (!t) return d.tg.send(chat, 'Send a time like 13:00 or 1pm, then your words, for example /reminders add 13:00 Pray Duha.');
    if (list.length >= MAX_EXTRA) return d.tg.send(chat, `You can keep ${MAX_EXTRA} extra reminders. Remove one with /reminders del 1.`);
    const next = [...list, { t, text: add[2].slice(0, 160) }];
    await d.db.saveUser(chat, { extra_reminders: next });
    return d.tg.send(chat, `Added. At ${t} I will send: ${add[2].slice(0, 160)}`);
  }
  if (del) {
    if (!list[+del[1] - 1]) return d.tg.send(chat, 'That number does not exist. Send /reminders.');
    const next = list.filter((_, i) => i !== +del[1] - 1);
    await d.db.saveUser(chat, { extra_reminders: next });
    return d.tg.send(chat, 'Removed.');
  }
  if (!list.length) return d.tg.send(chat, `Add up to ${MAX_EXTRA} reminders in your own words: /reminders add 13:00 Pray Duha.`);
  return d.tg.send(chat, 'Your extra reminders\n' + list.map((r, i) => `${i + 1}. ${r.t} ${r.text}`).join('\n') + '\n\nAdd with /reminders add 18:00 words, remove with /reminders del 1.');
}

/* ---------- partner nudge and circle board ---------- */
async function nudgeCommand(chat, user, d) {
  if (!(await gate(chat, user, d, 'The partner nudge'))) return;
  if (!user.partner_id) return d.tg.send(chat, 'You have no partner yet. Send /partner.');
  const { date } = localParts(user.tz, d.now);
  if (user.last_pnudge === date) return d.tg.send(chat, 'You already nudged your partner today.');
  const p = await d.db.getUser(user.partner_id);
  if (!p) return d.tg.send(chat, 'Your partner has left. Send /partner to pair again.');
  if (await d.db.getCheckin(p.chat_id, localParts(p.tz, d.now).date)) return d.tg.send(chat, `${p.name || 'Your partner'} has already checked in today.`);
  await d.db.saveUser(chat, { last_pnudge: date });
  try { await d.tg.send(p.chat_id, `${user.name || 'Your partner'} is thinking of you. Have you checked in today?`, [[['Check in', 'go']]]); } catch { return d.tg.send(chat, 'I could not reach your partner just now.'); }
  return d.tg.send(chat, `Nudge sent to ${p.name || 'your partner'}.`);
}
async function circleBoardCommand(chat, user, d) {
  if (!(await gate(chat, user, d, 'The circle board'))) return;
  if (!user.circle_id) return d.tg.send(chat, 'You are not in a circle. Send /circle to start one.');
  const c = await d.db.getCircle(user.circle_id);
  const mem = await d.db.listCircleMembers(user.circle_id);
  const rows = [];
  for (const m of mem) {
    const { date } = localParts(m.tz || 'Africa/Lagos', d.now);
    const n = (await d.db.listCheckinsBetween(m.chat_id, `${date.slice(0, 7)}-01`, date)).length;
    rows.push({ name: m.chat_id === chat ? `${m.name || 'You'} (you)` : m.name || 'Member', n, day: date.slice(8) });
  }
  rows.sort((a, b) => b.n - a.n);
  return d.tg.send(chat, `${c && c.name ? `"${c.name}"` : 'Your circle'}, check-ins this month\n\n` + rows.map((r, i) => `${i + 1}. ${r.name}: ${r.n} of ${+r.day}`).join('\n'));
}

/* ---------- /repeat and templates ---------- */
const MAX_TPL = 5;
export async function priorityRows(user, d) {
  if (!isPremium(user, d.now)) return undefined;
  const rows = [];
  const { date } = localParts(user.tz, d.now);
  const prev = await d.db.getPrevCheckin(user.chat_id, date);
  if (prev) rows.push([['Same as yesterday', 'rp']]);
  (Array.isArray(user.templates) ? user.templates : []).forEach((t, i) => rows.push([[t.slice(0, 40), `tp:${i}`]]));
  return rows.length ? rows : undefined;
}
export async function priorityChoice(kind, val, user, d) {
  if (!isPremium(user, d.now)) return null;
  if (kind === 'rp') { const prev = await d.db.getPrevCheckin(user.chat_id, localParts(user.tz, d.now).date); return prev ? prev.priority : null; }
  const t = (user.templates || [])[parseInt(val, 10)];
  return t || null;
}
async function templateCommand(chat, user, text, d) {
  if (!(await gate(chat, user, d, 'Priority templates'))) return;
  const list = Array.isArray(user.templates) ? user.templates : [];
  const arg = argOf(text);
  const add = /^add\s+(.+)$/i.exec(arg);
  const del = /^(?:del|delete|remove)\s+(\d)$/i.exec(arg);
  if (add) {
    if (list.length >= MAX_TPL) return d.tg.send(chat, `You can keep ${MAX_TPL} templates. Remove one with /template del 1.`);
    await d.db.saveUser(chat, { templates: [...list, add[1].slice(0, 120)] });
    return d.tg.send(chat, 'Saved. It will appear as a one-tap button when I ask for your priority.');
  }
  if (del) {
    if (!list[+del[1] - 1]) return d.tg.send(chat, 'That number does not exist. Send /template.');
    await d.db.saveUser(chat, { templates: list.filter((_, i) => i !== +del[1] - 1) });
    return d.tg.send(chat, 'Removed.');
  }
  if (!list.length) return d.tg.send(chat, `Save priorities you often repeat, for example /template add Fajr, then ten pages. They appear as one-tap buttons when you check in. Up to ${MAX_TPL}. During a check-in, /repeat or the "Same as yesterday" button reuses yesterday's priority.`);
  return d.tg.send(chat, 'Your templates\n' + list.map((t, i) => `${i + 1}. ${t}`).join('\n') + '\n\nAdd with /template add words, remove with /template del 1.');
}

/* ---------- PDF year review and habit export ---------- */
const clean = (s) => String(s == null ? '' : s).replace(/[^\x20-\x7E\u00A0-\u00FF]/g, '');
export async function buildYearPdf({ year, name, checkins, habits, longest }) {
  // Loaded only when /yearreview is used, so a packaging problem can never stop the bot from starting.
  const { default: PDFDocument } = await import('pdfkit');
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 56, info: { Title: `Nuur year review ${year}` } });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c)); doc.on('end', () => resolve(Buffer.concat(chunks))); doc.on('error', reject);
    const TEAL = '#1B6B67', GOLD = '#F0A92A', INK = '#0E1A2B';
    doc.rect(0, 0, 595, 150).fill(TEAL);
    doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(30).text('Your Nuur year', 56, 54);
    doc.fillColor(GOLD).fontSize(18).text(`${year}${name ? ', ' + clean(name) : ''}`, 56, 96);
    const moods = checkins.map((c) => c.mood).filter(Boolean);
    const done = checkins.filter((c) => c.closeout === 'done').length;
    const answered = checkins.filter((c) => c.closeout).length;
    const stats = [[checkins.length, 'check-ins'], [longest, 'longest streak (days)'], [moods.length ? (moods.reduce((a, b) => a + b, 0) / moods.length).toFixed(1) : '-', 'average mood of 5'], [answered ? `${Math.round((done / answered) * 100)}%` : '-', 'priorities finished']];
    stats.forEach(([v, l], i) => { const x = 56 + i * 126; doc.fillColor(TEAL).font('Helvetica-Bold').fontSize(26).text(String(v), x, 180, { width: 120 }); doc.fillColor('#555555').font('Helvetica').fontSize(10).text(l, x, 214, { width: 120 }); });
    doc.fillColor(INK).font('Helvetica-Bold').fontSize(15).text('Check-ins by month', 56, 260);
    const by = Array(12).fill(0);
    for (const c of checkins) by[+c.day.slice(5, 7) - 1]++;
    const mx = Math.max(1, ...by);
    by.forEach((n, i) => {
      const x = 56 + i * 42, h = Math.round((n / mx) * 110);
      doc.rect(x, 400 - h, 28, h).fill(n ? TEAL : '#DDE5E8');
      doc.fillColor(INK).font('Helvetica').fontSize(9).text(String(n), x - 4, 400 - h - 12, { width: 36, align: 'center' });
      doc.fillColor('#555555').text(MONTHS[i].slice(0, 3), x - 4, 406, { width: 36, align: 'center' });
    });
    let y = 440;
    if (habits.length) {
      doc.fillColor(INK).font('Helvetica-Bold').fontSize(15).text('Habits', 56, y); y += 26;
      for (const h of habits) { doc.fillColor(INK).font('Helvetica').fontSize(12).text(clean(h.title).slice(0, 60), 56, y, { width: 360 }); doc.fillColor(TEAL).font('Helvetica-Bold').text(`${h.n} days`, 430, y, { width: 100, align: 'right' }); y += 22; }
      y += 10;
    }
    if (y < 700) {
      doc.fillColor(INK).font('Helvetica-Bold').fontSize(15).text('A few of your priorities', 56, y); y += 26;
      const sample = checkins.filter((c) => c.closeout === 'done').slice(-6);
      for (const c of sample) { if (y > 760) break; doc.fillColor('#555555').font('Helvetica').fontSize(10).text(c.day, 56, y, { width: 70 }); doc.fillColor(INK).fontSize(11).text(clean(c.priority).slice(0, 90), 130, y, { width: 400 }); y += 20; }
    }
    doc.fillColor('#888888').font('Helvetica').fontSize(9).text('Made by Nuur on Telegram. This file is private to you.', 56, 770);
    doc.end();
  });
}
async function yearReviewCommand(chat, user, d) {
  if (!(await gate(chat, user, d, 'The year review'))) return;
  if (!d.tg.document) return d.tg.send(chat, 'File export is not available right now.');
  const { date } = localParts(user.tz, d.now);
  const year = date.slice(0, 4);
  const checkins = await d.db.listCheckinsBetween(chat, `${year}-01-01`, date);
  if (!checkins.length) return d.tg.send(chat, 'There are no check-ins this year yet.');
  const hs = [];
  for (const h of await d.db.listHabits(chat)) hs.push({ title: h.title, n: new Set((await d.db.listHabitDays(h.id)).filter((x) => x >= `${year}-01-01` && x <= date)).size });
  const longest = computeStreak(withFreezes(checkins.map((c) => c.day), { freezes: (user.freezes || []).filter((x) => x.startsWith(year)) }), date).longest;
  const pdf = await buildYearPdf({ year, name: user.name, checkins, habits: hs.filter((h) => h.n), longest });
  return d.tg.document(chat, pdf, `nuur-year-${year}.pdf`, `Your ${year} on Nuur.`, 'application/pdf');
}
const cell = (v) => { let s = v == null ? '' : String(v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
export const buildHabitCsv = (rows) => '\ufeff' + ['habit,date', ...rows.map((r) => [r.habit, r.day].map(cell).join(','))].join('\r\n') + '\r\n';
async function exportHabitsCommand(chat, user, d) {
  if (!(await gate(chat, user, d, 'The habit export'))) return;
  const rows = [];
  for (const h of await d.db.listHabits(chat)) for (const day of [...new Set(await d.db.listHabitDays(h.id))].sort()) rows.push({ habit: h.title, day });
  if (!rows.length) return d.tg.send(chat, 'You have no habit logs yet.');
  if (!d.tg.document) return d.tg.send(chat, 'File export is not available right now.');
  return d.tg.document(chat, Buffer.from(buildHabitCsv(rows), 'utf8'), `nuur-habits-${localParts(user.tz, d.now).date}.csv`, `${rows.length} habit logs. Open it in Excel or Google Sheets.`);
}

/* ---------- cron: reflection, coach check and extra reminders ---------- */
export async function stage20Cron(u, { db, tg, now }) {
  if (!isPremium(u, now) || u.active === false) return 0;
  const { date, hm, wd } = localParts(u.tz, now);
  let sent = 0;
  if (wd === 'Sun' && hm >= '17:00' && hm < '20:00') {
    if (u.reflect === true && u.last_reflect !== date && (await db.claim(u.chat_id, 'last_reflect', date))) {
      try { await tg.send(u.chat_id, `Sunday reflection\n${reflectPrompt(date)}\n\nAnswer with /journal and your words.`); sent++; }
      catch (e) { await db.saveUser(u.chat_id, { last_reflect: u.last_reflect ?? null }).catch(() => {}); throw e; }
    }
    const coach = u.coach || {};
    const wk = weekStart(date);
    const due = Object.entries(coach).filter(([, c]) => c.week === wk && !c.asked);
    if (due.length && u.last_coach !== date && (await db.claim(u.chat_id, 'last_coach', date))) {
      const goals = await db.listGoals(u.chat_id);
      const next = { ...coach };
      try {
        for (const [id, c] of due) {
          const g = goals.find((x) => String(x.id) === String(id) && x.status === 'active');
          if (!g) continue;
          await tg.send(u.chat_id, `Goal: ${g.title}\nThis week's step: ${c.step}\nDid you do it?`, [[['Yes', `cs:y:${id}`], ['Not yet', `cs:n:${id}`]]]);
          next[id] = { ...c, asked: true }; sent++;
        }
      } finally { await db.saveUser(u.chat_id, { coach: next }).catch(() => {}); }
    }
  }
  const ex = Array.isArray(u.extra_reminders) ? u.extra_reminders : [];
  const sentMap = { ...(u.extra_sent || {}) };
  let changed = false;
  for (let i = 0; i < ex.length; i++) {
    const r = ex[i], diff = toMin(hm) - toMin(r.t);
    if (diff < 0 || diff >= 90 || sentMap[`${i}:${r.t}`] === date) continue;
    if (!(await db.claim(u.chat_id, 'last_extra', `${date}#${i}`))) continue;
    await tg.send(u.chat_id, r.text);
    sentMap[`${i}:${r.t}`] = date; changed = true; sent++;
  }
  if (changed) await db.saveUser(u.chat_id, { extra_sent: sentMap });
  return sent;
}

/* ---------- routing ---------- */
export async function stage20Command(cmd, text, chat, user, d) {
  switch (cmd) {
    case '/wrapped': return wrappedCommand(chat, user, text, d);
    case '/habitstats': return habitStatsCommand(chat, user, d);
    case '/coach': return coachCommand(chat, user, text, d);
    case '/reminders': return remindersCommand(chat, user, text, d);
    case '/nudge': return nudgeCommand(chat, user, d);
    case '/circleboard': return circleBoardCommand(chat, user, d);
    case '/template': return templateCommand(chat, user, text, d);
    case '/yearreview': return yearReviewCommand(chat, user, d);
    case '/exporthabits': return exportHabitsCommand(chat, user, d);
    default: return reflectCommand(chat, user, d);
  }
}
