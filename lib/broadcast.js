import { isPremium } from './premium.js';
import { localParts, addDays, isPaused } from './util.js';

const isAdmin = (chat, d) => !!d.admin && chat === d.admin;
const argOf = (text) => { const i = text.search(/\s/); return i < 0 ? '' : text.slice(i + 1).trim(); };
const realSleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BATCH = 25; // under Telegram's limit of about 30 messages a second

// Win-back audiences. quiet: has checked in before, but not in the last 7 days. never: finished setup, never checked in.
// Members on a pause, and members who joined in the last 2 days, are left alone.
const WINBACK = ['quiet', 'never'];
const LABEL = { all: 'everyone', premium: 'premium only', quiet: 'quiet for 7 days', never: 'never checked in' };
const CHECKIN_ROW = [[['Check in', 'go']]];
async function winback(d) {
  const today = localParts('Africa/Lagos', d.now).date, weekAgo = addDays(today, -7);
  const [users, rows] = await Promise.all([d.db.listActiveUsers(), d.db.checkinRows('2020-01-01', addDays(today, 1))]);
  const ever = new Set(), recent = new Set();
  for (const r of rows) { const k = String(r.chat_id); ever.add(k); if (String(r.day).slice(0, 10) >= weekAgo) recent.add(k); }
  const settled = (u) => !u.created_at || d.now.getTime() - Date.parse(u.created_at) > 2 * 864e5;
  const ok = users.filter((u) => u.onboarded && u.active !== false && !isPaused(u, today));
  return {
    quiet: new Set(ok.filter((u) => ever.has(String(u.chat_id)) && !recent.has(String(u.chat_id))).map((u) => String(u.chat_id))),
    never: new Set(ok.filter((u) => !ever.has(String(u.chat_id)) && settled(u)).map((u) => String(u.chat_id)))
  };
}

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
      const c = await counts(d), w = await winback(d);
      await db.saveUser(chat, { ctx: { broadcast: msg } });
      await tg.send(chat, `Preview:\n\n${msg}\n\nWho should receive it? The two win-back groups also get a Check in button.`, [
        [[`Everyone (${c.all})`, 'bc:all'], [`Premium only (${c.premium})`, 'bc:prem']],
        [[`Quiet 7 days (${w.quiet.size})`, 'bc:quiet'], [`Never checked in (${w.never.size})`, 'bc:never']],
        [['Cancel', 'bc:no']]
      ]);
      return true;
    }
    case '/broadcaststatus': {
      const b = await db.latestBroadcast();
      await tg.send(chat, b ? `Latest broadcast: ${LABEL[b.audience] || b.audience}\nSent ${b.sent} of ${b.total}, failed ${b.failed}.\n${b.done ? 'Finished.' : 'Still sending.'}` : 'No broadcasts yet.');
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
  if (!msg || !['all', 'prem', ...WINBACK].includes(val)) return tg.send(chat, 'That broadcast is no longer pending. Send /broadcast again.');
  if (await db.getOpenBroadcast()) { return tg.send(chat, 'Another broadcast is still sending. Wait for it to finish, or send /stopbroadcast.'); }
  const c = await counts(d);
  const audience = val === 'prem' ? 'premium' : val;
  const total = WINBACK.includes(audience) ? (await winback(d))[audience].size : audience === 'premium' ? c.premium : c.all;
  if (!total) { await db.saveUser(chat, { ctx: {} }); return tg.send(chat, 'Nobody is in that group right now. Nothing was sent.'); }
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
  const only = WINBACK.includes(locked.audience) ? (await winback(d))[locked.audience] : null;
  do {
    const rows = await db.listRecipients(locked.audience, cursor, BATCH, now.toISOString());
    if (!rows.length) { finished = true; break; }
    const t0 = Date.now();
    const to = only ? rows.filter((r) => only.has(String(r.chat_id))) : rows;
    await Promise.all(to.map(async (r) => {
      try { await (only ? tg.send(r.chat_id, locked.text, CHECKIN_ROW) : tg.send(r.chat_id, locked.text)); sent++; n++; }
      catch (e) { failed++; if (e.code === 403) await db.saveUser(r.chat_id, { active: false }); }
    }));
    cursor = rows[rows.length - 1].chat_id;
    await db.saveBroadcast(locked.id, { cursor, sent, failed });
    if (rows.length < BATCH) { finished = true; break; }
    const wait = 1000 - (Date.now() - t0);
    if (wait > 0 && to.length) await sleep(wait);
  } while (Date.now() - start < budgetMs);
  await db.saveBroadcast(locked.id, finished ? { cursor, sent, failed, done: true, lock_until: null } : { cursor, sent, failed, lock_until: null });
  if (finished && d.admin) await tg.send(d.admin, `Broadcast finished. Sent ${sent} of ${locked.total}, failed ${failed}.`).catch(() => {});
  return n;
}
