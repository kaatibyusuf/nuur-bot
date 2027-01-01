import { randomInt, createHmac } from 'node:crypto';
import { localParts, addDays, computeStreak, daysBetween, dayName, days } from './util.js';
import { PROGRAMMES, getProgramme } from './programmes.js';
import { monthlyExtras } from './insight.js';
import { bachsClient } from './bachs.js';
import { normEmail } from './signup.js';
import { withFreezes, circleCommand, joinCircle, leaveCircle, insightsCommand } from './extras.js';
import { capacityReport, capacityText, beginAsk, askTopic, sendAsk, sessionStatus, sessionTopic, createSession, sessionContactStart, sessionContact } from './mentors.js';

export const isPremium = (u, now) => !!(u && u.plan_until && new Date(u.plan_until) > now);
const isAdmin = (chat, d) => !!d.admin && chat === d.admin;
const argOf = (text) => { const i = text.search(/\s/); return i < 0 ? '' : text.slice(i + 1).trim(); };
const dateOf = (iso, tz) => localParts(tz, new Date(iso)).date;
const need = (chat, d) => d.tg.send(chat, 'This is a premium feature. Send /premium to see how to join.');
const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const rand = (n) => Array.from({ length: n }, () => ALPHA[randomInt(ALPHA.length)]).join('');
const fmtCode = (c) => c.slice(0, 5) + '-' + c.slice(5);
export const newCode = () => rand(10);
export { fmtCode };
export function extendPlan(user, dd, now) {
  const cur = user && user.plan_until ? new Date(user.plan_until) : null;
  const base = cur && cur > now ? cur : now;
  return new Date(base.getTime() + dd * 86400000).toISOString();
}

export const TRIAL_DAYS = 7;

export function upsellOk(user, date, now) {
  if (isPremium(user, now)) return false;
  return !user.last_upsell || daysBetween(user.last_upsell, date) >= 7;
}

export function upsellMessage(kind, user) {
  const ask = user.trial_used || user.plan_until ? 'See /premium.' : `Try it free for ${TRIAL_DAYS} days: send /trial.`;
  if (kind === 'streak') return `Seven days in a row. Well done.\n\nTo make it last, premium adds an accountability partner, guided programmes and cohort challenges. ${ask}`;
  return `Premium also gives you a monthly growth report, a habit tracker and guided programmes. ${ask}`;
}

export const TRIAL_MIN_CHECKINS = 3;

const phoneHash = (phone, salt) => createHmac('sha256', salt).update(String(phone).replace(/\D/g, '')).digest('hex');

async function trialBlock(chat, user, d) {
  const { db, now } = d;
  if (isPremium(user, now)) return `Premium is already active until ${dateOf(user.plan_until, user.tz)}.`;
  if (user.trial_used || user.plan_until || (await db.hasTrial(chat))) return 'The free trial is for new members and has already been used. Send /premium to see how to join.';
  const n = (await db.listDays(chat)).length;
  if (n < TRIAL_MIN_CHECKINS) return `The trial opens after your first ${TRIAL_MIN_CHECKINS} check-ins, so you can see whether Nuur works for you. You have done ${n} so far. Send /checkin, then /trial again.`;
  return '';
}

async function grantTrial(chat, user, hash, d) {
  const { db, tg, now } = d;
  if (!(await db.addTrial(chat, hash))) return tg.send(chat, 'A free trial has already been used with this account or number. Send /premium to see how to join.', undefined, { remove_keyboard: true });
  const until = extendPlan(user, TRIAL_DAYS, now);
  await db.saveUser(chat, { plan_until: until, trial_used: true });
  return tg.send(chat, `Your ${TRIAL_DAYS}-day free trial is active until ${dateOf(until, user.tz)}.\n\nTry these:\n/programmes - start a 30-day programme\n/partner - pair with someone\n/habits - track daily habits\n/report - your month so far\n\nWhen it ends you keep everything free. Premium continues with /premium.`, undefined, { remove_keyboard: true });
}

