import { issueSaleCode, secretOk } from '../lib/selar.js';
import { db } from '../lib/db.js';
import { tg } from '../lib/telegram.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();
  if (!secretOk(req.headers['x-nuur-secret'], process.env.SELAR_SECRET)) return res.status(401).json({ ok: false });
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
    const out = await issueSaleCode(body, {
      db, tg,
      admin: Number(process.env.ADMIN_CHAT_ID) || null,
      productMatch: process.env.SELAR_PRODUCT_MATCH || '',
      days: Number(process.env.SELAR_DAYS) || 30,
      botLink: process.env.BOT_LINK || ''
    });
    return res.status(out.status).json(out.json);
  } catch (e) {
    console.error('selar failed', e.message);
    return res.status(500).json({ ok: false });
  }
}
