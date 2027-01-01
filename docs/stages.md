# Build notes by stage

How each part was built, kept for reference. Start with README.md; where the two differ, README.md is right.


A Telegram companion for growth seekers. Stage 1: onboarding, daily check-in, streaks, reminders. Stage 2: goals, Friday weekly review, daily prompts (edit `lib/prompts.js`). Stage 3: monthly premium (programmes, partner, challenges, habits, monthly report, mentor line).
Nuur is an automated assistant, not a person. Private chats only.

## Commands
/start /checkin /progress /goals /addgoal /prompt /weekly /niyyah /time /timezone /export /delete /help /whoami /premium /redeem /trial
Free: /prayer /invite
Premium: /programmes /programme /stopprogramme /habits /addhabit /partner /pair /unpair /join /board /report /ask /circle /joincircle /leavecircle /insights /session /contact
Mentors (members who are mentors): /inbox /answer /accept /decline /done
Admin (ADMIN_CHAT_ID only): /addmentor ID topics /removementor ID /mentors /mentorcap ID DAILY MONTHLY /newcode [days] [count] /grant ID [days] /revoke ID /members /newchallenge DAYS TITLE /endchallenge /stats /broadcast MESSAGE /broadcaststatus /stopbroadcast. /signups [month number] [csv] /paid N /unpaid N /removesignup N /renewals [month number]. Reply to a forwarded question to answer it.

## Setup
1. Telegram: message @BotFather, send /newbot, keep the token.
2. Supabase: use an existing project (free plan allows two). SQL editor, run `sql/schema.sql`.
3. Vercel: import this repo, add the env vars in `.env.example`
   (`SUPABASE_SERVICE_KEY` is the service_role key. Server only, never in a browser or a public repo).
4. Set the webhook (PowerShell, see the delivery message).
5. Reminders: in GitHub, repo Settings > Secrets > Actions, add `NUUR_URL` (your Vercel URL, no trailing slash) and `CRON_SECRET`.
   `.github/workflows/remind.yml` pings `/api/cron` every 15 minutes.

## Test
`npm test` (Node 20+, no dependencies).

## Premium
Monthly. A member buys a code from your store, then sends `/redeem CODE`. Each code adds days (default 30) and stacks on renewal. Edit programmes in `lib/programmes.js`.
Env: `ADMIN_CHAT_ID` (your chat id, from /whoami) and `PREMIUM_URL` (your store link).

## Broadcast
`/broadcast MESSAGE` (admin only) shows a preview, then you choose Everyone, Premium only, or Cancel. Sending runs in batches of 25 a second. If it is large, the 15-minute reminder job continues it until everyone has it, and you get a message when it finishes. Blocked users are marked inactive.

## Trial and upgrade nudges
`/trial` gives a new member one free 7-day premium period (never to someone who has had a plan). Free users get at most one premium mention every 7 days: after a 7-day streak, or at the end of the Friday weekly review. Premium members never see them.

## Stricter trial
The trial needs 3 check-ins first, and one trial per account for good (the record survives /delete). If `TRIAL_SALT` is set in Vercel, the member must also share their own phone number once with Telegram's button; only a keyed hash is stored, never the number, and one number gets one trial. Keep `TRIAL_SALT` safe and never change it, or old hashes stop matching.

## Stats
`/stats` (admin only) shows members, new this week and month, check-ins today, members who checked in during the last 7 days, premium members, trials, codes issued and redeemed, and how many people use programmes, habits and goals. Dates use Lagos time.

## Selar sale codes (optional)
Selar sends a "New Sale" event to Zapier, and Zapier calls Nuur to get a code, then emails it to the buyer.
1. Run `sql/stage7.sql` in Supabase.
2. In Vercel add `SELAR_SECRET` (a long random string), `SELAR_PRODUCT_MATCH` (part of your Nuur premium product name, for example `nuur premium`; other products such as books are ignored) and optionally `SELAR_DAYS` (default 30) and `BOT_LINK`.
3. In Zapier: trigger Selar > New Sale. Action Webhooks by Zapier > POST to `https://YOUR-VERCEL-URL/api/selar`, payload type json, data `product`, `email`, `sale_id` (map the matching Selar fields), header `x-nuur-secret` with your secret. Then an email step that sends the buyer the `message` field from the response.
The code is created once per `sale_id`, so a Zapier retry returns the same code. You also get a Telegram message for each sale. The buyer's email is stored with the code so you can answer a dispute. Zapier may need a paid plan for the Webhooks action.