async function startTrial(chat, user, d) {
  const block = await trialBlock(chat, user, d);
  if (block) return d.tg.send(chat, block);
  if (!d.trialSalt) return grantTrial(chat, user, null, d);
  return d.tg.send(chat, 'To keep the trial fair, tap the button below to share your phone number once. I store only a scrambled code made from it, never the number itself.', undefined, {
    keyboard: [[{ text: 'Share my number', request_contact: true }]], one_time_keyboard: true, resize_keyboard: true
  });
}

export async function trialContact(chat, contact, fromId, d) {
  const { db, tg } = d;
  const user = await db.getUser(chat);
  if (!user || !user.onboarded || !d.trialSalt) return;
  if (!contact || !contact.phone_number || contact.user_id !== fromId) return tg.send(chat, 'Please share your own number with the button, not a contact card.', undefined, { remove_keyboard: true });
  const block = await trialBlock(chat, user, d);
  if (block) return tg.send(chat, block, undefined, { remove_keyboard: true });
  return grantTrial(chat, user, phoneHash(contact.phone_number, d.trialSalt), d);
}

const PREMIUM_COMMANDS = new Set(['/programmes', '/programme', '/stopprogramme', '/habits', '/addhabit', '/partner', '/pair', '/unpair', '/join', '/board', '/report', '/ask', '/session', '/contact', '/circle', '/joincircle', '/leavecircle', '/insights']);

/* ---------- admin ---------- */
export async function adminCommand(cmd, text, chat, d) {
  if (!isAdmin(chat, d)) return false;
  const { db, tg, now } = d;
  const date = localParts('Africa/Lagos', now).date;
  const arg = argOf(text);
  switch (cmd) {
    case '/newcode': {
      const [a, b] = arg.split(/\s+/).map(Number);
      const dd = a > 0 && a <= 366 ? Math.floor(a) : 30;
      const count = b > 0 && b <= 20 ? Math.floor(b) : 1;
      const codes = Array.from({ length: count }, () => rand(10));
      await db.addCodes(codes.map((code) => ({ code, days: dd })));
      await tg.send(chat, `Codes (${dd} days each):\n` + codes.map(fmtCode).join('\n'));
      return true;
    }
    case '/grant': {
      const [id, dd] = arg.split(/\s+/);
      const days_ = +dd > 0 && +dd <= 366 ? Math.floor(+dd) : 30;
      const target = id ? await db.getUser(+id) : null;
      if (!target) { await tg.send(chat, 'Usage: /grant CHAT_ID [days]. That user was not found.'); return true; }
      const until = extendPlan(target, days_, now);
      await db.saveUser(target.chat_id, { plan_until: until });
      await tg.send(chat, `Granted ${days_} days to ${target.name || target.chat_id}. Premium until ${dateOf(until, target.tz)}.`);
      await tg.send(target.chat_id, `Premium is active until ${dateOf(until, target.tz)}. Send /help to see the new commands.`).catch(() => {});
      return true;
    }
    case '/revoke': {
      const target = arg ? await db.getUser(+arg) : null;
      if (!target) { await tg.send(chat, 'Usage: /revoke CHAT_ID. That user was not found.'); return true; }
      await db.saveUser(target.chat_id, { plan_until: null });
      await tg.send(chat, `Premium removed for ${target.name || target.chat_id}.`);
      return true;
    }
    case '/stats': {
      const lp = localParts('Africa/Lagos', now);
      const st = await db.stats({ nowIso: now.toISOString(), today: lp.date, weekAgo: addDays(lp.date, -7), monthAgo: addDays(lp.date, -30) });
      await tg.send(chat, statsText(st, lp.date) + '\n\n' + capacityText(await capacityReport(d), st.premium));
      return true;
    }
    case '/members': {
      const all = await db.listAllUsers();
      const prem = all.filter((u) => isPremium(u, now)).length;
      await tg.send(chat, `Members: ${all.filter((u) => u.onboarded).length}\nPremium: ${prem}`);
      return true;
    }
    case '/newchallenge': {
      const m = /^(\d+)\s+(.+)$/.exec(arg);
      if (!m || +m[1] < 1 || +m[1] > 120) { await tg.send(chat, 'Usage: /newchallenge DAYS TITLE, for example /newchallenge 21 21-day consistency'); return true; }
      const ch = await db.addChallenge({ title: m[2].slice(0, 80), start_date: date, end_date: addDays(date, +m[1] - 1) });
      await tg.send(chat, `Challenge started: ${ch.title}, ${ch.start_date} to ${ch.end_date}. Premium members join with /join.`);
      return true;
    }
    case '/endchallenge': await db.endChallenges(); await tg.send(chat, 'The active challenge has ended.'); return true;
    default: return false;
  }
}

