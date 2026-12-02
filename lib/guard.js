import { handleUpdate } from './logic.js';

const realSleep = (ms) => new Promise((r) => setTimeout(r, ms));
const chatOf = (u) => (u && u.callback_query ? u.callback_query.from && u.callback_query.from.id : u && u.message && u.message.chat && u.message.chat.id);
export const LOCK_SECONDS = 10;

// Handles one Telegram update safely under load:
// 1. a repeated update_id (Telegram retries when we answer slowly) is dropped;
// 2. one member's updates are handled one at a time, so two quick taps cannot overwrite each other.
// If the database is unavailable for either step, the update is handled anyway.
export async function processUpdate(update, deps) {
  const { db } = deps;
  const now = () => (deps.now ? new Date(deps.now) : new Date());
  if (update && Number.isInteger(update.update_id)) {
    let fresh = true;
    try { fresh = await db.markUpdate(update.update_id); } catch { fresh = true; }
    if (!fresh) return 'duplicate';
  }
  const chat = chatOf(update);
  let locked = false;
  if (chat) {
    const sleep = deps.sleep || realSleep;
    for (let i = 0; i < 4 && !locked; i++) {
      try { locked = await db.lockUser(chat, now().toISOString(), new Date(now().getTime() + LOCK_SECONDS * 1000).toISOString()); }
      catch { break; }
      if (!locked && i < 3) await sleep(300);
    }
  }
  try { await handleUpdate(update, deps); }
  finally { if (locked) await db.unlockUser(chat).catch(() => {}); }
  return 'ok';
}
