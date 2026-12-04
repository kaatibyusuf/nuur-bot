import { promptFor } from './prompts.js';
import { niyyahLine, niyyahCommand } from './niyyah.js';
import { FEATURE_COMMANDS, featureCommand, featureState, wirdCallback, wirdAsk, readCallback, fastCallback, goalCheckCallback, milestoneCard, inQuiet, featuresDue, featuresCron } from './features.js';
import { validTz, localParts, parseTime, addDays, computeStreak, validDate, daysBetween, dayName, days } from './util.js';
import { adminBroadcast, broadcastCallback, runBroadcasts } from './broadcast.js';
import { circleInviteStart } from './circlelink.js';
import { showGuide } from './guide.js';
import { showBooks, bookChoose, bookDue, bookCron, bookChannelPost } from './books.js';
import { withFreezes, maybeFreeze, freezeReady, COMEBACK_GAPS, comebackMessage, effectiveUser, showPrayer, prayerLocation, prayerChoose, parseRef, parseCircleRef, inviteCommand, creditInviter, weeklyNote } from './extras.js';
import { mentorReply, mentorCommand, mentorAdmin, runMentorChecks } from './mentors.js';
import { weeklySnapshot } from './snapshot.js';
import { withStart, unfinishedDue, nudgeUnfinished, afterCheckinPrompts } from './nudges.js';
import { trialContact, upsellOk, upsellMessage, isPremium, premiumCommand, premiumState, premiumCallback, adminCommand, notifyPartner, programmeLine, premiumCron } from './premium.js';

export { runBroadcasts };
export { validTz, localParts, parseTime, addDays, computeStreak, validDate, daysBetween };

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
  '/goals - see and manage your goals',
  '/addgoal - add a goal (up to 3 active)',
  '/prompt - today\'s prompt',
  '/premium - premium membership and /redeem CODE',
  '/trial - try premium free for 7 days',
  '/prayer - get your reminder after a prayer instead of a fixed time',
  '/invite - your personal invite link',
  '/guide - a quick tour of everything Nuur does',
  '/books - a book suggestion each month for your growth phase',
  '/whoami - show your chat id',
  '/weekly - turn the Friday weekly review on or off',
  '/niyyah - turn on a short niyyah reminder after each check-in',
  '/wird - set a small daily wird and mark it done',
  '/fasting - reminders the evening before Sunnah fasts',
  '/read - log this month\'s book and a takeaway',
  '/kind - log a good deed',
  '/quiet - hours when I will not message you, e.g. /quiet 22:00-05:00',
  '/goalcheck - a Sunday check on your goals',
  '/circlesummary - an evening count of your circle\'s check-ins',
  '/cards - turn milestone cards on or off',
  '/health - check your reminder settings',
  '/progress - your streak and last 7 days',
  'Premium also has /ask, /session, /circle and /insights. See /premium.',
  '/name - change the name I call you',
  '/time - change your reminder time',
  '/timezone - change your timezone',
  '/export - get your check-ins as text',
  '/delete - erase all your data',
  '/help - this message',
  '',
  'Nuur is an automated assistant, not a person. Your check-ins are private to you.'
].join('\n');

const toMin = (hm) => { const [h, m] = hm.split(':').map(Number); return h * 60 + m; };

export function dueForReminder(u, now, hasCheckin) {
  if (u.active === false || hasCheckin) return false;
  const { date, hm } = localParts(u.tz, now);
  if (u.last_reminded === date) return false;
  const diff = toMin(hm) - toMin(u.remind_time);
  return diff >= 0 && diff < 180;
}


const MAX_GOALS = 3;

function goalLine(g, i, today) {
  let extra = '';
  if (g.deadline) {
    const n = daysBetween(today, g.deadline);
    extra = n > 0 ? `, due ${g.deadline} (${n} day${n === 1 ? '' : 's'} left)` : n === 0 ? `, due today` : `, overdue by ${-n} day${n === -1 ? '' : 's'}`;
  }
  return `${i + 1}. ${g.title}${extra}`;
}

