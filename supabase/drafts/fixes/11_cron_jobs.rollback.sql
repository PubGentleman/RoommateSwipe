-- Rollback for 11: unschedule every job this file can create, then drop the helper. Safe to run when some do not exist.
do $$
declare j text;
begin
  foreach j in array array['pi-auto-expire','activity-nudge','saved-search-alerts','notify-new-matches','purge-deleted-accounts'] loop
    if exists (select 1 from cron.job where jobname = j) then perform cron.unschedule(j); end if;
  end loop;
end $$;
drop function if exists public._cron_call_function(text, jsonb);
drop trigger if exists push_on_match_notification on public.notifications;
drop function if exists public._push_on_match_notification();
