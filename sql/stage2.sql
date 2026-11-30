-- Run once in Supabase SQL Editor BEFORE deploying Stage 2.
create table if not exists goals (
  id bigserial primary key,
  chat_id bigint not null references users(chat_id) on delete cascade,
  title text not null,
  deadline date,
  status text not null default 'active' check (status in ('active', 'done')),
  created_at timestamptz not null default now(),
  done_at timestamptz
);
create index if not exists goals_chat_idx on goals (chat_id, status);
alter table goals enable row level security;

alter table users add column if not exists weekly boolean not null default true;
alter table users add column if not exists last_review date;
