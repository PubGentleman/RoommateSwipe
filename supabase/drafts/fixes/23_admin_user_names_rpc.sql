-- 23_admin_user_names_rpc.sql
-- STATUS: DRAFT v1. NOT APPLIED. Written Dec 2 2026 (ET). ADDITIVE, safe to apply before the revoke (24). Elon decision (5): no last names from the API for anyone;
--   the ONE exception kept is staff (admin_users) who need real names for support, moderation, affiliate payouts. They get them only through this audited,
--   gated SECURITY DEFINER RPC (and the existing admin_search_users / admin_list_reports, which already return full_name).
-- WHAT: public.admin_user_names(p_ids uuid[]) -> jsonb array of {id, full_name, email, avatar_url}. Gate: public._admin_gate(false) (admin role, MFA if enrolled).
--   Max 200 ids per call. Writes one audit row via _admin_audit (action 'user.names', count only, no names).
-- RISKS: LOW. New function only. Needs the live _admin_gate/_admin_audit.
-- Rollback: 23_admin_user_names_rpc.rollback.sql.

create or replace function public.admin_user_names(p_ids uuid[])
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare v_rows jsonb;
begin
  perform public._admin_gate(false);
  if p_ids is null or cardinality(p_ids) > 200 then raise exception 'bad_request' using errcode = '22023'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'full_name', u.full_name, 'email', u.email, 'avatar_url', u.avatar_url)), '[]'::jsonb)
    into v_rows from public.users u where u.id = any (p_ids);
  perform public._admin_audit('user.names', 'user', null, null, null, null, jsonb_build_object('count', cardinality(p_ids)));
  return v_rows;
end
$function$;
revoke all on function public.admin_user_names(uuid[]) from public, anon;
grant execute on function public.admin_user_names(uuid[]) to authenticated;
