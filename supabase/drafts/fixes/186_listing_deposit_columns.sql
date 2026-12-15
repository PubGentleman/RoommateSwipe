-- Draft 186 (Dec 14 2026, NOT applied). Listing security deposit as real columns.
-- Price picker rework: hosts pick "No deposit", "Deposit required" (amount agreed later) or "Set amount".
-- Until now the phone app stored the deposit as a "Security Deposit: $X" line inside listings.description,
-- and the website had no deposit field at all.
--
-- Adds:
--   listings.deposit_mode      text     null | 'none' | 'required' | 'amount'
--   listings.security_deposit  integer  null, >= 0, and <= rent when deposit_mode = 'amount' (NY caps deposits at 1 month's rent)
-- Backfill: parse existing description lines (live read-only count on Dec 14 2026: 0 rows contain "Security Deposit:").
-- The app works before and after this draft: it writes the columns only when they exist and otherwise keeps the description lines.
-- Additive only: no column is dropped and descriptions are not rewritten (old app builds still read the lines).

begin;

alter table public.listings add column if not exists deposit_mode text;
alter table public.listings add column if not exists security_deposit integer;

alter table public.listings drop constraint if exists listings_deposit_mode_check;
alter table public.listings add constraint listings_deposit_mode_check
  check (deposit_mode is null or deposit_mode in ('none', 'required', 'amount')) not valid;

alter table public.listings drop constraint if exists listings_security_deposit_nonneg_check;
alter table public.listings add constraint listings_security_deposit_nonneg_check
  check (security_deposit is null or security_deposit >= 0) not valid;

-- Backfill from the description lines written by the phone app before this draft.
update public.listings
   set deposit_mode = 'amount',
       security_deposit = replace((regexp_match(description, 'Security Deposit:[ \t]*\$([0-9,]+)'))[1], ',', '')::integer
 where deposit_mode is null
   and description ~ 'Security Deposit:[ \t]*\$[0-9]';

update public.listings
   set deposit_mode = 'required', security_deposit = null
 where deposit_mode is null
   and (description ~ 'Security Deposit:[ \t]*Required' or description ~ '(^|\n)[ \t]*Deposit:[ \t]*Required');

update public.listings
   set deposit_mode = 'none', security_deposit = null
 where deposit_mode is null
   and (description ~ 'Security Deposit:[ \t]*None' or description ~ '(^|\n)[ \t]*Deposit:[ \t]*None');

-- A backfilled legacy amount above the rent would violate the cap if it were validated; it stays readable (NOT VALID).

-- NY General Obligations Law 7-108: deposit at most one month's rent. NOT VALID so any legacy row above the cap
-- (none expected) does not block the migration; new writes are still checked.
alter table public.listings drop constraint if exists listings_deposit_cap_check;
alter table public.listings add constraint listings_deposit_cap_check
  check (deposit_mode is distinct from 'amount' or security_deposit is null or rent is null or security_deposit <= rent) not valid;

-- (added after the backfill so a legacy deposit above the rent cannot abort the migration)
-- Signed-out visitors read listings through column-level grants (draft 98); give them the two new columns too.
grant select (deposit_mode, security_deposit) on public.listings to anon;

comment on column public.listings.deposit_mode is 'Security deposit: none | required (amount agreed later) | amount (see security_deposit). NULL = host did not say.';
comment on column public.listings.security_deposit is 'Security deposit in whole dollars when deposit_mode = amount. NY law: at most one month of rent.';

commit;

notify pgrst, 'reload schema';
