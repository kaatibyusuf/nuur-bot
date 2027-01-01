-- Stage 34: the Nuur phone app. Run once in the Supabase SQL Editor BEFORE deploying. Safe to run again. It deletes nothing.

-- People who sign in to the app with an email address.
create sequence if not exists app_account_seq;
create table if not exists app_accounts (
  email text primary key,
  chat_id bigint not null,
  created_at timestamptz not null default now()
);
create index if not exists app_accounts_chat on app_accounts (chat_id);

-- Email sign-in codes: hashes only, ten minutes, five tries.
create table if not exists app_codes (
  id bigint generated always as identity primary key,
  email text not null,
  ip text not null,
  hash text not null,
  tries int not null default 0,
  used boolean not null default false,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index if not exists app_codes_email on app_codes (email, created_at);
create index if not exists app_codes_at on app_codes (created_at);

alter table app_accounts enable row level security;
alter table app_codes enable row level security;
revoke all on app_accounts, app_codes from anon, authenticated;
grant select, insert, update, delete on app_accounts, app_codes to service_role;
grant usage, select on sequence app_account_seq to service_role;

-- Finds the account of an email address, or makes one. Its number is far below any Telegram number.
create or replace function app_account(p_email text) returns bigint language plpgsql set search_path = public as '
declare v bigint;
begin
  insert into app_accounts (email, chat_id) values (p_email, -9000000000000000 + nextval(''app_account_seq'')) on conflict (email) do nothing;
  select chat_id into v from app_accounts where email = p_email;
  return v;
end';

-- Checks the newest code of an email address. Every wrong try counts, and a right one works once.
create or replace function app_take_code(p_email text, p_hash text, p_now timestamptz) returns boolean language plpgsql set search_path = public as '
declare c app_codes;
begin
  select * into c from app_codes where email = p_email order by created_at desc, id desc limit 1 for update;
  if c.id is null or c.used or c.tries >= 5 or c.expires_at <= p_now then return false; end if;
  update app_codes set tries = tries + 1, used = (hash = p_hash) where id = c.id;
  return c.hash = p_hash;
end';

-- Moves an email account into the same person''s Telegram account. Where both have the same day, Telegram''s is kept.
create or replace function app_link(p_from bigint, p_to bigint) returns void language plpgsql set search_path = public as '
begin
  if p_from >= -8000000000000000 or p_to <= 0 then raise exception ''not an app account''; end if;
  insert into checkins (chat_id, day, priority, mood, prev_done, closeout)
    select p_to, day, priority, mood, prev_done, closeout from checkins where chat_id = p_from
    on conflict (chat_id, day) do nothing;
  update goals set chat_id = p_to where chat_id = p_from;
  update users t set pages_log = coalesce(f.pages_log, ''{}''::jsonb) || coalesce(t.pages_log, ''{}''::jsonb)
    from users f where t.chat_id = p_to and f.chat_id = p_from;
  update app_accounts set chat_id = p_to where chat_id = p_from;
  delete from web_keys where chat_id = p_from;
  delete from checkins where chat_id = p_from;
  delete from users where chat_id = p_from;
end';

revoke all on function app_account(text), app_take_code(text, text, timestamptz), app_link(bigint, bigint) from public, anon, authenticated;
grant execute on function app_account(text), app_take_code(text, text, timestamptz), app_link(bigint, bigint) to service_role;
