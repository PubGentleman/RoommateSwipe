// Client for the admin dashboard. Every call goes through a SECURITY DEFINER admin_* function that checks the
// caller's admin role on the server; nothing here reads sensitive tables directly. Admin access is stored in
// public.admin_users and can only be changed with SQL by the database owner.
import { supabase } from '../lib/supabase';
import { AdminError, classifyAdminError } from '../lib/adminErrors';

export type AdminRole = 'read_only' | 'admin';
export type InboxKind = 'contact' | 'waitlist';
export type InboxFilter = 'all' | 'open' | 'handled';

export interface AdminWhoami {
  role: AdminRole | null;
  mfa_enrolled?: boolean;
  aal?: string;
  recent_signin?: boolean;
}
export interface Paged<T> { total: number; rows: T[]; limit: number; offset: number }
export interface ContactRow { id: string; created_at: string; name: string; email: string; subject: string; message: string; status: string; handled_at: string | null }
export interface WaitlistRow { id: string; created_at: string; email: string; source: string | null; handled_at: string | null }
export interface AdminUserRow {
  id: string; full_name: string | null; email: string | null; role: string | null; status: string | null;
  account_restricted: boolean | null; restricted_reason: string | null;
  identity_verified: boolean | null; selfie_verified: boolean | null; license_verified: boolean | null;
  license_verification_status: string | null; background_check_status: string | null;
  premium_until: string | null; is_deleted: boolean | null; created_at: string;
  plan: string; plan_status: string | null; group_count: number; report_count: number; is_admin: boolean;
}
export interface AuditRow {
  id: number; created_at: string; actor_id: string; actor_email: string | null; actor_role: string; action: string;
  target_type: string | null; target_id: string | null; reason: string | null;
  before_state: any; after_state: any; meta: any;
}
export interface AdminMetrics {
  computed_at: string; today_starts_at: string;
  signups_today: number; signups_7d: number; signups_30d: number; signups_total: number;
  verified_renters_identity: number; verified_renters_full: number;
  groups_created: number; matches: number;
  waitlist_total: number; waitlist_open: number; contact_open: number; contact_total: number;
  restricted_users: number; pending_reports: number;
}

async function call<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.rpc(fn as any, args as any);
  if (error) throw new AdminError(classifyAdminError(error), error.message);
  return data as T;
}

export async function getAdminWhoami(): Promise<AdminWhoami> {
  try {
    const out = await call<AdminWhoami>('admin_whoami');
    return out && (out.role === 'admin' || out.role === 'read_only') ? out : { role: null };
  } catch {
    return { role: null };
  }
}

export const getAdminMetrics = () => call<AdminMetrics>('admin_metrics');

export const listInbox = (kind: InboxKind, opts: { search?: string; handled?: InboxFilter; limit?: number; offset?: number } = {}) =>
  call<Paged<ContactRow | WaitlistRow>>('admin_list_inbox', {
    p_kind: kind, p_search: opts.search?.trim() || null, p_handled: opts.handled || 'all', p_limit: opts.limit ?? 25, p_offset: opts.offset ?? 0,
  });

export const setInboxHandled = (kind: InboxKind, id: string, handled: boolean) =>
  call<{ id: string; handled_at: string | null }>('admin_set_inbox_handled', { p_kind: kind, p_id: id, p_handled: handled });

export const exportInboxCsv = (kind: InboxKind, opts: { search?: string; handled?: InboxFilter } = {}) =>
  call<string>('admin_export_inbox', { p_kind: kind, p_search: opts.search?.trim() || null, p_handled: opts.handled || 'all' });

export const searchUsers = (query: string, opts: { limit?: number; offset?: number } = {}) =>
  call<Paged<AdminUserRow>>('admin_search_users', { p_query: query.trim() || null, p_limit: opts.limit ?? 25, p_offset: opts.offset ?? 0 });

export const restrictUser = (userId: string, reason: string) =>
  call<{ id: string }>('admin_restrict_user', { p_user_id: userId, p_restricted: true, p_reason: reason });

export const restoreUser = async (u: Pick<AdminUserRow, 'id' | 'account_restricted' | 'status'>) => {
  if (u.account_restricted) await call('admin_restrict_user', { p_user_id: u.id, p_restricted: false, p_reason: null });
  if (u.status === 'suspended' || u.status === 'banned') await call('admin_set_user_status', { p_user_id: u.id, p_status: 'active', p_reason: null });
};

export const listAudit = (opts: { limit?: number; offset?: number; action?: string } = {}) =>
  call<Paged<AuditRow>>('admin_audit_list', { p_limit: opts.limit ?? 50, p_offset: opts.offset ?? 0, p_action: opts.action?.trim() || null });

export type ReportStatus = 'pending' | 'reviewed' | 'resolved' | 'dismissed';
export interface ReportRow {
  id: string; created_at: string; reported_type: 'user' | 'listing' | 'group'; reported_id: string | null;
  reason: string | null; details: string | null; status: ReportStatus; severity: 'low' | 'medium' | 'high' | 'critical';
  evidence_count: number; resolution_note: string | null; resolved_at: string | null;
  reporter_id: string | null; reporter_name: string | null; reported_name: string | null;
}

/** Report moderation queue (draft migration 08). Highest severity first. */
export const listReports = (opts: { status?: ReportStatus | 'all'; limit?: number; offset?: number } = {}) =>
  call<Paged<ReportRow>>('admin_list_reports', { p_status: opts.status ?? 'pending', p_limit: opts.limit ?? 25, p_offset: opts.offset ?? 0 });

export const resolveReport = (id: string, status: Exclude<ReportStatus, 'pending'>, note?: string) =>
  call<{ id: string; status: ReportStatus; resolved_at: string | null }>('admin_resolve_report', { p_report_id: id, p_status: status, p_note: note?.trim() || null });
