-- STATUS CORRECTION (Dec 25 2026, CTO-120): this change IS LIVE in production (lnjupgvvsbdooomvdjho),
-- although it is not recorded in supabase_migrations.schema_migrations. The "LOCAL DRAFT ONLY" wording
-- below is historical. Do NOT re-run it against production. See supabase/migrations/README.md.
-- Migration: 20261225140000_admin_phase2_products_ticket_email_legacy_rls.sql
-- STATUS: LOCAL DRAFT ONLY. NOT APPLIED TO PRODUCTION. Apply only after explicit approval.
-- Rollback: supabase/migrations/rollbacks/20261225140000_admin_phase2_products_ticket_email_legacy_rls.rollback.sql
--
-- Admin Dashboard Phase 2:
--   1. public.admin_product_configs: DB-backed Products & Pricing catalog (ON/OFF + prices in cents),
--      seeded with the locked free NYC beta state (every paid product OFF), plus admin-only
--      SECURITY DEFINER RPCs admin_list_product_configs() / admin_update_product_config(...).
--      Guards use public.require_admin_role() which checks public.admin_users by auth user id
--      (never an email, never public.users.role). Writes: super_admin only, reason required, audited.
--   2. Outbound Resend support ticket replies: adds delivery metadata columns to
--      public.support_ticket_replies (recipient, subject, Resend message id, error), widens the
--      delivery_status CHECK with 'sent_email' / 'failed_email', and adds service-role-only RPCs
--      used by the admin-reply-ticket Edge Function to record the send result honestly.
--   3. Migrates the 9 remaining legacy admin RLS policies (7 tables) off
--      "exists (select 1 from users where users.role = 'admin')" onto private.has_admin_role()
--      (backed by public.admin_users). Reads: all 4 staff roles. Writes: super_admin only
--      (the legacy users.role = 'admin' accounts were migrated to super_admin in Phase 1).
--
-- Depends on Phase 1 (20261224220000_admin_phase1_tickets_controls_listings.sql): require_admin_role,
-- private.has_admin_role, support_ticket_replies. Phase 1 objects exist on production.

begin;

-- ============================================================================
-- 1. PRODUCTS & PRICING
-- ============================================================================

create table if not exists public.admin_product_configs (
  key             text primary key check (key ~ '^[a-z0-9_]{2,64}$'),
  label           text not null,
  description     text not null default '',
  category        text not null check (category in ('gate', 'boost', 'addon', 'subscription')),
  is_enabled      boolean not null default false,
  -- Array of price tiers: [{"id":"quick","label":"24 hours","quantity":1,"price_cents":199}, ...]
  prices          jsonb not null default '[]'::jsonb check (jsonb_typeof(prices) = 'array'),
  billing_period  text check (billing_period is null or billing_period in ('one_time', 'month')),
  -- Included monthly Super Interests for subscription plans (null for non-subscription products).
  included_super_interests integer check (included_super_interests is null or included_super_interests >= 0),
  sort_order      integer not null default 0,
  updated_at      timestamptz not null default now(),
  updated_by      uuid,
  constraint admin_product_configs_prices_len check (jsonb_array_length(prices) <= 12)
);

alter table public.admin_product_configs enable row level security;
revoke all on public.admin_product_configs from public, anon, authenticated;
-- No client policies: reads and writes only through the admin RPCs below.

-- Validates a prices array: each tier is an object with a safe id, a label, optional quantity >= 1,
-- and price_cents that is a non-negative integer (max $10,000.00). Returns the normalized array.
create or replace function public._admin_validate_product_prices(p_prices jsonb) returns jsonb
language plpgsql immutable set search_path = public as $$
declare
  v_item jsonb;
  v_out jsonb := '[]'::jsonb;
  v_cents numeric;
  v_qty numeric;
  v_id text;
  v_label text;
  v_seen text[] := '{}';
