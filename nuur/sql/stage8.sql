-- Stage 8: comeback and streak freeze, prayer reminders, invite links, circles, weekly pattern note.
-- Run once in the Supabase SQL Editor BEFORE deploying. Safe to run more than once.
alter table users add column if not exists lat numeric;
alter table users add column if not exists lng numeric;
alter table users add column if not exists remind_prayer text;
alter table users add column if not exists freezes jsonb not null default '[]'::jsonb;
alter table users add column if not exists freeze_month text;
alter table users add column if not exists last_comeback date;
alter table users add column if not exists referred_by bigint;
alter table users add column if not exists circle_id bigint;
alter table users add column if not exists insights boolean not null default true;
create index if not exists users_referred_by_idx on users (referred_by) where referred_by is not null;
create index if not exists users_circle_idx on users (circle_id) where circle_id is not null;
create table if not exists circles (
  id bigserial primary key,
  token text not null unique,
  created_by bigint,
  created_at timestamptz not null default now()
);
alter table circles enable row level security;
