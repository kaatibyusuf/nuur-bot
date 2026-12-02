-- Stage 12: named circles with invite links. Run once in the Supabase SQL Editor BEFORE deploying. Safe to run again.
alter table circles add column if not exists name text;