## Stage 8 features
Run `sql/stage8.sql` in Supabase BEFORE deploying.
- **Comeback.** If someone's last check-in was 3, 7, 14 or 30 days ago, their reminder that day is a gentle restart message with a "One small step" button, once per day.
- **Streak freeze.** One missed day per calendar month is bridged automatically, only when a streak of 3 or more is at stake. `/progress` shows it as a half circle.
- **Prayer reminders (`/prayer`).** The member shares their location once with Telegram's button, which is rounded to 0.1 degree (about 10 km) and used only for prayer times. They pick Fajr, Dhuhr, Asr, Maghrib or Isha, and the reminder arrives 10 minutes after that prayer. Muslim World League angles (Fajr 18, Isha 17), standard Asr. Where the sun never reaches the angle (high latitudes in summer) the fixed time is kept. These are calculated times, not an official timetable.
- **Invite links (`/invite`).** `BOT_LINK?start=ref_CHATID`. A person counts once they finish setup, and the inviter gets an anonymous message. `/stats` shows the total.
- **Circles (premium).** `/circle` creates a circle of up to 5 and gives a code; others send `/joincircle CODE`. `/circle` shows each member's streak, today and the last 7 days. `/leavecircle` leaves.
- **Weekly pattern note (premium).** Added to the Friday review for members with 3 or more check-ins that week. With `ANTHROPIC_API_KEY` set, Claude writes it from that week's moods and priorities (these lines are sent to Anthropic). Without the key, or on any failure, a plain note is computed locally. At most 5 Claude calls per cron run (the rest get the plain note); `INSIGHT_MODEL` defaults to `claude-haiku-5-5`. Members turn it off with `/insights`.

## Mentors (stage 9)
Run `sql/stage9.sql` in Supabase BEFORE deploying.
- **Add mentors.** The mentor sends /start to Nuur once. You send `/addmentor CHAT_ID faith,study` (topics: faith, study, business, marriage, other, or `all`). `/mentors` lists them with today's and this month's load; `/mentorcap CHAT_ID 5 4` sets questions a day and sessions a month; `/removementor CHAT_ID` switches one off. With no mentors added, everything comes to you as before.
- **Questions.** `/ask` (premium, one a day) asks for a topic, then the question. It goes to the mentor for that topic with the least load today who is under their daily limit; you are the fallback. The mentor replies to the message (or sends `/answer NUMBER reply`), and the member gets "Mentor reply". The member never sees the mentor's number. If a question has no answer after 48 hours the mentor is nudged and you are told; after 7 days it is closed, the member is told, and they can ask again.
- **Sessions.** `/session` (premium) gives one 1:1 session request a month: topic, one line about what to discuss. It goes to a mentor with room that month. The mentor sends `/accept NUMBER` or `/decline NUMBER` (a decline goes to the next mentor). On accept, the member is asked for contact details (`/contact`), which are passed only to that mentor, who arranges the time directly and sends `/done NUMBER` afterwards. If every mentor is full the request waits and is placed automatically when a slot opens. A request unanswered for 5 days moves to another mentor. Your own limit as the fallback mentor is 10 sessions a month.
- Mentors see member first names and what the member typed. Tell members that, and tell mentors not to share it.

## Row limit
Supabase returns at most 1,000 rows per request unless the API setting is raised. Member lists page through every row, so reminders reach everyone.

## Stage 10: scaling

Run `sql/stage8.sql`, `sql/stage9.sql`, then `sql/stage10.sql` in the Supabase SQL editor BEFORE deploying.

- Reminders run in parallel batches of 8, start at a rotating offset, and stop at a 45 second budget. Members due now are handled first; anyone skipped is picked up on the next 15-minute run.
- Every reminder, weekly review, premium notice and mentor nudge is claimed in the database before it is sent (and given back if the send fails), so overlapping cron runs never send twice.
- Updates are de-duplicated by `update_id`, and one member's updates are handled one at a time.
- `/board` and `/stats` use SQL functions, so they stay fast with large challenges and many members.
- Telegram 429 (rate limit) is retried once.
- `/stats` shows mentor capacity, and the admin gets one alert a day (after 09:00 Lagos) when mentors are nearly full or a request has waited three days.

