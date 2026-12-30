-- Stage 31: the admin page. Also covers stages 24 to 28, so this one file is enough if you missed any of them.
-- Run once in the Supabase SQL Editor BEFORE deploying. Safe to run again. It deletes nothing.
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

-- When a premium code was issued. Codes made before today keep an empty date and are counted on the day they were used.
alter table codes add column if not exists created_at timestamptz;
alter table codes alter column created_at set default now();

-- Income you type in yourself, such as months sold on Selar.
create table if not exists income (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  day date not null,
  amount numeric(14, 2) not null check (amount > 0),
  source text not null
);
alter table income enable row level security;
revoke all on income from anon, authenticated;
grant select, insert, update, delete on income to service_role;

-- How many times the join page was opened, and how many people began the form. One total a day, nothing about who.
create table if not exists page_steps (
  day date not null,
  step text not null check (step in ('open', 'start')),
  n bigint not null default 0,
  first_at timestamptz not null default now(),
  primary key (day, step)
);
alter table page_steps enable row level security;
revoke all on page_steps from anon, authenticated;
grant select, insert, update, delete on page_steps to service_role;

create or replace function bump_step(p_step text) returns void language sql set search_path = public as $$
  insert into page_steps (day, step, n) values ((now() at time zone 'Africa/Lagos')::date, p_step, 1)
  on conflict (day, step) do update set n = page_steps.n + 1;
$$;

-- Where members stop, counted in the database so that the page stays quick as Nuur grows.
create or replace function admin_dropoff() returns json language sql stable set search_path = public as $$
  with t as (select (now() at time zone 'Africa/Lagos')::date as today),
  c as (select chat_id, count(*) as n, max(day::date) as last_day from checkins group by chat_id),
  m as (
    select u.onboarded is true as ok, coalesce(c.n, 0) as n, c.last_day, t.today,
           t.today - (u.created_at at time zone 'Africa/Lagos')::date as age,
           c.last_day - (u.created_at at time zone 'Africa/Lagos')::date as lasted
    from users u cross join t left join c on c.chat_id = u.chat_id
  )
  select json_build_object(
    'started', count(*), 'setup', count(*) filter (where ok),
    'one', count(*) filter (where ok and n >= 1), 'three', count(*) filter (where ok and n >= 3), 'seven', count(*) filter (where ok and n >= 7),
    'active7', count(*) filter (where ok and last_day >= today - 6),
    'kept', (select json_agg(json_build_object('days', d, 'of', o, 'n', k) order by d) from (
      select d, count(*) as o, count(*) filter (where lasted >= d) as k from m cross join (values (1), (3), (7), (14), (28)) v(d) where ok and age >= d group by d) r)
  ) from m;
$$;
revoke all on function bump_step(text) from public, anon, authenticated;
revoke all on function admin_dropoff() from public, anon, authenticated;
grant execute on function bump_step(text) to service_role;
grant execute on function admin_dropoff() to service_role;
notify pgrst, 'reload schema';
