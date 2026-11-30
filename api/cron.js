import { runReminders } from '../lib/logic.js';
import { db } from '../lib/db.js';
import { tg } from '../lib/telegram.js';

export default async function handler(req, res) {
  const ok = process.env.CRON_SECRET && req.headers.authorization === `Bearer ${process.env.CRON_SECRET}`;
  if (!ok) return res.status(401).end();
  try { const r = await runReminders({ db, tg, premiumUrl: process.env.PREMIUM_URL || '' }); return res.status(200).json(r); }
  catch (e) { console.error('cron failed', e.message); return res.status(500).json({ error: 'failed' }); }
}
