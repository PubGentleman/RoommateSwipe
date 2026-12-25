-- STATUS CORRECTION (Dec 25 2026, CTO-120): this change IS LIVE in production (lnjupgvvsbdooomvdjho).
-- The older "NOT APPLIED" / "PROPOSED" wording below is historical. Do NOT re-run it against production.
-- See supabase/migrations/README.md.
-- Draft 198 (NOT APPLIED): Switch enforce_state_listing_terms() staff exemption
-- from legacy public.users.role IN ('admin', 'support') to scoped RBAC via
-- private.has_admin_role(v_uid, array['super_admin', 'support']) backed by public.admin_users.
-- Aligns draft 197 with /admin Phase 1 (20261224220000_admin_phase1_tickets_controls_listings.sql).
-- Rollback: 198_enforce_state_terms_admin_rbac.rollback.sql

create or replace function public.enforce_state_listing_terms()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_state text;
  v_required text;
  v_new_live boolean;
  v_old_live boolean;
  v_claims text;
begin
  -- session_user, not current_user (current_user is the definer inside SECURITY DEFINER).
  -- Trusted server paths: service role, and direct database sessions (migrations, SQL editor, cron) with no end-user JWT.
  if coalesce(auth.role(), '') = 'service_role' then
    return new;
  end if;
  v_claims := nullif(current_setting('request.jwt.claims', true), '');
  if v_uid is null and v_claims is null and session_user in ('postgres', 'supabase_admin') then
    return new;
  end if;

  -- Published = is_active. Pausing keeps is_active true, so resuming a paused listing is not a new publish.
  -- Drafts are is_active = false. Archived listings are is_active = false.
  v_new_live := coalesce(new.is_active, true) and not coalesce(new.is_archived, false);
  if not v_new_live then
    return new; -- drafts, pauses, rented, archived: never gated
  end if;

  if tg_op = 'UPDATE' then
    v_old_live := coalesce(old.is_active, true) and not coalesce(old.is_archived, false);
    -- Already live and staying in the same state (plain edits of a live listing): not checked.
    if v_old_live
       and public.normalize_us_state_code(old.state) is not distinct from public.normalize_us_state_code(new.state) then
      return new;
    end if;
  end if;

  -- Staff are exempt via scoped RBAC (public.admin_users), not legacy public.users.role.
  if v_uid is not null and private.has_admin_role(v_uid, array['super_admin', 'support']) then
    return new;
  end if;

  v_state := public.normalize_us_state_code(new.state);
  if v_state is null then
    return new; -- no recognizable listing state (e.g. 'TBD' on an unfinished draft)
  end if;

  select r.terms_version into v_required
    from public.state_listing_terms_requirements r
   where r.state_code = v_state and r.active;
  if v_required is null then
    return new; -- this state has no active state-terms requirement
  end if;

  if new.host_id is null or not exists (
    select 1 from public.user_state_terms_acceptances a
     where a.user_id = new.host_id
       and a.state_code = v_state
       and a.terms_version = v_required
  ) then
    raise exception 'state_terms_required'
      using errcode = 'P1970',
            detail = format('Accept the %s listing terms (version %s) before publishing.', v_state, v_required),
            hint = v_state;
  end if;

  return new;
end;
$$;

revoke all on function public.enforce_state_listing_terms() from public, anon, authenticated;
