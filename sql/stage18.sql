-- Stage 18: habit reminders and nudges.
-- Run once in the Supabase SQL Editor BEFORE deploying. Safe to run again.
alter table users add column if not exists habit_time text;
alter table users add column if not exists habit_nudge boolean;
alter table users add column if not exists last_habit text;
alter table users add column if not exists last_habit_nudge text;
alter table users add column if not exists last_habit_eve text;