export function statsText(s, date) {
  const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
  return [
    `Nuur stats, ${date} (Lagos time)`,
    '',
    `Members: ${s.members} (${s.active} active, ${s.members - s.active} stopped or blocked)`,
    `New: ${s.joined7} this week, ${s.joined30} this month`,
    '',
    `Check-ins today: ${s.checkinsToday}`,
    `Checked in at least once in 7 days: ${s.checkinUsers7} (${pct(s.checkinUsers7, s.active)}% of active)`,
    '',
    `Premium now: ${s.premium} (${pct(s.premium, s.members)}% of members)`,
    `Trials ever taken: ${s.trials}`,
    `Codes: ${s.codesIssued} issued, ${s.codesUsed} redeemed, ${s.codesIssued - s.codesUsed} unused`,
    '',
    `In a programme: ${s.programmes}`,
    `Habits tracked: ${s.habits}`,
    `Active goals: ${s.goals}`,
    `Joined through invite links: ${s.referred ?? 0}`
  ].join('\n');
}

/* ---------- membership ---------- */
// Stage 35: paying with Bachs adds the days by itself, so there is no code. Without BACHS_PREMIUM_PRODUCT, codes work as before.
const seller = (d) => (d.bachs === undefined ? bachsClient() : d.bachs);
const PAY_ROW = [[['Pay ₦5,000 with Bachs', 'prempay:go']]];
async function premiumInfo(chat, user, d) {
  const pays = !!(seller(d) || {}).sellsPremium;
  const url = pays ? '' : d.premiumUrl ? `\nGet a code here: ${d.premiumUrl}` : '\nContact the admin to get a code.';
  const how = pays ? 'Tap the button to pay. Premium opens by itself when the payment arrives, for 30 days. It does not renew on its own.\n\nHave a code already? Send /redeem CODE.' : 'After payment you receive a code. Send /redeem CODE.';
  if (isPremium(user, d.now)) return d.tg.send(chat, `Premium is active until ${dateOf(user.plan_until, user.tz)}.\n\n${pays ? 'To add another 30 days, tap the button. The days are added to your current plan.' : 'To renew, get a new code and send /redeem CODE. The days are added to your current plan.'}${url}`, pays ? PAY_ROW : undefined);
  return d.tg.send(chat, [
    'Nuur Premium: ₦5,000 a month',
    '',
    '/programmes - guided 30-day programmes',
    '/partner - an accountability partner',
    '/join and /board - cohort challenges',
    '/habits - a habit tracker with streaks',
    '/report - a monthly growth report',
    '/ask - ask a mentor a question (one a day)',
    '/session - one 1:1 session with a mentor each month',
    '/circle - start or view your circle of up to 5 who cheer each other on (/circle Name to name it)',
    '/insights - a weekly pattern note written with Claude',
    '',
    how + (user.trial_used || user.plan_until ? '' : `\n\nNew here? Try it free for ${TRIAL_DAYS} days: send /trial.`) + url
  ].join('\n'), pays ? PAY_ROW : undefined);
}
// Bachs needs an email address for the receipt. The app's address is used if there is one; otherwise Nuur asks.
export async function payPremium(chat, user, d, given = null) {
  if (!user.onboarded) return d.tg.send(chat, 'Finish setup first. Send /start.');
  const b = seller(d);
  if (!b || !b.sellsPremium) return premiumInfo(chat, user, d);
  const email = given || (await Promise.resolve(d.db.appEmail(chat)).catch(() => null));
  if (!email) { await d.db.saveUser(chat, { state: 'pay_email', ctx: {} }); return d.tg.send(chat, 'Which email address should your receipt go to? Type it here, or send /premium to go back.'); }
  let url;
  try { url = await b.premium(chat, { email, name: user.name || 'Nuur member' }, d.botLink || 'https://t.me/NuurGrowthBot'); }
  catch (e) { console.error('premium checkout', e.message); return d.tg.send(chat, 'The payment page did not open. Please try again in a few minutes with /premium.'); }
  return d.tg.send(chat, `Your payment page is ready. It is open for one hour, and the receipt goes to ${email}.\n\nI will message you here when the payment arrives.`, undefined, { inline_keyboard: [[{ text: 'Open the payment page', url }]] });
}
export async function payEmail(chat, user, text, d) {
  const email = normEmail(text);
  if (!email) return d.tg.send(chat, 'That does not look like an email address. Type it again, or send /premium to go back.');
  await d.db.saveUser(chat, { state: 'idle', ctx: {} });
  return payPremium(chat, user, d, email);
}

