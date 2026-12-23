-- Safe non-PII summary RPC for /group/:id/request-join when non-members visit an
-- open preformed group (RLS preformed_groups_select_members restricts direct SELECT
-- to members/leads/service_role). Never exposes invite_code, group_lead_id, or member PII.
CREATE OR REPLACE FUNCTION public.get_preformed_group_preview(p_group_id uuid)
RETURNS TABLE(
  id uuid,
  name text,
  group_size integer,
  status text,
  city text,
  preferred_neighborhoods jsonb,
  combined_budget_min numeric,
  combined_budget_max numeric,
  desired_bedroom_count integer,
  move_in_date date,
  needs_replacement boolean,
  replacement_slots integer,
  open_to_requests boolean,
  confirmed_count bigint
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
  SELECT
    g.id,
    g.name,
    g.group_size,
    g.status,
    g.city,
    g.preferred_neighborhoods,
    g.combined_budget_min,
    g.combined_budget_max,
    g.desired_bedroom_count,
    g.move_in_date,
    g.needs_replacement,
    g.replacement_slots,
    g.open_to_requests,
    (SELECT count(*) FROM public.preformed_group_members m WHERE m.preformed_group_id = g.id AND m.status = 'joined') AS confirmed_count
  FROM public.preformed_groups g
  WHERE g.id = p_group_id
    AND (select auth.uid()) IS NOT NULL
    AND coalesce(g.open_to_requests, false) = true
  LIMIT 1;
$function$;

REVOKE ALL ON FUNCTION public.get_preformed_group_preview(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.get_preformed_group_preview(uuid) TO authenticated;
