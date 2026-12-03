-- Stage 14: optional extras (niyyah, fasting, wird, book log, kindness, quiet hours, circle summary, goal check, cards).
-- Run once in the Supabase SQL Editor BEFORE deploying. Safe to run again.
alter table users add column if not exists niyyah boolean;
alter table users add column if not exists fast boolean;
alter table users add column if not exists last_fast text;
alter table users add column if not exists fast_yes text;
alter table users add column if not exists fasts integer;
alter table users add column if not exists wird text;
alter table users add column if not exists wird_last text;
alter table users add column if not exists wird_streak integer;
alter table users add column if not exists wird_best integer;
alter table users add column if not exists book_read text;
alter table users add column if not exists books_read integer;
alter table users add column if not exists book_note text;
alter table users add column if not exists book_note_ym text;
alter table users add column if not exists kind_total integer;
alter table users add column if not exists kind_ym text;
alter table users add column if not exists kind_n integer;
alter table users add column if not exists quiet text;
alter table users add column if not exists circlesum boolean;
alter table users add column if not exists last_circlesum text;
alter table users add column if not exists goalcheck boolean;
alter table users add column if not exists last_goalcheck text;
alter table users add column if not exists cards boolean;