async function redeem(chat, user, text, d) {
  const code = argOf(text).toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!code) return d.tg.send(chat, 'Send /redeem followed by your code, for example /redeem ABCDE-12345.');
  const c = await d.db.getCode(code);
  if (!c || c.used_by || !(await d.db.claimCode(code, chat, d.now.toISOString()))) return d.tg.send(chat, 'That code is not valid or has already been used.');
  const until = extendPlan(user, c.days, d.now);
  await d.db.saveUser(chat, { plan_until: until });
  return d.tg.send(chat, `Premium is active until ${dateOf(until, user.tz)}. Send /help to see the new commands.`);
}

/* ---------- programmes ---------- */
async function showProgrammes(chat, d) {
  const rows = PROGRAMMES.map((p) => [[`Start: ${p.title}`, 'pp:' + p.id]]);
  return d.tg.send(chat, 'Programmes:\n' + PROGRAMMES.map((p) => `${p.title} (${p.days.length} days)\n${p.blurb}`).join('\n\n'), rows);
}

async function showProgramme(chat, user, d) {
  const { db, tg, now } = d;
  const { date } = localParts(user.tz, now);
  const en = await db.getEnrol(chat);
  const p = en && getProgramme(en.programme);
  if (!p) return tg.send(chat, 'You are not on a programme. Send /programmes to pick one.');
  const dayNo = daysBetween(en.start_date, date) + 1;
  if (dayNo > p.days.length) {
    const done = (en.done || []).length;
    await db.deleteEnrol(chat);
    return tg.send(chat, `You finished ${p.title}. You marked ${done} of ${p.days.length} days as done. Send /programmes to start another.`);
  }
  const x = p.days[dayNo - 1];
  const isDone = (en.done || []).includes(dayNo);
  const text = `${p.title}, day ${dayNo} of ${p.days.length}\n\n${x.t}\n${x.l}\n\nToday's task: ${x.k}` + (isDone ? '\n\nDone.' : '');
  return tg.send(chat, text, isDone ? undefined : [[['Mark done', 'pm:' + dayNo]]]);
}

async function startProgramme(chat, user, id, d) {
  const { db, tg, now } = d;
  const p = getProgramme(id);
  if (!p) return tg.send(chat, 'That programme is not available. Send /programmes.');
  const { date } = localParts(user.tz, now);
  const en = await db.getEnrol(chat);
  const cur = en && getProgramme(en.programme);
  if (cur && daysBetween(en.start_date, date) + 1 <= cur.days.length) return tg.send(chat, `You are already on ${cur.title}. Send /stopprogramme first if you want to change.`);
  await db.saveEnrol(chat, { programme: p.id, start_date: date, done: [] });
  return showProgramme(chat, user, d);
}

async function markProgramme(chat, user, val, d) {
  const { db, tg, now } = d;
  const { date } = localParts(user.tz, now);
  const en = await db.getEnrol(chat);
  const p = en && getProgramme(en.programme);
  const n = parseInt(val, 10);
  if (!p || !(n >= 1 && n <= p.days.length) || n > daysBetween(en.start_date, date) + 1) return tg.send(chat, 'That step has ended. Send /programme.');
  const done = [...new Set([...(en.done || []), n])];
  await db.saveEnrol(chat, { done });
  return tg.send(chat, `Day ${n} done. ${done.length} of ${p.days.length} days completed.`);
}

