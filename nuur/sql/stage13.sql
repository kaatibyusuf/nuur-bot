-- Stage 13: optional niyyah reminder after check-in. Run once in the Supabase SQL Editor BEFORE deploying. Safe to run again.
alter table users add column if not exists niyyah boolean;
