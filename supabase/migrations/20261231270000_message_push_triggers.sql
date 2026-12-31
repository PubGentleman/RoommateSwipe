-- CTO-248: phone push when a chat message arrives (1:1 messages and group_messages).
-- AFTER INSERT trigger on public.messages and public.group_messages queues an async pg_net POST to the
-- send-push-notification edge function (DB-webhook branch: {type:'INSERT', table, record}).
--
-- Auth: the function accepts the service-role key as Bearer, or header x-webhook-secret = PUSH_WEBHOOK_SECRET.
-- verify_jwt = true on the deployed function, so the request also needs a project JWT in Authorization.
-- Neither secret is written here:
--   * Bearer: Vault secret 'service_role_key' if it exists (same as public._cron_call_function), otherwise
--     private.message_push_config.gateway_jwt, which holds the PUBLIC anon key (not a secret; it only gets past the gateway).
--   * x-webhook-secret: private.message_push_config.hook_secret, generated randomly below. The edge function reads it
--     through public.message_push_hook_secret_matches(), callable by service_role only. (Needs the CTO-248 function redeploy.)
-- If no Bearer value is available, or enabled = false, the trigger does nothing.
-- The trigger never blocks or fails the message insert: pg_net is async and every error is swallowed.
-- Recipient rules (sender excluded, blocks, messages preference, group mute, restricted accounts, 60 s throttle per
-- conversation and recipient) are applied in the edge function.

create schema if not exists private;

create table if not exists private.message_push_config (
  id boolean primary key default true check (id),
  enabled boolean not null default true,
  hook_secret text not null default encode(extensions.gen_random_bytes(32), 'hex'),
  gateway_jwt text,
  function_url text not null default 'https://lnjupgvvsbdooomvdjho.supabase.co/functions/v1/send-push-notification',
  updated_at timestamptz not null default now()
);
alter table private.message_push_config enable row level security;
revoke all on table private.message_push_config from public, anon, authenticated, service_role;
insert into private.message_push_config (id) values (true) on conflict (id) do nothing;

create table if not exists private.message_push_throttle (
  recipient_id uuid not null,
  conversation_key text not null,
  last_sent_at timestamptz not null default now(),
  primary key (recipient_id, conversation_key)
);
alter table private.message_push_throttle enable row level security;
revoke all on table private.message_push_throttle from public, anon, authenticated, service_role;

-- Edge function: is this the hook secret? Never returns the secret itself.
create or replace function public.message_push_hook_secret_matches(p_secret text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(length(p_secret) >= 32 and exists (
    select 1 from private.message_push_config c
    where c.id and extensions.digest(c.hook_secret, 'sha256') = extensions.digest(p_secret, 'sha256')
  ), false)
$$;
revoke all on function public.message_push_hook_secret_matches(text) from public, anon, authenticated;
grant execute on function public.message_push_hook_secret_matches(text) to service_role;

-- Edge function: returns the subset of p_recipients that may get a push for this conversation now, and records the send
-- time so the same recipient gets at most one push per conversation per 60 seconds.
create or replace function public.message_push_claim_recipients(p_kind text, p_conversation uuid, p_sender uuid, p_recipients uuid[])
returns uuid[]
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_key text := p_kind || ':' || p_conversation::text;
  v_out uuid[] := '{}';
  r uuid;
  v_claimed boolean;
begin
  if p_kind not in ('match', 'group') or p_conversation is null or p_sender is null or p_recipients is null then
    return v_out;
  end if;
  -- keep the table small
  delete from private.message_push_throttle where last_sent_at < now() - interval '1 day';

  for r in
    select distinct x from unnest(p_recipients) as x
    where x is not null and x <> p_sender
  loop
    -- recipient paused / restricted
    if exists (select 1 from public.users u where u.id = r and (u.account_restricted is true or u.deleted_at is not null)) then
      continue;
    end if;
    -- "New Messages" preference off
    if exists (select 1 from public.users u where u.id = r and u.notification_preferences ->> 'messages' = 'false') then
      continue;
    end if;
    -- block in either direction
    if exists (select 1 from public.blocked_users b
               where (b.blocker_id = r and b.blocked_id = p_sender) or (b.blocker_id = p_sender and b.blocked_id = r)) then
      continue;
    end if;
    -- no device registered: nothing to send, and don't use up the throttle window
    if not exists (select 1 from public.push_tokens t where t.user_id = r) then
      continue;
    end if;
    if p_kind = 'match' then
      -- recipient must be the other side of this match
      if not exists (select 1 from public.matches m where m.id = p_conversation
                     and ((m.user_id_1 = p_sender and m.user_id_2 = r) or (m.user_id_2 = p_sender and m.user_id_1 = r))) then
        continue;
      end if;
    else
      -- active member who has not muted the group; sender must be an active member too
      if not exists (select 1 from public.group_members gm where gm.group_id = p_conversation and gm.user_id = r
                     and gm.status = 'active' and coalesce(gm.muted, false) = false) then
        continue;
      end if;
      if not exists (select 1 from public.group_members gs where gs.group_id = p_conversation and gs.user_id = p_sender and gs.status = 'active') then
        continue;
      end if;
    end if;

    insert into private.message_push_throttle as t (recipient_id, conversation_key, last_sent_at)
    values (r, v_key, now())
    on conflict (recipient_id, conversation_key) do update
      set last_sent_at = now()
      where t.last_sent_at < now() - interval '60 seconds'
    returning true into v_claimed;
    if coalesce(v_claimed, false) then
      v_out := v_out || r;
    end if;
    v_claimed := null;
  end loop;
  return v_out;
end
$$;
revoke all on function public.message_push_claim_recipients(text, uuid, uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.message_push_claim_recipients(text, uuid, uuid, uuid[]) to service_role;

create or replace function private.enqueue_message_push()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cfg private.message_push_config%rowtype;
  v_bearer text;
  v_rec jsonb;
begin
  if new.deleted_at is not null then
    return new;
  end if;
  select * into v_cfg from private.message_push_config c where c.id;
  if not found or not v_cfg.enabled or coalesce(v_cfg.hook_secret, '') = '' then
    return new;
  end if;
  select s.decrypted_secret into v_bearer from vault.decrypted_secrets s where s.name = 'service_role_key' limit 1;
  v_bearer := coalesce(nullif(v_bearer, ''), nullif(v_cfg.gateway_jwt, ''));
  if v_bearer is null then
    return new;
  end if;

  v_rec := jsonb_build_object(
    'id', new.id,
    'sender_id', new.sender_id,
    'content', new.content,
    'message_type', new.message_type
  );
  if tg_table_name = 'messages' then
    v_rec := v_rec || jsonb_build_object('match_id', to_jsonb(new) -> 'match_id');
  else
    v_rec := v_rec || jsonb_build_object('group_id', to_jsonb(new) -> 'group_id');
  end if;

  perform net.http_post(
    url := v_cfg.function_url,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || v_bearer,
      'x-webhook-secret', v_cfg.hook_secret
    ),
    body := jsonb_build_object('type', 'INSERT', 'table', tg_table_name, 'record', v_rec),
    timeout_milliseconds := 10000
  );
  return new;
exception when others then
  return new;  -- a push must never block or fail sending a message
end
$$;
revoke all on function private.enqueue_message_push() from public, anon, authenticated;

drop trigger if exists message_push_after_insert on public.messages;
create trigger message_push_after_insert
  after insert on public.messages
  for each row execute function private.enqueue_message_push();

drop trigger if exists group_message_push_after_insert on public.group_messages;
create trigger group_message_push_after_insert
  after insert on public.group_messages
  for each row execute function private.enqueue_message_push();
