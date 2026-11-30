export const TZS = [
  ['Nigeria (Lagos)', 'Africa/Lagos'],
  ['UK (London)', 'Europe/London'],
  ['UAE (Dubai)', 'Asia/Dubai'],
  ['Saudi (Riyadh)', 'Asia/Riyadh'],
  ['USA (New York)', 'America/New_York'],
  ['Canada (Toronto)', 'America/Toronto']
];

const HELP = [
  'Nuur commands:',
  '/checkin - do today\'s check-in',
  '/progress - your streak and last 7 days',
  '/time - change your reminder time',
  '/timezone - change your timezone',
  '/export - get your check-ins as text',
  '/delete - erase all your data',
  '/help - this message',
  '',
  'Nuur is an automated assistant, not a person. Your check-ins are private to you.'
].join('\n');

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
  return { date: `${o.year}-${o.month}-${o.day}`, hm: `${o.hour}:${o.minute}` };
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
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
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

const toMin = (hm) => { const [h, m] = hm.split(':').map(Number); return h * 60 + m; };

export function dueForReminder(u, now, hasCheckin) {
  if (u.active === false || hasCheckin) return false;
  const { date, hm } = localParts(u.tz, now);
  if (u.last_reminded === date) return false;
  const diff = toMin(hm) - toMin(u.remind_time);
  return diff >= 0 && diff < 180;
}

const days = (n) => `${n} day${n === 1 ? '' : 's'}`;
const TIME_ROWS = [[['05:00', 'rt:05:00'], ['06:00', 'rt:06:00'], ['07:00', 'rt:07:00']], [['12:00', 'rt:12:00'], ['18:00', 'rt:18:00'], ['21:00', 'rt:21:00']]];
const MOOD_ROW = [[['1', 'mood:1'], ['2', 'mood:2'], ['3', 'mood:3'], ['4', 'mood:4'], ['5', 'mood:5']]];

async function askTz(tg, chat) {
  const rows = [];
  for (let i = 0; i < TZS.length; i += 2) rows.push(TZS.slice(i, i + 2).map(([l, z]) => [l, 'tz:' + z]));
  await tg.send(chat, 'Pick your timezone, or type it like Africa/Lagos.', rows);
}
const askTime = (tg, chat) => tg.send(chat, 'What time should I remind you each day? Pick one, or type a time like 6:30am or 18:00.', TIME_ROWS);
const askMood = (tg, chat) => tg.send(chat, 'How are you feeling today? 1 is low, 5 is great.', MOOD_ROW);

async function startCheckin(chat, user, { db, tg, now }) {
  const { date } = localParts(user.tz, now);
  const today = await db.getCheckin(chat, date);
  if (today) {
    const s = computeStreak(await db.listDays(chat), date);
    return tg.send(chat, `You already checked in today.\nPriority: ${today.priority}\nStreak: ${days(s.current)}.`);
  }
  const prev = await db.getPrevCheckin(chat, date);
  if (prev) {
    await db.saveUser(chat, { state: 'yd', ctx: { prev_priority: prev.priority } });
    return tg.send(chat, `Did you do yesterday's priority?\n"${prev.priority}"`, [[['Yes', 'yd:yes'], ['Partly', 'yd:partly'], ['No', 'yd:no']]]);
  }
  await db.saveUser(chat, { state: 'mood', ctx: {} });
  return askMood(tg, chat);
}

async function finishTime(chat, user, time, { db, tg }) {
  const onboarding = user.ctx && user.ctx.onboarding;
  await db.saveUser(chat, { remind_time: time, state: 'idle', ctx: {}, onboarded: true });
  if (onboarding) return tg.send(chat, `All set, ${user.name}. I will remind you at ${time} every day.\n\nSend /checkin to do your first check-in now.`);
  return tg.send(chat, `Reminder time set to ${time}.`);
}

async function showProgress(chat, user, { db, tg, now }) {
  const { date } = localParts(user.tz, now);
  const list = await db.listDays(chat);
  const set = new Set(list);
  const s = computeStreak(list, date);
  const dots = [];
  for (let i = 6; i >= 0; i--) dots.push(set.has(addDays(date, -i)) ? '●' : '○');
  return tg.send(chat, `Streak: ${days(s.current)}\nLongest: ${days(s.longest)}\nTotal check-ins: ${list.length}\nLast 7 days: ${dots.join(' ')}`);
}

async function doExport(chat, { db, tg }) {
  const rows = await db.listCheckins(chat);
  if (!rows.length) return tg.send(chat, 'You have no check-ins yet.');
  const lines = rows.map((r) => `${r.day} | mood ${r.mood ?? '-'} | yesterday: ${r.prev_done ?? '-'} | ${r.priority}`);
  let buf = '';
  for (const l of lines) { if ((buf + l).length > 3500) { await tg.send(chat, buf); buf = ''; } buf += l + '\n'; }
  if (buf) await tg.send(chat, buf);
}