begin
  if p_prices is null or jsonb_typeof(p_prices) <> 'array' then
    raise exception 'bad_prices' using errcode = '22023';
  end if;
  if jsonb_array_length(p_prices) > 12 then
    raise exception 'bad_prices' using errcode = '22023';
  end if;
  for v_item in select * from jsonb_array_elements(p_prices) loop
    if jsonb_typeof(v_item) <> 'object' then raise exception 'bad_prices' using errcode = '22023'; end if;
    v_id := v_item ->> 'id';
    v_label := btrim(coalesce(v_item ->> 'label', ''));
    if v_id is null or v_id !~ '^[a-z0-9_]{1,32}$' or v_id = any(v_seen) then
      raise exception 'bad_prices' using errcode = '22023';
    end if;
    if v_label = '' or char_length(v_label) > 60 then raise exception 'bad_prices' using errcode = '22023'; end if;
    if jsonb_typeof(v_item -> 'price_cents') <> 'number' then raise exception 'bad_prices' using errcode = '22023'; end if;
    v_cents := (v_item ->> 'price_cents')::numeric;
    if v_cents < 0 or v_cents > 1000000 or v_cents <> trunc(v_cents) then
      raise exception 'bad_prices' using errcode = '22023';
    end if;
    if v_item ? 'quantity' and jsonb_typeof(v_item -> 'quantity') <> 'null' then
      if jsonb_typeof(v_item -> 'quantity') <> 'number' then raise exception 'bad_prices' using errcode = '22023'; end if;
      v_qty := (v_item ->> 'quantity')::numeric;
      if v_qty < 1 or v_qty > 10000 or v_qty <> trunc(v_qty) then raise exception 'bad_prices' using errcode = '22023'; end if;
    else
      v_qty := null;
    end if;
    v_seen := v_seen || v_id;
    v_out := v_out || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
      'id', v_id, 'label', v_label, 'quantity', v_qty, 'price_cents', v_cents::integer)));
  end loop;
  return v_out;
end $$;
revoke all on function public._admin_validate_product_prices(jsonb) from public, anon, authenticated;

-- Seed: Errol's locked free NYC beta state. Every product OFF. ON CONFLICT DO NOTHING keeps admin edits.
insert into public.admin_product_configs
  (key, label, description, category, is_enabled, prices, billing_period, included_super_interests, sort_order)
values
  ('paywall', 'Subscription paywall', 'Master gate for paid renter plans and paywall prompts.', 'gate', false,
   '[]'::jsonb, null, null, 10),
  ('renter_profile_boost', 'Renter profile boost', 'Paid boost that lifts a renter profile in discovery.', 'boost', false,
   '[{"id":"quick","label":"24 hours","price_cents":199},{"id":"standard","label":"3 days","price_cents":399},{"id":"extended","label":"7 days","price_cents":599}]'::jsonb,
   'one_time', null, 20),
  ('host_listing_boost', 'Host listing boost', 'Paid boost that lifts a host listing in search.', 'boost', false,
   '[{"id":"quick","label":"24 hours","price_cents":299},{"id":"standard","label":"3 days","price_cents":499},{"id":"extended","label":"7 days","price_cents":799}]'::jsonb,
   'one_time', null, 30),
  ('pass_24h', '24-Hour Pass', 'One-time 24-hour access pass for renters.', 'addon', false,
   '[{"id":"pass","label":"24-hour pass","price_cents":299}]'::jsonb, 'one_time', null, 40),
  ('message_credits', 'Message credits', 'Paid message credit packs.', 'addon', false,
   '[{"id":"mc_1","label":"1 credit","quantity":1,"price_cents":99},{"id":"mc_3","label":"3 credits","quantity":3,"price_cents":199},{"id":"mc_10","label":"10 credits","quantity":10,"price_cents":499}]'::jsonb,
   'one_time', null, 50),
  ('super_interest_packs', 'Super Interest packs', 'Paid Super Interest packs (never expire).', 'addon', false,
   '[{"id":"si_1","label":"1 Super Interest","quantity":1,"price_cents":99},{"id":"si_3","label":"3 Super Interests","quantity":3,"price_cents":199},{"id":"si_10","label":"10 Super Interests","quantity":10,"price_cents":499}]'::jsonb,
   'one_time', null, 60),
  ('renter_plus', 'Renter Plus', 'Monthly renter subscription. Includes 2 Super Interests a month.', 'subscription', false,
   '[{"id":"monthly","label":"Monthly","price_cents":1499}]'::jsonb, 'month', 2, 70),
  ('renter_elite', 'Renter Elite', 'Monthly renter subscription. Includes 5 Super Interests a month.', 'subscription', false,
   '[{"id":"monthly","label":"Monthly","price_cents":2999}]'::jsonb, 'month', 5, 80)