export async function programmeLine(chat, user, date, db, now) {
  if (!isPremium(user, now)) return '';
  const en = await db.getEnrol(chat);
  const p = en && getProgramme(en.programme);
  if (!p) return '';
  const n = daysBetween(en.start_date, date) + 1;
  return n >= 1 && n <= p.days.length ? `\n\nProgramme day ${n}: ${p.days[n - 1].t}. Send /programme for today's lesson.` : '';
}

/* ---------- habits ---------- */
async function showHabits(chat, user, d) {
  const { db, tg, now } = d;
  const { date } = localParts(user.tz, now);
  const hs = await db.listHabits(chat);
  if (!hs.length) return tg.send(chat, 'You have no habits yet. Send /addhabit followed by the habit, for example /addhabit Read 10 pages.');
  const lines = [], rows = [];
  for (const h of hs) {
    const done = await db.hasHabitLog(h.id, date);
    const st = computeStreak(await db.listHabitDays(h.id), date).current;
    lines.push(`${done ? '[x]' : '[ ]'} ${h.title} (streak ${days(st)})`);
    rows.push([[`${done ? 'Undo' : 'Done'}: ${h.title.slice(0, 22)}`, 'ht:' + h.id], ['Remove', 'hx:' + h.id]]);
  }
  if (hs.length < 5) rows.push([['Add habit', 'ha']]);
  return tg.send(chat, 'Today\'s habits:\n' + lines.join('\n'), rows);
}

async function beginHabit(chat, text, d) {
  const hs = await d.db.listHabits(chat);
  if (hs.length >= 5) return d.tg.send(chat, 'You have 5 habits. Remove one with /habits first.');
  const arg = argOf(text);
  if (arg) return createHabit(chat, arg, d);
  await d.db.saveUser(chat, { state: 'habit_title', ctx: {} });
  return d.tg.send(chat, 'What is the habit? Type it in one line.');
}

async function createHabit(chat, title, d) {
  const hs = await d.db.listHabits(chat);
  await d.db.saveUser(chat, { state: 'idle', ctx: {} });
  if (hs.length >= 5) return d.tg.send(chat, 'You have 5 habits. Remove one with /habits first.');
  await d.db.addHabit(chat, title.replace(/\s+/g, ' ').slice(0, 40));
  return d.tg.send(chat, 'Habit added. Send /habits to log it each day.');
}

async function toggleHabit(chat, user, val, d) {
  const h = await d.db.getHabit(chat, parseInt(val, 10));
  if (!h) return d.tg.send(chat, 'That habit is gone. Send /habits.');
  const { date } = localParts(user.tz, d.now);
  if (await d.db.hasHabitLog(h.id, date)) await d.db.deleteHabitLog(h.id, date); else await d.db.addHabitLog(chat, h.id, date);
  return showHabits(chat, user, d);
}

/* ---------- partner ---------- */
export async function notifyPartner(chat, user, d) {
  try {
    if (!user.partner_id || !isPremium(user, d.now)) return;
    const p = await d.db.getUser(user.partner_id);
    if (!p || !isPremium(p, d.now) || p.active === false) return;
    await d.tg.send(p.chat_id, `${user.name || 'Your partner'} checked in today.`);
  } catch { /* partner may have blocked the bot */ }
}

async function showPartner(chat, user, d) {
  const { db, tg, now } = d;
  if (!user.partner_id) {
    let token = user.pair_token;
    if (!token) { token = rand(6); await db.saveUser(chat, { pair_token: token }); }
    return tg.send(chat, `You have no partner yet.\nYour pairing code: ${token}\n\nGive it to one other premium member, who sends /pair ${token}. Or send /pair CODE to use theirs.`);
  }
  const p = await db.getUser(user.partner_id);
  if (!p) { await db.saveUser(chat, { partner_id: null }); return tg.send(chat, 'Your partner has left. Send /partner to pair again.'); }
  const pd = localParts(p.tz, now).date;
  const checked = await db.getCheckin(p.chat_id, pd);
  const st = computeStreak(withFreezes(await db.listDays(p.chat_id), p), pd).current;
  return tg.send(chat, `Your partner: ${p.name || 'Member'}\nToday: ${checked ? 'checked in' : 'not yet'}\nStreak: ${days(st)}`, [[['Unpair', 'pu']]]);
}

