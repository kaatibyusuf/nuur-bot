-- Stage 23: Sunnah fasts beyond Ramadan (the member's own list of fasts to be reminded of).
-- Run once in the Supabase SQL Editor BEFORE deploying. Safe to run again. Needs stage 21 first.
alter table users add column if not exists fast_types jsonb;
