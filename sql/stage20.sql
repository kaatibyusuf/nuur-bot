-- Stage 20 (Premium): more freezes, coach, extra reminders, templates, reflection, partner nudge.
-- Run once in the Supabase SQL Editor BEFORE deploying. Safe to run again. Needs stages 17 to 19 first.
alter table users add column if not exists freeze_used integer;
alter table users add column if not exists coach jsonb;
alter table users add column if not exists extra_reminders jsonb;
alter table users add column if not exists extra_sent jsonb;
alter table users add column if not exists templates jsonb;
alter table users add column if not exists reflect boolean;
alter table users add column if not exists last_reflect text;
alter table users add column if not exists last_coach text;
alter table users add column if not exists last_extra text;
alter table users add column if not exists last_pnudge text;
