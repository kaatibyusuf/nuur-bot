// Stage 27: the reading community form (/join on the website) and the owner's list of signups.
// The form saves first, then opens a Bachs checkout. Bachs marks the payment (lib/bachs.js); /paid is there for anyone who pays another way.
import { localParts } from './util.js';
import { settle } from './bachs.js';

export const GOALS = { habit: 'Build a daily reading habit', finish: 'Finish the books I start', back: 'Get back into reading', talk: 'Discuss what I read' };
export const HOURLY_CAP = 200; // more than this in an hour is almost certainly a machine
const HOUR = 3600000;
const clean = (v, max) => (typeof v === 'string' ? v.normalize('NFC').replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '');

// Nigerian numbers may be typed as 0803..., 803... with 234, or +234. Other countries need the + and country code.
export function normPhone(v) {
  let s = clean(v, 40).replace(/[\s().-]/g, '');
  if (s.startsWith('00')) s = '+' + s.slice(2);
  if (/^0[789]\d{9}$/.test(s)) s = '+234' + s.slice(1);
  else if (/^234[789]\d{9}$/.test(s)) s = '+' + s;
  s = s.replace(/^\+2340(?=[789]\d{9}$)/, '+234');
  if (s.startsWith('+234')) return /^\+234[789]\d{9}$/.test(s) ? s : null;
  return /^\+[1-9]\d{7,14}$/.test(s) ? s : null;
}
export function normEmail(v) {
  const s = clean(v, 200).toLowerCase();
  return s.length <= 120 && /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[a-z]{2,}$/.test(s) ? s : null;
}

export function readSignup(b) {
  const fields = {}, row = { name: clean(b.name, 60), phone: normPhone(b.phone), email: normEmail(b.email), goal: Object.hasOwn(GOALS, b.goal) ? b.goal : null, month: clean(b.month, 20), kind: b.kind === 'wait' ? 'wait' : 'pay' };
  if (row.name.length < 2) fields.name = 'Type your name.';
  if (!row.phone) fields.phone = 'Check this number. Outside Nigeria, start with + and your country code.';
  if (!row.email) fields.email = 'Check this email address.';
  if (b.agree !== true) fields.agree = 'Please tick this box so that we can save your details.';
  return { row, fields, monthOk: /^Month \d{1,3}$/.test(row.month) };
}

// Returns { status, json }. json.pay is the payment page. Only someone who types both the number and the email of a paid place is told it is paid.
export async function submitSignup(b, { db, tg, admin, now, bachs, site }) {
  if (b.website) return { status: 200, json: { ok: true } }; // a hidden box that only machines fill in
  const { row, fields, monthOk } = readSignup(b);
  if (Object.keys(fields).length) return { status: 422, json: { error: 'fields', fields } };
  if (!monthOk) return { status: 400, json: { error: 'bad_request' } };
  if ((await db.countSignupsSince(new Date(now.getTime() - HOUR).toISOString())) >= HOURLY_CAP) return { status: 429, json: { error: 'busy' } };
  const at = now.toISOString();
  const added = await db.addSignup({ ...row, agreed_at: at });
  const saved = added || await db.updateSignup(row.phone, row.month, { name: row.name, email: row.email, goal: row.goal, kind: row.kind, agreed_at: at }) || await db.getSignup(row.phone, row.month);
  if (added && admin && tg) {
    try { await tg.send(admin, `New signup #${added.id}: ${row.name}\n${row.month}, ${row.kind === 'wait' ? 'waiting list' : 'on the way to pay'}\nWhatsApp: ${row.phone}\nEmail: ${row.email}${row.goal ? `\nGoal: ${GOALS[row.goal]}` : ''}`); }
    catch (e) { console.error('signup notice failed', e.message); }
  }
  if (row.kind === 'wait') return { status: 200, json: { ok: true } };
  if (saved && saved.paid_at && saved.email === row.email) return { status: 200, json: { ok: true, already: true } };
  try {
    if (!bachs) throw new Error('BACHS_API_KEY is not set');
    return { status: 200, json: { ok: true, pay: await bachs.checkout({ ...row, id: saved.id }, site) } };
  } catch (e) {
    console.error('checkout failed', e.message);
    if (admin && tg) await tg.send(admin, `The payment page did not open for #${saved ? saved.id : '?'} ${row.name} (${row.phone}). Please message them.\nReason: ${e.message.slice(0, 200)}`).catch(() => {});
    return { status: 200, json: { ok: true, pay: null } }; // the details are safe even though the payment page is not there
  }
}

// The page asks this after someone comes back from paying. It also records the payment, in case the notice from Bachs is late.
export async function confirmPayment(b, { db, tg, admin, now, bachs, group }) {
  if (typeof b.checkout_id !== 'string' || !/^chk_[A-Za-z0-9]{6,60}$/.test(b.checkout_id) || !bachs) return { status: 200, json: { paid: false } };
  let c;
  try { c = await bachs.session(b.checkout_id); } catch (e) { console.error('checkout lookup failed', e.message); return { status: 200, json: { paid: false } }; }
  const row = await settle({ ...c, checkout_id: b.checkout_id }, { db, tg, admin, now, mode: bachs.mode });
  return { status: 200, json: row ? { paid: true, month: row.month, group: group || null } : { paid: false } };
}