async function pair(chat, user, text, d) {
  const { db, tg, now } = d;
  const code = argOf(text).toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (user.partner_id) return tg.send(chat, 'You already have a partner. Send /partner to see them, or /unpair first.');
  if (!code) return tg.send(chat, 'Send /pair followed by your partner\'s code.');
  const o = await db.getUserByToken(code);
  if (!o || o.chat_id === chat) return tg.send(chat, 'I could not find that code.');
  if (!isPremium(o, now)) return tg.send(chat, 'That member does not have premium, so they cannot pair yet.');
  if (o.partner_id) return tg.send(chat, 'That member already has a partner.');
  await db.saveUser(chat, { partner_id: o.chat_id });
  await db.saveUser(o.chat_id, { partner_id: chat });
  await tg.send(o.chat_id, `${user.name || 'A member'} is now your accountability partner. Send /partner to see their status.`).catch(() => {});
  return tg.send(chat, `You are now paired with ${o.name || 'your partner'}. Send /partner to see their status.`);
}

async function unpair(chat, user, d) {
  if (!user.partner_id) return d.tg.send(chat, 'You have no partner.');
  const pid = user.partner_id;
  await d.db.saveUser(chat, { partner_id: null });
  await d.db.saveUser(pid, { partner_id: null });
  await d.tg.send(pid, `${user.name || 'Your partner'} has ended the pairing.`).catch(() => {});
  return d.tg.send(chat, 'You are no longer paired.');
}

/* ---------- challenges ---------- */
async function activeChallenge(d, date) {
  const ch = await d.db.getActiveChallenge();
  return ch && ch.end_date >= date ? ch : null;
}

async function joinChallenge(chat, user, d) {
  const { date } = localParts(user.tz, d.now);
  const ch = await activeChallenge(d, date);
  if (!ch) return d.tg.send(chat, 'No challenge is running right now.');
  if (await d.db.isChallengeMember(ch.id, chat)) return d.tg.send(chat, `You are already in ${ch.title}. Send /board to see the standings.`);
  await d.db.joinChallenge(ch.id, chat);
  return d.tg.send(chat, `You joined ${ch.title}, ${ch.start_date} to ${ch.end_date}. Every day you check in counts. Send /board for the standings.`);
}

async function showBoard(chat, user, d) {
  const { date } = localParts(user.tz, d.now);
  const ch = await activeChallenge(d, date);
  if (!ch) return d.tg.send(chat, 'No challenge is running right now.');
  if (!(await d.db.isChallengeMember(ch.id, chat))) return d.tg.send(chat, 'Join the challenge first with /join.');
  const to = date < ch.end_date ? date : ch.end_date;
  const rows = (await d.db.challengeBoard({ challenge_id: ch.id, start: ch.start_date, end: to, chat })).map((r) => ({ id: Number(r.chat_id), name: r.name || 'Member', n: Number(r.n), rk: Number(r.rk) }));
  const lines = rows.filter((r) => r.rk <= 10).map((r) => `${r.rk}. ${r.name}: ${r.n} check-in${r.n === 1 ? '' : 's'}${r.id === chat ? ' (you)' : ''}`);
  const me = rows.find((r) => r.id === chat);
  if (me && me.rk > 10) lines.push('...', `${me.rk}. You: ${me.n}`);
  return d.tg.send(chat, `${ch.title}\n${ch.start_date} to ${ch.end_date}\n\n${lines.join('\n')}`);
}

