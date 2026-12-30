// Stage 31: the owner's page at /admin. Sales, where people stop, and the way to the first million.
// Only the Telegram account in ADMIN_CHAT_ID can open it: every request is checked again here, not only on the page.
import { localParts, addDays } from './util.js';
import { compareMonths, loadRounds, until } from './renewals.js';

export const READING_PRICE = 3000; // used only when someone was marked as paid by hand, so no amount is on record
export const PREMIUM_PRICE = 5000; // Selar sends a sale but not its amount
export const STEPS = ['open', 'start']; // opened the join page, started typing in the form
const TZ = 'Africa/Lagos', DAYS = 30, LIST = 200;
const num = (m) => Number((/\d+/.exec(m || '') || [0])[0]);
const dayOf = (t) => localParts(TZ, new Date(t)).date;
export const isOwner = (chat, admin) => admin != null && String(admin) !== '' && chat != null && String(chat) === String(admin);

// Every payment on record as { at, day, amount, kind, est }. est marks an amount we worked out instead of being told.
export function paymentsOf(signups, codes, income) {
  const out = []; let foreign = 0;
  for (const s of signups) {
    if (!s.paid_at) continue;
    const n = Number(s.pay_amount), known = !!s.pay_amount && Number.isFinite(n);
    if (known && s.pay_currency && s.pay_currency !== 'NGN') { foreign++; continue; } // a dollar payment must not be added up as naira
    out.push({ at: s.paid_at, day: dayOf(s.paid_at), amount: known ? n : READING_PRICE, kind: 'reading', est: !known, who: s.name, what: s.month });
  }
  for (const c of codes) { const at = c.created_at || c.used_at; if (at) out.push({ at, day: dayOf(at), amount: PREMIUM_PRICE, kind: 'premium', est: true, who: 'Premium', what: `${c.days || 30} days` }); }
  for (const i of income) out.push({ at: `${String(i.day).slice(0, 10)}T12:00:00+01:00`, day: String(i.day).slice(0, 10), amount: Number(i.amount), kind: 'other', est: false, who: i.source, what: 'Added by you' });
  return { list: out.sort((a, b) => Date.parse(b.at) - Date.parse(a.at)), foreign };
}
const sum = (list) => Math.round(list.reduce((a, p) => a + p.amount, 0));

export function monthTable(signups) {
  const names = [...new Set(signups.map((r) => r.month))].sort((a, b) => num(a) - num(b));
  return names.map((month) => {
    const rows = signups.filter((r) => r.month === month), paid = rows.filter((r) => r.paid_at), c = compareMonths(signups, month);
    const forms = rows.filter((r) => r.paid_at || r.kind === 'pay').length;
    return { month, forms, paid: paid.length, waiting: rows.length - forms, revenue: sum(paymentsOf(paid, [], []).list), before: c.paid, renewed: c.renewed };
  });
}

// The calendar month a reading month belongs to. Month 3 closes at the start of January, so it is January's.
export function anchorOf(rounds, date) {
  const r = rounds.filter((x) => x.closes).at(-1);
  return r ? { n: num(r.month), ym: dayOf(r.closes).slice(0, 7) } : { n: 0, ym: date.slice(0, 7) };
}

