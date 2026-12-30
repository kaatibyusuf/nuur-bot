// The in-bot guide for new members: /guide, in short pages with Back and Next buttons.
export const GUIDE = [
`Nuur guide (1 of 5): your daily check-in

Nuur is a daily growth companion. Each day you name one priority and rate your mood, and Nuur keeps your streak and your record. Nuur is an automated assistant, not a person, and your check-ins stay private.

How a day works:
1. Nuur messages you at your reminder time. Tap "Check in", or send /checkin at any time.
2. Name one priority for the day and rate your mood. That is your daily report, and it takes about a minute.
3. Each day you check in adds to your streak.

Send /niyyah to get a short reminder to set your intention after each check-in. Send it again to turn it off.
Send /prompt to see today's reflection prompt again.
Change your name, reminder time or timezone with /name, /time and /timezone.`,

`Nuur guide (2 of 5): streaks, goals and prayer

Streaks
/progress shows your current streak and your last 7 days. A streak freeze can cover one missed day a month once your streak has reached 3 days, so one bad day does not erase your effort. A frozen day shows as ◐. Friends who join through your invite link earn you both a bonus freeze once they check in 3 days running. If you need a day off, send /rest to keep your streak (2 a month). Each evening I ask whether you did your priority; /closeout turns that off. /pages logs the pages you read, and /quran logs Qur'an pages. /closeouttime moves the evening question. /focus sets one theme for the week. /journal keeps a private note. /share makes a picture of your streak. /exportcsv sends your check-ins as a spreadsheet. If you go quiet for a few days, Nuur sends a gentle message to help you restart. Every Friday evening you get a short review of your week. Send /weekly to turn it off or on.

Breaks and fixes
/pause 7 holds your streak and stops reminders for a week of travel or rest (up to 30 days). /edit fixes today's priority or mood after you save it.

Goals
/addgoal adds a goal, and you can keep up to 3 active. /goals lists them and lets you drop one.

Reminders after prayer
Send /prayer, share your location and choose a prayer. Nuur reminds you about 10 minutes after it. Your location is rounded to about 10 km. The times are calculated, so your masjid timetable stays the final word.`,

`Nuur guide (3 of 5): books, friends and your data

Books
Qur'an and adhkar: /quran logs pages, /khatm plans a khatm (try /khatm ramadan), /adhkar sets morning and evening nudges. /language gives daily prompts in Hausa, Yorùbá or Pidgin.

Send /books and choose the phase that fits you now: Starting out, Building discipline, Faith and character, or Leading and earning. You get this month's book at once and a new one on the 1st of each month. A button takes you to our book club channel. You can change phase or stop at any time.

Friends
Send /invite for your personal link. Share it with someone who would gain from a daily check-in. You are thanked when they finish setup.

Your data
/export gives you all your check-ins as text. /delete erases your profile and every check-in. It cannot be undone, and Nuur asks you to confirm first.`,

`Nuur guide (4 of 5): premium, partners and circles

To try premium free for 7 days, send /trial. To see how to join, send /premium. If you have a code, send /redeem followed by the code.

Accountability partner
Send /partner to see your pairing code. Give it to one other premium member, who sends /pair followed by your code. You can also send /pair with theirs. After that you are told when your partner checks in, /partner shows whether they have checked in today and their streak, and Nuur nudges you in the evening if they have checked in and you have not. Your partner never sees what you wrote. /unpair ends it.

Circles
Send /circle followed by a name, for example /circle Fajr Fighters. You get a one-tap invite link for up to 4 friends, who need premium to join. Everyone in the circle can see who has checked in today and each other's streaks. /leavecircle leaves it.`,

`Nuur guide (5 of 5): more with premium

Challenges: /join enters a challenge and /board shows the leaderboard with your own rank.
Programmes and habits: /programmes starts a 30 day programme. /habits tracks daily habits, and /addhabit adds one. Your habits come with one-tap buttons in your daily reminder, with a gentle nudge later if one is still open. /habittime sets a separate time for them, and /habitnudge turns the nudges off.
Monthly report: /report shows your month so far. /wrapped makes a shareable card of your month or year, /habitstats shows a heatmap for each habit, and /yearreview sends a PDF. /coach sets a weekly step for each goal, /reminders adds up to 3 reminders in your own words, and /template with /repeat speeds up your daily priority. You also get 4 streak freezes a month and can /pause for 60 days.

Real mentors
Send /ask, choose a topic (faith, study, business, marriage or other) and type your question. A real person answers you. Send /session to request a monthly one to one session. Mentors see your first name and what you type to them. Your contact details go only to the mentor who accepts your session.

Weekly pattern note
Nuur reads your week and points out what it notices. It is written with the help of an AI service, so your moods and priorities from that week are sent to it. Send /insights to switch it off.

More free tools: /wird for a daily wird, /fasting for Sunnah fast reminders and /sunnahfasts to choose which ones (Mondays and Thursdays, White Days, Arafah, Ashura, six days of Shawwal), /dawud for Ṣawm Dāwūd, /ramadan for the Ramadan companion (iftar duʿa, one-tap fast log, /qadha for fasts you owe, /fastfriends to grow in deen with friends), /sharecards for pictures to send friends (/fastinvite, /dare, /ramadanwrapped), /read to log your book, /kind to log a good deed, /quiet to set hours when Nuur stays silent, /goalcheck for a Sunday goal check, /circlesummary for your circle's evening count, and /health to check your reminder settings.

Send /dashboard to see everything in one place on the website. Send /help for every command. Start with /checkin today, and again tomorrow. The streak is built one day at a time.`
];

export async function showGuide(chat, page, d) {
  const n = Math.min(Math.max(Number.isInteger(page) ? page : 0, 0), GUIDE.length - 1);
  const nav = [];
  if (n > 0) nav.push(['Back', `gu:${n - 1}`]);
  if (n < GUIDE.length - 1) nav.push(['Next', `gu:${n + 1}`]);
  return d.tg.send(chat, GUIDE[n], nav.length ? [nav] : undefined);
}
