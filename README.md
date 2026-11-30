# Nuur

A Telegram companion for growth seekers (One Growth). Stage 1: onboarding, daily check-in, streaks, reminders. Stage 2: goals, Friday weekly review, daily prompts (edit `lib/prompts.js`).
Nuur is an automated assistant, not a person. Private chats only.

## Commands
/start /checkin /progress /goals /addgoal /prompt /weekly /time /timezone /export /delete /help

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
