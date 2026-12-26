import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  LOCKED_BETA_PRODUCT_DEFAULTS, buildPricesFromDrafts, centsToDollarInput, countEnabledProducts,
  formatCentsUsd, parseDollarsToCents, planProductChange, summarizePrices, validateChangeReason,
  validatePriceTiers, AdminProductConfig,
} from '../utils/adminProductConfig';
import {
  aalFromJwt, authorizeTicketReply, buildTicketReplyEmail, defaultReplySubject, escapeHtml,
  hasHeaderInjection, interpretResendResponse, isValidEmailAddress, ticketRecipient,
  validateTicketReplyPayload, TicketForReply,
} from '../supabase/functions/_shared/adminTicketReply';
import { canAccessTab, canMutate } from '../utils/adminPermissions';

const root = path.resolve(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');
const MIG = 'supabase/migrations/20261225140000_admin_phase2_products_ticket_email_legacy_rls.sql';
const RB = 'supabase/migrations/rollbacks/20261225140000_admin_phase2_products_ticket_email_legacy_rls.rollback.sql';
const fwd = read(MIG);
const rb = read(RB);

const product = (over: Partial<AdminProductConfig> = {}): AdminProductConfig => ({
  key: 'renter_profile_boost', label: 'Renter profile boost', description: '', category: 'boost', is_enabled: false,
  prices: [{ id: 'quick', label: '24 hours', price_cents: 199 }, { id: 'standard', label: '3 days', price_cents: 399 }],
  billing_period: 'one_time', included_super_interests: null, sort_order: 20,
  updated_at: '2026-12-25T00:00:00Z', updated_by: null, updated_by_email: null, ...over,
});

describe('Products & Pricing helpers', () => {
  it('locks the beta defaults: 8 products, all OFF, with Errol\'s prices', () => {
    expect(LOCKED_BETA_PRODUCT_DEFAULTS.map((p) => p.key)).toEqual([
      'paywall', 'renter_profile_boost', 'host_listing_boost', 'pass_24h', 'message_credits',
      'super_interest_packs', 'renter_plus', 'renter_elite',
    ]);
    expect(LOCKED_BETA_PRODUCT_DEFAULTS.every((p) => p.is_enabled === false)).toBe(true);
    const by = Object.fromEntries(LOCKED_BETA_PRODUCT_DEFAULTS.map((p) => [p.key, p]));
    expect(by.renter_profile_boost.prices.map((t) => t.price_cents)).toEqual([199, 399, 599]);
    expect(by.host_listing_boost.prices.map((t) => t.price_cents)).toEqual([299, 499, 799]);
    expect(by.super_interest_packs.prices.map((t) => [t.quantity, t.price_cents])).toEqual([[1, 99], [3, 199], [10, 499]]);
    expect(by.renter_plus.prices[0].price_cents).toBe(1499);
    expect(by.renter_plus.included_super_interests).toBe(2);
    expect(by.renter_elite.prices[0].price_cents).toBe(2999);
    expect(by.renter_elite.included_super_interests).toBe(5);
  });

  it('parses dollar input into non-negative integer cents', () => {
    expect(parseDollarsToCents('1.99')).toEqual({ ok: true, cents: 199 });
    expect(parseDollarsToCents('$4.99')).toEqual({ ok: true, cents: 499 });
    expect(parseDollarsToCents('2')).toEqual({ ok: true, cents: 200 });
    expect(parseDollarsToCents('0.5')).toEqual({ ok: true, cents: 50 });
    expect(parseDollarsToCents('0')).toEqual({ ok: true, cents: 0 });
    for (const bad of ['-1', '-0.01', '1.999', 'abc', '', '1,99', '1e3', '10000.01']) {
      expect(parseDollarsToCents(bad).ok, bad).toBe(false);
    }
  });

  it('formats and summarizes prices', () => {
    expect(formatCentsUsd(199)).toBe('$1.99');
    expect(centsToDollarInput(2999)).toBe('29.99');
    expect(summarizePrices({ prices: product().prices, billing_period: 'one_time' })).toBe('$1.99 / $3.99');
    expect(summarizePrices({ prices: [{ id: 'monthly', label: 'Monthly', price_cents: 1499 }], billing_period: 'month' })).toBe('$14.99/mo');
    expect(summarizePrices({ prices: [], billing_period: null })).toBe('No price');
  });

  it('validates price tiers like the server', () => {
    expect(validatePriceTiers([{ id: 'a', label: 'A', price_cents: 0 }]).ok).toBe(true);
    expect(validatePriceTiers([{ id: 'a', label: 'A', price_cents: -1 }]).ok).toBe(false);
    expect(validatePriceTiers([{ id: 'a', label: 'A', price_cents: 1.5 }]).ok).toBe(false);
    expect(validatePriceTiers([{ id: 'a', label: 'A', price_cents: 1_000_001 }]).ok).toBe(false);
    expect(validatePriceTiers([{ id: 'a', label: 'A', price_cents: 1 }, { id: 'a', label: 'B', price_cents: 2 }]).ok).toBe(false);
    expect(validatePriceTiers('nope').ok).toBe(false);
  });

  it('builds price updates from drafts and detects changes', () => {
    const p = product();
    const same = buildPricesFromDrafts(p.prices, { quick: '1.99', standard: '3.99' });
    expect(same.ok && same.changed).toBe(false);
    const changed = buildPricesFromDrafts(p.prices, { quick: '2.49', standard: '3.99' });
    expect(changed.ok && changed.changed).toBe(true);
    if (changed.ok) expect(changed.prices[0].price_cents).toBe(249);
    const bad = buildPricesFromDrafts(p.prices, { quick: '-2' });
    expect(bad.ok).toBe(false);
  });

  it('plans toggles and flags enabling paid features for confirmation', () => {
    const p = product();
    const on = planProductChange(p, { toggleTo: true });
    expect(on.ok && on.plan.enabling).toBe(true);
    const off = planProductChange(product({ is_enabled: true }), { toggleTo: false });
    expect(off.ok && off.plan.disabling && !off.plan.enabling).toBe(true);
    expect(planProductChange(p, { toggleTo: false }).ok).toBe(false); // nothing changed
    expect(planProductChange(p, { priceDrafts: { quick: '1.99', standard: '3.99' } }).ok).toBe(false);
    const priceOnly = planProductChange(p, { priceDrafts: { quick: '2.99' } });
    expect(priceOnly.ok && priceOnly.plan.nextPrices !== null && !priceOnly.plan.enabling).toBe(true);
  });

  it('requires a reason and counts enabled products', () => {
    expect(validateChangeReason('  ').ok).toBe(false);
    expect(validateChangeReason('ok').ok).toBe(false);
    expect(validateChangeReason('beta stays free')).toEqual({ ok: true, reason: 'beta stays free' });
    expect(countEnabledProducts([{ is_enabled: false }, { is_enabled: true }])).toBe(1);
  });

  it('shows the Products & Pricing tab to Master Admin and read-only, and only Master Admin can write flags', () => {
    expect(canAccessTab('super_admin', 'products')).toBe(true);
    expect(canAccessTab('read_only', 'products')).toBe(true);
    expect(canAccessTab('support', 'products')).toBe(false);
    expect(canAccessTab('moderator', 'products')).toBe(false);
    expect(canMutate('super_admin', 'flag.write')).toBe(true);
    expect(canMutate('read_only', 'flag.write')).toBe(false);
    const ui = read('screens/web/admin/AdminProductsPricingTab.tsx');
    expect(ui).toContain('#111111');
    expect(ui).toContain('palette.coral');
    expect(ui).toContain('confirmEnable');
    expect(read('screens/web/admin/WebAdminConsoleScreen.tsx')).toContain('AdminProductsPricingTab');
  });
});

const ticket = (over: Partial<TicketForReply> = {}): TicketForReply => ({
  id: '11111111-1111-4111-8111-111111111111', ticket_number: 42, source: 'contact_form',
  subject: 'Cannot log in', contact_email: 'Person@Example.com', ...over,
});

describe('Outbound ticket reply validation & auth guard', () => {
  it('allows write-capable admin roles and refuses read-only, unknown, and signed-out callers', () => {
    expect(authorizeTicketReply('u', { role: 'super_admin' }).ok).toBe(true);
    expect(authorizeTicketReply('u', { role: 'admin' }).ok).toBe(true);
    expect(authorizeTicketReply('u', { role: 'moderator' }).ok).toBe(true);
    expect(authorizeTicketReply('u', { role: 'support' }).ok).toBe(true);
    const ro = authorizeTicketReply('u', { role: 'read_only' });
    expect(ro.ok).toBe(false);
    if (!ro.ok) expect(ro.error).toBe('read_only_admin');
    expect(authorizeTicketReply('u', null).ok).toBe(false);
    expect(authorizeTicketReply('u', { role: 'renter' }).ok).toBe(false);
    expect(authorizeTicketReply(null, { role: 'super_admin' }).ok).toBe(false);
  });

  it('requires aal2 when the admin has MFA enrolled', () => {
    expect(authorizeTicketReply('u', { role: 'support' }, { mfaEnrolled: true, aal: 'aal1' }).ok).toBe(false);
    expect(authorizeTicketReply('u', { role: 'support' }, { mfaEnrolled: true, aal: 'aal2' }).ok).toBe(true);
    const payload = Buffer.from(JSON.stringify({ aal: 'aal2' })).toString('base64url');
    expect(aalFromJwt('h.' + payload + '.s')).toBe('aal2');
    expect(aalFromJwt('garbage')).toBe(null);
  });

  it('validates email addresses and rejects header injection', () => {
    expect(isValidEmailAddress('person@example.com')).toBe(true);
    for (const bad of ['a@b', 'a b@example.com', 'a@example.com\r\nBcc: x@example.com', 'a@example.com, b@example.com', 'Name <a@example.com>', '']) {
      expect(isValidEmailAddress(bad), bad).toBe(false);
    }
    expect(hasHeaderInjection('Hello\nBcc: x')).toBe(true);
  });

  it('accepts a valid reply and derives recipient and default subject from the ticket', () => {
    const t = ticket();
    const r = validateTicketReplyPayload({ ticket_id: t.id, body: 'Hi there' }, t);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.recipient).toBe('person@example.com');
      expect(r.value.subject).toBe('Re: Cannot log in [#42]');
      expect(r.value.replyId).toBe(null);
    }
    expect(defaultReplySubject({ subject: 'Re: Already', ticket_number: 7 })).toBe('Re: Already [#7]');
    expect(ticketRecipient(ticket({ contact_email: null, user_email: 'u@example.com' }))).toBe('u@example.com');
  });

  it('rejects empty bodies, bad ids, injected subjects, and mismatched recipients', () => {
    const t = ticket();
    const cases: [any, string][] = [
      [{ ticket_id: t.id, body: '   ' }, 'empty_body'],
      [{ ticket_id: t.id, body: 'x'.repeat(4001) }, 'body_too_long'],
      [{ ticket_id: 'nope', body: 'hi' }, 'bad_ticket_id'],
      [{ ticket_id: t.id, body: 'hi', subject: 'Hi\r\nBcc: evil@example.com' }, 'bad_subject'],
      [{ ticket_id: t.id, body: 'hi', recipient_email: 'other@example.com' }, 'recipient_mismatch'],
      [{ ticket_id: t.id, body: 'hi', recipient_email: 'bad' }, 'bad_recipient'],
      [{ ticket_id: t.id, body: 'hi', reply_id: 'zz' }, 'bad_reply_id'],
    ];
    for (const [input, code] of cases) {
      const r = validateTicketReplyPayload(input, t);
      expect(r.ok, code).toBe(false);
      if (!r.ok) expect(r.error).toBe(code);
    }
    const missing = validateTicketReplyPayload({ ticket_id: t.id, body: 'hi' }, null);
    expect(!missing.ok && missing.status).toBe(404);
    const noEmail = validateTicketReplyPayload({ ticket_id: t.id, body: 'hi' }, ticket({ contact_email: null }));
    expect(!noEmail.ok && noEmail.error).toBe('no_recipient');
  });

  it('escapes HTML in the email body', () => {
    expect(escapeHtml('<b>&"\'</b>')).toBe('&lt;b&gt;&amp;&quot;&#39;&lt;/b&gt;');
    const m = buildTicketReplyEmail('<script>x</script>\nline2', 42);
    expect(m.html).not.toContain('<script>');
    expect(m.html).toContain('<br>');
    expect(m.text).toContain('Ticket #42');
  });

  it('only treats a 2xx Resend response with an id as sent', () => {
    expect(interpretResendResponse(200, { id: 'abc' })).toEqual({ ok: true, id: 'abc' });
    expect(interpretResendResponse(200, {}).ok).toBe(false);
    expect(interpretResendResponse(422, { message: 'domain not verified' }).ok).toBe(false);
    expect(interpretResendResponse(500, null).ok).toBe(false);
  });

  it('edge function checks JWT, admin_users, uses RESEND_API_KEY, and records failures honestly', () => {
    const fn = read('supabase/functions/admin-reply-ticket/index.ts');
    expect(fn).toContain('auth.getUser(token)');
    expect(fn).toContain(".from('admin_users')");
    expect(fn).toContain("Deno.env.get('RESEND_API_KEY')");
    expect(fn).toContain("reply_to: TICKET_REPLY_TO_SUPPORT");
    expect(fn).toContain("'failed_email'");
    expect(fn).toContain('admin_record_ticket_email_reply');
    expect(fn).not.toMatch(/@[a-z]+\.(com|io)'\s*===?|email\s*===\s*'/i);
    const ui = read('screens/web/admin/AdminInboxTab.tsx');
    expect(ui).toContain('sendTicketEmailReply');
    expect(ui).toContain('Send email reply');
    expect(ui).toContain('SENT BY EMAIL');
  });
});

