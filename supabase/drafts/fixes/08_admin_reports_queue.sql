-- 08_admin_reports_queue.sql  (DRAFT - not applied)
-- Feature: report moderation queue in the existing web admin console (new "Reports" tab). Today reports are stored (RLS fine, 0 rows)
-- but nobody can review them; the console only shows a pending_reports counter.
-- Adds two SECURITY DEFINER RPCs that follow the existing admin pattern exactly (_admin_gate role/MFA/re-auth checks, _admin_audit log,
-- anon has no EXECUTE):
--   admin_list_reports(p_status, p_limit, p_offset)         read, any admin role
--   admin_resolve_report(p_report_id, p_status, p_note)     write, admin role only, note required to resolve/dismiss
-- Needs: admin_users / _admin_gate / _admin_audit (already live). No table changes. Additive and idempotent.
-- Risk: LOW (new functions only; clients that are not admins get 'forbidden').

create or replace function public.admin_list_reports(
  p_status text default 'pending', p_limit integer default 25, p_offset integer default 0
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 25), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_total bigint;
  v_rows jsonb;
begin
  perform public._admin_gate(false);
  if p_status is null or p_status not in ('all', 'pending', 'reviewed', 'resolved', 'dismissed') then
    raise exception 'bad_filter' using errcode = '22023';
  end if;
  select count(*) into v_total from public.reports r where p_status = 'all' or r.status = p_status;
  select coalesce(jsonb_agg(to_jsonb(t) order by t.sev desc, t.created_at desc), '[]'::jsonb) into v_rows from (
    select r.id, r.created_at, r.reported_type, r.reported_id, r.reason, r.details, r.status, r.severity,
           coalesce(array_length(r.evidence_paths, 1), 0) as evidence_count,
           r.resolution_note, r.resolved_at,
           r.reporter_id, (select u.full_name from public.users u where u.id = r.reporter_id) as reporter_name,
           case when r.reported_type = 'user' then (select u.full_name from public.users u where u.id = r.reported_id) end as reported_name,
           case r.severity when 'critical' then 4 when 'high' then 3 when 'medium' then 2 else 1 end as sev
      from public.reports r
     where p_status = 'all' or r.status = p_status
     order by case r.severity when 'critical' then 4 when 'high' then 3 when 'medium' then 2 else 1 end desc, r.created_at desc
     limit v_limit offset v_offset) t;
  perform public._admin_audit('report.view', 'report', null, null, null, null,
    jsonb_build_object('status', p_status, 'limit', v_limit, 'offset', v_offset, 'returned', jsonb_array_length(v_rows)));
  return jsonb_build_object('total', v_total, 'rows', v_rows, 'limit', v_limit, 'offset', v_offset);
end $$;

create or replace function public.admin_resolve_report(p_report_id uuid, p_status text, p_note text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  b record;
  a record;
begin
  perform public._admin_gate(true);
  if p_status is null or p_status not in ('reviewed', 'resolved', 'dismissed') then
    raise exception 'bad_status' using errcode = '22023';
  end if;
  if p_status in ('resolved', 'dismissed') and (v_note is null or char_length(v_note) < 3) then
    raise exception 'reason_required' using errcode = '22023';
  end if;
  select status, resolution_note into b from public.reports where id = p_report_id for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  update public.reports
     set status = p_status,
         resolution_note = coalesce(left(v_note, 1000), resolution_note),
         moderator_id = v_uid,
         resolved_at = case when p_status in ('resolved', 'dismissed') then now() else null end
   where id = p_report_id
   returning status, resolution_note, resolved_at into a;
  perform public._admin_audit('report.' || p_status, 'report', p_report_id::text, v_note,
    jsonb_build_object('status', b.status, 'resolution_note', b.resolution_note),
    jsonb_build_object('status', a.status, 'resolution_note', a.resolution_note));
  return jsonb_build_object('id', p_report_id, 'status', a.status, 'resolved_at', a.resolved_at);
end $$;

revoke all on function public.admin_list_reports(text, integer, integer) from public, anon;
grant execute on function public.admin_list_reports(text, integer, integer) to authenticated;
revoke all on function public.admin_resolve_report(uuid, text, text) from public, anon;
grant execute on function public.admin_resolve_report(uuid, text, text) to authenticated;