Optional, for cron reliability: GitHub Actions can run late. Add a second pinger from a free cron service (for example cron-job.org) that calls `GET https://<your-domain>/api/cron` every 15 minutes with the header `Authorization: Bearer <CRON_SECRET>`. Claims make double runs safe.

## Monthly book suggestions (stage 11)

Run `sql/stage11.sql` in Supabase before deploying. Members send `/books`, pick a growth phase (Starting out, Building discipline, Faith and character, Leading and earning) and get that month's book at once. After that a new one arrives on the 1st of each month, between 09:00 and 21:00 their time. They can change phase or stop from the buttons. The lists live in `lib/books.js`: edit titles freely, each phase rotates through its books one per month.

## Circles with names and invite links (stage 12)

Run `sql/stage12.sql` in Supabase before deploying. A premium member sends `/circle Name` to start a named circle (up to 5 people, owner included) and gets a one-tap invite link (`t.me/<bot>?start=circle_CODE`) and the code. A friend who is already set up and premium joins by tapping the link. A free member is told circles need premium. A brand-new member is welcomed and reminded to send `/joincircle CODE` after setup. Only the owner sees the invite and can rename with `/circle New name`.

## Book club channel

Every book message carries a "Join the book club" button to https://t.me/+VasQth0oOow0NTY0. To have the bot post each month's four picks to the channel on the 1st (09:00 Lagos), add the bot as an administrator of the channel with permission to post, then set `BOOK_CHANNEL` in Vercel. The channel uses a private invite link, so it has no public @name: use its numeric id, which looks like `-1001234567890` (open the channel in Telegram Web, and the number in the address bar after the `#` is the id; put `-100` in front of it if it is not already there). Run `sql/stage12.sql` (it now also adds `last_channel_post`). The post is plain text with the title, author and a hashtag for each book, so members can search the channel by title. Leave `BOOK_CHANNEL` empty to turn posting off. The bot does not post book files.

## In-bot guide

`/guide` shows a five-page tour (Back and Next buttons) of everything Nuur does, and every member is pointed to it when they finish setup. The text is in `lib/guide.js`: edit it freely, keeping each page under about 3,800 characters.

## Website