export function buildReview({ date, checkins, goals, streak, tz }) {
  const from = addDays(date, -6);
  const n = checkins.length;
  const moods = checkins.map((c) => c.mood).filter(Boolean);
  const tally = { yes: 0, partly: 0, no: 0 };
  for (const c of checkins) if (tally[c.prev_done] !== undefined) tally[c.prev_done]++;
  const lines = [`Your week, ${from} to ${date}`, `Check-ins: ${n} of 7`, `Current streak: ${streak} day${streak === 1 ? '' : 's'}`];
  if (moods.length) lines.push(`Average mood: ${(moods.reduce((a, b) => a + b, 0) / moods.length).toFixed(1)} out of 5`);
  if (tally.yes + tally.partly + tally.no) lines.push(`Yesterday's priority done: ${tally.yes} yes, ${tally.partly} partly, ${tally.no} no`);
  lines.push('', 'Your priorities:');
  for (const c of checkins) lines.push(`${dayName(c.day)}: ${c.priority.length > 80 ? c.priority.slice(0, 77) + '...' : c.priority}`);
  const active = goals.filter((g) => g.status === 'active');
  const done = goals.filter((g) => g.status === 'done' && g.done_at && localParts(tz, new Date(g.done_at)).date >= from);
  if (active.length || done.length) {
    lines.push('', 'Goals:');
    active.forEach((g, i) => lines.push(goalLine(g, i, date)));
    if (done.length) lines.push(`Completed this week: ${done.map((g) => g.title).join('; ')}`);
  }
  lines.push('', 'Before the week ends, ask yourself: what is one thing I will carry into next week?');
  return lines.join('\n');
}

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
    const s = computeStreak(withFreezes(await db.listDays(chat), user), date);
    return tg.send(chat, `You already checked in today.\nPriority: ${today.priority}\nStreak: ${days(s.current)}.`);
  }
  const prev = await db.getPrevCheckin(chat, date);
  if (prev) {
    await db.saveUser(chat, { state: 'yd', ctx: withStart({ prev_priority: prev.priority }, now) });
    return tg.send(chat, `Did you do yesterday's priority?\n"${prev.priority}"`, [[['Yes', 'yd:yes'], ['Partly', 'yd:partly'], ['No', 'yd:no']]]);
  }
  await db.saveUser(chat, { state: 'mood', ctx: withStart({}, now) });
  return askMood(tg, chat);
}

async function finishTime(chat, user, time, { db, tg }) {
  const onboarding = user.ctx && user.ctx.onboarding;
  await db.saveUser(chat, { remind_time: time, state: 'idle', ctx: {}, onboarded: true });
  if (onboarding) {
    await tg.send(chat, `All set, ${user.name}. I will remind you at ${time} every day.\n\nSend /checkin to do your first check-in now.\n\nNew here? Send /guide for a quick tour of what Nuur can do.`);
    await creditInviter(user, { db, tg });
    return;
  }
  return tg.send(chat, `Reminder time set to ${time}.`);
}


const GOAL_DEADLINE_ROWS = [[['30 days', 'gl:30'], ['90 days', 'gl:90'], ['No deadline', 'gl:0']]];

async function showGoals(chat, user, { db, tg, now }) {
  const { date } = localParts(user.tz, now);
  const goals = await db.listGoals(chat, 'active');
  if (!goals.length) return tg.send(chat, 'You have no active goals. Add one and I will keep it in front of you.', [[['Add goal', 'ga']]]);
  const rows = goals.map((g, i) => [[`Done ${i + 1}`, 'gd:' + g.id], [`Drop ${i + 1}`, 'gx:' + g.id]]);
  if (goals.length < MAX_GOALS) rows.push([['Add goal', 'ga']]);
  return tg.send(chat, 'Your goals:\n' + goals.map((g, i) => goalLine(g, i, date)).join('\n'), rows);
}

async function beginGoal(chat, { db, tg }) {
  const active = await db.listGoals(chat, 'active');
  if (active.length >= MAX_GOALS) return tg.send(chat, `You already have ${MAX_GOALS} active goals. Finish or drop one first with /goals.`);
  await db.saveUser(chat, { state: 'goal_title', ctx: {} });
  return tg.send(chat, 'What is the goal? Type it in one line.');
}

