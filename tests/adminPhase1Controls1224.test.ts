import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  ADMIN_FLAG_DEFAULTS, ADMIN_FLAG_DEFINITIONS, resolveAdminFlags, validateAdminFlagValue,
} from '../supabase/functions/_shared/adminFlags';
import { ADMIN_CANNED_REPLIES } from '../utils/adminCannedReplies';
import {
  ADMIN_ROLES, ROLE_PERMISSION_MATRIX, canAccessTab, canMutate, formatAuditDiff,
  isPhoneSearchQuery, maskPhoneNumber, normalizeAdminRole, normalizePhoneDigits,
  ticketAgeMeta, ticketDeliveryLabel,
} from '../utils/adminPermissions';
import { classifyAdminError, canAdminWrite } from '../lib/adminErrors';

const root = path.resolve(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');
const fwd = read('supabase/migrations/20261224220000_admin_phase1_tickets_controls_listings.sql');
const rb = read('supabase/migrations/rollbacks/20261224220000_admin_phase1_tickets_controls_listings.rollback.sql');

describe('Phase 1 feature flags & beta guardrails', () => {
  it('defaults keep all monetization OFF and beta/legal rules ON', () => {
    expect(ADMIN_FLAG_DEFAULTS.paywall_enabled).toBe(false);
    expect(ADMIN_FLAG_DEFAULTS.paid_boosts_enabled).toBe(false);
    expect(ADMIN_FLAG_DEFAULTS.paid_addons_enabled).toBe(false);
    expect(ADMIN_FLAG_DEFAULTS.maintenance_mode).toBe(false);
    expect(ADMIN_FLAG_DEFAULTS.nyc_only_beta).toBe(true);
    expect(ADMIN_FLAG_DEFAULTS.min_age).toBe(18);
    expect(ADMIN_FLAG_DEFAULTS.ny_deposit_cap_enforced).toBe(true);
    expect(ADMIN_FLAG_DEFAULTS.max_group_size).toBe(4);
    expect(ADMIN_FLAG_DEFAULTS.announcement_banner).toBe('');
    expect(ADMIN_FLAG_DEFINITIONS.length).toBeGreaterThanOrEqual(18);
  });

  it('validates types, bounds, and required reason', () => {
    expect(validateAdminFlagValue('min_age', 17, 'test reason').ok).toBe(false);
    expect(validateAdminFlagValue('min_age', 18, 'test reason').ok).toBe(true);
    expect(validateAdminFlagValue('max_group_size', 1, 'test').ok).toBe(false);
    expect(validateAdminFlagValue('max_group_size', 13, 'test').ok).toBe(false);
    expect(validateAdminFlagValue('max_group_size', 6, 'test').ok).toBe(true);
    expect(validateAdminFlagValue('announcement_banner', 'x'.repeat(281), 'test').ok).toBe(false);
    expect(validateAdminFlagValue('paywall_enabled', 'true', 'test').ok).toBe(false);
    expect(validateAdminFlagValue('paywall_enabled', true, 'no').ok).toBe(false);
    expect(validateAdminFlagValue('unknown_flag', true, 'reason').ok).toBe(false);
  });

  it('falls back safely when DB overrides are invalid or absent', () => {
    expect(resolveAdminFlags(null).paywall_enabled).toBe(false);
    expect(resolveAdminFlags({ min_age: 12, max_group_size: 8 })).toMatchObject({ min_age: 18, max_group_size: 8 });
  });

  it('keeps config/site.json allowIndexing: false untouched', () => {
    const site = JSON.parse(read('config/site.json'));
    expect(site.allowIndexing).toBe(false);
  });
});

describe('Phase 1 scoped RBAC & Team roles', () => {
  it('normalizes legacy admin -> super_admin without widening unknown roles', () => {
    expect(normalizeAdminRole('admin')).toBe('super_admin');
    expect(normalizeAdminRole('super_admin')).toBe('super_admin');
    expect(normalizeAdminRole('moderator')).toBe('moderator');
    expect(normalizeAdminRole('support')).toBe('support');
    expect(normalizeAdminRole('read_only')).toBe('read_only');
    expect(normalizeAdminRole('renter')).toBeNull();
    expect(normalizeAdminRole('owner')).toBeNull();
    expect(normalizeAdminRole(null)).toBeNull();
    expect(ADMIN_ROLES).toEqual(['super_admin', 'moderator', 'support', 'read_only']);
    expect(ROLE_PERMISSION_MATRIX.length).toBeGreaterThanOrEqual(10);
  });

  it('enforces strict capability matrix across all 4 roles', () => {
    // super_admin: full control
    expect(canAccessTab('super_admin', 'team')).toBe(true);
    expect(canAccessTab('super_admin', 'controls')).toBe(true);
    expect(canAccessTab('super_admin', 'audit')).toBe(true);
    expect(canMutate('super_admin', 'flag.write')).toBe(true);
    expect(canMutate('super_admin', 'team.write')).toBe(true);
    expect(canMutate('super_admin', 'user.ban')).toBe(true);

    // moderator: CS + trust & safety, NO flags/team/ban/audit
    expect(canAccessTab('moderator', 'team')).toBe(false);
    expect(canAccessTab('moderator', 'controls')).toBe(false);
    expect(canAccessTab('moderator', 'audit')).toBe(false);
    expect(canMutate('moderator', 'report.resolve')).toBe(true);
    expect(canMutate('moderator', 'photo.review')).toBe(true);
    expect(canMutate('moderator', 'listing.moderate')).toBe(true);
    expect(canMutate('moderator', 'user.restrict')).toBe(true);
    expect(canMutate('moderator', 'user.suspend')).toBe(true);
    expect(canMutate('moderator', 'user.reveal_phone')).toBe(true);
    expect(canMutate('moderator', 'user.ban')).toBe(false);
    expect(canMutate('moderator', 'flag.write')).toBe(false);
    expect(canMutate('moderator', 'team.write')).toBe(false);

    // support: CS only, NO reports/photos/listings/bans/restrict/flags/team/audit
    expect(canAccessTab('support', 'team')).toBe(false);
    expect(canAccessTab('support', 'controls')).toBe(false);
    expect(canAccessTab('support', 'audit')).toBe(false);
    expect(canMutate('support', 'ticket.reply')).toBe(true);
    expect(canMutate('support', 'user.meta')).toBe(true);
    expect(canMutate('support', 'user.reveal_phone')).toBe(true);
    expect(canMutate('support', 'report.resolve')).toBe(false);
    expect(canMutate('support', 'photo.review')).toBe(false);
    expect(canMutate('support', 'listing.moderate')).toBe(false);
    expect(canMutate('support', 'user.restrict')).toBe(false);
    expect(canMutate('support', 'user.ban')).toBe(false);
    expect(canMutate('support', 'flag.write')).toBe(false);
    expect(canMutate('support', 'team.write')).toBe(false);

    // read_only: zero mutations anywhere (including phone reveal)
    expect(canAdminWrite('read_only')).toBe(false);
    expect(canAccessTab('read_only', 'team')).toBe(false);
    expect(canAccessTab('read_only', 'audit')).toBe(true);
    for (const act of ['inbox.handle', 'ticket.reply', 'user.meta', 'user.reveal_phone', 'user.restrict', 'user.ban', 'report.resolve', 'photo.review', 'listing.moderate', 'flag.write', 'team.write'] as const) {
      expect(canMutate('read_only', act), act).toBe(false);
    }
  });

  it('maps new RBAC error codes cleanly', () => {
    expect(classifyAdminError({ message: 'insufficient_role' })).toBe('insufficient_role');
    expect(classifyAdminError({ message: 'last_super_admin' })).toBe('last_super_admin');
    expect(classifyAdminError({ message: 'cannot_self_demote' })).toBe('cannot_self_demote');
    expect(classifyAdminError({ message: 'query_too_short' })).toBe('query_too_short');
  });
});

describe('Phase 1 user phone search normalization & masking', () => {
  it('normalizes formatted US phone numbers identically', () => {
    expect(normalizePhoneDigits('(347) 555-1234')).toBe('3475551234');
    expect(normalizePhoneDigits('347-555-1234')).toBe('3475551234');
    expect(normalizePhoneDigits('3475551234')).toBe('3475551234');
    expect(normalizePhoneDigits('+13475551234')).toBe('3475551234');
    expect(normalizePhoneDigits('+1 (347) 555-1234')).toBe('3475551234');
  });

  it('requires >= 4 digits for phone search queries', () => {
    expect(isPhoneSearchQuery('123')).toBe(false);
    expect(isPhoneSearchQuery('347-5')).toBe(true);
    expect(isPhoneSearchQuery('1234')).toBe(true);
    expect(isPhoneSearchQuery('alice@rhomeapp.io')).toBe(false);
  });

  it('masks phones to last 4 digits', () => {
    expect(maskPhoneNumber('+13475551234')).toBe('***-***-1234');
    expect(maskPhoneNumber('347-555-9876')).toBe('***-***-9876');
    expect(maskPhoneNumber('123')).toBeNull();
    expect(maskPhoneNumber(null)).toBeNull();
  });
});

describe('Phase 1 tickets, SLA age chips & audit diff formatting', () => {
  it('computes SLA age chips with >24h amber and >48h red thresholds', () => {
    expect(ticketAgeMeta(0.5)).toEqual({ label: '30m', level: 'normal' });
    expect(ticketAgeMeta(4)).toEqual({ label: '4h', level: 'normal' });
    expect(ticketAgeMeta(24)).toEqual({ label: '24h', level: 'warning' });
    expect(ticketAgeMeta(36)).toEqual({ label: '36h', level: 'warning' });
    expect(ticketAgeMeta(48)).toEqual({ label: '2d', level: 'danger' });
    expect(ticketAgeMeta(96)).toEqual({ label: '4d', level: 'danger' });
  });

  it('labels delivery status honestly (never claims contact_form email was sent)', () => {
    expect(ticketDeliveryLabel('in_app_chat')).toMatch(/in-app/i);
    expect(ticketDeliveryLabel('contact_form')).toMatch(/support@rhomeapp\.io/i);
    expect(ticketDeliveryLabel('contact_form')).not.toMatch(/sent/i);
    expect(ADMIN_CANNED_REPLIES.length).toBeGreaterThanOrEqual(4);
  });

  it('formats readable before → after audit diffs', () => {
    expect(formatAuditDiff({ value: false, status: 'open' }, { value: true, status: 'resolved' })).toEqual([
      { field: 'value', before: 'false', after: 'true' },
      { field: 'status', before: 'open', after: 'resolved' },
    ]);
  });
});

describe('Phase 1 SQL migration, RLS hardening, RBAC & privacy hygiene', () => {
  const codeOnly = fwd.split('\n').filter((l) => !l.trim().startsWith('--')).join('\n');

  it('moves legacy 109 RLS policies off users.role = admin onto public.admin_users and drops client app_config writes', () => {
    expect(codeOnly).not.toMatch(/users.roles*=s*'admin'|from public.users where id = auth.uid() and role = 'admin'/i);
    for (const tbl of ['reports', 'app_config', 'notifications_log', 'photo_moderation']) {
      expect(codeOnly).toMatch(new RegExp(`drop policy if exists "Admins can manage ${tbl}" on public\.${tbl}`, 'i'));
    }
    expect(codeOnly).toContain('revoke insert, update, delete on public.app_config from anon, authenticated;');
    expect(codeOnly).toContain('revoke all on public.admin_users from anon, authenticated;');
    expect(codeOnly).toContain('revoke all on public.app_feature_flags from anon, authenticated;');
  });

  it('enforces RBAC roles, last-super_admin guard, self-demote guard, and audit log in SQL', () => {
    expect(codeOnly).toContain("check (role in ('super_admin', 'moderator', 'support', 'read_only'))");
    expect(codeOnly).toContain('create or replace function public.require_admin_role(');
    expect(codeOnly).toContain("'cannot_self_demote'");
    expect(codeOnly).toContain("'last_super_admin'");
    expect(codeOnly).toContain("admin_upsert_team_role");
    expect(codeOnly).toContain("admin_revoke_team_role");
    expect(codeOnly).toContain("'team.grant'");
    expect(codeOnly).toContain("'team.revoke'");
    expect(codeOnly).toContain("'user.reveal_phone'");
    expect(codeOnly).toContain("perform public.require_admin_role(array['super_admin'], true);");
    expect(codeOnly).toContain("perform public.require_admin_role(array['super_admin', 'moderator', 'support'], false);");
  });

  it('references only real schema columns for name/email/phone and never exposes restricted fields', () => {
    // Real user name/email/phone columns
    expect(codeOnly).toContain('u.full_name');
    expect(codeOnly).toContain('u.first_name');
    expect(codeOnly).toContain('u.last_name');
    expect(codeOnly).toContain('au.phone');
    expect(codeOnly).toContain('private.phone_verifications');
    expect(codeOnly).not.toMatch(/u.phone/); // public.users has NO phone column!

    // Privacy exclusions on listings & compliance RPCs
    const listingsFn = codeOnly.slice(codeOnly.indexOf('function public.admin_list_listings'), codeOnly.indexOf('function public.admin_set_listing_status'));
    for (const forbidden of ['address', 'coordinates', 'unit_number', 'transit_info', 'commute', 'preferred_tenant_gender', 'birthday', 'birthdate', 'zodiac_sign', 'what_i_do', 'occupation', 'gender', 'age']) {
      expect(listingsFn, forbidden).not.toMatch(new RegExp(`\bl\.${forbidden}\b`, 'i'));
    }
    const compFn = codeOnly.slice(codeOnly.indexOf('function public.admin_list_compliance_queue'), codeOnly.indexOf('function public.admin_system_health'));
    expect(compFn).not.toMatch(/archive_path|signed_url|createSignedUrl/i);

    // Every new RPC uses SECURITY DEFINER and SET search_path = public
    const fns = [...codeOnly.matchAll(/create or replace function public\.(admin_[a-z_]+)\([\s\S]*?\)\s*returns jsonb\s*language plpgsql security definer set search_path = public/g)];
    expect(fns.length).toBeGreaterThanOrEqual(25);
  });

  it('keeps rollback SQL clean and never re-opens RLS to users.role = admin', () => {
    expect(rb).toContain('drop function if exists public.admin_upsert_team_role');
    expect(rb).toContain('drop function if exists public.admin_reveal_user_phone');
    expect(rb).toContain('drop table if exists public.app_feature_flags');
    expect(rb).toContain('drop table if exists public.support_tickets');
    expect(rb).toContain("update public.admin_users set role = 'admin' where role = 'super_admin'");
    expect(rb).not.toMatch(/users.roles*=s*'admin'/i);
  });
});

describe('Phase 1 UI wiring & MFA warning', () => {
  it('AdminGate surfaces mfaEnrolled and renders amber MFA warning banner', () => {
    const gate = read('screens/web/admin/AdminGate.tsx');
    expect(gate).toContain('mfaEnrolled');
    expect(gate).toContain('admin-mfa-warning');
    expect(gate).toContain('Two-factor authentication (MFA) is not enrolled');
  });

  it('WebAdminConsoleScreen defines 7 lean tabs + super_admin-only Team tab', () => {
    const scr = read('screens/web/admin/WebAdminConsoleScreen.tsx');
    for (const label of ['Overview', 'Inbox & Support', 'Moderation', 'Users', 'Listings & Groups', 'Controls', 'Audit log', 'Team']) {
      expect(scr).toContain(label);
    }
    expect(scr).toContain('ctx.canAccessTab');
  });

  it('AdminUsersTab uses single name/email/phone search input and audited Reveal phone', () => {
    const u = read('screens/web/admin/AdminUsersTab.tsx');
    expect(u).toContain('Search by name, email, or phone...');
    expect(u).toContain('Reveal phone');
    expect(u).toContain('No phone on file');
  });

  it('AdminTeamTab has role matrix, lookup, MFA copy, and zero fake invite buttons', () => {
    const t = read('screens/web/admin/AdminTeamTab.tsx');
    expect(t).toContain('They sign up at rhomeapp.io first, then add them here by email. Require MFA for every staff account.');
    expect(t).toContain('Role permissions matrix');
    expect(t).not.toMatch(/Send invite email/i);
  });
});
