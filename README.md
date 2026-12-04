# Nuur

A Telegram companion for growth seekers (One Growth). Stage 1: onboarding, daily check-in, streaks, reminders. Stage 2: goals, Friday weekly review, daily prompts (edit `lib/prompts.js`). Stage 3: monthly premium (programmes, partner, challenges, habits, monthly report, mentor line).
Nuur is an automated assistant, not a person. Private chats only.

## Commands
/start /checkin /progress /goals /addgoal /prompt /weekly /niyyah /time /timezone /export /delete /help /whoami /premium /redeem /trial
Free: /prayer /invite
Premium: /programmes /programme /stopprogramme /habits /addhabit /partner /pair /unpair /join /board /report /ask /circle /joincircle /leavecircle /insights /session /contact
Mentors (members who are mentors): /inbox /answer /accept /decline /done
Admin (ADMIN_CHAT_ID only): /addmentor ID topics /removementor ID /mentors /mentorcap ID DAILY MONTHLY /newcode [days] [count] /grant ID [days] /revoke ID /members /newchallenge DAYS TITLE /endchallenge /stats /broadcast MESSAGE /broadcaststatus /stopbroadcast. Reply to a forwarded question to answer it.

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
