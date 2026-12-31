/**
 * Shared RBAC permissions, phone normalization/masking, SLA age chips, and audit diff formatting.
 * Server-side enforcement lives in public.require_admin_role() — UI checks are UX only.
 */

export type AdminRole = 'super_admin' | 'moderator' | 'support' | 'read_only';
export type AdminTabKey = 'overview' | 'inbox' | 'moderation' | 'users' | 'listings' | 'controls' | 'products' | 'audit' | 'team' | 'offers' | 'announcements';

export type AdminActionKey =
  | 'inbox.handle'
  | 'ticket.reply'
  | 'ticket.update'
  | 'ticket.note'
  | 'user.meta'
  | 'user.reveal_phone'
  | 'user.restrict'
  | 'user.suspend'
  | 'user.ban'
  | 'report.resolve'
  | 'photo.review'
  | 'listing.moderate'
  | 'group.moderate'
  | 'invite.cancel'
  | 'flag.write'
  | 'team.write';

export const ADMIN_ROLES: readonly AdminRole[] = ['super_admin', 'moderator', 'support', 'read_only'];

export const ROLE_LABELS: Record<AdminRole, string> = {
  super_admin: 'Master Admin',
  moderator: 'Moderator',
  support: 'Support',
  read_only: 'Read-only',
};

export const ROLE_DESCRIPTIONS: Record<AdminRole, string> = {
  super_admin: 'Full control: feature flags, bans, team roles, audit log, and moderation.',
  moderator: 'Customer service + trust & safety: tickets, reports, photos, pause listings/groups, restrict/suspend.',
  support: 'Customer service only: inbox, tickets, user lookup, internal notes & beta tags, audited phone reveal.',
  read_only: 'View-only access across overview, queues, listings, metrics, and audit log.',
};

/** Normalize legacy 'admin' -> 'super_admin' defensively during transition. Unknown roles return null. */
export function normalizeAdminRole(raw: unknown): AdminRole | null {
  if (raw === 'admin' || raw === 'super_admin') return 'super_admin';
  if (raw === 'moderator' || raw === 'support' || raw === 'read_only') return raw;
  return null;
}

const TAB_ACCESS: Record<AdminTabKey, readonly AdminRole[]> = {
  overview: ['super_admin', 'moderator', 'support', 'read_only'],
  inbox: ['super_admin', 'moderator', 'support', 'read_only'],
  moderation: ['super_admin', 'moderator', 'support', 'read_only'],
  users: ['super_admin', 'moderator', 'support', 'read_only'],
  listings: ['super_admin', 'moderator', 'support', 'read_only'],
  controls: ['super_admin', 'read_only'],
  products: ['super_admin', 'read_only'],
  audit: ['super_admin', 'read_only'],
  team: ['super_admin'],
  offers: ['super_admin'],
  announcements: ['super_admin'],
};

const ACTION_ACCESS: Record<AdminActionKey, readonly AdminRole[]> = {
  'inbox.handle': ['super_admin', 'moderator', 'support'],
  'ticket.reply': ['super_admin', 'moderator', 'support'],
  'ticket.update': ['super_admin', 'moderator', 'support'],
  'ticket.note': ['super_admin', 'moderator', 'support'],
  'user.meta': ['super_admin', 'moderator', 'support'],
  'user.reveal_phone': ['super_admin', 'moderator', 'support'],
  'user.restrict': ['super_admin', 'moderator'],
  'user.suspend': ['super_admin', 'moderator'],
  'user.ban': ['super_admin'],
  'report.resolve': ['super_admin', 'moderator'],
  'photo.review': ['super_admin', 'moderator'],
  'listing.moderate': ['super_admin', 'moderator'],
  'group.moderate': ['super_admin', 'moderator'],
  'invite.cancel': ['super_admin', 'moderator'],
  'flag.write': ['super_admin'],
  'team.write': ['super_admin'],
};

export function canAccessTab(role: AdminRole | null | undefined, tab: AdminTabKey): boolean {
  if (!role) return false;
  return TAB_ACCESS[tab].includes(role);
}

export function canMutate(role: AdminRole | null | undefined, action: AdminActionKey): boolean {
  if (!role) return false;
  return ACTION_ACCESS[action].includes(role);
}