on conflict (key) do nothing;

create or replace function public.admin_list_product_configs() returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_rows jsonb;
begin
  perform public.require_admin_role(array['super_admin', 'moderator', 'support', 'read_only'], false);
  select coalesce(jsonb_agg(jsonb_build_object(
      'key', c.key, 'label', c.label, 'description', c.description, 'category', c.category,
      'is_enabled', c.is_enabled, 'prices', c.prices, 'billing_period', c.billing_period,
      'included_super_interests', c.included_super_interests, 'sort_order', c.sort_order,
      'updated_at', c.updated_at, 'updated_by', c.updated_by,
      'updated_by_email', (select au.email from auth.users au where au.id = c.updated_by)
    ) order by c.sort_order, c.key), '[]'::jsonb)
    into v_rows
    from public.admin_product_configs c;
  return jsonb_build_object('rows', v_rows);
end $$;

-- Update ON/OFF and/or prices for one product.
--   p_is_enabled null  -> leave unchanged;  p_prices null -> leave unchanged.
--   Turning a product ON requires p_confirm_enable = true (server-side confirmation).
--   p_reason is required (>= 3 chars) and written to the append-only audit log.
create or replace function public.admin_update_product_config(
  p_key text,
  p_is_enabled boolean default null,
  p_prices jsonb default null,
  p_reason text default null,
  p_confirm_enable boolean default false
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := (select auth.uid());
  v_before public.admin_product_configs%rowtype;
  v_after public.admin_product_configs%rowtype;
  v_prices jsonb;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  perform public.require_admin_role(array['super_admin'], true);
  if v_reason is null or char_length(v_reason) < 3 then raise exception 'reason_required' using errcode = '22023'; end if;
  if p_is_enabled is null and p_prices is null then raise exception 'bad_value' using errcode = '22023'; end if;

  select * into v_before from public.admin_product_configs where key = p_key for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;

  if p_prices is not null then
    v_prices := public._admin_validate_product_prices(p_prices);
    -- Products that have price tiers must keep the same tier ids (no adding/removing SKUs from the UI).
    if jsonb_array_length(v_before.prices) <> jsonb_array_length(v_prices)
       or exists (
         select 1 from jsonb_array_elements(v_before.prices) b
          where not exists (select 1 from jsonb_array_elements(v_prices) n where n ->> 'id' = b ->> 'id')
       ) then
      raise exception 'bad_prices' using errcode = '22023';
    end if;
  else
    v_prices := v_before.prices;
  end if;

  if p_is_enabled is true and v_before.is_enabled is false and coalesce(p_confirm_enable, false) is not true then
    raise exception 'confirm_required' using errcode = '22023';
  end if;
  -- A paid product cannot be turned on with no price tiers configured, except pure gates.
  if p_is_enabled is true and v_before.category <> 'gate' and jsonb_array_length(v_prices) = 0 then
    raise exception 'bad_prices' using errcode = '22023';
  end if;

  update public.admin_product_configs
     set is_enabled = coalesce(p_is_enabled, is_enabled),
         prices = v_prices,
         updated_at = now(),
         updated_by = v_uid
   where key = p_key
   returning * into v_after;

  perform public._admin_audit(
    'product_config.update', 'admin_product_configs', p_key, v_reason,
    jsonb_build_object('is_enabled', v_before.is_enabled, 'prices', v_before.prices),
    jsonb_build_object('is_enabled', v_after.is_enabled, 'prices', v_after.prices),
    null);
  return to_jsonb(v_after);
end $$;

revoke all on function public.admin_list_product_configs() from public, anon;
grant execute on function public.admin_list_product_configs() to authenticated;
revoke all on function public.admin_update_product_config(text, boolean, jsonb, text, boolean) from public, anon;
grant execute on function public.admin_update_product_config(text, boolean, jsonb, text, boolean) to authenticated;

-- ============================================================================
-- 2. OUTBOUND RESEND SUPPORT TICKET REPLIES
-- ============================================================================

alter table public.support_ticket_replies
  add column if not exists recipient_email text,
  add column if not exists subject text,
  add column if not exists resend_message_id text,
  add column if not exists delivery_error text,
  add column if not exists sent_at timestamptz;

alter table public.support_ticket_replies drop constraint if exists support_ticket_replies_delivery_status_check;
alter table public.support_ticket_replies add constraint support_ticket_replies_delivery_status_check
  check (delivery_status in ('sent_in_app', 'pending_email', 'sent_email', 'failed_email'));

create index if not exists idx_support_ticket_replies_resend
  on public.support_ticket_replies (resend_message_id) where resend_message_id is not null;

-- Records the outcome of an outbound email reply. Callable ONLY by the service role (the
-- admin-reply-ticket Edge Function), which has already verified the caller's JWT and admin role.
--   p_reply_id null  -> insert a new reply row
--   p_reply_id set   -> update an existing 'pending_email' / 'failed_email' reply (retry)
create or replace function public.admin_record_ticket_email_reply(
  p_ticket_id uuid,
  p_actor_id uuid,
  p_body text,
  p_recipient_email text,
  p_subject text,
  p_delivery_status text,
  p_resend_message_id text default null,
  p_delivery_error text default null,
  p_reply_id uuid default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_body text := nullif(btrim(coalesce(p_body, '')), '');
  v_role text;
  v_row public.support_ticket_replies%rowtype;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_delivery_status not in ('sent_email', 'failed_email') then
    raise exception 'bad_status' using errcode = '22023';
  end if;
  if p_delivery_status = 'sent_email' and nullif(btrim(coalesce(p_resend_message_id, '')), '') is null then
    raise exception 'bad_value' using errcode = '22023';
  end if;
  if v_body is null or char_length(v_body) > 4000 then raise exception 'bad_value' using errcode = '22023'; end if;

  select case when a.role = 'admin' then 'super_admin' else a.role end into v_role
    from public.admin_users a where a.user_id = p_actor_id;
  if v_role is null or v_role not in ('super_admin', 'moderator', 'support') then
    raise exception 'insufficient_role' using errcode = '42501';
  end if;
  if not exists (select 1 from public.support_tickets t where t.id = p_ticket_id) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;

  if p_reply_id is null then
    insert into public.support_ticket_replies
      (ticket_id, author_id, body, delivery_status, recipient_email, subject, resend_message_id, delivery_error, sent_at)
    values
      (p_ticket_id, p_actor_id, v_body, p_delivery_status, left(p_recipient_email, 320), left(p_subject, 200),
       p_resend_message_id, left(p_delivery_error, 500), case when p_delivery_status = 'sent_email' then now() end)
    returning * into v_row;
  else
    update public.support_ticket_replies
       set delivery_status = p_delivery_status,
           recipient_email = left(p_recipient_email, 320),
           subject = left(p_subject, 200),
           resend_message_id = p_resend_message_id,
           delivery_error = left(p_delivery_error, 500),
           sent_at = case when p_delivery_status = 'sent_email' then now() else sent_at end
     where id = p_reply_id and ticket_id = p_ticket_id
       and delivery_status in ('pending_email', 'failed_email')
    returning * into v_row;
    if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  end if;

  if p_delivery_status = 'sent_email' then
    update public.support_tickets
       set status = case when status = 'resolved' then status else 'waiting' end,
           last_reply_at = now(), updated_at = now()
     where id = p_ticket_id;
  end if;

  insert into public.admin_audit_log (actor_id, actor_role, action, target_type, target_id, reason, before_state, after_state, meta)
  values (p_actor_id, v_role, 'ticket.email_reply', 'support_tickets', p_ticket_id::text, null, null,
          jsonb_build_object('reply_id', v_row.id, 'delivery_status', p_delivery_status),
          jsonb_build_object('resend_message_id', p_resend_message_id, 'recipient_email', left(p_recipient_email, 320),
                             'delivery_error', left(p_delivery_error, 500), 'via', 'admin-reply-ticket'));
  return to_jsonb(v_row);
end $$;

revoke all on function public.admin_record_ticket_email_reply(uuid, uuid, text, text, text, text, text, text, uuid) from public, anon, authenticated;
grant execute on function public.admin_record_ticket_email_reply(uuid, uuid, text, text, text, text, text, text, uuid) to service_role;

-- Ticket detail now includes the email delivery metadata on each reply.
create or replace function public.admin_get_support_ticket(p_ticket_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_t record;
  v_user jsonb;
  v_source_body text;
  v_messages jsonb := '[]'::jsonb;
  v_notes jsonb;
  v_replies jsonb;
begin
  perform public.require_admin_role(array['super_admin', 'moderator', 'support', 'read_only'], false);
  select * into v_t from public.support_tickets where id = p_ticket_id;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;

  if v_t.user_id is not null then
    select jsonb_build_object(
      'id', u.id, 'full_name', u.full_name, 'email', u.email, 'role', u.role,
      'status', u.status, 'account_restricted', u.account_restricted,
      'is_deleted', u.is_deleted, 'created_at', u.created_at,
      'email_confirmed_at', au.email_confirmed_at
    ) into v_user
      from public.users u
      left join auth.users au on au.id = u.id
     where u.id = v_t.user_id;
  end if;

  if v_t.source = 'contact_form' then
    select c.message into v_source_body from public.contact_messages c where c.id = v_t.source_id;
  else
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', m.id, 'sender_id', m.sender_id, 'content', m.content, 'created_at', m.created_at,
      'is_support', m.sender_id = '00000000-0000-0000-0000-000000000001'::uuid
    ) order by m.created_at asc), '[]'::jsonb) into v_messages
      from public.messages m where m.match_id = v_t.source_id;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', n.id, 'body', n.body, 'created_at', n.created_at, 'author_id', n.author_id,
    'author_email', (select au.email from auth.users au where au.id = n.author_id)
  ) order by n.created_at asc), '[]'::jsonb) into v_notes
    from public.support_ticket_notes n where n.ticket_id = p_ticket_id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', r.id, 'body', r.body, 'delivery_status', r.delivery_status, 'created_at', r.created_at,
    'author_id', r.author_id,
    'author_email', (select au.email from auth.users au where au.id = r.author_id),
    'recipient_email', r.recipient_email, 'subject', r.subject,
    'resend_message_id', r.resend_message_id, 'delivery_error', r.delivery_error, 'sent_at', r.sent_at
  ) order by r.created_at asc), '[]'::jsonb) into v_replies
    from public.support_ticket_replies r where r.ticket_id = p_ticket_id;

  perform public._admin_audit('ticket.view', 'support_tickets', p_ticket_id::text, null, null, null, null);
  return jsonb_build_object(
    'ticket', to_jsonb(v_t) || jsonb_build_object('age_hours', extract(epoch from (now() - v_t.created_at)) / 3600.0),
    'user', v_user,
    'source_message', v_source_body,
    'thread_messages', v_messages,
    'notes', v_notes,
    'replies', v_replies
  );