let asks = []; // deletion requests in the last hour, per server instance
export async function submitForget(b, { db, tg, admin, now }) {
  if (b.website) return { status: 200, json: { ok: true } };
  const phone = normPhone(b.contact), email = normEmail(b.contact);
  if (!phone && !email) return { status: 422, json: { error: 'fields', fields: { contact: 'Type the WhatsApp number or email address you signed up with.' } } };
  asks = asks.filter((t) => t > now.getTime() - HOUR);
  if (!admin || asks.length >= 20) return { status: 429, json: { error: 'busy' } };
  const found = await db.findSignups(phone ? 'phone' : 'email', phone || email);
  const account = email ? await Promise.resolve().then(() => db.findAppAccount(email)).catch(() => null) : null;
  await tg.send(admin, `Request to delete signup details: ${phone || email}\n${found.length ? `Found: ${found.map((x) => `#${x.id} ${x.name} (${x.month})`).join(', ')}\nCheck that the person owns this number or email, then send /removesignup ${found.map((x) => x.id).join(' ')}` : 'Nothing on the list matches. Check Bachs, Selar and your WhatsApp group.'}${account ? `\n\nThis email also opens a Nuur account. Once you know the person owns it, send /removeaccount ${email}` : ''}`);
  asks.push(now.getTime());
  return { status: 200, json: { ok: true } };
}

/* ---------- the owner's commands ---------- */
const cell = (v) => { let s = v == null ? '' : String(v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
export const signupCsv = (rows) => '\ufeff' + ['number,month,name,whatsapp,email,goal,status,signed_up,paid,amount,bachs_checkout', ...rows.map((r) => [r.id, r.month, r.name, r.phone, r.email, GOALS[r.goal] || '', r.paid_at ? 'paid' : r.kind === 'wait' ? 'waiting list' : 'not paid', String(r.created_at || '').slice(0, 10), r.paid_at ? String(r.paid_at).slice(0, 10) : '', r.pay_amount ? `${r.pay_currency || ''} ${r.pay_amount}`.trim() : '', r.pay_ref || ''].map(cell).join(','))].join('\r\n') + '\r\n';
const LIST = 25;

export async function signupAdmin(cmd, text, chat, d) {
  if (!['/signups', '/paid', '/unpaid', '/removesignup', '/removeaccount'].includes(cmd) || !d.admin || String(chat) !== String(d.admin)) return false;
  const { db, tg, now } = d, arg = text.replace(/^\S+\s*/, '').trim().toLowerCase();
  // For someone who asked on the website and no longer has the app.
  if (cmd === '/removeaccount') {
    const email = normEmail(arg), id = email ? await db.findAppAccount(email) : null;
    if (!id) { await tg.send(chat, 'No Nuur account opens with that email. Send /removeaccount followed by the full address.'); return true; }
    await db.deleteApp(id); await db.deleteAll(id);
    await tg.send(chat, `The Nuur account of ${email} is deleted for good: check-ins, goals, reading, notes and reviews.`); return true;
  }
  if (cmd === '/signups') {
    const all = await db.listSignups();
    if (!all.length) { await tg.send(chat, 'No signups yet. They appear here when someone fills in the form at nuurbot.app/join.'); return true; }
    const num = (/\d+/.exec(arg) || [])[0], month = num ? `Month ${num}` : all[all.length - 1].month;
    const rows = all.filter((r) => r.month === month);
    if (/csv/.test(arg)) {
      if (!tg.document) { await tg.send(chat, 'File export is not available right now.'); return true; }
      await tg.document(chat, Buffer.from(signupCsv(rows), 'utf8'), `nuur-signups-${month.toLowerCase().replace(' ', '-')}.csv`, `${month}: ${rows.length} signups. This file has phone numbers in it, so keep it private.`); return true;
    }
    const paid = rows.filter((r) => r.paid_at), wait = rows.filter((r) => !r.paid_at && r.kind === 'wait'), owe = rows.filter((r) => !r.paid_at && r.kind !== 'wait');
    const line = (r) => `#${r.id} ${r.name.slice(0, 30)}, ${r.phone}, ${localParts('Africa/Lagos', new Date(r.created_at)).date}`;
    const block = (title, list) => (list.length ? `\n\n${title}\n${list.slice(-LIST).map(line).join('\n')}${list.length > LIST ? `\nand ${list.length - LIST} earlier. Send /signups ${month.slice(6)} csv for everyone.` : ''}` : '');
    await tg.send(chat, `${month} signups: ${rows.length}\nPaid: ${paid.length}\nNot paid yet: ${owe.length}\nWaiting list: ${wait.length}${block('Filled in the form, not marked as paid:', owe)}${block('Waiting list:', wait)}\n\nBachs payments are marked for you. If someone pays another way, send /paid NUMBER, for example /paid ${rows[0].id}. /unpaid undoes it. /signups csv sends a spreadsheet.`);
    return true;
  }
  const ids = [...new Set((arg.match(/\d{1,9}/g) || []).map(Number))].slice(0, 50);
  if (!ids.length) { await tg.send(chat, `Send the signup number, for example ${cmd} 12. Send /signups to see the numbers.`); return true; }
  const hit = cmd === '/removesignup' ? await db.removeSignups(ids) : await db.markSignups(ids, cmd === '/paid' ? now.toISOString() : null);
  const word = { '/paid': 'Marked as paid', '/unpaid': 'Marked as not paid', '/removesignup': 'Deleted for good' }[cmd];
  const missed = ids.filter((i) => !hit.some((r) => r.id === i));
  await tg.send(chat, `${hit.length ? `${word}: ${hit.map((r) => `#${r.id} ${r.name}`).join(', ')}.` : 'Nothing changed.'}${missed.length ? `\nNot found: ${missed.map((i) => '#' + i).join(', ')}.` : ''}`);
  return true;
}
