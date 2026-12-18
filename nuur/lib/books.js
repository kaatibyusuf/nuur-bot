import { localParts } from './util.js';

// Monthly book suggestions by growth phase. Edit this list freely: each phase rotates through its books, one per month.
// Titles and authors only, so nothing here is a claim that needs checking.
export const PHASES = {
  start: { label: 'Starting out', about: 'building the habit of showing up', books: [
    ['Atomic Habits', 'James Clear', 'how small daily habits compound into big change'],
    ['Tiny Habits', 'BJ Fogg', 'starting with behaviours small enough to finish every day'],
    ['The Power of Habit', 'Charles Duhigg', 'how habits form and how to change them'],
    ['Mindset', 'Carol S. Dweck', 'how what you believe about ability shapes what you achieve'],
    ['Deep Work', 'Cal Newport', 'doing focused work in a distracted world'],
    ['Make Your Bed', 'William H. McRaven', 'small daily disciplines that carry into big ones']
  ] },
  discipline: { label: 'Building discipline', about: 'staying consistent when motivation fades', books: [
    ['Discipline Is Destiny', 'Ryan Holiday', 'self-command as the base of every other virtue'],
    ['The Obstacle Is the Way', 'Ryan Holiday', 'turning difficulty into the path itself'],
    ['Essentialism', 'Greg McKeown', 'doing fewer things, better'],
    ['Eat That Frog!', 'Brian Tracy', 'doing the hardest task first'],
    ['Grit', 'Angela Duckworth', 'passion and perseverance over the long run'],
    ['The 7 Habits of Highly Effective People', 'Stephen R. Covey', 'principles for personal effectiveness']
  ] },
  faith: { label: 'Faith and character', about: 'deepening your heart and your conduct', books: [
    ['Reclaim Your Heart', 'Yasmin Mogahed', 'letting go of attachments that weigh the heart down'],
    ['Purification of the Heart', 'Hamza Yusuf', 'a commentary on the diseases of the heart'],
    ['Riyāḍ as-Ṣāliḥīn', 'Imam an-Nawawi', 'a collection of hadith on conduct and worship'],
    ['Hisnul-Muslim', 'Sa\'id al-Qahtani', 'daily adhkār and supplications'],
    ['The Book of Wisdom (Al-Ḥikam)', 'Ibn ʿAṭāʾillāh', 'short aphorisms on the path to Allah'],
    ['Don\'t Be Sad', 'ʿĀʾiḍ al-Qarnī', 'perspective and patience in hardship']
  ] },
  lead: { label: 'Leading and earning', about: 'work, money, people and building things', books: [
    ['The Psychology of Money', 'Morgan Housel', 'how behaviour shapes your results with money'],
    ['How to Win Friends and Influence People', 'Dale Carnegie', 'dealing with people well'],
    ['Start with Why', 'Simon Sinek', 'leading from purpose'],
    ['The Lean Startup', 'Eric Ries', 'building and testing ideas with little waste'],
    ['Zero to One', 'Peter Thiel', 'thinking about building something new'],
    ['Good to Great', 'Jim Collins', 'what separates lasting organisations']
  ] }
};
export const BOOK_CLUB_URL = 'https://t.me/+VasQth0oOow0NTY0';
export const PHASE_KEYS = Object.keys(PHASES);
const PHASE_ROWS = [...PHASE_KEYS.map((k) => [[`${PHASES[k].label}: ${PHASES[k].about}`, `bk:${k}`]]), [['No book suggestions', 'bk:off']]];

