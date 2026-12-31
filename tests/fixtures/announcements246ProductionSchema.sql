-- CTO-246 announcements: production-shaped additions for the local test database.
-- Load after tests/fixtures/sweep1230ProductionSchema.sql and tests/fixtures/offerLinks245ProductionSchema.sql.
BEGIN;
ALTER TABLE auth.users ADD COLUMN IF NOT EXISTS email text;
CREATE TABLE IF NOT EXISTS auth.mfa_factors (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, status text);
CREATE OR REPLACE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$
  SELECT coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb)
$$;

CREATE OR REPLACE FUNCTION public._admin_auth_recent(p_amr jsonb, p_max_age integer, p_at timestamp with time zone)
 RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path TO ''
AS $function$
  select coalesce((
    select max((e ->> 'timestamp')::bigint)
      from jsonb_array_elements(case when jsonb_typeof(p_amr) = 'array' then p_amr else '[]'::jsonb end) e
     where (e ->> 'timestamp') ~ '^[0-9]{1,12}$'
  ), 0) >= extract(epoch from p_at)::bigint - p_max_age
$function$;

-- Production definition (read Dec 30, 2026).
CREATE OR REPLACE FUNCTION public.require_admin_role(p_allowed_roles text[], p_require_reauth boolean DEFAULT false)
 RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare
  v_uid uuid := (select auth.uid());
  v_role text;
begin
  if v_uid is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select a.role into v_role from public.admin_users a where a.user_id = v_uid;
  if v_role is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if v_role = 'admin' then v_role := 'super_admin'; end if;
  if p_allowed_roles is null or not (v_role = any(p_allowed_roles)) then
    raise exception 'insufficient_role' using errcode = '42501';
  end if;
  if exists (select 1 from auth.mfa_factors f where f.user_id = v_uid and f.status = 'verified')
     and coalesce((select auth.jwt()) ->> 'aal', 'aal1') <> 'aal2' then
    raise exception 'mfa_required' using errcode = '42501';
  end if;
  if p_require_reauth and not public._admin_auth_recent((select auth.jwt()) -> 'amr', 900, now()) then
    raise exception 'reauth_required' using errcode = '42501';
  end if;
  return v_role;
end $function$;
REVOKE ALL ON FUNCTION public.require_admin_role(text[], boolean) FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS public.push_tokens (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id uuid,
  token text,
  platform text DEFAULT 'ios',
  updated_at timestamptz DEFAULT now()
);
GRANT SELECT ON public.notifications TO authenticated;
COMMIT;
