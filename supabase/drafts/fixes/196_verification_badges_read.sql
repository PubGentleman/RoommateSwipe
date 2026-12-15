-- 196_verification_badges_read.sql  (DRAFT, NOT APPLIED. Local build only.)
-- Host- and renter-facing verification badges, read from SERVER-TRUSTED sources only:
--   phone  = a row in private.phone_verifications (written only by svc_phone_record_check, draft 50, service role)
--   id     = public.users.identity_verified (locked column: authenticated cannot UPDATE it, migration 20261202020000)
--   selfie = public.users.selfie_verified  (locked column, same migration)
-- It deliberately does NOT read users.verification (jsonb). That column is locked too, but it is the legacy mirror that
-- older client builds wrote themselves, so a badge never depends on it.
-- Returns one row per requested id that is a live, non-restricted account. Signed-in users only (anon gets nothing).
-- Works before draft 50 is applied (then phone is always false). Adds no column and changes no grant on public.users.

create or replace function public.get_verification_badges(p_ids uuid[])
returns table (user_id uuid, phone_verified boolean, id_verified boolean, selfie_verified boolean)
language plpgsql stable security definer set search_path = '' as $$
declare has_phone boolean := to_regclass('private.phone_verifications') is not null;
begin
  if (select auth.uid()) is null then return; end if;
  if p_ids is null or array_length(p_ids, 1) is null then return; end if;
  if array_length(p_ids, 1) > 200 then raise exception 'too many ids (max 200)' using errcode = '22023'; end if;
  return query execute format(
    'select u.id, %s, coalesce(u.identity_verified, false), coalesce(u.selfie_verified, false)
       from public.users u
      where u.id = any ($1)
        and not coalesce(u.is_deleted, false)
        and not coalesce(u.account_restricted, false)',
    case when has_phone then 'exists (select 1 from private.phone_verifications pv where pv.user_id = u.id)' else 'false' end)
  using p_ids;
end $$;
revoke all on function public.get_verification_badges(uuid[]) from public, anon;
grant execute on function public.get_verification_badges(uuid[]) to authenticated;
