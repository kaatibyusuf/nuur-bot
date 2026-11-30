-- Run once in Supabase SQL Editor BEFORE deploying the broadcast update.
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
