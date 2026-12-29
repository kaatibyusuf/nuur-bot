// Stage 29: /renewals, for the owner. Who paid for last month and has not paid for this one, with a message ready to send.
// Nuur cannot message or remove anyone on WhatsApp, so this gives you the list and the words.
import { localParts } from './util.js';

const DAY = 86400000;
const site = () => (process.env.WEB_URL || 'https://www.nuurbot.app').replace(/\/+$/, '');
const numberOf = (month) => Number((/\d+/.exec(month) || [0])[0]);

// The months and dates live in one place, the list in public/register.js. This reads them from the live site.
export function parseRounds(text) {
  const grace = Number((/GRACE_DAYS\s*=\s*(\d+)/.exec(text) || [])[1]) || 3;
  return [...text.matchAll(/month: '(Month \d+)', opens: '([^']*)', closes: '([^']*)'/g)].map(([, month, opens, closes]) => ({ month, opens: Date.parse(opens) || null, closes: Date.parse(closes) || null, grace }));
}
export async function loadRounds(fetcher = fetch) {
  try { const r = await fetcher(`${site()}/register.js`, { signal: AbortSignal.timeout(5000) }); return r.ok ? parseRounds(await r.text()) : []; }
  catch (e) { console.error('could not read the months', e.message); return []; }
}
// The last minute before a moment, in Lagos: "Wednesday 3 February, 11:59 pm".
export function until(ms) {
  const t = new Date(ms - 60000), f = (o) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Lagos', ...o }).format(t);
  const [h, m] = localParts('Africa/Lagos', t).hm.split(':').map(Number);
  return `${f({ weekday: 'long' })} ${f({ day: 'numeric' })} ${f({ month: 'long' })}, ${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
}

export function compareMonths(rows, month) {
  const now = numberOf(month), before = `Month ${now - 1}`;
  const paid = rows.filter((r) => r.month === before && r.paid_at), here = rows.filter((r) => r.month === month);
  const same = (a, b) => a.phone === b.phone || a.email === b.email; // someone may change number or email, rarely both
  const missing = paid.map((p) => ({ ...p, mine: here.filter((x) => same(p, x)) })).filter((p) => !p.mine.some((x) => x.paid_at));
  return { before, paid: paid.length, renewed: paid.length - missing.length, missing };
}

const line = (p) => `#${p.id} ${p.name.slice(0, 40)}  wa.me/${p.phone.replace(/\D/g, '')}${p.mine.some((x) => x.kind === 'pay') ? '  (filled in the form, not paid)' : p.mine.length ? '  (on the waiting list)' : ''}`;
// Telegram allows 4,096 characters a message, so a long list goes out in parts.
function parts(lines, max = 3500) {
  const out = []; let cur = '';
  for (const l of lines) { if (cur && cur.length + l.length + 1 > max) { out.push(cur); cur = ''; } cur += (cur ? '\n' : '') + l; }
  return cur ? [...out, cur] : out;
}

export async function renewalsCommand(cmd, text, chat, d) {
  if (cmd !== '/renewals' || !d.admin || String(chat) !== String(d.admin)) return false;
  const { db, tg, now } = d, t = now.getTime();
  const [rows, rounds] = await Promise.all([db.listSignups(), d.rounds || loadRounds()]);
  const asked = (/^\S+\s+(?:month\s*)?(\d{1,3})\s*$/i.exec(text) || [])[1];
  const opened = rounds.filter((r) => r.opens && t >= r.opens).at(-1);
  const started = Math.max(0, ...rows.filter((r) => r.kind === 'pay').map((r) => numberOf(r.month)));
  const month = asked ? `Month ${Number(asked)}` : opened ? opened.month : started ? `Month ${started}` : null;
  if (!month) { await tg.send(chat, 'There are no signups to compare yet.'); return true; }
  const c = compareMonths(rows, month), round = rounds.find((r) => r.month === month);
  if (!c.paid) { await tg.send(chat, `Nobody is marked as paid for ${c.before}, so there is nothing to compare with ${month}.\n\nOnly payments made through the form are recorded here. To look at the next month, send /renewals ${numberOf(month) + 1}.`); return true; }

  const end = round && round.closes ? round.closes + round.grace * DAY : null;
  const stage = !round ? 'unknown' : !round.opens || t < round.opens ? 'before' : !round.closes || t < round.closes ? 'open' : t < end ? 'grace' : 'over';
  const when = {
    unknown: `I could not find the dates for ${month}. Check the list in public/register.js.`,
    before: `${month} is not open yet, so nobody can renew. Wait before you remind anyone.`,
    open: round && round.closes ? `Registration closes on ${until(round.closes)}. After that, renewals have ${round.grace} more days.` : `${month} is open and has no closing date yet.`,
    grace: end ? `Registration has closed. Renewals are still open until ${until(end)}.` : '',
    over: end ? `Renewals closed on ${until(end)}.` : ''
  }[stage];
  await tg.send(chat, `${month} renewals\n\nPaid for ${c.before}: ${c.paid}\nRenewed: ${c.renewed}\nNot renewed: ${c.missing.length}\n\n${when}`);
  if (!c.missing.length) { await tg.send(chat, `Everyone from ${c.before} has renewed.`); return true; }
  const title = stage === 'over' ? `Remove these from the WhatsApp group:` : stage === 'before' || stage === 'unknown' ? 'Not renewed:' : 'Remind these. Tap a link to open the chat:';
  for (const p of parts([title, '', ...c.missing.map(line)])) await tg.send(chat, p);
  if (stage === 'open' || stage === 'grace') {
    const last = stage === 'grace' ? until(end) : round.closes ? until(round.closes) : null;
    await tg.send(chat, `As-salāmu ʿalaykum. Your place in the Nuur reading community was for ${c.before}, and ${month} ${stage === 'grace' ? 'has begun' : 'is open'}.\n\nTo keep your place, renew here${last ? ` before ${last} (Lagos time)` : ''}:\n${site()}/join${stage === 'grace' ? '#renew' : ''}\n\nIf you are not continuing this month, you do not need to do anything. Thank you for reading with us.`);
  }
  return true;
}