export function bookFor(phase, date) {
  const p = PHASES[phase];
  if (!p) return null;
  const [y, m] = date.split('-').map(Number);
  const b = p.books[(y * 12 + (m - 1)) % p.books.length];
  return { title: b[0], author: b[1], about: b[2], phase: p.label };
}
const monthName = (date) => new Date(date + 'T00:00:00Z').toLocaleString('en-GB', { month: 'long', timeZone: 'UTC' });
export function bookText(phase, date) {
  const b = bookFor(phase, date);
  return `Your book for ${monthName(date)} (${b.phase}):\n\n${b.title} by ${b.author}\n${b.about[0].toUpperCase() + b.about.slice(1)}.\n\nA new suggestion arrives on the 1st of each month. /books to change your phase.\n\nJoin the book club channel and search for the title there: ${BOOK_CLUB_URL}`;
}
const bookMarkup = () => ({ inline_keyboard: [[{ text: 'Join the book club', url: BOOK_CLUB_URL }], [{ text: 'Change phase', callback_data: 'bk:chg' }, { text: 'Stop suggestions', callback_data: 'bk:off' }]] });

export async function showBooks(chat, user, d) {
  const date = localParts(user.tz, d.now).date;
  if (user.book_phase && PHASES[user.book_phase]) {
    return d.tg.send(chat, bookText(user.book_phase, date), undefined, bookMarkup());
  }
  return d.tg.send(chat, 'One book a month, picked for where you are now. Which phase fits you?', PHASE_ROWS);
}
export async function bookChoose(chat, user, val, d) {
  if (val === 'chg') return d.tg.send(chat, 'Which phase fits you now?', PHASE_ROWS);
  if (val === 'off') {
    await d.db.saveUser(chat, { book_phase: null });
    return d.tg.send(chat, 'Book suggestions are off. Send /books any time to start again.');
  }
  if (!PHASES[val]) return d.tg.send(chat, 'That step has ended. Send /books.');
  const date = localParts(user.tz, d.now).date;
  await d.db.saveUser(chat, { book_phase: val, last_book: date.slice(0, 7) });
  return d.tg.send(chat, bookText(val, date), undefined, bookMarkup());
}

// Sent on the 1st of the month, between 09:00 and 21:00 in the member's own time.
export function bookDue(u, now) {
  if (!u.book_phase || !PHASES[u.book_phase]) return false;
  const { date, hm } = localParts(u.tz, now);
  return date.slice(8) === '01' && hm >= '09:00' && hm < '21:00' && u.last_book !== date.slice(0, 7);
}
export async function bookCron(u, { db, tg, now }) {
  if (!bookDue(u, now)) return 0;
  const { date } = localParts(u.tz, now);
  if (!(await db.claim(u.chat_id, 'last_book', date.slice(0, 7)))) return 0;
  try { await tg.send(u.chat_id, bookText(u.book_phase, date), undefined, bookMarkup()); return 1; }
  catch (e) { await db.saveUser(u.chat_id, { last_book: u.last_book ?? null }).catch(() => {}); throw e; }
}

// The channel post: all four picks for the month as plain text, with the title, author and a hashtag, so members can search the channel.
const tag = (s) => '#' + s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '');
export function channelPostText(date) {
  const lines = PHASE_KEYS.map((k) => {
    const b = bookFor(k, date);
    return `${b.phase}\n${b.title} by ${b.author}\n${b.about[0].toUpperCase() + b.about.slice(1)}.\n${tag(b.title)} ${tag(b.phase)}`;
  });
  return `Book club, ${monthName(date)} ${date.slice(0, 4)}\n\n${lines.join('\n\n')}\n\nGet your own pick each month from the Nuur bot: https://t.me/NuurGrowthBot (send /books).`;
}
// Posted once a month on the 1st (Lagos time). The claim is kept on the admin's row so overlapping runs cannot post twice.
export async function bookChannelPost({ db, tg, now, channel, admin }) {
  if (!channel || !admin) return 0;
  const { date, hm } = localParts('Africa/Lagos', now);
  if (date.slice(8) !== '01' || hm < '09:00') return 0;
  const ym = date.slice(0, 7);
  if (!(await db.claim(admin, 'last_channel_post', ym))) return 0;
  try { await tg.send(channel, channelPostText(date)); return 1; }
  catch (e) { await db.saveUser(admin, { last_channel_post: null }).catch(() => {}); console.error('book channel post failed', e.message); return 0; }
}