export async function adminData({ db, now, rounds }) {
  const date = localParts(TZ, now).date, from = addDays(date, -(DAYS - 1));
  // The new tables may not be there yet. The page then still opens and says what to run.
  let setup = false; const soft = (p, d) => p.catch((e) => { console.error('admin', e.message); setup = true; return d; });
  const [signups, codes, income, drop, steps, list] = await Promise.all([
    db.listSignups(), soft(db.listSaleCodes(), []), soft(db.listIncome(), []), soft(db.adminDropoff(), null), soft(db.listSteps(from), []), rounds || loadRounds()
  ]);
  const { list: pays, foreign } = paymentsOf(signups, codes, income), t = now.getTime();
  const within = (a, b) => pays.filter((p) => p.day >= a && p.day <= b);
  const daily = Array.from({ length: DAYS }, (_, i) => { const day = addDays(from, i), d = pays.filter((p) => p.day === day); return { day, amount: sum(d), sales: d.filter((p) => p.kind !== 'other').length }; });
  const months = monthTable(signups);
  const round = list.filter((r) => r.opens && t >= r.opens).at(-1) || null;
  const current = round ? round.month : (months.filter((m) => m.forms).at(-1) || {}).month || null;
  const here = signups.filter((r) => r.month === current), cmp = current ? compareMonths(signups, current) : { paid: 0, renewed: 0, missing: [] };
  const paidHere = here.filter((r) => r.paid_at), same = (a, b) => a.phone === b.phone || a.email === b.email;
  const person = (r) => ({ id: r.id, name: r.name, phone: r.phone, day: dayOf(r.created_at) });
  const unpaid = here.filter((r) => !r.paid_at && r.kind === 'pay' && !paidHere.some((p) => same(p, r))).reverse();
  const closes = round && round.closes ? round.closes : null, graceEnd = closes ? closes + round.grace * 86400000 : null;
  // Forms and payments are counted from the moment page counting began, so that the steps compare like with like.
  const began = steps.length ? Math.max(Math.min(...steps.map((s) => Date.parse(s.first_at))), Date.parse(from + 'T00:00:00+01:00')) : null;
  const since = began == null ? [] : signups.filter((r) => Date.parse(r.created_at) >= began && (r.paid_at || r.kind === 'pay'));
  const n = (step) => steps.filter((s) => s.step === step).reduce((a, s) => a + Number(s.n), 0);
  const last = months.filter((m) => m.paid).at(-1) || null;
  return {
    date, at: now.toISOString(), setup,
    sales: {
      total: sum(pays), estimated: sum(pays.filter((p) => p.est)), foreign,
      reading: sum(pays.filter((p) => p.kind === 'reading')), premium: sum(pays.filter((p) => p.kind === 'premium')), other: sum(pays.filter((p) => p.kind === 'other')),
      today: sum(within(date, date)), week: sum(within(addDays(date, -6), date)), lastWeek: sum(within(addDays(date, -13), addDays(date, -7))),
      daily, recent: pays.slice(0, 5).map((p) => ({ day: p.day, amount: p.amount, kind: p.kind, est: p.est, who: p.who, what: p.what })), months
    },
    income: income.map((i) => ({ id: i.id, day: String(i.day).slice(0, 10), amount: Number(i.amount), source: i.source })),
    drop: {
      month: current, open: !!(closes ? t < closes : round), closes: closes ? until(closes) : null, renewUntil: graceEnd ? until(graceEnd) : null, renewing: !!(closes && t >= closes && t < graceEnd),
      join: began == null ? null : { since: dayOf(began), steps: [n('open'), n('start'), since.length, since.filter((r) => r.paid_at).length] },
      unpaid: unpaid.slice(0, LIST).map(person), unpaidCount: unpaid.length, lost: unpaid.length * READING_PRICE,
      renewals: cmp.paid ? { before: cmp.before, paid: cmp.paid, renewed: cmp.renewed, missing: cmp.missing.slice(0, LIST).map(person) } : null,
      bot: drop
    },
    plan: {
      readers: last ? last.paid : 0, fresh: last && last.before ? last.paid - last.renewed : null, // unknown until two months are on record
      from: last ? last.month : null,
      renewal: last && last.before >= 10 ? Math.round(100 * last.renewed / last.before) : null, // fewer than ten people says too little
      price: READING_PRICE, premiumPrice: PREMIUM_PRICE, premium: codes.filter((c) => { const at = c.created_at || c.used_at; return at && dayOf(at) >= from; }).length,
      anchor: anchorOf(list, date), at: last ? num(last.month) : 0
    }
  };
}

/* ---------- income from before Nuur recorded sales, or from anywhere else ---------- */
export async function addIncome(b, { db, now }) {
  const fields = {}, amount = typeof b.amount === 'number' ? b.amount : Number(String(b.amount ?? '').replace(/[₦,\s]/g, '')), today = localParts(TZ, now).date;
  const source = (typeof b.source === 'string' ? b.source : '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
  if (!Number.isFinite(amount) || amount < 1 || amount > 1e9) fields.amount = 'Type an amount in naira, for example 150000.';
  if (typeof b.day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(b.day) || Number.isNaN(Date.parse(b.day)) || new Date(b.day).toISOString().slice(0, 10) !== b.day || b.day > today || b.day < '2020-01-01') fields.day = 'Choose a date that is not in the future.';
  if (source.length < 2) fields.source = 'Say where it came from.';
  if (Object.keys(fields).length) return { status: 422, json: { error: 'fields', fields } };
  await db.addIncome({ day: b.day, amount: Math.round(amount * 100) / 100, source });
  return { status: 200, json: { ok: true } };
}
export async function removeIncome(b, { db }) {
  if (!Number.isSafeInteger(b.id) || b.id < 1) return { status: 400, json: { error: 'bad_request' } };
  await db.removeIncome(b.id);
  return { status: 200, json: { ok: true } };
}

// Adds one to a daily total. No name, number or address is kept. The join page never waits for this.
export async function countStep(b, { db }) {
  if (!STEPS.includes(b.step)) return { status: 400, json: { error: 'bad_request' } };
  await db.bumpStep(b.step).catch((e) => console.error('step', e.message));
  return { status: 200, json: { ok: true } };
}
