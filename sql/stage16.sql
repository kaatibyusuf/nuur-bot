-- Stage 16: evening close-out, reading log, invite rewards, rest days.
-- Run once in the Supabase SQL Editor BEFORE deploying. Safe to run again.
alter table checkins add column if not exists closeout text;
alter table users add column if not exists closeout boolean;
alter table users add column if not exists closeout_seen boolean;
alter table users add column if not exists last_closeout text;
alter table users add column if not exists pages_log jsonb;
alter table users add column if not exists bonus_freezes integer;
alter table users add column if not exists ref_rewarded boolean;
alter table users add column if not exists ref_rewards integer;
alter table users add column if not exists rest_day text;
alter table users add column if not exists rest_ym text;
alter table users add column if not exists rest_n integer;
alter table users add column if not exists rest_reason text;
