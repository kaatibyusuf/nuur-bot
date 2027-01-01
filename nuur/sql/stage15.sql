-- Stage 15: weekly owner snapshot marker. Run once in the Supabase SQL Editor. Safe to run again.
alter table users add column if not exists last_snapshot text;
