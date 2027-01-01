import { localParts, addDays } from './util.js';

export const SNAPSHOT_TZ = 'Africa/Lagos';

export function weekNumbers(rows) {
  const per = new Map();
  for (const r of rows) per.set(r.chat_id, (per.get(r.chat_id) || 0) + 1);
  let three = 0;
  for (const n of per.values()) if (n >= 3) three++;
  return { checkins: rows.length, people: per.size, three };
}
const delta = (a, b) => (a === b ? 'same as the week before' : `${a > b ? '+' : '-'}${Math.abs(a - b)} on the week before`);

export function snapshotText({ date, now, last, prior, s }) {
  const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
  return [
    `Nuur weekly snapshot, ${addDays(date, -7)} to ${addDays(date, -1)}`,
    '',
    `Finished check-ins: ${now.checkins} (${delta(now.checkins, prior.checkins)})`,
    `Members who checked in: ${now.people} (${delta(now.people, prior.people)})`,
    `Members with 3 or more check-ins: ${now.three} (${pct(now.three, s.active)}% of ${s.active} active; ${delta(now.three, prior.three)})`,
    '',
    `New members: ${s.joined7}`,
    `Joined through invite links, all time: ${s.referred ?? 0}`,
    `Premium now: ${s.premium}. Trials ever taken: ${s.trials}.`,
    `Codes: ${s.codesIssued} issued, ${s.codesUsed} redeemed.`
  ].join('\n');
}

export async function weeklySnapshot({ db, tg, now, admin }) {
  if (!admin || !db.checkinRows) return 0;
  const { date, hm, wd } = localParts(SNAPSHOT_TZ, now);
  if (wd !== 'Mon' || hm < '08:00' || hm >= '12:00') return 0;
  if (!(await db.claim(admin, 'last_snapshot', date))) return 0;
  try {
    const [rows, s] = await Promise.all([
      db.checkinRows(addDays(date, -14), addDays(date, -1)),
      db.stats({ nowIso: now.toISOString(), today: date, weekAgo: addDays(date, -7), monthAgo: addDays(date, -30) })
    ]);
    const split = addDays(date, -7);
    const text = snapshotText({ date, now: weekNumbers(rows.filter((r) => r.day >= split)), prior: weekNumbers(rows.filter((r) => r.day < split)), s });
    await tg.send(admin, text);
    return 1;
  } catch (e) {
    await db.saveUser(admin, { last_snapshot: null }).catch(() => {});
    return 0;
  }
}
