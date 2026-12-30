# Nuur

Nuur is a daily growth companion. It has three parts that share one project, one database and one deployment:

- **The Telegram bot**, [@NuurGrowthBot](https://t.me/NuurGrowthBot): a one-minute daily check-in, with streaks, goals, reading, Qur'an, fasting and people to grow with.
- **The website**, [nuurbot.app](https://www.nuurbot.app): what Nuur is, a private dashboard for each member, and reader cards.
- **The reading community**: a monthly paid group on WhatsApp, with signup and payment on the website.

Nuur is an automated assistant, not a person. Mentors are real people. Check-ins are private to each member.

## Contents

1. [Features](#features)
2. [Opening a new month](#opening-a-new-month)
3. [Owner commands](#owner-commands)
4. [Setup](#setup)
5. [Settings in Vercel](#settings-in-vercel)
6. [Database](#database)
7. [Running and testing](#running-and-testing)
8. [Payments](#payments)
9. [Where things are](#where-things-are)
10. [Privacy and safety](#privacy-and-safety)
11. [When something goes wrong](#when-something-goes-wrong)

## Features

### Free for every member

**Daily check-in**

| Command | What it does |
| --- | --- |
| `/start` | Setup in three questions (name, timezone, reminder time), then straight into the first check-in |
| `/checkin` | Did you do yesterday's priority, your mood from 1 to 5, and one priority for today |
| `/edit` | Fix today's priority or mood |
| `/prompt` | Today's reflection prompt |
| `/focus` | One theme for the week |
| `/closeout`, `/closeouttime` | The evening question "did you do your priority?", and when it comes |
| `/niyyah` | A short intention reminder after each check-in |
| `/language` | Daily prompts and questions in Hausa, Yorùbá or Pidgin |

**Streaks and rest**

| Command | What it does |
| --- | --- |
| `/progress` | Current and longest streak, and the last 7 days |
| `/rest` | A rest day that keeps the streak, twice a month |
| `/pause` | Hold the streak and stop reminders for up to 30 days |
| `/share` | The streak as a picture, with an invite link |
| `/cards` | Milestone cards at 7, 30, 100 and 365 days, on or off |

One missed day a month is covered by a streak freeze once the streak reaches 3. Friends who join through an invite link and check in 3 days running earn both people a bonus freeze.

**Reminders**

| Command | What it does |
| --- | --- |
| `/time`, `/timezone` | When the daily reminder comes |
| `/prayer` | A reminder 10 minutes after a chosen prayer |
| `/lastcall on` or `off` | One evening message on a day without a check-in (on for everyone) |
| `/quiet` | Hours when Nuur stays silent |
| `/health` | Check the reminder settings |

Nuur also sends, without a command: one nudge for a check-in left unfinished, a gentle restart after 3, 7, 14 or 30 quiet days, special wording for the first three check-ins, one message to someone who left setup halfway, and an offer to move the reminder when a member always checks in at another time.

**Goals and review**

| Command | What it does |
| --- | --- |
| `/goals`, `/addgoal` | Up to 3 active goals, with optional deadlines |
| `/goalcheck` | A Sunday check on those goals |
| `/weekly` | The Friday review: check-ins, mood, priorities and goals |
| `/journal` | Private notes, last 60 kept |

**Books and reading**

| Command | What it does |
| --- | --- |
| `/books` | A book each month for the member's growth phase |
| `/read` | Mark the month's book finished and save a takeaway |
| `/pages` | Log pages, with a month total and a reading streak |

**Qur'an, adhkar and fasting**

| Command | What it does |
| --- | --- |
| `/quran` | Log Qur'an pages, with a streak |
| `/khatm` | Plan a khatm in a chosen number of days, or for Ramadan |
| `/adhkar` | Morning and evening adhkar reminders |
| `/wird` | A small daily wird |
| `/fasting`, `/sunnahfasts`, `/fastplan` | Reminders the evening before Sunnah fasts, and which ones |
| `/dawud` | Ṣawm Dāwūd: a reminder every other day. `today`, `tomorrow`, `shift` or `off` |
| `/ramadan` | The Ramadan companion: iftar duʿa, one-tap fast log, countdown |
| `/fastlog`, `/qadha` | Log fasts, and track the ones owed |
| `/fastfriends` | Fasting buddies |
| `/sharecards`, `/fastinvite`, `/dare`, `/ramadanwrapped` | Pictures to send to friends |

**Friends, data and help**

| Command | What it does |
| --- | --- |
| `/dashboard` | A private link to the member's page on the website. `/dashboard signout` signs out everywhere |
| `/invite` | A personal invite link |
| `/kind` | Count good deeds |
| `/export`, `/exportcsv` | The member's own data as text or a spreadsheet |
| `/delete` | Erase the profile and every check-in |
| `/name`, `/whoami`, `/guide`, `/help` | Change name, show chat number, the five-page tour, every command |

### Premium

₦5,000 a month. `/trial` gives 7 free days once, after 3 check-ins. `/premium` explains it and `/redeem CODE` adds the days.

| Command | What it does |
| --- | --- |
| `/partner`, `/pair`, `/unpair`, `/nudge` | An accountability partner |
| `/circle`, `/joincircle`, `/leavecircle`, `/circlesummary`, `/circleboard` | A circle of up to 5 |
| `/ask`, `/session`, `/contact` | Ask a real mentor, or request a monthly one-to-one session |
| `/programmes`, `/programme`, `/stopprogramme` | Seven 30-day programmes |
| `/habits`, `/addhabit`, `/habittime`, `/habitnudge`, `/habitstats` | A habit tracker with its own reminders and a heatmap |
| `/join`, `/board` | Challenges and the leaderboard |
| `/report`, `/insights` | The monthly report, and the weekly pattern note (on or off) |
| `/wrapped`, `/yearreview`, `/exporthabits` | A shareable month or year, a PDF, and the habit log |
| `/coach`, `/reflect` | A weekly step for each goal, and a Sunday question |
| `/reminders`, `/template`, `/repeat` | 3 extra reminders, and one-tap priorities |
| `/suhoor`, `/faststats` | A suhoor nudge and fasting totals |

Premium members also get 4 streak freezes a month, `/pause` for up to 60 days, and `/journal search` and `/journal summary`.

### Mentors

`/inbox` lists open questions. `/answer`, `/accept`, `/decline` and `/done` handle questions and sessions. Questions go to the mentor for that topic with the least load. Unanswered ones are nudged after 48 hours and closed after 7 days.

### Website

| Page | What it is |
| --- | --- |
| `/` | Home, with a demo, reviews and questions |
| `/features`, `/plans`, `/about`, `/faqs` | What Nuur does, free and Premium, the full overview, common questions |
| `/dashboard` | Sign in through Telegram, no password. Streak, 12-week calendar, check-ins, goals, reading, Qur'an, fasting, habits. `/dashboard#example` shows made-up details |
| `/reading` | The reading community |
| `/readers` | What readers say, in their own words |
| `/join` | Signup, payment, waiting list and renewals |
| `/invite` | Make a reader card with a name, photo and QR code. The photo never leaves the phone |
| `/privacy` | What is kept and why, and a deletion request form |

### Reading community

- A form that saves the person's details before they pay
- Payment through Bachs, confirmed automatically
- The WhatsApp group link, shown only after a confirmed payment
- A card showing what a paid reader has
- A countdown, and buttons that change by themselves when registration opens and closes
- A waiting list between months
- 3 extra days for past readers to renew, through a private link

## Opening a new month

Everything is in the `ROUNDS` list at the top of `public/register.js`.

```js
{ month: 'Month 4', opens: '2027-01-25T00:00:00+01:00', closes: '2027-02-03T00:00:00+01:00', price: '₦3,000' },
{ month: 'Month 5', opens: '', closes: '', price: '₦3,000' }
```

1. Fill in `opens` and `closes` in Lagos time. `closes` is the first moment nobody can join, so "closes on 2 February" is written as 3 February at 00:00.
2. Add the next month below it with empty dates. That month collects a waiting list in the meantime.
3. If the price changes, change it here and on the product in Bachs. People pay the Bachs price.
4. If there is a new WhatsApp group, change `READING_GROUP_URL` in Vercel.
5. Run `npm test`, then push.

While the month is open, send `/renewals` to see who from last month has not renewed. `/renewals` gives a reminder to forward, and after the 3 days of grace it lists who to remove from the group. Nuur cannot message or remove anyone on WhatsApp.

## Owner commands

These work only for the chat number in `ADMIN_CHAT_ID`.

| Command | What it does |
| --- | --- |
| `/signups [month] [csv]` | Who signed up, who paid, who is waiting |
| `/renewals [month]` | Who paid last month and not this one |
| `/admin` | A one-time button to your private page: sales, drop-offs and projections |
| `/paid N`, `/unpaid N`, `/removesignup N` | Mark by hand, undo, or delete a signup |
| `/stats`, `/retention` | Members, activity, Premium, and who comes back |
| `/broadcast MESSAGE`, `/broadcaststatus`, `/stopbroadcast` | Message everyone, Premium, members gone quiet, or members who never checked in |
| `/newcode [days] [count]`, `/grant ID [days]`, `/revoke ID`, `/members` | Premium codes and access |
| `/newchallenge DAYS TITLE`, `/endchallenge` | Challenges |
| `/addmentor ID topics`, `/removementor ID`, `/mentors`, `/mentorcap ID DAILY MONTHLY` | Mentors |

Nuur also messages the owner for each new signup, each payment, a second payment by the same person, a payment page that would not open, and a deletion request. A snapshot of the week comes every Monday morning.

`nuurbot.app/admin` shows sales, where people stop and when you could reach ₦1 million. Months sold on Selar are not in the database, so add them on that page once. `sql/dropoff.sql` shows where members stop. It only reads.

## Setup

1. **Telegram.** Create the bot with @BotFather and keep the token.
2. **Supabase.** Create a project and run the SQL files (see [Database](#database)).
3. **Vercel.** Import the repository and add the settings below. Every push deploys the bot and the website together.
4. **Webhook.** Point Telegram at `https://YOUR-DOMAIN/api/webhook`, with `TELEGRAM_WEBHOOK_SECRET` as the secret token.
5. **Reminders.** In GitHub, add the Actions secrets `NUUR_URL` (no trailing slash) and `CRON_SECRET`. The workflow calls `/api/cron` every 15 minutes. GitHub can run late, so a second free cron service calling the same address with `Authorization: Bearer CRON_SECRET` is worth adding. Running twice is safe.

## Settings in Vercel

Change a setting, then redeploy. Settings only reach new deployments. Never put these values in the code or in a chat.

| Setting | Needed | What it is |
| --- | --- | --- |
| `TELEGRAM_BOT_TOKEN` | Yes | From @BotFather |
| `TELEGRAM_WEBHOOK_SECRET` | Yes | Proves a message came from Telegram |
| `SUPABASE_URL` | Yes | The project address |
| `SUPABASE_SERVICE_KEY` | Yes | The server key. It can read everything |
| `CRON_SECRET` | Yes | Protects `/api/cron` |
| `ADMIN_CHAT_ID` | Yes | The owner's chat number, from `/whoami` |
| `BACHS_API_KEY` | For payments | `sk_live_` takes real money, `sk_sandbox_` is for tests |
| `BACHS_WEBHOOK_SECRET` | For payments | The signing secret of the Nuur webhook in Bachs |
| `READING_GROUP_URL` | For payments | The WhatsApp invite link |
| `PREMIUM_URL` | For Premium | Where a code is bought |
| `TRIAL_SALT` | Optional | Limits the trial to one per phone number. Never change it once set |
| `ANTHROPIC_API_KEY`, `INSIGHT_MODEL` | Optional | The weekly pattern note. Without a key, Nuur writes a plain one |
| `BOOK_CHANNEL` | Optional | The channel's numeric id, to post the monthly books |
| `SELAR_SECRET`, `SELAR_PRODUCT_MATCH`, `SELAR_DAYS` | Optional | Automatic Premium codes for Selar sales |
| `BOT_LINK`, `SITE_URL`, `WEB_URL` | Optional | Addresses used in messages |

## Database

Run these in the Supabase SQL Editor, in this order, before deploying the code that needs them.

1. `sql/schema.sql`
2. Every `sql/stageN.sql` file up to `stage23.sql`, in number order
3. `sql/stage31.sql`, which covers stages 24 to 31
4. `sql/stage32.sql`

Stages 29 and 30 need no SQL. A number that has no file needs nothing.

Supabase returns at most 1,000 rows at a time. Lists that must be complete go through `restAll` in `lib/db.js`, which reads every page.

## Running and testing

Needs Node 20 or newer. In PowerShell, from the project folder:

```powershell
npm install
npm test
npx serve public
```

`npm test` checks the bot, the website, payments and the SQL. It needs no internet and touches no real data. `npx serve public` shows the website on localhost. Forms and sign-in need the live server, so use `/dashboard#example` and `/admin#example` to see those pages.

To check a Bachs key without taking a payment:

```powershell
$env:BACHS_API_KEY = Read-Host "Bachs key"; node scripts/bachs-check.mjs; Remove-Item Env:BACHS_API_KEY
```

## Payments

**Reading community: Bachs.** The product ids are in `lib/bachs.js`. In the Bachs Developer Portal, the webhook must be:

- Address: `https://www.nuurbot.app/api/bachs`, **with www**. The address without it redirects, and Bachs does not follow redirects.
- Event: `checkout.completed`

A payment is confirmed twice: by the notice from Bachs, and when the person comes back to `/join`. It is counted once. Every checkout is marked `nuur-reading`, because other businesses share the same Bachs account and their payments must not mix.

**Premium: codes.** The owner makes codes with `/newcode`. Selar sales can create them automatically: Zapier sends each sale to `/api/selar` with the header `x-nuur-secret`. Details are in `docs/stages.md`.

## Where things are

| Path | What is in it |
| --- | --- |
| `api/` | What the internet can call: `webhook` (Telegram), `cron` (reminders), `web` (dashboard and forms), `bachs` (payments), `selar` (Premium sales) |
| `lib/logic.js` | Commands, the check-in and the reminder run |
| `lib/db.js` | Every database call |
| `lib/web.js`, `lib/signup.js`, `lib/bachs.js`, `lib/renewals.js`, `lib/admin.js` | Dashboard, signups, payments, renewals, the owner’s page |
| `lib/books.js`, `lib/prompts.js`, `lib/programmes/`, `lib/guide.js` | Words you can edit freely |
| `lib/i18n.js`, `lib/prompts_i18n.js` | Hausa, Yorùbá and Pidgin |
| `public/` | The website |
| `sql/`, `test/`, `scripts/` | Database files, tests, tools |
| `docs/stages.md` | How each part was built |

## Privacy and safety

- Keys stay on the server. The database tables for sign-in and signups can be read only with the server key.
- Sign-in links work once, for 10 minutes. The database holds only a scrambled form of each key.
- A shared location is rounded to about 10 km. A trial phone number is stored only as a scrambled code.
- `/signups csv` contains phone numbers. Do not share the file.
- When a new feature stores something new, update `/privacy` before it goes live.

## When something goes wrong

| What you see | Likely cause |
| --- | --- |
| "The payment page did not open" | `BACHS_API_KEY` is missing or wrong, or Vercel was not redeployed after adding it |
| Bachs shows Failed 308 | The webhook address is missing `www` |
| Bachs shows Failed 400 | `BACHS_WEBHOOK_SECRET` does not match that webhook |
| Bachs shows Failed 503 | `BACHS_WEBHOOK_SECRET` is not set |
| "TEST PAYMENT" in a message | The live site is using the sandbox key |
| "The dashboard is not available right now" | `sql/stage31.sql` has not been run |
| Someone paid and has no group link | Send them the link, then check the event in Bachs and resend it |
| Reminders stopped | Check the GitHub Actions run, then `CRON_SECRET` |

To go back to an earlier version quickly, open Vercel, Deployments, and promote the last one that worked.
