-- Rollback: 20261225140000_admin_phase2_products_ticket_email_legacy_rls.rollback.sql
-- STATUS: LOCAL DRAFT ONLY. DO NOT RUN WITHOUT EXPLICIT APPROVAL.
-- Reverses Admin Dashboard Phase 2. Restores the 9 legacy admin policies exactly as they were
-- live on lnjupgvvsbdooomvdjho on Dec 25, 2026 (users.role = 'admin' checks), drops the Phase 2
-- product catalog and email-reply RPCs, and restores the Phase 1 admin_get_support_ticket.

begin;

-- 3. Restore legacy admin policies (exact live definitions before Phase 2)
drop policy if exists "Staff can read promotions" on public.promotions;
drop policy if exists "Admins can manage promotions" on public.promotions;
create policy "Admins can manage promotions" on public.promotions
  for all to public
  using (exists (select 1 from public.users where users.id = auth.uid() and users.role = 'admin'::text));

drop policy if exists "Staff can read promo codes" on public.promo_codes;
drop policy if exists "Admins can manage promo codes" on public.promo_codes;
create policy "Admins can manage promo codes" on public.promo_codes
  for all to public
  using (exists (select 1 from public.users where users.id = auth.uid() and users.role = 'admin'::text));

drop policy if exists "Staff can read redemptions" on public.promo_code_redemptions;
drop policy if exists "Admins can manage redemptions" on public.promo_code_redemptions;
create policy "Admins can manage redemptions" on public.promo_code_redemptions
  for all to public
  using (exists (select 1 from public.users where users.id = auth.uid() and users.role = 'admin'::text));

drop policy if exists "marketing_contact_inquiries admin read" on public.marketing_contact_inquiries;
create policy "marketing_contact_inquiries admin read" on public.marketing_contact_inquiries
  for select to authenticated
  using (exists (select 1 from public.users u where u.id = auth.uid() and u.role = 'admin'::text));
drop policy if exists "marketing_contact_inquiries admin update" on public.marketing_contact_inquiries;
create policy "marketing_contact_inquiries admin update" on public.marketing_contact_inquiries
  for update to authenticated
  using (exists (select 1 from public.users u where u.id = auth.uid() and u.role = 'admin'::text))
  with check (exists (select 1 from public.users u where u.id = auth.uid() and u.role = 'admin'::text));

drop policy if exists "marketing_sms_requests admin read" on public.marketing_sms_requests;
create policy "marketing_sms_requests admin read" on public.marketing_sms_requests
  for select to authenticated
  using (exists (select 1 from public.users u where u.id = auth.uid() and u.role = 'admin'::text));

drop policy if exists "affiliate_payout_summary_emails_admin_select" on public.affiliate_payout_summary_emails;
create policy "affiliate_payout_summary_emails_admin_select" on public.affiliate_payout_summary_emails
  for select to public
  using (exists (select 1 from public.users where users.id = auth.uid() and users.role = 'admin'::text));

drop policy if exists "affiliate_payout_voids_admin_read" on public.affiliate_payout_voids;
create policy "affiliate_payout_voids_admin_read" on public.affiliate_payout_voids
  for select to public
  using ((exists (select 1 from public.users u where u.id = auth.uid() and u.role = 'admin'::text)) or auth.role() = 'service_role'::text);
drop policy if exists "affiliate_payout_voids_admin_insert" on public.affiliate_payout_voids;
create policy "affiliate_payout_voids_admin_insert" on public.affiliate_payout_voids
  for insert to public
  with check ((exists (select 1 from public.users u where u.id = auth.uid() and u.role = 'admin'::text)) or auth.role() = 'service_role'::text);

-- 2. Ticket email replies
drop function if exists public.admin_record_ticket_email_reply(uuid, uuid, text, text, text, text, text, text, uuid);

-- Restore Phase 1 admin_get_support_ticket (without email delivery metadata).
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
    'author_email', (select au.email from auth.users au where au.id = r.author_id)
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

-- Map Phase 2 delivery states back to the Phase 1 vocabulary before restoring the old CHECK.
update public.support_ticket_replies set delivery_status = 'pending_email' where delivery_status in ('sent_email', 'failed_email');
alter table public.support_ticket_replies drop constraint if exists support_ticket_replies_delivery_status_check;
alter table public.support_ticket_replies add constraint support_ticket_replies_delivery_status_check
  check (delivery_status in ('sent_in_app', 'pending_email'));
drop index if exists public.idx_support_ticket_replies_resend;
alter table public.support_ticket_replies
  drop column if exists recipient_email,
  drop column if exists subject,
  drop column if exists resend_message_id,
  drop column if exists delivery_error,
  drop column if exists sent_at;

-- 1. Products & Pricing
drop function if exists public.admin_update_product_config(text, boolean, jsonb, text, boolean);
drop function if exists public.admin_list_product_configs();
drop function if exists public._admin_validate_product_prices(jsonb);
drop table if exists public.admin_product_configs;

commit;