async function createGoal(chat, user, title, deadline, { db, tg }) {
  const active = await db.listGoals(chat, 'active');
  if (active.length >= MAX_GOALS) { await db.saveUser(chat, { state: 'idle', ctx: {} }); return tg.send(chat, `You already have ${MAX_GOALS} active goals. Finish or drop one first with /goals.`); }
  await db.addGoal(chat, title, deadline);
  await db.saveUser(chat, { state: 'idle', ctx: {} });
  return tg.send(chat, `Goal added: ${title}${deadline ? ` (due ${deadline})` : ''}.\nSend /goals to see your goals.`);
}

async function showProgress(chat, user, { db, tg, now }) {
  const { date } = localParts(user.tz, now);
  const list = await db.listDays(chat);
  const set = new Set(list), fz = new Set(user.freezes || []);
  const s = computeStreak(withFreezes(list, user), date);
  const dots = [];
  for (let i = 6; i >= 0; i--) { const x = addDays(date, -i); dots.push(set.has(x) ? '●' : fz.has(x) ? '◐' : '○'); }
  return tg.send(chat, `Streak: ${days(s.current)}\nLongest: ${days(s.longest)}\nTotal check-ins: ${list.length}\nLast 7 days: ${dots.join(' ')}\nStreak freeze: ${freezeReady(user, date) ? 'ready this month (it covers one missed day)' : 'used this month'}`);
}

async function doExport(chat, { db, tg }) {
  const rows = await db.listCheckins(chat);
  if (!rows.length) return tg.send(chat, 'You have no check-ins yet.');
  const lines = rows.map((r) => `${r.day} | mood ${r.mood ?? '-'} | yesterday: ${r.prev_done ?? '-'} | ${r.priority}`);
  let buf = '';
  for (const l of lines) { if ((buf + l).length > 3500) { await tg.send(chat, buf); buf = ''; } buf += l + '\n'; }
  const goals = await db.listGoals(chat);
  if (goals.length) buf += '\nGoals:\n' + goals.map((g) => `${g.status === 'done' ? '[done]' : '[active]'} ${g.title}${g.deadline ? ' (due ' + g.deadline + ')' : ''}`).join('\n') + '\n';
  if (buf) await tg.send(chat, buf);
}

async function savePriority(chat, user, priority, deps) {
  const { db, tg } = deps;
  const { date } = localParts(user.tz, deps.now);
  const c = user.ctx || {};
  await db.saveCheckin(chat, date, { priority, prev_done: c.prev_done || null, mood: c.mood || null });
  await db.saveUser(chat, { state: 'idle', ctx: {} });
  const list = await db.listDays(chat);
  const frozen = await maybeFreeze(chat, user, date, db, list);
  const u2 = frozen ? { ...user, freezes: [...(user.freezes || []), frozen] } : user;
  const s = computeStreak(withFreezes(list, u2), date);
  await notifyPartner(chat, user, deps);
  const when = user.remind_prayer ? `after ${user.remind_prayer[0].toUpperCase() + user.remind_prayer.slice(1)} tomorrow` : `at ${user.remind_time} tomorrow`;
  await tg.send(chat, `Saved. Today's priority: ${priority}\nStreak: ${days(s.current)}.${frozen ? '\n\nYesterday was missed, so I used your streak freeze for this month. Your streak is safe.' : ''}\n\nI will remind you ${when}.`);
  if (user.niyyah === true) await tg.send(chat, niyyahLine(priority, date));
  await wirdAsk(chat, user, date, deps);
  await milestoneCard(chat, user, s.current, deps);
  await afterCheckinPrompts(chat, user, list.length, deps).catch(() => {});
  if (s.current === 7 && upsellOk(user, date, deps.now)) {
    await tg.send(chat, upsellMessage('streak', user));
    await db.saveUser(chat, { last_upsell: date });
  }
}