async function onText(chat, text, deps) {
  const { db, tg } = deps;
  const user = await db.getUser(chat);
  const cmd = text.startsWith('/') ? text.split(/[\s@]/)[0].toLowerCase() : null;

  if (cmd === '/start') {
    if (user && user.onboarded) {
      await db.saveUser(chat, { active: true, state: 'idle', ctx: {} });
      return tg.send(chat, `Welcome back, ${user.name}. Send /checkin to check in, or /help.`);
    }
    await db.saveUser(chat, { active: true, state: 'name', ctx: { onboarding: true } });
    return tg.send(chat, 'Welcome to Nuur, a daily companion for people who want to grow. Each day you name one priority, rate your mood and keep a streak. Nuur is an automated assistant, not a person, and your check-ins stay private.\n\nWhat should I call you?');
  }
  if (!user) return tg.send(chat, 'Send /start to begin.');
  await db.saveUser(chat, { active: true });

  if (!user.onboarded && cmd && user.state !== 'name' && user.state !== 'tz' && user.state !== 'time') return tg.send(chat, 'Send /start to begin.');
  if (cmd) {
    switch (cmd) {
      case '/help': return tg.send(chat, HELP);
      case '/checkin': return user.onboarded ? startCheckin(chat, user, deps) : tg.send(chat, 'Finish setup first. Send /start.');
      case '/progress': return showProgress(chat, user, deps);
      case '/time': await db.saveUser(chat, { state: 'time', ctx: {} }); return askTime(tg, chat);
      case '/timezone': await db.saveUser(chat, { state: 'tz', ctx: {} }); return askTz(tg, chat);
      case '/export': return doExport(chat, deps);
      case '/delete': return tg.send(chat, 'This erases your profile and every check-in. It cannot be undone. Continue?', [[['Yes, erase everything', 'del:yes'], ['Cancel', 'del:no']]]);
      default: return tg.send(chat, 'I do not know that command. Send /help.');
    }
  }

  switch (user.state) {
    case 'name': {
      const name = text.replace(/\s+/g, ' ').slice(0, 40);
      await db.saveUser(chat, { name, state: 'tz' });
      return askTz(tg, chat);
    }
    case 'tz': {
      if (!validTz(text)) return tg.send(chat, 'I could not read that timezone. Pick a button, or type one like Africa/Lagos.');
      return afterTz(chat, user, text, deps);
    }
    case 'time': {
      const t = parseTime(text);
      if (!t) return tg.send(chat, 'I could not read that time. Try 6:30am or 18:00.');
      return finishTime(chat, user, t, deps);
    }
    case 'priority': {
      const priority = text.replace(/\s+/g, ' ').slice(0, 280);
      const { date } = localParts(user.tz, deps.now);
      const c = user.ctx || {};
      await db.saveCheckin(chat, date, { priority, prev_done: c.prev_done || null, mood: c.mood || null });
      await db.saveUser(chat, { state: 'idle', ctx: {} });
      const s = computeStreak(await db.listDays(chat), date);
      return tg.send(chat, `Saved. Today's priority: ${priority}\nStreak: ${days(s.current)}.\n\nI will remind you at ${user.remind_time} tomorrow.`);
    }
    case 'yd': case 'mood': return tg.send(chat, 'Please use the buttons above, or send /checkin to start again.');
    default: return tg.send(chat, 'Send /checkin to check in, or /help.');
  }
}

async function afterTz(chat, user, tz, { db, tg }) {
  const onboarding = user.ctx && user.ctx.onboarding;
  if (onboarding) { await db.saveUser(chat, { tz, state: 'time' }); return askTime(tg, chat); }
  await db.saveUser(chat, { tz, state: 'idle', ctx: {} });
  return tg.send(chat, `Timezone set to ${tz}.`);
}

async function onCallback(cq, deps) {
  const { db, tg } = deps;
  const chat = cq.from.id;
  if (cq.message && cq.message.chat && cq.message.chat.type !== 'private') return;
  await tg.answer(cq.id).catch(() => {});
  const data = String(cq.data || '');
  const i = data.indexOf(':');
  const kind = i < 0 ? data : data.slice(0, i);
  const val = i < 0 ? '' : data.slice(i + 1);
  const user = await db.getUser(chat);
  if (!user) return tg.send(chat, 'Send /start to begin.');
  const stale = () => tg.send(chat, 'That step has ended. Send /checkin to start again.');

  switch (kind) {
    case 'tz': if (user.state !== 'tz' || !validTz(val)) return stale(); return afterTz(chat, user, val, deps);
    case 'rt': { if (user.state !== 'time') return stale(); const t = parseTime(val); if (!t) return stale(); return finishTime(chat, user, t, deps); }
    case 'yd': {
      if (user.state !== 'yd' || !['yes', 'partly', 'no'].includes(val)) return stale();
      await db.saveUser(chat, { state: 'mood', ctx: { prev_done: val } });
      return askMood(tg, chat);
    }
    case 'mood': {
      const n = +val;
      if (user.state !== 'mood' || !(n >= 1 && n <= 5)) return stale();
      await db.saveUser(chat, { state: 'priority', ctx: { ...(user.ctx || {}), mood: n } });
      return tg.send(chat, 'What is your one priority today? Type it in one line.');
    }
    case 'go': return user.onboarded ? startCheckin(chat, user, deps) : stale();
    case 'del':
      if (val === 'yes') { await db.deleteAll(chat); return tg.send(chat, 'All your data has been erased. Send /start any time to begin again.'); }
      return tg.send(chat, 'Cancelled. Nothing was erased.');
    default: return;
  }
}

export async function handleUpdate(u, deps) {
  const d = { now: new Date(), ...deps };
  if (u && u.callback_query) return onCallback(u.callback_query, d);
  const m = u && u.message;
  if (!m || typeof m.text !== 'string' || !m.chat || m.chat.type !== 'private') return;
  return onText(m.chat.id, m.text.trim(), d);
}

export async function runReminders({ db, tg, now = new Date() }) {
  const users = await db.listActiveUsers();
  let sent = 0;
  for (const u of users) {
    if (!dueForReminder(u, now, false)) continue;
    const { date } = localParts(u.tz, now);
    if (await db.getCheckin(u.chat_id, date)) continue;
    try {
      await tg.send(u.chat_id, `Time for today's check-in${u.name ? ', ' + u.name : ''}.`, [[['Check in', 'go']]]);
      await db.saveUser(u.chat_id, { last_reminded: date });
      sent++;
    } catch (e) {
      if (e.code === 403) await db.saveUser(u.chat_id, { active: false });
    }
  }
  return sent;
}
