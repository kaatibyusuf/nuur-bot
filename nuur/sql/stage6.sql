-- Run once in Supabase SQL Editor BEFORE deploying the stricter trial.
-- One row per account that has taken a trial. It survives /delete on purpose.
create table if not exists trials (
  chat_id bigint primary key,
  phone_hash text unique,
  created_at timestamptz not null default now()
);
alter table trials enable row level security;
