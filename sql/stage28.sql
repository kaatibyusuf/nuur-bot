-- Stage 28: Bachs payments, plus everything in stages 24 to 27 (dashboard, sign-in, reading community form).
-- Run once in the Supabase SQL Editor BEFORE deploying. Safe to run again.
-- Also covers stages 24 to 27, so you do not need those files if you have not run them.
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

-- People who filled in the form at /join. Holds names, WhatsApp numbers and emails, so only the server may read it.
create table if not exists signups (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  month text not null,
  kind text not null check (kind in ('pay', 'wait')),
  name text not null,
  phone text not null,
  email text not null,
  goal text,
  agreed_at timestamptz not null,
  paid_at timestamptz,
  unique (phone, month)
);
create index if not exists signups_created on signups (created_at);
alter table signups enable row level security;
revoke all on signups from anon, authenticated;
grant select, insert, update, delete on signups to service_role;

-- What Bachs tells us about a payment: its checkout number, the amount and the currency.
alter table signups add column if not exists pay_ref text;
alter table signups add column if not exists pay_amount text;
alter table signups add column if not exists pay_currency text;
create unique index if not exists signups_pay_ref on signups (pay_ref);
