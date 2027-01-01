-- Stage 36: getting ready for Google Play. Run once in the Supabase SQL Editor BEFORE deploying, after stage 35. Safe to run again. It deletes nothing.

-- Readers somebody has hidden in the app. Each entry is a scrambled name, not an account number.
alter table users add column if not exists club_hidden text[] not null default '{}';