export interface RoleMatrixRow {
  area: string;
  super_admin: string;
  moderator: string;
  support: string;
  read_only: string;
}

export const ROLE_PERMISSION_MATRIX: readonly RoleMatrixRow[] = [
  { area: 'Overview & metrics', super_admin: 'View', moderator: 'View', support: 'View', read_only: 'View' },
  { area: 'Inbox, tickets & waitlist', super_admin: 'Manage', moderator: 'Manage', support: 'Manage', read_only: 'View' },
  { area: 'User notes & beta tags', super_admin: 'Edit', moderator: 'Edit', support: 'Edit', read_only: 'View' },
  { area: 'Reveal user phone (audited)', super_admin: 'Yes', moderator: 'Yes', support: 'Yes', read_only: 'No' },
  { area: 'Reports & photo moderation', super_admin: 'Resolve', moderator: 'Resolve', support: 'View', read_only: 'View' },
  { area: 'Listings, groups & invites', super_admin: 'Moderate', moderator: 'Moderate', support: 'View', read_only: 'View' },
  { area: 'Restrict / suspend users', super_admin: 'Yes', moderator: 'Yes', support: 'No', read_only: 'No' },
  { area: 'Permanent ban', super_admin: 'Yes', moderator: 'No', support: 'No', read_only: 'No' },
  { area: 'Controls & feature flags', super_admin: 'Edit', moderator: 'Hidden', support: 'Hidden', read_only: 'View' },
  { area: 'Audit log', super_admin: 'View', moderator: 'Hidden', support: 'Hidden', read_only: 'View' },
  { area: 'Team & roles', super_admin: 'Manage', moderator: 'Hidden', support: 'Hidden', read_only: 'Hidden' },
];

/** Strip non-digits and optional US leading '1' (for 11-digit numbers). */
export function normalizePhoneDigits(raw: string | null | undefined): string {
  let d = String(raw ?? '').replace(/\D/g, '');
  if (d.length === 11 && d.startsWith('1')) d = d.slice(1);
  return d;
}

export function isPhoneSearchQuery(raw: string | null | undefined): boolean {
  const s = String(raw ?? '').trim();
  if (!s || !/^[0-9+()\-.\s]+$/.test(s)) return false;
  return normalizePhoneDigits(s).length >= 4;
}

export function maskPhoneNumber(raw: string | null | undefined): string | null {
  const d = normalizePhoneDigits(raw);
  if (d.length < 4) return null;
  return `***-***-${d.slice(-4)}`;
}

/** SLA age chip metadata: >24h amber (warning), >48h red (danger). */
export function ticketAgeMeta(ageHours: number | null | undefined): { label: string; level: 'normal' | 'warning' | 'danger' } {
  const h = Math.max(0, Number(ageHours ?? 0));
  const label = h < 1 ? `${Math.max(1, Math.round(h * 60))}m` : h < 48 ? `${Math.round(h)}h` : `${Math.floor(h / 24)}d`;
  if (h >= 48) return { label, level: 'danger' };
  if (h >= 24) return { label, level: 'warning' };
  return { label, level: 'normal' };
}

export function ticketDeliveryLabel(source: 'in_app_chat' | 'contact_form'): string {
  return source === 'in_app_chat'
    ? 'Sends in-app reply'
    : 'Sends an email reply from support@rhomeapp.io';
}

export interface AuditDiffEntry {
  field: string;
  before: string;
  after: string;
}

const fmtVal = (v: unknown): string => {
  if (v === null || v === undefined) return '—';
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  if (typeof v === 'string') return v === '' ? '(empty)' : v;
  if (typeof v === 'number') return String(v);
  return JSON.stringify(v);
};

/** Readable field-level before → after diffs for AdminAuditTab (never raw JSON dump). */
export function formatAuditDiff(beforeState: Record<string, unknown> | null | undefined, afterState: Record<string, unknown> | null | undefined): AuditDiffEntry[] {
  const b = beforeState && typeof beforeState === 'object' ? beforeState : {};
  const a = afterState && typeof afterState === 'object' ? afterState : {};
  const keys = Array.from(new Set([...Object.keys(b), ...Object.keys(a)]));
  return keys.map((k) => ({
    field: k.replace(/_/g, ' '),
    before: fmtVal(b[k]),
    after: fmtVal(a[k]),
  }));
}
