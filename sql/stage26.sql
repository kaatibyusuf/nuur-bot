-- Stage 26: the web dashboard and Telegram sign-in.
-- Run once in the Supabase SQL Editor BEFORE deploying. Safe to run again.
-- Also covers stages 24 and 25, so you do not need those files if you have not run them.
alter table broadcasts drop constraint if exists broadcasts_audience_check;
alter table users add column if not exists last_setup_nudge text;

-- One row per sign-in link (10 minutes, one use) and per signed-in browser (30 days).
-- Only a SHA-256 hash is stored, so nobody can sign in with what is in this table.
create table if not exists web_keys (
  hash text primary key,
  kind text not null check (kind in ('link', 'session')),
  chat_id bigint not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index if not exists web_keys_chat on web_keys (chat_id);
-- No policies: with row level security on, only the server's service key can read this table.
alter table web_keys enable row level security;
revoke all on web_keys from anon, authenticated;
grant select, insert, update, delete on web_keys to service_role;