end $$;
revoke all on function public.admin_get_support_ticket(uuid) from public, anon;
grant execute on function public.admin_get_support_ticket(uuid) to authenticated;

-- ============================================================================
-- 3. REMAINING LEGACY ADMIN RLS POLICIES -> public.admin_users (via private.has_admin_role)
--    Live pg_policies on lnjupgvvsbdooomvdjho checked read-only on Dec 25, 2026:
--    9 policies on 7 tables still used "users.role = 'admin'".
-- ============================================================================

-- promotions (ALL)
drop policy if exists "Admins can manage promotions" on public.promotions;
create policy "Admins can manage promotions" on public.promotions
  for all to authenticated
  using (private.has_admin_role((select auth.uid()), array['super_admin']))
  with check (private.has_admin_role((select auth.uid()), array['super_admin']));
drop policy if exists "Staff can read promotions" on public.promotions;
create policy "Staff can read promotions" on public.promotions
  for select to authenticated
  using (private.has_admin_role((select auth.uid()), array['super_admin', 'moderator', 'support', 'read_only']));

-- promo_codes (ALL)
drop policy if exists "Admins can manage promo codes" on public.promo_codes;
create policy "Admins can manage promo codes" on public.promo_codes
  for all to authenticated
  using (private.has_admin_role((select auth.uid()), array['super_admin']))
  with check (private.has_admin_role((select auth.uid()), array['super_admin']));
