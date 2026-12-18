-- Stage 10: scaling and safety. Run once in the Supabase SQL Editor BEFORE deploying. Safe to run again.
alter table users add column if not exists lock_until timestamptz;
alter table users add column if not exists last_capacity_alert date;

create table if not exists seen_updates (
  update_id bigint primary key,
  at timestamptz not null default now()
);
create index if not exists seen_updates_at_idx on seen_updates (at);
alter table seen_updates enable row level security;

create index if not exists checkins_day_idx on checkins (day);

create or replace function active_checkin_users(p_since date)
returns bigint language sql stable as $$
  select count(distinct chat_id) from checkins where day >= p_since
$$;

create or replace function challenge_board(p_challenge bigint, p_start date, p_end date, p_chat bigint)
returns table (chat_id bigint, name text, n bigint, rk bigint) language sql stable as $$
  with t as (
    select u.chat_id,
           coalesce(u.name, 'Member') as name,
           count(c.day)::bigint as n,
           row_number() over (order by count(c.day) desc, coalesce(u.name, 'Member')) as rk
    from challenge_members m
    join users u on u.chat_id = m.chat_id
    left join checkins c on c.chat_id = m.chat_id and c.day between p_start and p_end
    where m.challenge_id = p_challenge
    group by u.chat_id, u.name
  )
  select t.chat_id, t.name, t.n, t.rk from t where t.rk <= 10 or t.chat_id = p_chat order by t.rk
$$;
