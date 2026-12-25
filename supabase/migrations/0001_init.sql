create table if not exists tournaments (
  id text primary key default gen_random_uuid()::text,
  name text not null,
  event_date date not null,
  format text not null default 'shuffle',
  -- Roster, rounds, scores and pools. Always replaced whole, guarded by version.
  state jsonb not null,
  version integer not null default 1,
  created_at timestamptz not null default now()
);

create table if not exists tournament_admins (
  tournament_id text not null references tournaments (id) on delete cascade,
  email text not null check (email = lower(email)),
  role text not null check (role in ('owner', 'helper')),
  primary key (tournament_id, email)
);
create index if not exists tournament_admins_email on tournament_admins (email);

-- Every change, for the history shown to admins and for recovering from mistakes.
create table if not exists activity (
  id bigint generated always as identity primary key,
  tournament_id text not null references tournaments (id) on delete cascade,
  at timestamptz not null default now(),
  actor text not null,
  summary text not null,
  command jsonb not null
);
create index if not exists activity_tournament on activity (tournament_id, id desc);

-- Only the server reads these tables. With no policies, browser keys get nothing.
alter table tournaments enable row level security;
alter table tournament_admins enable row level security;
alter table activity enable row level security;