drop policy if exists "Staff can read promo codes" on public.promo_codes;
create policy "Staff can read promo codes" on public.promo_codes
  for select to authenticated
  using (private.has_admin_role((select auth.uid()), array['super_admin', 'moderator', 'support', 'read_only']));

-- promo_code_redemptions (ALL)
drop policy if exists "Admins can manage redemptions" on public.promo_code_redemptions;
create policy "Admins can manage redemptions" on public.promo_code_redemptions
  for all to authenticated
  using (private.has_admin_role((select auth.uid()), array['super_admin']))
  with check (private.has_admin_role((select auth.uid()), array['super_admin']));
drop policy if exists "Staff can read redemptions" on public.promo_code_redemptions;
create policy "Staff can read redemptions" on public.promo_code_redemptions
  for select to authenticated
  using (private.has_admin_role((select auth.uid()), array['super_admin', 'moderator', 'support', 'read_only']));

-- marketing_contact_inquiries (SELECT + UPDATE)
drop policy if exists "marketing_contact_inquiries admin read" on public.marketing_contact_inquiries;
create policy "marketing_contact_inquiries admin read" on public.marketing_contact_inquiries
  for select to authenticated
  using (private.has_admin_role((select auth.uid()), array['super_admin', 'moderator', 'support', 'read_only']));
