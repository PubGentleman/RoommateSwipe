-- Admin dashboard, part 2: the admin RPCs. Every one calls _admin_gate() first (role checked server-side),
-- reads of sensitive data and every write append a row to admin_audit_log. Anonymous callers have no EXECUTE.
-- Rollback: /home/box/shared/roommateswipe/admin-dashboard-backup/rollback.sql

-- Who am I (for the UI guard). Never raises for non-admins and returns nothing about anyone else.
create or replace function public.admin_whoami() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_role text;
  v_mfa boolean;
begin
  if v_uid is null then return jsonb_build_object('role', null); end if;
  select a.role into v_role from public.admin_users a where a.user_id = v_uid;
  if v_role is null then return jsonb_build_object('role', null); end if;
  v_mfa := exists (select 1 from auth.mfa_factors f where f.user_id = v_uid and f.status = 'verified');
  return jsonb_build_object(
    'role', v_role,
    'mfa_enrolled', v_mfa,
    'aal', coalesce((select auth.jwt()) ->> 'aal', 'aal1'),
    'recent_signin', public._admin_auth_recent((select auth.jwt()) -> 'amr', 900, now())
  );
end $$;

create or replace function public.admin_metrics() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_day_start timestamptz := date_trunc('day', now() at time zone 'America/New_York') at time zone 'America/New_York';
begin
  perform public._admin_gate(false);
  return jsonb_build_object(
    'computed_at', now(),
    'today_starts_at', v_day_start,
    'signups_today', (select count(*) from auth.users where created_at >= v_day_start),
    'signups_7d', (select count(*) from auth.users where created_at >= now() - interval '7 days'),
    'signups_30d', (select count(*) from auth.users where created_at >= now() - interval '30 days'),
    'signups_total', (select count(*) from auth.users),
    'verified_renters_identity', (select count(*) from public.users where role = 'renter' and identity_verified is true and coalesce(is_deleted, false) = false),
    'verified_renters_full', (select count(*) from public.users where role = 'renter' and identity_verified is true and selfie_verified is true and coalesce(is_deleted, false) = false),
    'groups_created', (select count(*) from public.groups),
    'matches', (select count(*) from public.matches where status = 'matched'),
    'waitlist_total', (select count(*) from public.beta_waitlist),
    'waitlist_open', (select count(*) from public.beta_waitlist where handled_at is null),
    'contact_open', (select count(*) from public.contact_messages where handled_at is null and status <> 'spam'),
    'contact_total', (select count(*) from public.contact_messages),
    'restricted_users', (select count(*) from public.users where account_restricted is true),
    'pending_reports', (select count(*) from public.reports where status = 'pending')
  );
end $$;

-- Inbox: p_kind 'contact' | 'waitlist'; p_handled 'all' | 'open' | 'handled'. Plain substring search (no wildcards).
create or replace function public.admin_list_inbox(
  p_kind text, p_search text default null, p_handled text default 'all', p_limit integer default 25, p_offset integer default 0
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 25), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_q text := nullif(lower(btrim(coalesce(p_search, ''))), '');
  v_role text;
  v_total bigint;
  v_rows jsonb;
