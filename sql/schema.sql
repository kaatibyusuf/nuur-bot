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