describe('Phase 2 migration SQL sanity', () => {
  const stripComments = (s: string) => s.split('\n').filter((l) => !l.trim().startsWith('--')).join('\n');
  const code = stripComments(fwd);

  it('has no hardcoded admin emails', () => {
    expect(code).not.toMatch(/@[a-z0-9-]+\.(com|io|net)/i);
    expect(code).not.toMatch(/email\s*=\s*'/i);
  });

  it('guards product RPCs with admin_users-backed role checks', () => {
    expect(code).toContain('create table if not exists public.admin_product_configs');
    expect(code).toMatch(/admin_list_product_configs[\s\S]*require_admin_role/);
    expect(code).toMatch(/admin_update_product_config[\s\S]*require_admin_role\(array\['super_admin'\], true\)/);
    expect(code).toContain("'product_config.update'");
    expect(code).toContain('updated_by = v_uid');
    expect(code).toMatch(/revoke all on function public\.admin_update_product_config/);
  });

  it('seeds every paid product OFF and idempotently', () => {
    const seed = code.slice(code.indexOf('insert into public.admin_product_configs'), code.indexOf('on conflict (key) do nothing'));
    for (const k of ['paywall', 'renter_profile_boost', 'host_listing_boost', 'pass_24h', 'message_credits', 'super_interest_packs', 'renter_plus', 'renter_elite']) {
      expect(seed).toContain("'" + k + "'");
    }
    expect(seed).not.toMatch(/, true,/);
    expect((seed.match(/, false,/g) || []).length).toBe(8);
    for (const c of ['199', '399', '599', '299', '499', '799', '99', '1499', '2999']) expect(seed).toContain('"price_cents":' + c);
    expect(code).toContain('on conflict (key) do nothing');
    expect(code).toContain('confirm_required');
  });

  it('migrates all 9 legacy admin policies on the 7 tables to admin_users helpers', () => {
    const tables = ['promotions', 'promo_codes', 'promo_code_redemptions', 'marketing_contact_inquiries', 'marketing_sms_requests', 'affiliate_payout_summary_emails', 'affiliate_payout_voids'];
    for (const t of tables) expect(code).toContain('on public.' + t);
    const legacyCreated = code.match(/create policy[\s\S]*?;/g)!.filter((p) => /users\.role\s*=\s*'admin'|u\.role\s*=\s*'admin'/.test(p));
    expect(legacyCreated).toEqual([]);
    expect((code.match(/private\.has_admin_role/g) || []).length).toBeGreaterThanOrEqual(9);
    for (const pol of ['Admins can manage promotions', 'Admins can manage promo codes', 'Admins can manage redemptions',
      'marketing_contact_inquiries admin read', 'marketing_contact_inquiries admin update', 'marketing_sms_requests admin read',
      'affiliate_payout_summary_emails_admin_select', 'affiliate_payout_voids_admin_read', 'affiliate_payout_voids_admin_insert']) {
      expect(code).toContain('drop policy if exists "' + pol + '"');
    }
  });

  it('adds email delivery tracking and keeps the recorder service-role only', () => {
    expect(code).toContain("'sent_email', 'failed_email'");
    expect(code).toContain('resend_message_id');
    expect(code).toMatch(/revoke all on function public\.admin_record_ticket_email_reply[^;]*from public, anon, authenticated/);
    expect(code).toContain("coalesce(auth.role(), '') <> 'service_role'");
  });

  it('ships a rollback that restores the legacy policies and drops Phase 2 objects', () => {
    expect(rb).toContain('drop table if exists public.admin_product_configs');
    expect(rb).toContain("users.role = 'admin'");
    expect(rb).toContain('drop function if exists public.admin_record_ticket_email_reply');
  });
});