begin
  v_role := public._admin_gate(false);
  if p_kind not in ('contact', 'waitlist') then raise exception 'bad_kind' using errcode = '22023'; end if;
  if p_handled not in ('all', 'open', 'handled') then raise exception 'bad_filter' using errcode = '22023'; end if;
  if p_kind = 'contact' then
    select count(*) into v_total from public.contact_messages c
     where (v_q is null or position(v_q in lower(c.name || ' ' || c.email || ' ' || c.subject || ' ' || c.message)) > 0)
       and (p_handled = 'all' or (p_handled = 'open' and c.handled_at is null) or (p_handled = 'handled' and c.handled_at is not null));
    select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at desc), '[]'::jsonb) into v_rows from (
      select c.id, c.created_at, c.name, c.email, c.subject, c.message, c.status, c.handled_at
        from public.contact_messages c
       where (v_q is null or position(v_q in lower(c.name || ' ' || c.email || ' ' || c.subject || ' ' || c.message)) > 0)
         and (p_handled = 'all' or (p_handled = 'open' and c.handled_at is null) or (p_handled = 'handled' and c.handled_at is not null))
       order by c.created_at desc limit v_limit offset v_offset) t;
  else
    select count(*) into v_total from public.beta_waitlist w
     where (v_q is null or position(v_q in lower(w.email || ' ' || coalesce(w.source, ''))) > 0)
       and (p_handled = 'all' or (p_handled = 'open' and w.handled_at is null) or (p_handled = 'handled' and w.handled_at is not null));
    select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at desc), '[]'::jsonb) into v_rows from (
      select w.id, w.created_at, w.email, w.source, w.handled_at
        from public.beta_waitlist w
       where (v_q is null or position(v_q in lower(w.email || ' ' || coalesce(w.source, ''))) > 0)
         and (p_handled = 'all' or (p_handled = 'open' and w.handled_at is null) or (p_handled = 'handled' and w.handled_at is not null))
       order by w.created_at desc limit v_limit offset v_offset) t;
  end if;
  perform public._admin_audit('inbox.view', p_kind, null, null, null, null,
    jsonb_build_object('search', v_q, 'handled', p_handled, 'limit', v_limit, 'offset', v_offset, 'returned', jsonb_array_length(v_rows)));
  return jsonb_build_object('total', v_total, 'rows', v_rows, 'limit', v_limit, 'offset', v_offset);
end $$;

create or replace function public.admin_set_inbox_handled(p_kind text, p_id uuid, p_handled boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_before timestamptz;
  v_after timestamptz;
  v_found boolean;
begin
  perform public._admin_gate(true);
  if p_kind not in ('contact', 'waitlist') then raise exception 'bad_kind' using errcode = '22023'; end if;
  if p_handled is null then raise exception 'bad_value' using errcode = '22023'; end if;
  if p_kind = 'contact' then
    select handled_at into v_before from public.contact_messages where id = p_id for update;
    v_found := found;
    if v_found then
      update public.contact_messages set handled_at = case when p_handled then now() else null end,
             handled_by = case when p_handled then v_uid else null end where id = p_id returning handled_at into v_after;
    end if;
  else
    select handled_at into v_before from public.beta_waitlist where id = p_id for update;
    v_found := found;
    if v_found then
      update public.beta_waitlist set handled_at = case when p_handled then now() else null end,
             handled_by = case when p_handled then v_uid else null end where id = p_id returning handled_at into v_after;
    end if;
  end if;
  if not v_found then raise exception 'not_found' using errcode = 'P0002'; end if;
  perform public._admin_audit(case when p_handled then 'inbox.mark_handled' else 'inbox.mark_unhandled' end, p_kind, p_id::text, null,
    jsonb_build_object('handled_at', v_before), jsonb_build_object('handled_at', v_after));
  return jsonb_build_object('id', p_id, 'handled_at', v_after);
end $$;

-- CSV export of the current filter (max 20000 rows). Audited with the row count.
create or replace function public.admin_export_inbox(p_kind text, p_search text default null, p_handled text default 'all') returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_q text := nullif(lower(btrim(coalesce(p_search, ''))), '');
  v_csv text;
  v_n integer;
begin
  perform public._admin_gate(false);
  if p_kind not in ('contact', 'waitlist') then raise exception 'bad_kind' using errcode = '22023'; end if;
  if p_handled not in ('all', 'open', 'handled') then raise exception 'bad_filter' using errcode = '22023'; end if;
  if p_kind = 'contact' then
    select 'id,created_at,name,email,subject,message,status,handled_at' || chr(10) ||
           coalesce(string_agg(
             public._admin_csv_cell(t.id::text) || ',' || public._admin_csv_cell(t.created_at::text) || ',' ||
             public._admin_csv_cell(t.name) || ',' || public._admin_csv_cell(t.email) || ',' ||
             public._admin_csv_cell(t.subject) || ',' || public._admin_csv_cell(t.message) || ',' ||
             public._admin_csv_cell(t.status) || ',' || public._admin_csv_cell(t.handled_at::text), chr(10) order by t.created_at desc), ''),
           count(*)::integer
      into v_csv, v_n from (
        select c.* from public.contact_messages c
         where (v_q is null or position(v_q in lower(c.name || ' ' || c.email || ' ' || c.subject || ' ' || c.message)) > 0)
           and (p_handled = 'all' or (p_handled = 'open' and c.handled_at is null) or (p_handled = 'handled' and c.handled_at is not null))
         order by c.created_at desc limit 20000) t;
  else
    select 'id,created_at,email,source,handled_at' || chr(10) ||
           coalesce(string_agg(
             public._admin_csv_cell(t.id::text) || ',' || public._admin_csv_cell(t.created_at::text) || ',' ||
             public._admin_csv_cell(t.email) || ',' || public._admin_csv_cell(t.source) || ',' ||
             public._admin_csv_cell(t.handled_at::text), chr(10) order by t.created_at desc), ''),
           count(*)::integer
      into v_csv, v_n from (
        select w.* from public.beta_waitlist w
         where (v_q is null or position(v_q in lower(w.email || ' ' || coalesce(w.source, ''))) > 0)
           and (p_handled = 'all' or (p_handled = 'open' and w.handled_at is null) or (p_handled = 'handled' and w.handled_at is not null))
         order by w.created_at desc limit 20000) t;
  end if;
  perform public._admin_audit('inbox.export_csv', p_kind, null, null, null, null,
    jsonb_build_object('search', v_q, 'handled', p_handled, 'rows', v_n));
  return v_csv;
end $$;

-- User lookup by name / email / id (exact uuid). Empty query = newest users. Audited (reads email).
create or replace function public.admin_search_users(p_query text default null, p_limit integer default 25, p_offset integer default 0) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 25), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_q text := nullif(lower(btrim(coalesce(p_query, ''))), '');
  v_id uuid;
  v_total bigint;
  v_rows jsonb;
