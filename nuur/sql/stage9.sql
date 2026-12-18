-- Stage 9: mentors, routed questions, monthly 1:1 sessions. Run once in the Supabase SQL Editor BEFORE deploying. Safe to run again.
create table if not exists mentors (
  chat_id bigint primary key,
  name text,
  topics text[] not null default '{}',
  active boolean not null default true,
  daily_cap int not null default 5,
  session_cap int not null default 4,
  created_at timestamptz not null default now()
);
create table if not exists questions (
  id bigserial primary key,
  member_id bigint not null,
  mentor_id bigint,
  topic text not null,
  text text not null,
  asked_day date not null,
  asked_at timestamptz not null default now(),
  status text not null default 'open',
  nudged boolean not null default false,
  answered_at timestamptz
);
create index if not exists questions_open_idx on questions (status) where status = 'open';
create index if not exists questions_mentor_day_idx on questions (mentor_id, asked_day);
create table if not exists sessions (
  id bigserial primary key,
  member_id bigint not null,
  mentor_id bigint,
  topic text not null,
  note text,
  ym text not null,
  status text not null default 'waiting',
  declined_by jsonb not null default '[]'::jsonb,
  nudged boolean not null default false,
  contact_shared boolean not null default false,
  requested_at timestamptz not null default now()
);
create index if not exists sessions_member_idx on sessions (member_id, ym);
create index if not exists sessions_mentor_idx on sessions (mentor_id, ym);
alter table mentors enable row level security;
alter table questions enable row level security;
alter table sessions enable row level security;
