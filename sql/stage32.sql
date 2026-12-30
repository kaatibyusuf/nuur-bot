-- Stage 32: the evening message on a day without a check-in.
-- Run once in the Supabase SQL Editor BEFORE deploying. Safe to run again. It deletes nothing.
alter table users add column if not exists last_call text;
alter table users add column if not exists lastcall boolean not null default true;
notify pgrst, 'reload schema';
