import { runReminders, runBroadcasts } from '../lib/logic.js';
import { db } from '../lib/db.js';
import { tg } from '../lib/telegram.js';
import { claudeNote } from '../lib/claude.js';

export default async function handler(req, res) {
  const ok = process.env.CRON_SECRET && req.headers.authorization === `Bearer ${process.env.CRON_SECRET}`;
  if (!ok) return res.status(401).end();
  try {
    const r = await runReminders({ db, tg, premiumUrl: process.env.PREMIUM_URL || '', ai: process.env.ANTHROPIC_API_KEY ? claudeNote : null, admin: Number(process.env.ADMIN_CHAT_ID) || null, bookChannel: process.env.BOOK_CHANNEL || '' });
    r.broadcast = await runBroadcasts({ db, tg, now: new Date(), admin: Number(process.env.ADMIN_CHAT_ID) || null }, 40000);
    return res.status(200).json(r);
  }
  catch (e) { console.error('cron failed', e.message); return res.status(500).json({ error: 'failed' }); }
}