`public/index.html` is the Nuur landing page: one static file with a tabbed demo of the bot, six numbered features, free and premium, and a FAQ. It uses flat colours, a light and dark theme (with a toggle), a few lines of script for the tabs and the toggle, and no external fonts. The logo files are `public/logo.svg`, `favicon.svg`, `logo-512.png` (use this one as the bot's profile picture in BotFather with `/setuserpic`) and `apple-touch-icon.png`. Vercel serves everything in `public/` at the root of your Nuur domain, next to the `/api` routes, so it goes live with the next push. Edit the text in the file directly. The bot and book club links are near the top and bottom.

## Website pages (stage 19)

`public/` holds `index.html`, `features.html` and `faqs.html`, which share `site.css` and `site.js` (theme toggle and scroll reveal). `vercel.json` sets `cleanUrls` so `/features` and `/faqs` work without `.html`. `review.jpg` is the member's real screenshot. Test locally with any static server that maps `/faqs` to `faqs.html`.

## Niyyah (stage 24)
/niyyah turns on a short intention reminder after each check-in (off by default, free for everyone). Run sql/stage13.sql first. Lines are in lib/niyyah.js.

## More free tools (stage 26)
Run sql/stage14.sql first (it includes the stage 13 niyyah column). All are off unless the member turns them on, except milestone cards (on, /cards turns them off).
/wird, /fasting, /read, /kind, /quiet, /goalcheck, /circlesummary, /cards, /health. Code in lib/features.js; the shareable card is public/card.html. Set SITE_URL in Vercel when the domain changes.

## About page (stage 27)
/about ("Everything Nuur is") is a public page built from the Nuur overview doc. It is linked from the header, the mobile menu and the footer on every page.

## Check-in nudges and prompts

- Unfinished check-in: if a member starts a check-in (yesterday question, mood or priority) and does not type their priority, Nuur sends one nudge between 1 and 6 hours later, with a "Finish my check-in" button. State lives in the user's `ctx` (`started`, `nudged`), so no new SQL is needed. Logic is in `lib/nudges.js`.
- Third check-in: members who are not premium and have never used a trial are offered the free 7-day trial (`/trial`).
- Fifth check-in: the member gets their personal invite link.

## Weekly owner snapshot and price

- Every Monday between 08:00 and 12:00 Lagos time, the admin (`ADMIN_CHAT_ID`) receives a snapshot: finished check-ins, members who checked in, members with 3 or more check-ins (each compared with the week before), new members, invite joins, premium, trials and codes. Logic is in `lib/snapshot.js`. Run `sql/stage15.sql` once first (adds `users.last_snapshot`); without it the snapshot is skipped and nothing else breaks.
- Milestone cards (7, 30, 100, 365 days) now include the member's invite link.
- Premium price shown in `/premium` and on the plans page: 5,000 Naira a month, first 7 days free.

## Stage 16: evening close-out, reading log, invite rewards, rest days
Run `sql/stage16.sql` in Supabase BEFORE deploying. Code is in `lib/growth.js` and `lib/insight.js`.
- **Evening close-out (free, on by default).** Between 20:00 and 22:00 local time, members who checked in that day are asked "Did you do today's priority?" (Done, Partly, Not today). The answer is stored on the check-in (`checkins.closeout`). The next morning the "yesterday" question is skipped when it was already answered. The Friday review gains "Evening close-out: you finished 5 of 7 priorities". `/closeout` turns it off or on. To make it opt-in instead, change `closeoutOn` in `lib/growth.js` to `u.closeout === true`.
- **Reading log (free).** `/pages` shows today's pages, the month's total and a reading streak, tied to the monthly book. `/pages 12` or the +5, +10, +20 buttons add pages. Only the last 62 days are kept.
- **Invite reward.** When a person who joined through an invite link checks in 3 days in a row, both they and the inviter get a bonus streak freeze (maximum 3 held). A bonus freeze is used only after the monthly freeze is spent. `/progress` and `/invite` show the totals.
- **Rest day (free).** `/rest` keeps the streak for today with a reason (Rest day, Sick, Travelling), 2 a month, and stops that day's reminder. It is stored as a frozen day, so `/progress` shows it as a half circle.
- **Milestone cards** at 7, 30, 100 and 365 days already existed (`/cards`, `public/card.html`).
- **Premium monthly report** now adds the best and hardest day for finishing priorities, the best mood day, and a week-by-week completion trend. These appear once there is enough data.

## Stage 17: share card, focus, journal, Qur'an log, CSV, retention
Run `sql/stage17.sql` in Supabase BEFORE deploying. Code is in `lib/stage17.js`. This stage adds one dependency, `@resvg/resvg-js`, and the Lexend fonts in `lib/fonts/` (`vercel.json` includes them in the webhook function). Run `npm install` once locally.
- `/share` sends the member's streak as a PNG with their invite link in the caption.
- `/focus TEXT` sets one theme for the week. It shows when they check in and in the Friday review, and expires on Sunday night.
- `/closeouttime 21:00` moves the evening question (any time 16:00 to 22:00, two-hour window). `/closeouttime reset` returns to 20:00.
- `/journal TEXT` saves a private note (last 60 kept). `/journal` shows the last 5, `/journal clear` erases them, and `/export` includes them.
- `/quran N` logs Qur'an pages with buttons, month total and a streak, separate from `/pages`.
- `/exportcsv` sends the check-ins as a CSV file for Excel or Sheets.
- `/retention` (admin only): day-1 and day-7 return rates for members whose first check-in was in the last 30 days, and how many checked in only once.

## Stage 18: habits that come to the member
Run `sql/stage18.sql` in Supabase BEFORE deploying. Code is in `lib/habitnudge.js`. Premium only, like the habit tracker.
- The daily reminder lists the member's habits with a one-tap "Done" button each, so no command is needed. Callback prefix `hb:`.
- **Second nudge:** if a habit is still open 4 hours after the reminder (and before the evening close-out), one short message with the open habits as buttons. Once a day.
- **Evening round:** 30 minutes after the close-out window opens, "Which habits did you do today?" with the open habits as buttons. Once a day.
- `/habitnudge` turns the nudge and the evening round off. The buttons in the daily reminder stay.
- `/habittime 21:30` sends habits as their own message at that time (two-hour window) and removes them from the daily reminder. `/habittime reset` undoes it.
- **Log yesterday:** a button on every habit message. It lists yesterday's open habits so a forgotten day can be filled in. Only yesterday can be logged.
- Quiet hours (`/quiet`) apply to all of it. New claimed fields: `last_habit`, `last_habit_nudge`, `last_habit_eve`.

## Stage 19: pause, edit, khatm, adhkar, smart time, languages
Run `sql/stage19.sql` in Supabase BEFORE deploying (needs stages 17 and 18 first). Code is in `lib/stage19.js` and `lib/i18n.js`, with the translated prompts in `lib/prompts_i18n.js`.
- `/pause N` (1 to 30 days): streak held (the dates count like freezes), reminders and nudges stop, one welcome-back line in the first reminder after it ends. `/pause off` ends it early.
- `/edit`: fix today's priority or mood. `/edit new text` replaces the priority directly.
- Friday review lists each habit as "Read 10 pages: 5 of 7" (Premium).
- `/khatm 30`, `/khatm 30 2027-02-08`, `/khatm ramadan` (30 days from 8 Feb 2027, which is an expected date and depends on the moon): counts pages from `/quran`, shows ahead/behind. 5 to 60 days, because the Qur'an log keeps 62 days.
- `/adhkar on|off|morning T|evening T`: one nudge each, one-tap Done, streak.
- Smart time: after 7 check-ins, if the median check-in time is 2 hours or more from the reminder, the bot offers one tap to move it. Asked at most once a month.
- `/language`: Hausa, Yorùbá, Pidgin for the daily prompt, mood and priority questions, saved message, evening question and the Check in button. Everything else stays English. The translations are first drafts: have native speakers review `lib/i18n.js` and `lib/prompts_i18n.js` before announcing.

## Stage 20: Premium upgrades
Run `sql/stage20.sql` in Supabase BEFORE deploying (needs stages 17 to 19). Code is in `lib/stage20.js`. New dependency: `pdfkit` (run `npm install`; `vercel.json` includes its files in the webhook function).
- Streak insurance: Premium has 4 streak freezes a month (free keeps 1) and `/pause` up to 60 days (free 30).
- `/wrapped` (month) and `/wrapped year`: shareable PNG card. `/yearreview`: PDF. `/exporthabits`: CSV of habit logs.
- `/habitstats`: 28-day grid, best day and mood link for each habit. `/journal search word` and `/journal summary`. `/reflect`: Sunday reflection question (opt in).
- `/coach`: a weekly step per goal with a Sunday yes/no question. `/reminders add 13:00 text`: up to 3 extra reminders.
- `/nudge` (partner, once a day) and `/circleboard` (month's check-ins in your circle).
- `/template add text` and `/repeat`: one-tap priorities when the bot asks for yours.
- Mentor group Q&A needs no code: announce it to Premium with the admin broadcast tool.


## Stage 21: Ramadan and fasting companion
Run `sql/stage21.sql` in Supabase first. Code: `lib/stage21.js`. Free: `/ramadan` (evening message before iftar with the duʿa and a one-tap fast log), `/fastlog`, `/qadha`, `/fastfriends` (fasting buddies through a `?start=fb_<chat id>` link), and an evening check after a Sunnah fast the member said yes to. Premium: `/suhoor` and `/faststats`. Ramadan dates come from the Umm al-Qura calendar unless the member sets `/ramadan start YYYY-MM-DD`.

## Stage 22: share cards

Run `sql/stage22.sql` in Supabase first. Code: `lib/stage22.js`. Free commands, each sending a PNG only to the member, who chooses whether to forward it: `/fastinvite` (a fasting invitation, no numbers; the `?start=fb_<chat id>` link makes fasting buddies and credits the inviter), `/dare` (a 7-day check-in dare through `?start=ref_<chat id>_dare`; the usual bonus streak freeze applies), `/ramadanwrapped` (fasts kept, longest run, days and check-ins; link tag `_wrap`), and `/sharecards` (the list). On the morning after Ramadan, members who turned Ramadan on and logged fasts are offered the wrapped once. Invite links accept a source tag; `users.ref_src` stores `link`, `dare`, `wrap` or `fastinvite`, so the owner can count which card brings members (the query is at the bottom of `sql/stage22.sql`).


## Stage 23: Sunnah fasts beyond Ramadan

Run `sql/stage23.sql` in Supabase first (adds `users.fast_types`). Code: `lib/stage23.js` and the extended `fastKind` in `lib/features.js`. `/sunnahfasts` (also `/fastplan`) shows the member's list, what is coming up, and turns a fast on or off: Mondays and Thursdays, the White Days, the Day of Arafah, Tasu'a and Ashura (on by default, as Mondays, Thursdays and White Days already were) and the six days of Shawwal (opt-in; reminders stop once six are logged). The existing evening reminder, one-tap yes, evening check, fast log and buddy notice use the member's list. `/fastinvite mondays|white|arafah|ashura|shawwal` makes an invitation card for that fast. Dates are calculated (Umm al-Qura); the reminder says to follow the local moon sighting if it differs.


## Stage 25: the first three days

Run `sql/stage25.sql` in Supabase first (it also covers stage 24). Code: `lib/firstdays.js`. Setup now runs straight into the first check-in. Check-ins 1, 2 and 3 get a short progress note, with a card at the third. The reminders before them have their own wording. Someone who leaves setup halfway gets one message, once, 3 hours to 45 days after pressing Start, between 09:00 and 21:00. The trial offer moved to check-in 5 and the invite prompt to check-in 10. All share cards carry the current Nuur mark. Stage 24 (`lib/broadcast.js`) adds win-back audiences to `/broadcast`. `sql/dropoff.sql` shows where members stop.


## Stage 26: the web dashboard

Run `sql/stage26.sql` in Supabase first (it also covers stages 24 and 25). Code: `lib/web.js`, `api/web.js`, `public/dashboard.*`. `/dashboard` sends a button that signs the member in on the website: it works once, for 10 minutes, and the browser then stays signed in for 30 days. There are no passwords, and the table holds only hashes. `/dashboard signout` signs out every device, and `/delete` removes the keys too. The page only reads; check-ins stay in Telegram. Habits show for Premium members only, and journal notes are never sent to the page. `nuurbot.app/dashboard#example` shows made-up data and works on localhost without a database. Optional env var `WEB_URL` changes the address in the button (default `https://nuurbot.app`).

## Stage 27: reading community form, waiting list and privacy page

Run `sql/stage27.sql` in Supabase first (it also covers stages 24 to 26). Code: `lib/signup.js`, `public/join.*`, `public/privacy.*`. `/join` saves a name, WhatsApp number, email, optional goal and consent to `signups`, then opens the payment page (see stage 28). The owner (`ADMIN_CHAT_ID`) gets a Telegram message for each new signup and uses `/signups`, `/signups csv`, `/paid 12`, `/unpaid 12` and `/removesignup 12`. The same number can sign up once per month; a second try updates the unpaid entry.

**Opening a new month:** edit the `ROUNDS` list at the top of `public/register.js`. Fill in `opens`, `closes` and `price`, then push. While `opens` is empty every join button leads to the waiting list, and after `closes` the next month in the list takes over.

`/privacy` says what is kept and has a deletion request form, which sends the owner a Telegram message. Keep that page true when you add a feature that stores something new. A new member's first check-in now carries an "Open my dashboard" button.

## Stage 28: Bachs payments

Run `sql/stage28.sql` in Supabase first (it also covers stages 24 to 27). Code: `lib/bachs.js`, `api/bachs.js`. The reading community form opens a Bachs checkout for the product in `PRODUCTS`, and the signup is marked as paid by the notice from Bachs and again when the person comes back to `/join` (counted once). Premium codes still use Selar.

Vercel variables: `BACHS_API_KEY` (server only; `sk_live_` uses the live product, `sk_sandbox_` the test one), `BACHS_WEBHOOK_SECRET`, and optionally `READING_GROUP_URL` (the WhatsApp invite, shown only after a confirmed payment). In Bachs, open Developer Portal, Webhooks, Add destination: `https://www.nuurbot.app/api/bachs` (with www: the address without it redirects, and Bachs does not follow redirects), event `checkout.completed`, then copy its signing secret. Sandbox and live have separate keys, webhooks and secrets.

Check a key and the product without taking a payment: `$env:BACHS_API_KEY = Read-Host "Bachs key"; node scripts/bachs-check.mjs; Remove-Item Env:BACHS_API_KEY`.

## Stage 29: renewals

No SQL. Code: `lib/renewals.js`. `/renewals` (owner only) compares this month with the one before and lists who paid last month but not this month, with a WhatsApp link for each and a reminder to forward. `/renewals 4` looks at a chosen month. After registration closes, readers who are renewing have `GRACE_DAYS` (3) more through `/join#renew`; after that the list becomes who to remove from the group. The dates come from `ROUNDS` in `public/register.js`. Payments made outside the form count only if the person is on the list and marked with `/paid`.

## Stage 31: the admin page

Run `sql/stage31.sql` in Supabase first (it covers stages 24 to 31). Code: `lib/admin.js`, `public/admin.*`. `/admin` (owner only) sends a one-time button, like `/dashboard`. The server checks `ADMIN_CHAT_ID` on every request, so a member who opens `/admin` sees nothing. `nuurbot.app/admin#example` shows made-up data.

- Sales: payments in `signups`, premium codes issued by Selar (counted at `PREMIUM_PRICE`, because Selar's notice has no amount), and `income`, which the owner types in. Amounts that are worked out instead of recorded are pointed out on the page. Fees are not taken off, and payments in other currencies are left out.
- Drop-offs: `page_steps` holds daily totals for opening the join page and starting the form, with nothing about who. The Telegram steps come from the `admin_dropoff()` function.
- Projections: plain arithmetic from four sliders. Renewal starts at 60% until two months with at least ten paid readers are on record.

## Stage 32: reminders that arrive

Run `sql/stage32.sql` in Supabase first. Code: `lib/lastcall.js`. Fixes: `/time` now replaces a `/prayer` reminder (the prayer used to win without saying so); a time moved to later the same day still brings a reminder that day; a reminder inside quiet hours arrives when they end; times after 23:15 are sent at 23:15, because the 15-minute cron could miss the end of the day. New: the evening message, once, from 20:30 (or two hours after the reminder), only to members who checked in during the last 3 days and have not done so today. It keeps to quiet hours, pauses and rest days. `/lastcall off` stops it.

## Stage 33: Ṣawm Dāwūd

No SQL. `/dawud` (also `/sunnahfasts dawud`) reminds a member the evening before every other day. `today` and `tomorrow` set which day is a fasting day, `shift` moves the count by one day, `off` stops it. The day it counts from is kept inside `users.fast_types` as `dawud@YYYY-MM-DD`, so the evening reminder, the evening check, the fast log, buddies, `/suhoor` and the dashboard all use it. While it is on, Mondays, Thursdays, the White Days and Shawwal are named only when they fall on a fasting day; Arafah, Tasu'a and Ashura are always mentioned. Ramadan, Eid and the days of tashriq are skipped, and the count goes on through them.


## Stage 34: the server for the phone app

Run `sql/stage34.sql` in Supabase first. Code: `lib/app.js`, address `/api/app`. Settings in Vercel: `RESEND_API_KEY`, and `APP_EMAIL_FROM` if the sender is not `Nuur <hello@nuurbot.app>`. `/app` in the bot gives a sign-in code; it is left out of `/help` until the app is public.


## Stage 35: the reading community in the app, and Premium through Bachs

Run `sql/stage35.sql` in Supabase first. Code: `lib/community.js`, `lib/bachs.js`, `lib/premium.js`, `public/readers.js`.

- Who is in: the app account and the paid signup meet through an email address checked with a 6-digit code. A place lasts until renewals for the next month have closed, as in `/renewals`. The book of each month is in `BOOKS` in `lib/community.js`.
- Notes and reviews are private until the writer turns on sharing and the owner taps Approve in Telegram. `/posts` lists what is waiting. Approved ones show in the app and at `/readers`.
- The leaderboard counts days read this month, then the streak. It never shows pages, and people choose to be on it.
- Premium: make a one-time product in Bachs and put its id in Vercel as `BACHS_PREMIUM_PRODUCT` (the product must belong to the same mode, sandbox or live, as `BACHS_API_KEY`). `/premium` then shows a pay button, and the same webhook adds 30 days. Without it, codes work as before.
- Two versions of the app: the Google Play one never opens a payment page or links to one, because Google does not allow other payment systems in Nigeria yet. The one built with `--dart-define=STORE=direct` opens Bachs.


## Stage 36: ready for Google Play

Run `sql/stage36.sql` in Supabase first.

- Review account: put `REVIEW_EMAIL` and `REVIEW_CODE` (six digits) in Vercel. Signing in to the app with that address always takes that code, and no email is sent. It is an ordinary account that is shown the reading community without paying. Remove both settings to close it.
- Members can hide a reader (`club_hide`), besides reporting. The rules for sharing are at `/rules`.
- `/removeaccount EMAIL` (owner only) deletes an account for someone who asked through the form on the privacy page and no longer has the app.
