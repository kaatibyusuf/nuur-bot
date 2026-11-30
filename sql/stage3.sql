-- Run once in Supabase SQL Editor BEFORE deploying Stage 3.
alter table users add column if not exists plan_until timestamptz;
alter table users add column if not exists partner_id bigint;
alter table users add column if not exists pair_token text;
alter table users add column if not exists last_nudge date;
alter table users add column if not exists last_notice date;
alter table users add column if not exists last_report text;
alter table users add column if not exists last_ask date;
create unique index if not exists users_pair_token_idx on users (pair_token) where pair_token is not null;

create table if not exists codes (
  code text primary key,
  days int not null default 30,
  created_at timestamptz not null default now(),
  used_by bigint,
  used_at timestamptz
);

create table if not exists habits (
  id bigserial primary key,
  chat_id bigint not null references users(chat_id) on delete cascade,
  title text not null,
  created_at timestamptz not null default now()
);
create table if not exists habit_logs (
  habit_id bigint not null references habits(id) on delete cascade,
  chat_id bigint not null,
  day date not null,
  primary key (habit_id, day)
);

create table if not exists enrolments (
  chat_id bigint primary key references users(chat_id) on delete cascade,
  programme text not null,
  start_date date not null,
  done jsonb not null default '[]'::jsonb
);

create table if not exists challenges (
  id bigserial primary key,
  title text not null,
  start_date date not null,
  end_date date not null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table if not exists challenge_members (
  challenge_id bigint not null references challenges(id) on delete cascade,
  chat_id bigint not null references users(chat_id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (challenge_id, chat_id)
);

alter table codes enable row level security;
alter table habits enable row level security;
alter table habit_logs enable row level security;
alter table enrolments enable row level security;
alter table challenges enable row level security;
alter table challenge_members enable row level security;