begin
  perform public._admin_gate(false);
  if v_q ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then v_id := v_q::uuid; end if;
  select count(*) into v_total from public.users u
   where v_q is null or u.id = v_id
      or position(v_q in lower(coalesce(u.full_name, '') || ' ' || coalesce(u.email, ''))) > 0;
  select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at desc), '[]'::jsonb) into v_rows from (
    select u.id, u.full_name, u.email, u.role, u.status, u.account_restricted, u.restricted_reason,
           u.identity_verified, u.selfie_verified, u.license_verified, u.license_verification_status,
           u.background_check_status, u.premium_until, u.is_deleted, u.created_at,
           coalesce(s.plan, 'free') as plan, s.status as plan_status,
           (select count(*) from public.group_members gm where gm.user_id = u.id and gm.status = 'active') as group_count,
           (select count(*) from public.reports r where r.reported_id = u.id) as report_count,
           exists (select 1 from public.admin_users a where a.user_id = u.id) as is_admin
      from public.users u
      left join lateral (select x.plan, x.status from public.subscriptions x where x.user_id = u.id order by x.updated_at desc nulls last limit 1) s on true
     where v_q is null or u.id = v_id
        or position(v_q in lower(coalesce(u.full_name, '') || ' ' || coalesce(u.email, ''))) > 0
     order by u.created_at desc limit v_limit offset v_offset) t;
  perform public._admin_audit('user.search', 'user', null, null, null, null,
    jsonb_build_object('query', v_q, 'limit', v_limit, 'offset', v_offset, 'returned', jsonb_array_length(v_rows)));
  return jsonb_build_object('total', v_total, 'rows', v_rows, 'limit', v_limit, 'offset', v_offset);
end $$;

