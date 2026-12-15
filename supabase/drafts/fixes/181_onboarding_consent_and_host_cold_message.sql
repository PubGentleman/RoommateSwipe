-- Draft 181 (Wave 1, CTO-60, Dec 14 2026). NOT APPLIED. Additive only. Apply before the Wave 1 OTA/web deploy, after Errol/Elon approval.
-- 1) Terms/Privacy consent with a server timestamp and the terms version, plus the optional Pi chat-learning choice.
--    The columns are written only through record_terms_acceptance()/set_pi_chat_learning() (SECURITY DEFINER, own row only);
--    a guard trigger stops a client from writing them with a plain UPDATE. Pi chat learning is only a stored choice: no code reads chats
--    (AI chat reading stays OFF; the Anthropic scam check is replaced by an on-device keyword check in the same Wave).
--    get_my_user() returns u.* so the app sees the new columns with no function change. Until this draft is applied the app does not
--    show the consent screen (the column is missing from the row, see utils/legalConsent.ts needsTermsConsent).
-- 2) CTO-60 host rule, server side: a host/agent/company acting as host with 0 live listings cannot send a COLD first message
--    (a 1:1 match thread or a group thread where nobody else has written yet). Replies to a renter who wrote first still go through.
--    Individual hosts in renter mode (profiles.active_mode = 'renter') are renters and are never blocked. Renters, admin, support unaffected.
BEGIN;

alter table public.users
  add column if not exists terms_accepted_at timestamptz,
  add column if not exists terms_version text,
  add column if not exists pi_chat_learning_opt_in boolean not null default false,
  add column if not exists pi_chat_learning_opt_in_at timestamptz;

create or replace function public._guard_consent_columns()
returns trigger language plpgsql set search_path = '' as $$
begin
  if coalesce(current_setting('rhome.consent_rpc', true), '') = 'on' then return new; end if;
  if coalesce(auth.role(), '') <> 'authenticated' then return new; end if; -- service role / migrations
  if new.terms_accepted_at is distinct from old.terms_accepted_at
     or new.terms_version is distinct from old.terms_version
     or new.pi_chat_learning_opt_in is distinct from old.pi_chat_learning_opt_in
     or new.pi_chat_learning_opt_in_at is distinct from old.pi_chat_learning_opt_in_at then
    raise exception 'consent fields are set by record_terms_acceptance only' using errcode = '42501';
  end if;
  return new;
end $$;

drop trigger if exists trg_guard_consent_columns on public.users;
create trigger trg_guard_consent_columns before update on public.users
  for each row execute function public._guard_consent_columns();

create or replace function public.record_terms_acceptance(p_version text, p_pi_chat_learning boolean default false)
returns timestamptz language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_at timestamptz := now();
begin
  if v_uid is null then raise exception 'not signed in' using errcode = '42501'; end if;
  if p_version is null or length(trim(p_version)) = 0 or length(p_version) > 40 then
    raise exception 'invalid terms version' using errcode = '22023';
  end if;
  perform set_config('rhome.consent_rpc', 'on', true);
  update public.users
     set terms_accepted_at = v_at,
         terms_version = trim(p_version),
         pi_chat_learning_opt_in = coalesce(p_pi_chat_learning, false),
         pi_chat_learning_opt_in_at = case when coalesce(p_pi_chat_learning, false) then v_at else null end
   where id = v_uid;
  perform set_config('rhome.consent_rpc', 'off', true);
  return v_at;
end $$;

create or replace function public.set_pi_chat_learning(p_on boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not signed in' using errcode = '42501'; end if;
  perform set_config('rhome.consent_rpc', 'on', true);
  update public.users set pi_chat_learning_opt_in = coalesce(p_on, false),
         pi_chat_learning_opt_in_at = case when coalesce(p_on, false) then now() else null end
   where id = v_uid;
  perform set_config('rhome.consent_rpc', 'off', true);
end $$;

revoke all on function public.record_terms_acceptance(text, boolean) from public, anon;
revoke all on function public.set_pi_chat_learning(boolean) from public, anon;
grant execute on function public.record_terms_acceptance(text, boolean) to authenticated;
grant execute on function public.set_pi_chat_learning(boolean) to authenticated;

-- 2) host cold-message rule
create or replace function public.is_acting_host(p_uid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.users u
     where u.id = p_uid and u.role = 'host'
       and (coalesce(u.host_type, 'individual') in ('agent', 'company')
            or coalesce((select p.active_mode from public.profiles p where p.user_id = u.id limit 1), 'host') = 'host')
  )
$$;

create or replace function public.host_live_listing_count(p_uid uuid)
returns integer language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.listings l
   where (l.host_id = p_uid or l.assigned_agent_id = p_uid)
     and coalesce(l.is_active, true) and not coalesce(l.is_paused, false)
     and not coalesce(l.is_rented, false) -- live has no listings.is_archived (found at deploy, Dec 14)
$$;

create or replace function public.enforce_host_cold_message()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_cold boolean;
begin
  if not public.is_acting_host(new.sender_id) then return new; end if;
  if public.host_live_listing_count(new.sender_id) > 0 then return new; end if;
  if tg_table_name = 'messages' then
    v_cold := not exists (select 1 from public.messages m where m.match_id = new.match_id and m.sender_id <> new.sender_id);
  else
    v_cold := not exists (select 1 from public.group_messages g where g.group_id = new.group_id and g.sender_id <> new.sender_id
                           and coalesce(g.message_type, 'text') <> 'system');
  end if;
  if v_cold then
    raise exception 'Post a listing to message renters first.' using errcode = 'P0001', hint = 'host_no_listing';
  end if;
  return new;
end $$;

drop trigger if exists trg_host_cold_message on public.messages;
create trigger trg_host_cold_message before insert on public.messages
  for each row execute function public.enforce_host_cold_message();
drop trigger if exists trg_host_cold_message on public.group_messages;
create trigger trg_host_cold_message before insert on public.group_messages
  for each row execute function public.enforce_host_cold_message();

revoke all on function public.is_acting_host(uuid) from public, anon, authenticated;
revoke all on function public.host_live_listing_count(uuid) from public, anon, authenticated;
revoke all on function public.enforce_host_cold_message() from public, anon, authenticated;

COMMIT;
-- Before applying: confirm on the live DB that users.host_type, profiles.active_mode, listings.assigned_agent_id exist (is_archived does not; removed)
-- (they do in the migration files) and that group system rows use message_type 'system'. Test with renter, individual host (both modes),
-- agent and company accounts.
