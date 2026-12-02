import { isPremium } from './premium.js';
import { joinCircle, parseCircleRef } from './extras.js';

// A member who is already set up taps a circle invite link. Premium members join at once; others are told what it needs.
export async function circleInviteStart(chat, user, token, d) {
  if (!isPremium(user, d.now)) {
    const c = await d.db.getCircleByToken(token);
    const name = c && c.name ? `the circle "${c.name}"` : 'a circle';
    return d.tg.send(chat, `You were invited to ${name}. Circles are a premium feature. Send /premium to see how to join, then send /joincircle ${token}.`);
  }
  return joinCircle(chat, user, `/joincircle ${token}`, d);
}
export { parseCircleRef };