async function onText(chat, text, deps, replyText) {
  const { db, tg } = deps;
  const user = await db.getUser(chat);
  const cmd = text.startsWith('/') ? text.split(/[\s@]/)[0].toLowerCase() : null;

  if (cmd === '/whoami') return tg.send(chat, `Your chat id is ${chat}.`);
  if (replyText && (await mentorReply(chat, text, replyText, deps))) return;
  if (cmd && (await adminCommand(cmd, text, chat, deps))) return;
  if (cmd && (await adminBroadcast(cmd, text, chat, deps))) return;
  if (cmd && (await mentorAdmin(cmd, text, chat, deps))) return;
  if (cmd && (await mentorCommand(cmd, text, chat, deps))) return;

  if (cmd === '/start') {
    const cref = parseCircleRef(text);
    if (cref && user && user.onboarded) { await db.saveUser(chat, { active: true, state: 'idle', ctx: {} }); return circleInviteStart(chat, user, cref, deps); }
    if (user && user.onboarded) {
      await db.saveUser(chat, { active: true, state: 'idle', ctx: {} });
      return tg.send(chat, `Welcome back, ${user.name}. Send /checkin to check in, or /help.`);
    }
    const refId = parseRef(text);
    const inviter = refId && refId !== chat && !(user && user.referred_by) ? await db.getUser(refId) : null;
    await db.saveUser(chat, { active: true, state: 'name', ctx: { onboarding: true }, ...(inviter && inviter.onboarded ? { referred_by: refId } : {}) });
    const invitedTo = cref ? await db.getCircleByToken(cref) : null;
    const circleNote = invitedTo ? `\n\nYou were invited to ${invitedTo.name ? `the circle "${invitedTo.name}"` : 'a circle'}. Once setup is done and you are premium, send /joincircle ${cref}.` : '';
    return tg.send(chat, 'Welcome to Nuur, a daily companion for people who want to grow. Each day you name one priority, rate your mood and keep a streak. Nuur is an automated assistant, not a person, and your check-ins stay private.' + circleNote + '\n\nWhat should I call you?');
  }
  if (!user) return tg.send(chat, 'Send /start to begin.');
  await db.saveUser(chat, { active: true });

  if (!user.onboarded && cmd && user.state !== 'name' && user.state !== 'tz' && user.state !== 'time') return tg.send(chat, 'Send /start to begin.');
  if (cmd) {
    if (await premiumCommand(cmd, text, chat, user, deps)) return;
    switch (cmd) {
      case '/help': return tg.send(chat, HELP);
      case '/checkin': return user.onboarded ? startCheckin(chat, user, deps) : tg.send(chat, 'Finish setup first. Send /start.');
      case '/progress': return showProgress(chat, user, deps);
      case '/name': {
        const given = text.replace(/^\/\S+\s*/, '').replace(/\s+/g, ' ').trim().slice(0, 40);
        if (given) { await db.saveUser(chat, { name: given, state: 'idle', ctx: {} }); return tg.send(chat, `Done. I will call you ${given}.`); }
        await db.saveUser(chat, { state: 'rename', ctx: {} });
        return tg.send(chat, 'What should I call you? Send the new name.');
      }
      case '/time': await db.saveUser(chat, { state: 'time', ctx: {} }); return askTime(tg, chat);
      case '/timezone': await db.saveUser(chat, { state: 'tz', ctx: {} }); return askTz(tg, chat);
      case '/goals': return user.onboarded ? showGoals(chat, user, deps) : tg.send(chat, 'Finish setup first. Send /start.');
      case '/addgoal': return user.onboarded ? beginGoal(chat, deps) : tg.send(chat, 'Finish setup first. Send /start.');
      case '/prompt': return tg.send(chat, 'Today\'s prompt:\n' + promptFor(localParts(user.tz, deps.now).date));
      case '/weekly': { const on = user.weekly === false; await db.saveUser(chat, { weekly: on }); return tg.send(chat, on ? 'Weekly review is on. I will send it on Friday evenings.' : 'Weekly review is off. Send /weekly to turn it on again.'); }
      case '/health': case '/quiet': case '/fasting': case '/wird': case '/read': case '/kind': case '/goalcheck': case '/circlesummary': case '/cards': return featureCommand(cmd, text, chat, user, deps);
      case '/niyyah': return user.onboarded ? niyyahCommand(chat, user, deps) : tg.send(chat, 'Finish setup first. Send /start.');
      case '/export': return doExport(chat, deps);
      case '/prayer': return user.onboarded ? showPrayer(chat, user, deps) : tg.send(chat, 'Finish setup first. Send /start.');
      case '/guide': return showGuide(chat, 0, deps);
      case '/books': return user.onboarded ? showBooks(chat, user, deps) : tg.send(chat, 'Finish setup first. Send /start.');
      case '/invite': return user.onboarded ? inviteCommand(chat, user, deps) : tg.send(chat, 'Finish setup first. Send /start.');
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
    case 'rename': {
      const name = text.replace(/\s+/g, ' ').trim().slice(0, 40);
      if (!name) return tg.send(chat, 'Send the name you want me to use.');
      await db.saveUser(chat, { name, state: 'idle', ctx: {} });
      return tg.send(chat, `Done. I will call you ${name}.`);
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
    case 'priority': return savePriority(chat, user, text.replace(/\s+/g, ' ').slice(0, 280), deps);
    case 'wird_target': case 'takeaway': return featureState(user.state, text, chat, user, deps);
    case 'habit_title': case 'ask': case 'session_note': case 'session_contact': return premiumState(user.state, text, chat, user, deps);
    case 'ask_topic': case 'session_topic': return tg.send(chat, 'Please tap one of the topic buttons above, or send the command again.');
    case 'goal_title': {
      const title = text.replace(/\s+/g, ' ').slice(0, 120);
      await db.saveUser(chat, { state: 'goal_deadline', ctx: { title } });
      return tg.send(chat, 'When is it due? Pick one, or type a date like 2026-12-31.', GOAL_DEADLINE_ROWS);
    }
    case 'goal_deadline': {
      const title = user.ctx && user.ctx.title;
      if (!title) return tg.send(chat, 'That step has ended. Send /addgoal to start again.');
      const { date } = localParts(user.tz, deps.now);
      if (['skip', 'none', 'no'].includes(text.toLowerCase())) return createGoal(chat, user, title, null, deps);
      if (validDate(text) && text >= date) return createGoal(chat, user, title, text, deps);
      return tg.send(chat, 'Please type a future date like 2026-12-31, or tap a button, or type skip.');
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
  if (kind === 'bc') return broadcastCallback(val, chat, deps);
  const user = await db.getUser(chat);
  if (!user) return tg.send(chat, 'Send /start to begin.');
  const stale = () => tg.send(chat, 'That step has ended. Send /checkin to start again.');

  switch (kind) {
    case 'tz': if (user.state !== 'tz' || !validTz(val)) return stale(); return afterTz(chat, user, val, deps);
    case 'rt': { if (user.state !== 'time') return stale(); const t = parseTime(val); if (!t) return stale(); return finishTime(chat, user, t, deps); }
    case 'yd': {
      if (user.state !== 'yd' || !['yes', 'partly', 'no'].includes(val)) return stale();
      await db.saveUser(chat, { state: 'mood', ctx: { prev_done: val, started: (user.ctx || {}).started } });
      return askMood(tg, chat);
    }
    case 'mood': {
      const n = +val;
      if (user.state !== 'mood' || !(n >= 1 && n <= 5)) return stale();
      await db.saveUser(chat, { state: 'priority', ctx: { ...(user.ctx || {}), mood: n } });
      return tg.send(chat, 'What is your one priority today? Type it in one line.');
    }
    case 'wd': return user.onboarded ? wirdCallback(val, chat, user, deps) : stale();
    case 'rd': return user.onboarded ? readCallback(val, chat, user, deps) : stale();
    case 'fs': return user.onboarded ? fastCallback(val, chat, user, deps) : stale();
    case 'gc': return user.onboarded ? goalCheckCallback(val, chat, deps) : stale();
    case 'ga': return user.onboarded ? beginGoal(chat, deps) : stale();
    case 'gl': {
      if (user.state !== 'goal_deadline' || !(user.ctx && user.ctx.title)) return stale();
      const n = +val;
      if (![0, 30, 90].includes(n)) return stale();
      const { date } = localParts(user.tz, deps.now);
      return createGoal(chat, user, user.ctx.title, n ? addDays(date, n) : null, deps);
    }
    case 'gd': {
      const g = await db.getGoal(chat, parseInt(val, 10));
      if (!g || g.status !== 'active') return tg.send(chat, 'That goal is no longer active. Send /goals.');
      await db.setGoalDone(chat, g.id, deps.now.toISOString());
      return tg.send(chat, `Goal done: ${g.title}. Well done.`);
    }
    case 'gx': {
      const g = await db.getGoal(chat, parseInt(val, 10));
      if (!g) return tg.send(chat, 'That goal is already gone. Send /goals.');
      await db.deleteGoal(chat, g.id);
      return tg.send(chat, `Dropped: ${g.title}.`);
    }
    case 'go': return user.onboarded ? startCheckin(chat, user, deps) : stale();
    case 'gu': return showGuide(chat, parseInt(val, 10), deps);
    case 'bk': return user.onboarded ? bookChoose(chat, user, val, deps) : stale();
    case 'pr': return user.onboarded ? prayerChoose(chat, user, val, deps) : stale();
    case 'del':
      if (val === 'yes') { await db.deleteAll(chat); return tg.send(chat, 'All your data has been erased. Send /start any time to begin again.'); }
      return tg.send(chat, 'Cancelled. Nothing was erased.');
    default: return premiumCallback(kind, val, chat, user, deps);
  }
}

export async function handleUpdate(u, deps) {
  const d = { now: new Date(), admin: null, premiumUrl: '', trialSalt: '', botLink: 'https://t.me/NuurGrowthBot', siteUrl: 'https://nuur-bot.vercel.app', ai: null, ...deps };
  if (u && u.callback_query) return onCallback(u.callback_query, d);
  const m = u && u.message;
  if (m && m.contact && m.chat && m.chat.type === 'private') return trialContact(m.chat.id, m.contact, m.from && m.from.id, d);
  if (m && m.location && m.chat && m.chat.type === 'private') return prayerLocation(m.chat.id, m.location, d);
  if (!m || typeof m.text !== 'string' || !m.chat || m.chat.type !== 'private') return;
  return onText(m.chat.id, m.text.trim(), d, m.reply_to_message && m.reply_to_message.text);
}

// Sends are claimed in the database before they go out, so two overlapping runs never send the same message twice.
// Members are handled in small parallel batches, starting at a different point each run, and the run stops starting
// new batches when its time budget is spent. Anyone left over is picked up by the next run (reminder windows are 3 hours).
export async function runReminders({ db, tg, now = new Date(), premiumUrl = '', ai = null, admin = null, budgetMs = 45000, concurrency = 8, clock = Date.now, bookChannel = '' }) {
  const t0 = clock();
  const all = await db.listActiveUsers();
  const off = all.length ? (Math.floor(now.getTime() / 900000) * 997) % all.length : 0;
  const rotated = [...all.slice(off), ...all.slice(0, off)];
  // Members who may need something right now go first, so a spent time budget only ever skips members with nothing to do.
  const needs = (u) => {
    const { date, hm, wd } = localParts(u.tz, now);
    return dueForReminder(effectiveUser(u, now), now, false) || (u.weekly !== false && wd === 'Fri' && hm >= '18:00' && hm < '21:00' && u.last_review !== date) || unfinishedDue(u, now) || bookDue(u, now) || featuresDue(u, now) || isPremium(u, now);
  };
  const users = [...rotated.filter(needs), ...rotated.filter((u) => !needs(u))];
  const c = { reminded: 0, reviewed: 0, premium: 0, books: 0, nudged: 0, aiLeft: 5 };

  async function one(u) {
    const { date, hm, wd } = localParts(u.tz, now);
    if (inQuiet(u, hm)) return;
    try {
      if (dueForReminder(effectiveUser(u, now), now, false) && !(await db.getCheckin(u.chat_id, date)) && (await db.claim(u.chat_id, 'last_reminded', date))) {
        try {
          const prev = await db.getPrevCheckin(u.chat_id, date);
          const gap = prev ? daysBetween(prev.day, date) : 0;
          if (COMEBACK_GAPS.includes(gap) && u.last_comeback !== date) {
            await tg.send(u.chat_id, comebackMessage(gap, u.name), [[['One small step', 'go']]]);
            await db.saveUser(u.chat_id, { last_comeback: date });
          } else {
            await tg.send(u.chat_id, `Time for today's check-in${u.name ? ', ' + u.name : ''}.\n\nToday's prompt: ${promptFor(date)}${await programmeLine(u.chat_id, u, date, db, now)}`, [[['Check in', 'go']]]);
          }
          c.reminded++;
        } catch (e) { await db.saveUser(u.chat_id, { last_reminded: u.last_reminded ?? null }).catch(() => {}); throw e; }
      }
      if (u.weekly !== false && wd === 'Fri' && hm >= '18:00' && hm < '21:00' && u.last_review !== date && (await db.claim(u.chat_id, 'last_review', date))) {
        try {
          const checkins = await db.listCheckinsBetween(u.chat_id, addDays(date, -6), date);
          if (checkins.length) {
            const goals = await db.listGoals(u.chat_id);
            const streak = computeStreak(withFreezes(await db.listDays(u.chat_id), u), date).current;
            let text = buildReview({ date, checkins, goals, streak, tz: u.tz });
            if (isPremium(u, now) && u.insights !== false) {
              const useAi = ai && c.aiLeft > 0;
              if (useAi) c.aiLeft--;
              const note = await weeklyNote(checkins, useAi ? ai : null);
              if (note) text += `\n\n${note.byClaude ? 'Pattern note, written by Claude from this week\'s check-ins:' : 'Pattern note:'}\n${note.text}`;
            }
            const upsell = upsellOk(u, date, now);
            if (upsell) text += '\n\n' + upsellMessage('weekly', u);
            await tg.send(u.chat_id, text);
            if (upsell) await db.saveUser(u.chat_id, { last_upsell: date });
            c.reviewed++;
          }
        } catch (e) { await db.saveUser(u.chat_id, { last_review: u.last_review ?? null }).catch(() => {}); throw e; }
      }
      c.nudged += await nudgeUnfinished(u, { db, tg, now });
      c.books += await bookCron(u, { db, tg, now });
      await featuresCron(u, { db, tg, now });
      c.premium += await premiumCron(u, { db, tg, now, premiumUrl });
    } catch (e) {
      if (e.code === 403) await db.saveUser(u.chat_id, { active: false });
    }
  }

  let handled = 0;
  for (let i = 0; i < users.length; i += concurrency) {
    if (clock() - t0 > budgetMs) break;
    const batch = users.slice(i, i + concurrency);
    await Promise.all(batch.map(one));
    handled += batch.length;
  }
  let channelPosts = 0;
  try { channelPosts = await bookChannelPost({ db, tg, now, channel: bookChannel, admin }); } catch (e) { console.error('book channel failed', e.message); }
  let mentors = 0;
  let snapshot = 0;
  try { snapshot = await weeklySnapshot({ db, tg, now, admin }); } catch (e) { console.error('snapshot failed', e.message); }
  try { mentors = await runMentorChecks({ db, tg, now, admin }); } catch (e) { console.error('mentor checks failed', e.message); }
  try { if (db.purgeSeen) await db.purgeSeen(new Date(now.getTime() - 2 * 86400000).toISOString()); } catch { /* housekeeping only */ }
  return { reminded: c.reminded, nudged: c.nudged, reviewed: c.reviewed, premium: c.premium, books: c.books, channelPosts, mentors, snapshot, skipped: users.length - handled };
}
