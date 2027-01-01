// Stage 28: payments through Bachs. The server opens a checkout for the reading community product and Bachs reports back when it is paid.
// The kind of key decides everything: sk_sandbox_ uses the test product, sk_live_ uses the real one.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { localParts } from './util.js';

export const PRODUCTS = { sandbox: 'prod_9a552fd1caf74350bdc3', live: 'prod_1fe4dc0234684d04a094' };
const HOSTS = { sandbox: 'https://sandbox-api.bachs.io', live: 'https://api.bachs.io' };
export const APP = 'nuur-reading'; // written on every checkout, so other Bachs sales are never mistaken for this one
export const PREMIUM_APP = 'nuur-premium', PREMIUM_DAYS = 30; // stage 35: one month of Premium, for the product in BACHS_PREMIUM_PRODUCT
export const modeOf = (key) => (/^sk_sandbox_/.test(key || '') ? 'sandbox' : /^sk_live_/.test(key || '') ? 'live' : null);

export function bachsClient(key = process.env.BACHS_API_KEY, fetcher = (...a) => fetch(...a), premium = process.env.BACHS_PREMIUM_PRODUCT) {
  premium = /^prod_[A-Za-z0-9]{6,60}$/.test(String(premium || '').trim()) ? String(premium).trim() : null;
  key = String(key || '').trim();
  const mode = modeOf(key);
  if (!mode) return null;
  const call = async (method, path, body) => {
    const r = await fetcher(HOSTS[mode] + path, { method, headers: { Authorization: `Bearer ${key}`, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(9000) });
    const text = await r.text();
    if (!r.ok) throw new Error(`bachs ${r.status}: ${text.slice(0, 300)}`);
    return JSON.parse(text);
  };
  const open = async (product, who, back, metadata) => {
    const s = await call('POST', '/v1/checkout-sessions', { product_cart: [{ product_id: product, quantity: 1 }], customer: { email: who.email, name: who.name }, success_url: back, cancel_url: back, metadata, expires_in_minutes: 60 });
    if (!/^https:\/\/([\w-]+\.)*bachs\.io\//.test(s.checkout_url || '')) throw new Error('bachs: unexpected checkout address');
    return s.checkout_url;
  };
  return {
    mode,
    product: () => call('GET', `/v1/products/${PRODUCTS[mode]}`),
    sellsPremium: !!premium,
    // Both return the address of the payment page.
    checkout: (signup, site) => open(PRODUCTS[mode], signup, `${site}/join`, { app: APP, signup_id: String(signup.id), month: signup.month }),
    premium: (chat, who, back) => { if (!premium) throw new Error('BACHS_PREMIUM_PRODUCT is not set'); return open(premium, who, back, { app: PREMIUM_APP, chat_id: String(chat) }); },
    session: (id) => call('GET', `/v1/checkout-sessions/${encodeURIComponent(id)}`)
  };
}

// Checks that a notice really came from Bachs: HMAC-SHA256 of "timestamp.body", no more than five minutes old.
export function verifyBachs(raw, header, secret, now = Date.now()) {
  if (!secret || typeof raw !== 'string') return null;
  let t, sigs;
  const v2 = header('x-bachs-signature-v2');
  if (v2) {
    const parts = v2.split(',').map((x) => x.trim());
    t = (parts.find((x) => x.startsWith('t=')) || '').slice(2); sigs = parts.filter((x) => x.startsWith('v1=')).map((x) => x.slice(3));
  } else { t = header('x-bachs-timestamp') || ''; sigs = [header('x-bachs-signature') || '']; }
  if (!/^\d{1,12}$/.test(t) || Math.abs(now / 1000 - Number(t)) > 300) return null;
  const want = createHmac('sha256', secret).update(`${t}.${raw}`, 'utf8').digest();
  if (!sigs.some((s) => /^[a-f0-9]{64}$/i.test(s) && timingSafeEqual(want, Buffer.from(s, 'hex')))) return null;
  try { const e = JSON.parse(raw); return e && typeof e.type === 'string' && e.data && typeof e.data === 'object' ? e : null; } catch { return null; }
}

const money = (amount, currency) => { const n = Number(amount); return Number.isFinite(n) ? `${currency === 'NGN' ? '₦' : `${currency || ''} `}${n.toLocaleString('en-GB', { maximumFractionDigits: 2 })}` : 'amount unknown'; };

// Marks a signup as paid from a finished checkout. Safe to call any number of times for the same payment.
// Bachs says "paid" in its notices and "succeeded" when we ask about a checkout.
export async function settle(c, { db, tg, admin, now, mode }) {
  const m = c && c.metadata;
  if (!m || m.app !== APP || c.status !== 'completed' || !['paid', 'succeeded'].includes(c.payment_status) || !/^\d{1,15}$/.test(String(m.signup_id))) return null;
  const id = Number(m.signup_id), sum = money(c.amount, c.currency), test = mode === 'sandbox' ? 'TEST PAYMENT, no real money.\n' : '';
  const tell = async (text) => { if (admin && tg) await tg.send(admin, test + text).catch((e) => console.error('payment notice failed', e.message)); };
  const row = await db.settleSignup(id, { paid_at: now.toISOString(), pay_ref: c.checkout_id, pay_amount: String(c.amount ?? ''), pay_currency: String(c.currency ?? '') });
  if (row) { await tell(`Paid: #${row.id} ${row.name}, ${sum}\n${row.month}\nWhatsApp: ${row.phone}\nEmail: ${row.email}`); return row; }
  const old = await db.getSignupById(id);
  if (!old) { await tell(`A payment of ${sum} came in, but signup #${id} is no longer on the list. Bachs checkout: ${c.checkout_id}`); return null; }
  if (old.pay_ref !== c.checkout_id) await tell(`#${old.id} ${old.name} has paid twice. The second payment is ${sum}, Bachs checkout ${c.checkout_id}. You may want to refund it in your Bachs dashboard.`);
  return old;
}

// Adds a month of Premium from a finished checkout. The database counts each payment once, however often Bachs reports it.
export async function settlePremium(c, { db, tg, admin, now, mode }) {
  const m = c && c.metadata;
  if (!m || m.app !== PREMIUM_APP || c.status !== 'completed' || !['paid', 'succeeded'].includes(c.payment_status) || !/^-?\d{1,16}$/.test(String(m.chat_id)) || !c.checkout_id) return null;
  const chat = Number(m.chat_id), sum = money(c.amount, c.currency), test = mode === 'sandbox' ? 'TEST PAYMENT, no real money.\n' : '';
  const tell = async (to, text) => { if (to && tg) await tg.send(to, text).catch((e) => console.error('premium notice failed', e.message)); };
  const user = await db.getUser(chat);
  if (!user) { await tell(admin, `${test}A Premium payment of ${sum} came in, but account ${chat} is gone. Bachs checkout: ${c.checkout_id}`); return null; }
  const until = await db.premiumPaid(c.checkout_id, chat, String(c.amount ?? ''), String(c.currency ?? ''), PREMIUM_DAYS, now.toISOString());
  if (!until) return null; // already counted
  // The admin page counts Premium sales from the codes, so a used code stands for this one.
  await db.addCodes([{ code: 'BX' + c.checkout_id.replace(/[^A-Za-z0-9]/g, '').slice(-24).toUpperCase(), days: PREMIUM_DAYS, ref: c.checkout_id, note: 'sale bachs', used_by: chat, used_at: now.toISOString() }]).catch((e) => console.error('premium sale row', e.message));
  if (chat > 0) await tell(chat, `Your payment of ${sum} has arrived. Premium is active until ${localParts(user.tz, new Date(until)).date}.\n\nSend /help to see everything you can use.`);
  await tell(admin, `${test}Premium paid: ${user.name || chat}, ${sum}`);
  return until;
}

// The address Bachs calls: https://nuurbot.app/api/bachs
export async function bachsHook(request, { db, tg, admin, secret, key, now = new Date() }) {
  const answer = (status, text) => new Response(text, { status });
  if (!secret) return answer(503, 'not set up');
  const e = verifyBachs(await request.text(), (h) => request.headers.get(h), secret, now.getTime());
  if (!e) return answer(400, 'bad signature');
  if (e.type !== 'checkout.completed') return answer(200, 'ignored');
  try { await (e.data.metadata && e.data.metadata.app === PREMIUM_APP ? settlePremium : settle)(e.data, { db, tg, admin, now, mode: modeOf(key) }); return answer(200, 'ok'); }
  catch (err) { console.error('bachs notice', err); return answer(500, 'try again'); } // Bachs tries again later
}
