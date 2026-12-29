-- Local stub of the production tables draft 203 touches (shapes read from prod lnjupgvvsbdooomvdjho, read-only, Dec 29 2026).
create extension if not exists pgcrypto;
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
grant usage on schema public to anon, authenticated, service_role;
create schema auth;
grant usage on schema auth to anon, authenticated, service_role;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub', ''), '')::uuid; $$;
create table auth.users (id uuid primary key, email text, phone text, email_confirmed_at timestamptz, phone_confirmed_at timestamptz);
create schema private;
create table private.phone_verifications (user_id uuid primary key, phone_hash text, phone_last4 text, verified_at timestamptz default now());

create table public.users (
  id uuid primary key, email text not null, role text not null default 'renter', full_name text, avatar_url text, bio text,
  birthday date, occupation text, neighborhood text, city text, onboarding_step text, created_at timestamptz default now(),
  referred_by_code text, type_onboarding_complete boolean, apartment_search_type text, account_restricted boolean,
  first_name text, display_name text, referral_code text unique, referral_credits integer default 0,
  identity_verified boolean, selfie_verified boolean, host_type text, is_deleted boolean not null default false,
  roommate_profile_visible boolean not null default false
);
create table public.profiles (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references public.users(id), budget_min int, budget_max int,
  cleanliness int, sleep_schedule text, interests text[], photos text[], apartment_search_type text, budget_per_person_max int,
  created_at timestamptz default now()
);
create table public.boosts (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references public.users(id) on delete cascade,
  is_active boolean default true, expires_at timestamptz not null, duration_hours integer,
  created_at timestamptz default now(),
  constraint boosts_duration_hours_check check (duration_hours is null or duration_hours = any (array[12,24,48,72,168]))
);
alter table public.boosts enable row level security;
create policy "Boosted profiles visible for discovery" on public.boosts for select using (is_active = true and expires_at > now());
create policy "Users can view own boosts" on public.boosts for select using (auth.uid() = user_id);
grant select on public.boosts to anon, authenticated;
create table public.referrals (
  id uuid primary key default gen_random_uuid(), referrer_id uuid not null references public.users(id) on delete cascade,
  referred_id uuid references public.users(id) on delete cascade, referred_email text, referred_phone text, invite_method text,
  status text, reward_claimed boolean, reward_amount integer, created_at timestamptz default now(), signed_up_at timestamptz,
  onboarded_at timestamptz, subscribed_at timestamptz
);
alter table public.referrals enable row level security;
create policy "Users can view own referrals" on public.referrals for select using (referrer_id = auth.uid() or referred_id = auth.uid());
grant select, insert on public.referrals to authenticated;
create table public.referral_rewards (id uuid primary key default gen_random_uuid(), milestone text not null, reward_type text not null,
  reward_value integer, reward_description text not null, active boolean default true);
insert into public.referral_rewards (milestone, reward_type, reward_description) values ('first_signup', 'credits', '$2');
create table public.credit_transactions (id uuid primary key default gen_random_uuid(), user_id uuid, amount integer, type text, description text, referral_id uuid, created_at timestamptz default now());
create table public.profile_views (id uuid primary key default gen_random_uuid(), viewer_id uuid not null references public.users(id) on delete cascade,
  viewed_id uuid not null references public.users(id) on delete cascade, created_at timestamptz default now());
alter table public.profile_views enable row level security;
create policy "Users can view who viewed them" on public.profile_views for select using (auth.uid() = viewed_id or auth.uid() = viewer_id);
create policy "Users can create profile views" on public.profile_views for insert with check (auth.uid() = viewer_id);
grant select, insert on public.profile_views to authenticated;
create table public.interest_cards (id uuid primary key default gen_random_uuid(), sender_id uuid not null, recipient_id uuid not null,
  action text not null, created_at timestamptz default now(), status text default 'pending');

-- Live bodies of claim_referral / advance_my_referral (prod), so the draft's replacement is exercised over them.
create or replace function public.claim_referral(p_code text) returns boolean language plpgsql security definer set search_path = '' as $$
begin return false; end $$;
create or replace function public.advance_my_referral(p_stage text) returns boolean language plpgsql security definer set search_path = '' as $$
begin return false; end $$;
grant execute on function public.claim_referral(text) to authenticated;
grant execute on function public.advance_my_referral(text) to authenticated;
create function public._grant_referral_credits(p_user_id uuid, p_amount integer, p_desc text, p_referral_id uuid default null) returns void language sql as $$ select $$;
create function public._award_referral_milestone(p_user_id uuid) returns void language sql as $$ select $$;
create table public.subscriptions (user_id uuid, status text, plan text);
