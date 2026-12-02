import { handleUpdate } from '../lib/logic.js';
import { db } from '../lib/db.js';
import { tg } from '../lib/telegram.js';
import { transcribe } from '../lib/stt.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(200).send('Nuur is running');
  if (!process.env.TELEGRAM_WEBHOOK_SECRET || req.headers['x-telegram-bot-api-secret-token'] !== process.env.TELEGRAM_WEBHOOK_SECRET) return res.status(401).end();
  try { await handleUpdate(req.body, { db, tg, admin: Number(process.env.ADMIN_CHAT_ID) || null, premiumUrl: process.env.PREMIUM_URL || '', trialSalt: process.env.TRIAL_SALT || '', botLink: process.env.BOT_LINK || 'https://t.me/NuurGrowthBot', stt: process.env.STT_API_KEY ? async (id) => transcribe(await tg.fileBuffer(id)) : null }); } catch (e) { console.error('update failed', e.message); }
  return res.status(200).json({ ok: true });
}