-- Restrict / restore (reuses the existing name and arguments; now returns the new state). A reason is required to restrict.
drop function if exists public.admin_restrict_user(uuid, boolean, text);
create or replace function public.admin_restrict_user(p_user_id uuid, p_restricted boolean, p_reason text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  b record;
  a record;
begin
  perform public._admin_gate(true);
  if p_restricted is null then raise exception 'bad_value' using errcode = '22023'; end if;
  if p_restricted and (v_reason is null or char_length(v_reason) < 3) then raise exception 'reason_required' using errcode = '22023'; end if;
  if exists (select 1 from public.admin_users x where x.user_id = p_user_id) then raise exception 'cannot_target_admin' using errcode = '42501'; end if;
  select account_restricted, restricted_reason, status into b from public.users where id = p_user_id for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  update public.users set account_restricted = p_restricted,
         restricted_reason = case when p_restricted then left(v_reason, 100) else null end
   where id = p_user_id returning account_restricted, restricted_reason, status into a;
  perform public._admin_audit(case when p_restricted then 'user.restrict' else 'user.restore' end, 'user', p_user_id::text, v_reason,
    jsonb_build_object('account_restricted', b.account_restricted, 'restricted_reason', b.restricted_reason, 'status', b.status),
    jsonb_build_object('account_restricted', a.account_restricted, 'restricted_reason', a.restricted_reason, 'status', a.status));
  return jsonb_build_object('id', p_user_id, 'account_restricted', a.account_restricted, 'restricted_reason', a.restricted_reason, 'status', a.status);
end $$;

drop function if exists public.admin_set_user_status(uuid, text);
create or replace function public.admin_set_user_status(p_user_id uuid, p_status text, p_reason text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_before text;
  v_after text;
begin
  perform public._admin_gate(true);
  if p_status is null or p_status not in ('active', 'suspended', 'banned') then raise exception 'bad_status' using errcode = '22023'; end if;
  if p_status <> 'active' and (v_reason is null or char_length(v_reason) < 3) then raise exception 'reason_required' using errcode = '22023'; end if;
  if exists (select 1 from public.admin_users x where x.user_id = p_user_id) then raise exception 'cannot_target_admin' using errcode = '42501'; end if;
  select status into v_before from public.users where id = p_user_id for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  update public.users set status = p_status where id = p_user_id returning status into v_after;
  perform public._admin_audit('user.set_status', 'user', p_user_id::text, v_reason,
    jsonb_build_object('status', v_before), jsonb_build_object('status', v_after));
  return jsonb_build_object('id', p_user_id, 'status', v_after);
end $$;

-- No premium override from any client path.
create or replace function public.admin_set_user_premium(p_user_id uuid, p_until timestamptz) returns void
language plpgsql security definer set search_path = '' as $$
begin
  raise exception 'premium_override_disabled' using errcode = '42501';
end $$;

create or replace function public.admin_audit_list(p_limit integer default 50, p_offset integer default 0, p_action text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 200);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_total bigint;
  v_rows jsonb;
begin
  perform public._admin_gate(false);
  select count(*) into v_total from public.admin_audit_log l where p_action is null or l.action = p_action;
  select coalesce(jsonb_agg(to_jsonb(t) order by t.id desc), '[]'::jsonb) into v_rows from (
    select l.id, l.created_at, l.actor_id, (select au.email from auth.users au where au.id = l.actor_id) as actor_email,
           l.actor_role, l.action, l.target_type, l.target_id, l.reason, l.before_state, l.after_state, l.meta
      from public.admin_audit_log l where p_action is null or l.action = p_action
     order by l.id desc limit v_limit offset v_offset) t;
  return jsonb_build_object('total', v_total, 'rows', v_rows, 'limit', v_limit, 'offset', v_offset);
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.admin_whoami()', 'public.admin_metrics()',
    'public.admin_list_inbox(text,text,text,integer,integer)', 'public.admin_set_inbox_handled(text,uuid,boolean)',
    'public.admin_export_inbox(text,text,text)', 'public.admin_search_users(text,integer,integer)',
    'public.admin_restrict_user(uuid,boolean,text)', 'public.admin_set_user_status(uuid,text,text)',
    'public.admin_audit_list(integer,integer,text)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
-- premium override: closed to every client role
revoke all on function public.admin_set_user_premium(uuid, timestamptz) from public, anon, authenticated;
