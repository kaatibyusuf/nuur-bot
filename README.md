# Nuur

A Telegram companion for growth seekers (One Growth). Stage 1: onboarding, daily check-in, streaks, reminders. Stage 2: goals, Friday weekly review, daily prompts (edit `lib/prompts.js`). Stage 3: monthly premium (programmes, partner, challenges, habits, monthly report, mentor line).
Nuur is an automated assistant, not a person. Private chats only.

## Commands
/start /checkin /progress /goals /addgoal /prompt /weekly /time /timezone /export /delete /help /whoami /premium /redeem /trial
Premium: /programmes /programme /stopprogramme /habits /addhabit /partner /pair /unpair /join /board /report /ask
Admin (ADMIN_CHAT_ID only): /newcode [days] [count] /grant ID [days] /revoke ID /members /newchallenge DAYS TITLE /endchallenge /broadcast MESSAGE /broadcaststatus /stopbroadcast. Reply to a forwarded question to answer it.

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
