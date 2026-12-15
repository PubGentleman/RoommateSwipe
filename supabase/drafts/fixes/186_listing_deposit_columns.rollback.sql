-- Rollback for draft 186 (listing security deposit columns). Drops only what 186 added.
-- Note: deposits saved by the new app AFTER 186 was applied live only in these columns, so dropping them loses
-- those choices. Before rolling back, copy them into the description if they must be kept, e.g.:
--   update public.listings set description = coalesce(description, '') || E'\n\nSecurity Deposit: $' || to_char(security_deposit, 'FM999,999,999')
--    where deposit_mode = 'amount' and security_deposit is not null and coalesce(description, '') !~ 'Security Deposit:';

begin;

alter table public.listings drop constraint if exists listings_deposit_cap_check;
alter table public.listings drop constraint if exists listings_security_deposit_nonneg_check;
alter table public.listings drop constraint if exists listings_deposit_mode_check;

revoke select (deposit_mode, security_deposit) on public.listings from anon;

alter table public.listings drop column if exists security_deposit;
alter table public.listings drop column if exists deposit_mode;

commit;

notify pgrst, 'reload schema';
