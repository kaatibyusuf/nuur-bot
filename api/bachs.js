// Bachs calls this address when someone pays. The logic is in lib/bachs.js.
// This form of handler is used because the signature must be checked against the exact text Bachs sent.
import { db } from '../lib/db.js';
import { tg } from '../lib/telegram.js';
import { bachsHook } from '../lib/bachs.js';
export const POST = (request) => bachsHook(request, { db, tg, admin: process.env.ADMIN_CHAT_ID || null, secret: String(process.env.BACHS_WEBHOOK_SECRET || '').trim(), key: String(process.env.BACHS_API_KEY || '').trim() });
