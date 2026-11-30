-- Run once in Supabase SQL Editor BEFORE deploying the trial update.
alter table users add column if not exists trial_used boolean not null default false;
alter table users add column if not exists last_upsell date;
