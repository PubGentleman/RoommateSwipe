-- 21_display_name_business.sql
-- STATUS: DRAFT v1. NOT APPLIED. Written Dec 2 2026 (ET). Elon decision (1): individual hosts and agents show "First L." like renters; a business/company
--   account shows the BUSINESS NAME. Needs review + explicit approval. Applied name when approved: step9_21_display_name_business.
-- Builds on draft 16 (applied): compute_display_name(first,last,full) and trigger users_sync_display_name.
-- WHAT: (1) 5-argument overload compute_display_name(first,last,full,host_type,company_name): host_type = 'company' with a non-blank company_name -> the company name
--   (whitespace-normalised); everything else -> the existing 3-argument result. (2) users_sync_display_name() now calls the overload. (3) the trigger also fires when
--   host_type or company_name change. (4) backfill display_name for company hosts only (every other row already has the right value).
-- Agents (host_type 'agent') are individuals: they show "First L." (brokerage_name is NOT used). If Elon wants the brokerage shown for agents, change one CASE branch.
-- LIVE FACTS (read-only, Dec 2 2026): 45 hosts, all host_type 'individual'; 0 hosts with a company_name; so the backfill touches 0 rows today. 62 users have display_name NULL
--   because they have no name at all.
-- RISKS: LOW. Additive overload; the trigger function body changes (same result for non-company rows); the backfill fires set_users_updated_at for the rows it touches.
-- Rollback: 21_display_name_business.rollback.sql (restores the draft-16 function and trigger; display_name of company hosts is recomputed the old way).

create or replace function public.compute_display_name(p_first text, p_last text, p_full text, p_host_type text, p_company text)
returns text
language sql
immutable
set search_path to ''
as $function$
  select case
           when p_host_type = 'company' and nullif(btrim(regexp_replace(coalesce(p_company, ''), '\s+', ' ', 'g')), '') is not null
             then nullif(btrim(regexp_replace(coalesce(p_company, ''), '\s+', ' ', 'g')), '')
           else public.compute_display_name(p_first, p_last, p_full)
         end;
$function$;

create or replace function public.users_sync_display_name()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
begin
  new.display_name := public.compute_display_name(new.first_name, new.last_name, new.full_name, new.host_type, new.company_name);
  return new;
end;
$function$;

drop trigger if exists users_sync_display_name on public.users;
create trigger users_sync_display_name
  before insert or update of first_name, last_name, full_name, host_type, company_name on public.users
  for each row execute function public.users_sync_display_name();

-- Backfill: company hosts only.
update public.users
   set display_name = public.compute_display_name(first_name, last_name, full_name, host_type, company_name)
 where host_type = 'company'
   and display_name is distinct from public.compute_display_name(first_name, last_name, full_name, host_type, company_name);