/* ---------- monthly report ---------- */
export function buildMonthly({ ym, span, checkins, goals, tz, lastDate }) {
  const n = checkins.length;
  const moods = checkins.filter((c) => c.mood);
  const avg = (a) => a.reduce((s, c) => s + c.mood, 0) / a.length;
  const lines = [`Your month: ${ym}`, `Check-ins: ${n} of ${span} (${Math.round((100 * n) / span)}%)`];
  lines.push(`Longest streak: ${days(computeStreak(checkins.map((c) => c.day), lastDate).longest)}`);
  if (moods.length) lines.push(`Average mood: ${avg(moods).toFixed(1)} out of 5`);
  const a = moods.filter((c) => +c.day.slice(8) <= 15), b = moods.filter((c) => +c.day.slice(8) > 15);
  if (a.length && b.length) lines.push(`Mood, first half then second half: ${avg(a).toFixed(1)} then ${avg(b).toFixed(1)}`);
  const by = {};
  for (const c of checkins) by[dayName(c.day)] = (by[dayName(c.day)] || 0) + 1;
  const best = Object.entries(by).sort((x, y) => y[1] - x[1])[0];
  if (best) lines.push(`Most check-ins on: ${best[0]}`);
  const t = { yes: 0, partly: 0, no: 0 };
  for (const c of checkins) if (t[c.prev_done] !== undefined) t[c.prev_done]++;
  if (t.yes + t.partly + t.no) lines.push(`Priorities done: ${t.yes} yes, ${t.partly} partly, ${t.no} no`);
  const fin = goals.filter((g) => g.status === 'done' && g.done_at && localParts(tz, new Date(g.done_at)).date.startsWith(ym));
  if (fin.length) lines.push(`Goals finished: ${fin.map((g) => g.title).join('; ')}`);
  const extra = monthlyExtras(checkins);
  if (extra.length) lines.push('', ...extra);
  return lines.join('\n');
}
const monthSpan = (ym) => { const [y, m] = ym.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).getUTCDate(); };
const prevMonth = (date) => addDays(date.slice(0, 8) + '01', -1).slice(0, 7);

async function showReport(chat, user, d) {
  const { date } = localParts(user.tz, d.now);
  const ym = date.slice(0, 7);
  const checkins = await d.db.listCheckinsBetween(chat, ym + '-01', date);
  if (!checkins.length) return d.tg.send(chat, 'You have no check-ins this month yet.');
  return d.tg.send(chat, buildMonthly({ ym, span: +date.slice(8), checkins, goals: await d.db.listGoals(chat), tz: user.tz, lastDate: date }));
}

/* ---------- routing ---------- */
export async function premiumCommand(cmd, text, chat, user, d) {
  switch (cmd) {
    case '/premium': await premiumInfo(chat, user, d); return true;
    case '/redeem': await redeem(chat, user, text, d); return true;
    case '/trial': await startTrial(chat, user, d); return true;
  }
  if (!PREMIUM_COMMANDS.has(cmd)) return false;
  if (!isPremium(user, d.now)) { await need(chat, d); return true; }
  switch (cmd) {
    case '/programmes': await showProgrammes(chat, d); break;
    case '/programme': await showProgramme(chat, user, d); break;
    case '/stopprogramme': await d.db.deleteEnrol(chat); await d.tg.send(chat, 'Programme stopped. Send /programmes to start another.'); break;
    case '/habits': await showHabits(chat, user, d); break;
    case '/addhabit': await beginHabit(chat, text, d); break;
    case '/partner': await showPartner(chat, user, d); break;
    case '/pair': await pair(chat, user, text, d); break;
    case '/unpair': await unpair(chat, user, d); break;
    case '/join': await joinChallenge(chat, user, d); break;
    case '/board': await showBoard(chat, user, d); break;
    case '/report': await showReport(chat, user, d); break;
    case '/ask': await beginAsk(chat, user, text, d); break;
    case '/session': await sessionStatus(chat, user, d); break;
    case '/contact': await sessionContactStart(chat, user, d); break;
    case '/circle': await circleCommand(chat, user, d, text); break;
    case '/joincircle': await joinCircle(chat, user, text, d); break;
    case '/leavecircle': await leaveCircle(chat, user, d); break;
    case '/insights': await insightsCommand(chat, user, d); break;
  }
  return true;
}

