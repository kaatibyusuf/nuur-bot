import { timingSafeEqual } from 'node:crypto';
import { newCode, fmtCode } from './premium.js';

export function secretOk(given, expected) {
  if (!expected || typeof given !== 'string') return false;
  const a = Buffer.from(given), b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

const pick = (b, keys) => { for (const k of keys) if (b && b[k] != null && String(b[k]).trim()) return String(b[k]).trim(); return ''; };

// Turns a Selar sale (sent by Zapier) into one premium code. Returns { status, json }.
export async function issueSaleCode(body, d) {
  const match = (d.productMatch || '').trim().toLowerCase();
  if (!match) return { status: 503, json: { ok: false, error: 'SELAR_PRODUCT_MATCH is not set' } };
  const product = pick(body, ['product', 'product_name', 'productName', 'item']);
  if (!product.toLowerCase().includes(match)) return { status: 200, json: { ok: true, ignored: true } };
  const email = pick(body, ['email', 'buyer_email', 'customer_email']).slice(0, 120);
  const ref = pick(body, ['ref', 'sale_id', 'saleId', 'reference', 'order_id', 'id']).slice(0, 80);
  const link = d.botLink || 'https://t.me/NuurGrowthBot';
  const days = d.days > 0 && d.days <= 366 ? Math.floor(d.days) : 30;
  const reply = (code, duplicate) => ({
    status: 200,
    json: { ok: true, duplicate: !!duplicate, code: fmtCode(code), days, message: `Your Nuur premium code is ${fmtCode(code)} (${days} days). Open ${link}, send /redeem ${fmtCode(code)} and your premium starts at once.` }
  });
  if (ref) {
    const old = await d.db.getCodeByRef(ref);
    if (old) return reply(old.code, true);
  }
  const code = newCode();
  await d.db.addCodes([{ code, days, ref: ref || null, note: email ? `sale: ${email}` : 'sale' }]);
  if (d.admin) { try { await d.tg.send(d.admin, `Sale code issued: ${fmtCode(code)} (${days} days)${email ? ` for ${email}` : ''}.`); } catch (e) { console.error('admin notice failed', e.message); } }
  return reply(code, false);
}