drop policy if exists "marketing_contact_inquiries admin update" on public.marketing_contact_inquiries;
create policy "marketing_contact_inquiries admin update" on public.marketing_contact_inquiries
  for update to authenticated
  using (private.has_admin_role((select auth.uid()), array['super_admin', 'moderator', 'support']))
  with check (private.has_admin_role((select auth.uid()), array['super_admin', 'moderator', 'support']));

-- marketing_sms_requests (SELECT)
drop policy if exists "marketing_sms_requests admin read" on public.marketing_sms_requests;
create policy "marketing_sms_requests admin read" on public.marketing_sms_requests
  for select to authenticated
  using (private.has_admin_role((select auth.uid()), array['super_admin', 'moderator', 'support', 'read_only']));

-- affiliate_payout_summary_emails (SELECT)
drop policy if exists "affiliate_payout_summary_emails_admin_select" on public.affiliate_payout_summary_emails;
create policy "affiliate_payout_summary_emails_admin_select" on public.affiliate_payout_summary_emails
  for select to public
  using (private.has_admin_role((select auth.uid()), array['super_admin', 'moderator', 'support', 'read_only']));

-- affiliate_payout_voids (SELECT + INSERT; service_role branch preserved)
drop policy if exists "affiliate_payout_voids_admin_read" on public.affiliate_payout_voids;
create policy "affiliate_payout_voids_admin_read" on public.affiliate_payout_voids
  for select to public
  using (private.has_admin_role((select auth.uid()), array['super_admin', 'moderator', 'support', 'read_only'])
         or auth.role() = 'service_role');
drop policy if exists "affiliate_payout_voids_admin_insert" on public.affiliate_payout_voids;
create policy "affiliate_payout_voids_admin_insert" on public.affiliate_payout_voids
  for insert to public
  with check (private.has_admin_role((select auth.uid()), array['super_admin'])
              or auth.role() = 'service_role');

commit;