export async function premiumState(state, text, chat, user, d) {
  if (!['habit_title', 'ask', 'session_note', 'session_contact'].includes(state)) return false;
  if (!isPremium(user, d.now)) { await d.db.saveUser(chat, { state: 'idle', ctx: {} }); await need(chat, d); return true; }
  if (state === 'habit_title') await createHabit(chat, text, d);
  else if (state === 'ask') await sendAsk(chat, user, text, (user.ctx && user.ctx.topic) || 'other', d);
  else if (state === 'session_note') await createSession(chat, user, text, d);
  else await sessionContact(chat, user, text, d);
  return true;
}

export async function premiumCallback(kind, val, chat, user, d) {
  if (kind === 'pu') { await unpair(chat, user, d); return true; }
  if (kind === 'at' || kind === 'st') { if (!isPremium(user, d.now)) { await need(chat, d); return true; } await (kind === 'at' ? askTopic(chat, user, val, d) : sessionTopic(chat, user, val, d)); return true; }
  if (kind === 'cl') { if (!isPremium(user, d.now)) { await need(chat, d); return true; } await leaveCircle(chat, user, d); return true; }
  if (!['pp', 'pm', 'ht', 'hx', 'ha'].includes(kind)) return false;
  if (!isPremium(user, d.now)) { await need(chat, d); return true; }
  switch (kind) {
    case 'pp': await startProgramme(chat, user, val, d); break;
    case 'pm': await markProgramme(chat, user, val, d); break;
    case 'ht': await toggleHabit(chat, user, val, d); break;
    case 'hx': await d.db.deleteHabit(chat, parseInt(val, 10)); await showHabits(chat, user, d); break;
    case 'ha': await beginHabit(chat, '', d); break;
  }
  return true;
}

/* ---------- scheduled (called per user from the reminder cron) ---------- */
export async function premiumCron(u, d) {
  const { db, tg, now } = d;
  if (!isPremium(u, now)) return 0;
  const { date, hm } = localParts(u.tz, now);
  let sent = 0;

  const left = daysBetween(date, dateOf(u.plan_until, u.tz));
  if (left >= 0 && left <= 3 && u.last_notice !== date && (await db.claim(u.chat_id, 'last_notice', date))) {
    const url = d.premiumUrl ? ` Get a code here: ${d.premiumUrl}` : '';
    const pays = !!(seller(d) || {}).sellsPremium;
    try { await tg.send(u.chat_id, `Your premium ends on ${dateOf(u.plan_until, u.tz)}. ${pays ? 'To add another 30 days, tap the button.' : `Renew with a new code: send /redeem CODE.${url}`}`, pays ? PAY_ROW : undefined); }
    catch (e) { await db.saveUser(u.chat_id, { last_notice: u.last_notice ?? null }).catch(() => {}); throw e; }
    sent++;
  }

  if (u.partner_id && hm >= '19:00' && hm < '21:00' && u.last_nudge !== date) {
    const p = await db.getUser(u.partner_id);
    if (p && isPremium(p, now) && !(await db.getCheckin(u.chat_id, date)) && (await db.getCheckin(p.chat_id, localParts(p.tz, now).date)) && (await db.claim(u.chat_id, 'last_nudge', date))) {
      try { await tg.send(u.chat_id, `${p.name || 'Your partner'} has checked in today. Your turn.`, [[['Check in', 'go']]]); }
      catch (e) { await db.saveUser(u.chat_id, { last_nudge: u.last_nudge ?? null }).catch(() => {}); throw e; }
      sent++;
    }
  }

  if (date.slice(8) === '01' && hm >= '09:00' && hm < '12:00') {
    const ym = prevMonth(date);
    if (u.last_report !== ym && (await db.claim(u.chat_id, 'last_report', ym))) {
      const checkins = await db.listCheckinsBetween(u.chat_id, ym + '-01', ym + '-' + String(monthSpan(ym)).padStart(2, '0'));
      if (checkins.length) {
        try { await tg.send(u.chat_id, buildMonthly({ ym, span: monthSpan(ym), checkins, goals: await db.listGoals(u.chat_id), tz: u.tz, lastDate: ym + '-' + String(monthSpan(ym)).padStart(2, '0') })); }
        catch (e) { await db.saveUser(u.chat_id, { last_report: u.last_report ?? null }).catch(() => {}); throw e; }
        sent++;
      }
    }
  }
  return sent;
}
