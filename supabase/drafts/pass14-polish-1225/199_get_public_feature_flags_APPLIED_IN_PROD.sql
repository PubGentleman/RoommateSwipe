-- STATUS CORRECTION (Dec 25 2026, CTO-120): this change IS LIVE in production (lnjupgvvsbdooomvdjho).
-- The older "NOT APPLIED" / "PROPOSED" wording below is historical. Do NOT re-run it against production.
-- See supabase/migrations/README.md.
-- Draft 199 (NOT APPLIED): read-only public monetization flags RPC for hooks/useMonetizationFlags.ts.
-- Why: the client calls supabase.rpc('get_public_feature_flags'), which does not exist yet (PostgREST 404 on every
-- signed-in load). The hook then falls back to app_config and stays fail-closed OFF.
--
-- Source table public.app_feature_flags (admin Phase 1, 20261224220000): key text PK, category text, value_type text,
-- value jsonb NOT NULL, label/description text, high_risk boolean, updated_at timestamptz, updated_by uuid.
-- RLS on; anon/authenticated have no grants. This function exposes ONLY three monetization booleans.
--
-- Return shape: SETOF rows { key text, value boolean } so PostgREST returns a JSON array of {key, value},
-- which the hook already maps (Array.isArray(data) -> Object.fromEntries(key -> value)).
-- A missing row, a non-boolean value_type, or a non-boolean jsonb value is returned as false (fail-closed).
--
-- Grants: anon + authenticated. The flags are public product state (whether paid plans/boosts are on), carry no
-- secrets, admin config, or PII, and granting anon keeps signed-out pages working if they ever read the flags.
-- Rollback: 199_get_public_feature_flags.rollback.sql

create or replace function public.get_public_feature_flags()
returns table (key text, value boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select
    k.key,
    coalesce(
      (
        select case
          when f.value_type = 'boolean' and pg_catalog.jsonb_typeof(f.value) = 'boolean'
            then (f.value = 'true'::jsonb)
          else false
        end
        from public.app_feature_flags f
        where f.key = k.key
      ),
      false
    ) as value
  from (values ('paywall_enabled'), ('paid_boosts_enabled'), ('paid_addons_enabled')) as k(key)
  order by k.key;
$$;

comment on function public.get_public_feature_flags() is
  'Public read-only monetization flags (paywall_enabled, paid_boosts_enabled, paid_addons_enabled). Returns only these three booleans; missing or non-boolean values are false.';

revoke all on function public.get_public_feature_flags() from public;
revoke all on function public.get_public_feature_flags() from anon, authenticated;
grant execute on function public.get_public_feature_flags() to anon, authenticated;
