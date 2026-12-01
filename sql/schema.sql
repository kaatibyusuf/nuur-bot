create table if not exists users (
  chat_id bigint primary key,
  name text,
  tz text not null default 'Africa/Lagos',
  remind_time text not null default '06:00',
  state text not null default 'idle',
  ctx jsonb not null default '{}'::jsonb,
  onboarded boolean not null default false,
  active boolean not null default true,
  last_reminded date,
  created_at timestamptz not null default now()
);

create table if not exists checkins (
  id bigserial primary key,
  chat_id bigint not null references users(chat_id) on delete cascade,
  day date not null,
  priority text not null,
  prev_done text,
  mood int check (mood between 1 and 5),
  created_at timestamptz not null default now(),
  unique (chat_id, day)
);

-- Only the server (service key) may touch these tables. No public policies.
alter table users enable row level security;
alter table checkins enable row level security;

-- Stage 2 (goals and weekly review)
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
create table if not exists broadcasts (
  id bigserial primary key,
  text text not null,
  audience text not null check (audience in ('all', 'premium')),
  cursor bigint not null default 0,
  total int not null default 0,
  sent int not null default 0,
  failed int not null default 0,
  done boolean not null default false,
  lock_until timestamptz,
  created_at timestamptz not null default now()
);
alter table broadcasts enable row level security;
alter table users add column if not exists trial_used boolean not null default false;
alter table users add column if not exists last_upsell date;
-- One row per account that has taken a trial. It survives /delete on purpose.
create table if not exists trials (
  chat_id bigint primary key,
  phone_hash text unique,
  created_at timestamptz not null default now()
);
alter table trials enable row level security;

-- Stage 7: sale codes
alter table codes add column if not exists ref text;
alter table codes add column if not exists note text;
create unique index if not exists codes_ref_key on codes (ref) where ref is not null;
