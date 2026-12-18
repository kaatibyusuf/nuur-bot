-- Stage 11: monthly book suggestions. Run once in the Supabase SQL Editor BEFORE deploying. Safe to run again.
alter table users add column if not exists book_phase text;
alter table users add column if not exists last_book text;
