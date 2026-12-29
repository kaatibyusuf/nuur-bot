// Gentle follow-ups around the daily check-in:
// 1. a nudge when someone starts a check-in but never types their priority,
// 2. an automatic offer of the free trial at the fifth check-in, once the first three days are behind them,
// 3. an invite prompt at the tenth check-in.
// Nothing here needs a new database column: the start time and the "already nudged" flag live in the user's ctx.
import { localParts } from './util.js';
import { TRIAL_DAYS } from './premium.js';
import { isPremium } from './premium.js';

export const NUDGE_AFTER_MIN = 60;
export const NUDGE_UNTIL_MIN = 360;
const OPEN_STATES = ['yd', 'mood', 'priority'];

export const withStart = (ctx, now) => ({ ...(ctx || {}), started: now.toISOString() });

export function unfinishedDue(u, now) {
  const c = u.ctx;
  if (!OPEN_STATES.includes(u.state) || !c || !c.started || c.nudged) return false;
  const mins = (now.getTime() - Date.parse(c.started)) / 60000;
  return mins >= NUDGE_AFTER_MIN && mins <= NUDGE_UNTIL_MIN;
}

export const nudgeText = (name) =>
  `${name ? name + ', you' : 'You'} started today's check-in but have not finished it.\n\nA check-in counts once you type your priority, so your streak stays safe only after that. It takes less than a minute.`;

// Returns 1 when a nudge was sent, otherwise 0.
export async function nudgeUnfinished(u, { db, tg, now }) {
  if (!unfinishedDue(u, now)) return 0;
  const { date } = localParts(u.tz, now);
  if (localParts(u.tz, new Date(u.ctx.started)).date !== date) return 0;
  if (await db.getCheckin(u.chat_id, date)) return 0;
  // Re-read, so a member who answered a moment ago is not nudged and their answer is not overwritten.
  const fresh = await db.getUser(u.chat_id);
  if (!fresh || !unfinishedDue(fresh, now)) return 0;
  await db.saveUser(u.chat_id, { ctx: { ...fresh.ctx, nudged: true } });
  await tg.send(u.chat_id, nudgeText(fresh.name), [[['Finish my check-in', 'go']]]);
  return 1;
}

export const trialOffer = () =>
  `That is five check-ins. You can now try premium free for ${TRIAL_DAYS} days: send /trial.\n\nPremium adds an accountability partner, circles with friends, guided programmes and real mentors.`;

export const inviteOffer = (link) =>
  `Ten check-ins done. Know someone who would gain from a daily check-in?\n\nYour personal invite link:\n${link}\n\nWhen they finish setup, you will be told.`;

// count = number of check-in days after today's was saved.
export async function afterCheckinPrompts(chat, user, count, { tg, now, botLink }) {
  if (count === 5 && !isPremium(user, now) && !user.trial_used && !user.plan_until) {
    await tg.send(chat, trialOffer());
    return 'trial';
  }
  if (count === 10 && botLink) {
    await tg.send(chat, inviteOffer(`${botLink}?start=ref_${chat}`));
    return 'invite';
  }
  return null;
}
