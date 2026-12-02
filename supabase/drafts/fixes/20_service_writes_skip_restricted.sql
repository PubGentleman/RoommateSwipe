-- 20_service_writes_skip_restricted.sql
-- STATUS: DRAFT v1. NOT APPLIED. Written Dec 2 2026 (ET). Needs review + explicit approval before apply. Applied name when approved: step8_20_service_writes_skip_restricted.
-- Requires drafts 17 and 18 (applied): uses private.is_restricted / private.is_staff.
-- WHY (Elon residual 3): draft 17's write guard (restricted_write_guard) returns early when there is no JWT user (service role, SQL editor, sign-up trigger), so a
--   service-role Edge Function can still create rows that TARGET a paused (restricted) account. The code side is fixed in the Edge Functions (supabase/functions/_shared/
--   restricted.ts, local, not deployed); this file is the database BACKSTOP so a function that is missed, or a new one, cannot reach a paused account.
-- WHAT: one BEFORE INSERT trigger function, attached to 4 tables the service-role functions write for other users:
--     public.notifications          (user_id)               -> the row is DROPPED silently (trigger returns NULL; AFTER triggers/webhooks never fire, so no push either),
--                                                              except account-notice types (type like 'account\_%' or 'data\_export%' or 'legal\_%'), which still go through.
--     public.pi_auto_group_members  (user_id)               -> RAISES 42501 'This action is not available.' (fail loud: a half-assembled auto group must not look complete).
--     public.match_scores           (user_id, target_id)    -> DROPPED silently (a score involving a paused account is never stored).
--     public.ai_group_suggestions   (suggested_to_user_id)  -> DROPPED silently.
--   Staff callers (private.is_staff(auth.uid())) are exempt. Everyone else, including service_role and the SQL editor, is covered (that is the point).
-- NOT IN THIS FILE (stay in code): filtering paused people out of reads (candidate pools, suggestions); that is what the Edge Function changes do.
-- RISKS: (1) a notifications row meant for a paused user vanishes: intended; nothing in the app reads them (paused users only see the paused screen).
--   (2) pi_auto_group_members raise: pi-auto-assemble already excludes paused renters in code; the raise is a backstop and would abort that insert.
--   (3) cost: one primary-key lookup per inserted row on each of these tables (notifications is the busiest; current volume ~100 rows).
--   (4) 'profile_incomplete' notifications (98 rows today) come from some existing writer; paused users will simply stop receiving them.
-- Does NOT change existing rows, policies, grants, or other triggers. Rollback: 20_service_writes_skip_restricted.rollback.sql.

create or replace function public.restricted_service_write_guard()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare
  me uuid := auth.uid();
  j jsonb := to_jsonb(new);
  col text;
  v uuid;
begin
  if me is not null and private.is_staff(me) then
    return new;
  end if;
  -- account notices (deletion/export/legal) may still reach a paused account
  if tg_table_name = 'notifications' and coalesce(j ->> 'type', '') ~ '^(account_|data_export|legal_)' then
    return new;
  end if;
  foreach col in array tg_argv loop
    v := nullif(j ->> col, '')::uuid;
    if v is not null and private.is_restricted(v) then
      if tg_table_name = 'pi_auto_group_members' then
        raise exception 'This action is not available.' using errcode = '42501';
      end if;
      return null;   -- drop the row, no error, no AFTER triggers
    end if;
  end loop;
  return new;
end
$function$;

revoke all on function public.restricted_service_write_guard() from public, anon, authenticated;

drop trigger if exists restricted_service_guard on public.notifications;
create trigger restricted_service_guard before insert on public.notifications
  for each row execute function public.restricted_service_write_guard('user_id');

drop trigger if exists restricted_service_guard on public.pi_auto_group_members;
create trigger restricted_service_guard before insert on public.pi_auto_group_members
  for each row execute function public.restricted_service_write_guard('user_id');

drop trigger if exists restricted_service_guard on public.match_scores;
create trigger restricted_service_guard before insert on public.match_scores
  for each row execute function public.restricted_service_write_guard('user_id', 'target_id');

drop trigger if exists restricted_service_guard on public.ai_group_suggestions;
create trigger restricted_service_guard before insert on public.ai_group_suggestions
  for each row execute function public.restricted_service_write_guard('suggested_to_user_id');
