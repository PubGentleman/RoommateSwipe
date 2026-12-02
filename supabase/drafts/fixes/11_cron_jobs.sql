-- 11_cron_jobs.sql  (DRAFT - not applied)
-- Feature: scheduled jobs. cron.job is empty today, so group expiry, inactivity nudges and saved-search alerts never run.
-- pg_cron 1.6.4 and pg_net 0.19.5 are already installed. Each job POSTs to an Edge Function with the service-role key.
-- The deployed functions have verify_jwt=true, so the Bearer token must be a real JWT: the service-role key. It is read from
-- Supabase Vault at run time (never written into this file or into cron.job):
--     select vault.create_secret('<paste service_role key>', 'service_role_key');      -- Errol, once, in the SQL editor
-- Nothing below schedules a job unless that secret exists, and every job is its own block so you can apply only some.
-- Jobs and cadence (UTC):
--   pi-auto-expire           every 15 min   (deployed v18)
--   activity-nudge           daily 14:00    (~9-10 AM New York)    (deployed v18)
--   saved-search-alerts      hourly         (NEW function, deploy fixes/functions/saved-search-alerts first)
--   purge-deleted-accounts   daily 08:00    (NEW function + migration 10; leave commented until retention is decided; dry-run by default)
--   notify-new-matches       hourly         (in repo, NOT deployed; deploy first)
-- Additive. Risk: LOW-MEDIUM: jobs send push notifications to real users once the functions run, so apply after a staging check and
-- after the functions' own fixes are deployed. Rollback unschedules by name.

create or replace function public._cron_call_function(p_name text, p_body jsonb default '{}'::jsonb) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_key text;
  v_id bigint;
begin
  select decrypted_secret into v_key from vault.decrypted_secrets where name = 'service_role_key' limit 1;
  if v_key is null then raise exception 'vault secret service_role_key is missing'; end if;
  select net.http_post(
    url := 'https://lnjupgvvsbdooomvdjho.supabase.co/functions/v1/' || p_name,
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_key),
    body := p_body,
    timeout_milliseconds := 30000
  ) into v_id;
  return v_id;
end $$;
revoke all on function public._cron_call_function(text, jsonb) from public, anon, authenticated;

do $$
begin
  if not exists (select 1 from vault.decrypted_secrets where name = 'service_role_key') then
    raise notice 'vault secret service_role_key not found: no jobs scheduled. Create it, then re-run this file.';
    return;
  end if;
  perform cron.schedule('pi-auto-expire',   '*/15 * * * *', $c$select public._cron_call_function('pi-auto-expire')$c$);
  perform cron.schedule('activity-nudge',   '0 14 * * *',   $c$select public._cron_call_function('activity-nudge')$c$);
  -- apply these two only after the functions are deployed:
  -- perform cron.schedule('saved-search-alerts', '7 * * * *', $c$select public._cron_call_function('saved-search-alerts')$c$);
  -- perform cron.schedule('notify-new-matches',  '37 * * * *', $c$select public._cron_call_function('notify-new-matches')$c$);
  -- purge: keep OFF until counsel decides retention. Dry run first (default), then {"dryRun": false} + secret PURGE_ENABLED=true.
  -- perform cron.schedule('purge-deleted-accounts', '0 8 * * *', $c$select public._cron_call_function('purge-deleted-accounts', '{"dryRun": true}'::jsonb)$c$);
end $$;

-- ---------------------------------------------------------------------------------------------------------------------------
-- Mutual-match push. check_mutual_match (draft 06) inserts 'match' notifications from SQL, which never produce a push because no
-- trigger watches `notifications`. This sends the push (push only: the notification row already exists) through
-- send-push-notification using the same Vault key. Apply AFTER 06 and AFTER the new send-push-notification is deployed
-- (it adds the server-only "pushOnly" flag). Only type 'match' is forwarded: other notification types are inserted by Edge Functions that
-- already push, so forwarding them would double-notify.
create or replace function public._push_on_match_notification() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.type = 'match' then
    perform net.http_post(
      url := 'https://lnjupgvvsbdooomvdjho.supabase.co/functions/v1/send-push-notification',
      headers := jsonb_build_object('Content-Type', 'application/json',
        'Authorization', 'Bearer ' || coalesce((select decrypted_secret from vault.decrypted_secrets where name = 'service_role_key' limit 1), '')),
      body := jsonb_build_object('userId', new.user_id, 'type', 'match', 'title', new.title, 'body', new.body, 'data', coalesce(new.data, '{}'::jsonb), 'pushOnly', true),
      timeout_milliseconds := 10000
    );
  end if;
  return new;
exception when others then
  return new;   -- never block the notification insert (and so the match) because a push could not be queued
end $$;
revoke all on function public._push_on_match_notification() from public, anon, authenticated;
drop trigger if exists push_on_match_notification on public.notifications;
create trigger push_on_match_notification after insert on public.notifications
  for each row execute function public._push_on_match_notification();
