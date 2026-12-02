-- P0 fix: contact form + private-beta waitlist. Two new tables, written ONLY by the edge functions
-- contact-submit / beta-waitlist-join (service role). RLS is on with no policies and all table
-- privileges revoked from anon/authenticated: nobody can read or write them through the public API.
-- Length / format limits are enforced again here as CHECK constraints (defence in depth).
create table if not exists public.contact_messages (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(btrim(name)) between 1 and 100),
  email       text not null check (char_length(email) between 5 and 254 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  subject     text not null check (char_length(btrim(subject)) between 1 and 100),
  message     text not null check (char_length(btrim(message)) between 1 and 5000),
  user_agent  text check (user_agent is null or char_length(user_agent) <= 300),
  ip_hash     text check (ip_hash is null or char_length(ip_hash) <= 64),
  status      text not null default 'new' check (status in ('new','read','replied','spam')),
  created_at  timestamptz not null default now()
);
create index if not exists contact_messages_created_idx on public.contact_messages (created_at desc);
create index if not exists contact_messages_ip_idx on public.contact_messages (ip_hash, created_at desc);
alter table public.contact_messages enable row level security;
revoke all on public.contact_messages from anon, authenticated;

create table if not exists public.beta_waitlist (
  id          uuid primary key default gen_random_uuid(),
  email       text not null check (char_length(email) between 5 and 254 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  source      text check (source is null or char_length(source) <= 50),
  user_agent  text check (user_agent is null or char_length(user_agent) <= 300),
  ip_hash     text check (ip_hash is null or char_length(ip_hash) <= 64),
  created_at  timestamptz not null default now()
);
create unique index if not exists beta_waitlist_email_uniq on public.beta_waitlist (lower(btrim(email)));
create index if not exists beta_waitlist_ip_idx on public.beta_waitlist (ip_hash, created_at desc);
alter table public.beta_waitlist enable row level security;
revoke all on public.beta_waitlist from anon, authenticated;
