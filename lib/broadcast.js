import { isPremium } from './premium.js';

const isAdmin = (chat, d) => !!d.admin && chat === d.admin;
const argOf = (text) => { const i = text.search(/\s/); return i < 0 ? '' : text.slice(i + 1).trim(); };
const realSleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BATCH = 25; // under Telegram's limit of about 30 messages a second

async function counts(d) {
  const all = (await d.db.listAllUsers()).filter((u) => u.onboarded && u.active !== false);
  return { all: all.length, premium: all.filter((u) => isPremium(u, d.now)).length };
}

export async function adminBroadcast(cmd, text, chat, d) {
  if (!isAdmin(chat, d)) return false;
  const { db, tg } = d;
  switch (cmd) {
    case '/broadcast': {
      const msg = argOf(text);
      if (!msg) { await tg.send(chat, 'Usage: /broadcast your message. I will show a preview before anything is sent.'); return true; }
      if (msg.length > 3500) { await tg.send(chat, 'That message is too long. Keep it under 3500 characters.'); return true; }
      const c = await counts(d);
      await db.saveUser(chat, { ctx: { broadcast: msg } });
      await tg.send(chat, `Preview:\n\n${msg}\n\nWho should receive it?`, [
        [[`Everyone (${c.all})`, 'bc:all'], [`Premium only (${c.premium})`, 'bc:prem']],
        [['Cancel', 'bc:no']]
      ]);
      return true;
    }
    case '/broadcaststatus': {
      const b = await db.latestBroadcast();
      await tg.send(chat, b ? `Latest broadcast: ${b.audience === 'premium' ? 'premium only' : 'everyone'}\nSent ${b.sent} of ${b.total}, failed ${b.failed}.\n${b.done ? 'Finished.' : 'Still sending.'}` : 'No broadcasts yet.');
      return true;
    }
    case '/stopbroadcast': {
      const b = await db.getOpenBroadcast();
      if (!b) { await tg.send(chat, 'Nothing is being sent.'); return true; }
      await db.saveBroadcast(b.id, { done: true });
      await tg.send(chat, `Stopped. Sent ${b.sent} of ${b.total}.`);
      return true;
    }
    default: return false;
  }
}

export async function broadcastCallback(val, chat, d) {
  if (!isAdmin(chat, d)) return;
  const { db, tg } = d;
  const me = await db.getUser(chat);
  const msg = me && me.ctx && me.ctx.broadcast;
  if (val === 'no') { await db.saveUser(chat, { ctx: {} }); return tg.send(chat, 'Cancelled. Nothing was sent.'); }
  if (!msg || (val !== 'all' && val !== 'prem')) return tg.send(chat, 'That broadcast is no longer pending. Send /broadcast again.');
  if (await db.getOpenBroadcast()) { return tg.send(chat, 'Another broadcast is still sending. Wait for it to finish, or send /stopbroadcast.'); }
  const c = await counts(d);
  const audience = val === 'prem' ? 'premium' : 'all';
  const total = audience === 'premium' ? c.premium : c.all;
  await db.saveUser(chat, { ctx: {} });
  await db.addBroadcast(msg, audience, total);
  await tg.send(chat, `Sending to ${total} ${total === 1 ? 'person' : 'people'}. I will keep going until everyone has it, and tell you when it is done.`);
  return runBroadcasts(d, 25000);
}

export async function runBroadcasts(d, budgetMs = 25000) {
  const { db, tg, now } = d;
  const sleep = d.sleep || realSleep;
  const b = await db.getOpenBroadcast();
  if (!b) return 0;
  const until = new Date(Date.now() + budgetMs + 30000).toISOString();
  const locked = await db.lockBroadcast(b.id, new Date().toISOString(), until);
  if (!locked) return 0;
  const start = Date.now();
  let cursor = locked.cursor, sent = locked.sent, failed = locked.failed, n = 0;
  let finished = false;
  do {
    const rows = await db.listRecipients(locked.audience, cursor, BATCH, now.toISOString());
    if (!rows.length) { finished = true; break; }
    const t0 = Date.now();
    await Promise.all(rows.map(async (r) => {
      try { await tg.send(r.chat_id, locked.text); sent++; n++; }
      catch (e) { failed++; if (e.code === 403) await db.saveUser(r.chat_id, { active: false }); }
    }));
    cursor = rows[rows.length - 1].chat_id;
    await db.saveBroadcast(locked.id, { cursor, sent, failed });
    if (rows.length < BATCH) { finished = true; break; }
    const wait = 1000 - (Date.now() - t0);
    if (wait > 0) await sleep(wait);
  } while (Date.now() - start < budgetMs);
  await db.saveBroadcast(locked.id, finished ? { cursor, sent, failed, done: true, lock_until: null } : { cursor, sent, failed, lock_until: null });
  if (finished && d.admin) await tg.send(d.admin, `Broadcast finished. Sent ${sent} of ${locked.total}, failed ${failed}.`).catch(() => {});
  return n;
}
