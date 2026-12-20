-- Stage 19: /pause, Khatm planner, Adhkar reminders, smart time suggestion, /language.
-- Run once in the Supabase SQL Editor BEFORE deploying. Safe to run again. Needs stages 17 and 18 first.
alter table users add column if not exists pause_from text;
alter table users add column if not exists pause_until text;
alter table users add column if not exists khatm jsonb;
alter table users add column if not exists adhkar_morning text;
alter table users add column if not exists adhkar_evening text;
alter table users add column if not exists adhkar_log jsonb;
alter table users add column if not exists last_adhkar_m text;
alter table users add column if not exists last_adhkar_e text;
alter table users add column if not exists checkin_times jsonb;
alter table users add column if not exists time_suggest text;
alter table users add column if not exists lang text;
