-- Stage 17: weekly focus, close-out time, journal, Qur'an log.
-- Run once in the Supabase SQL Editor BEFORE deploying. Safe to run again.
alter table users add column if not exists focus text;
alter table users add column if not exists focus_week text;
alter table users add column if not exists closeout_time text;
alter table users add column if not exists journal jsonb;
alter table users add column if not exists quran_log jsonb;
