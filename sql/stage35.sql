-- Stage 35: the reading community inside the app, and Premium paid through Bachs.
-- Run once in the Supabase SQL Editor BEFORE deploying, after stage 34. Safe to run again. It deletes nothing.

alter table users add column if not exists club_board boolean not null default false;
alter table users add column if not exists club_alias text;

-- Book notes and reviews. share is the "you may share this" switch. agreed_at and withdrawn_at keep the record of that permission.
create table if not exists club_posts (
  id bigint generated always as identity primary key,
  chat_id bigint not null references users (chat_id) on delete cascade,
  kind text not null check (kind in ('note', 'review')),
  book text not null default '',
  book_key text not null default '',
  body text not null,
  link text,
  name text not null,
  share boolean not null default false,
  agreed_at timestamptz,
  withdrawn_at timestamptz,
  status text not null default 'private' check (status in ('private', 'waiting', 'approved', 'declined')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (chat_id, kind, book_key)
);
create index if not exists club_posts_shelf on club_posts (status, updated_at);

-- One row for each Premium payment, so that the same payment never counts twice.
create table if not exists premium_payments (
  ref text primary key,
  chat_id bigint not null,
  amount text,
  currency text,
  paid_at timestamptz not null
);

alter table club_posts enable row level security;
alter table premium_payments enable row level security;
revoke all on club_posts, premium_payments from anon, authenticated;
grant select, insert, update, delete on club_posts, premium_payments to service_role;

-- Ties a checked email address to an account if nobody has it yet, and says whose it is.
create or replace function club_claim(p_email text, p_chat bigint) returns bigint language plpgsql set search_path = public as '
declare v bigint;
begin
  insert into app_accounts (email, chat_id) values (p_email, p_chat) on conflict (email) do nothing;
  select chat_id into v from app_accounts where email = p_email;
  return v;
end';

-- The months this person has paid for, found through the email addresses they have proved are theirs.
create or replace function club_months(p_chat bigint) returns setof text language sql stable set search_path = public as '
  select distinct s.month from signups s join app_accounts a on a.email = lower(s.email)
  where a.chat_id = p_chat and s.paid_at is not null';

-- Readers on the leaderboard who have paid for one of these months.
create or replace function club_readers(p_months text[]) returns table (chat_id bigint, club_alias text, pages_log jsonb) language sql stable set search_path = public as '
  select u.chat_id, u.club_alias, u.pages_log from users u
  where u.club_board and u.club_alias is not null and exists (
    select 1 from app_accounts a join signups s on lower(s.email) = a.email
    where a.chat_id = u.chat_id and s.paid_at is not null and s.month = any (p_months))';

-- Adds the days of a Premium payment, once. Gives back the new end date, or nothing if the payment was counted before or the account is gone.
create or replace function premium_paid(p_ref text, p_chat bigint, p_amount text, p_currency text, p_days int, p_now timestamptz) returns timestamptz language plpgsql set search_path = public as '
declare v timestamptz;
begin
  if not exists (select 1 from users where chat_id = p_chat) then return null; end if;
  insert into premium_payments (ref, chat_id, amount, currency, paid_at) values (p_ref, p_chat, p_amount, p_currency, p_now) on conflict (ref) do nothing;
  if not found then return null; end if;
  update users set plan_until = greatest(coalesce(plan_until, p_now), p_now) + make_interval(days => p_days) where chat_id = p_chat returning plan_until into v;
  return v;
end';

-- As in stage 34, and it now brings the notes, reviews and leaderboard name along too.
create or replace function app_link(p_from bigint, p_to bigint) returns void language plpgsql set search_path = public as '
begin
  if p_from >= -8000000000000000 or p_to <= 0 then raise exception ''not an app account''; end if;
  insert into checkins (chat_id, day, priority, mood, prev_done, closeout)
    select p_to, day, priority, mood, prev_done, closeout from checkins where chat_id = p_from
    on conflict (chat_id, day) do nothing;
  update goals set chat_id = p_to where chat_id = p_from;
  update users t set pages_log = coalesce(f.pages_log, ''{}''::jsonb) || coalesce(t.pages_log, ''{}''::jsonb),
      club_board = t.club_board or f.club_board, club_alias = coalesce(t.club_alias, f.club_alias)
    from users f where t.chat_id = p_to and f.chat_id = p_from;
  update club_posts p set chat_id = p_to where p.chat_id = p_from
    and not exists (select 1 from club_posts q where q.chat_id = p_to and q.kind = p.kind and q.book_key = p.book_key);
  update app_accounts set chat_id = p_to where chat_id = p_from;
  delete from web_keys where chat_id = p_from;
  delete from checkins where chat_id = p_from;
  delete from users where chat_id = p_from;
end';

revoke all on function club_claim(text, bigint), club_months(bigint), club_readers(text[]), premium_paid(text, bigint, text, text, int, timestamptz), app_link(bigint, bigint) from public, anon, authenticated;
grant execute on function club_claim(text, bigint), club_months(bigint), club_readers(text[]), premium_paid(text, bigint, text, text, int, timestamptz), app_link(bigint, bigint) to service_role;
