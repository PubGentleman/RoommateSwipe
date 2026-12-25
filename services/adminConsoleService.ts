// Client for the admin dashboard. Every call goes through a SECURITY DEFINER admin_* function that checks the
// caller's admin role on the server; nothing here reads sensitive tables directly. Admin access is stored in
// public.admin_users and can only be changed via super_admin-only RPCs or SQL by the database owner.
import { supabase } from '../lib/supabase';
import { AdminError, classifyAdminError } from '../lib/adminErrors';
import { AdminRole, normalizeAdminRole } from '../utils/adminPermissions';
import type { AdminProductConfig, ProductPriceTier } from '../utils/adminProductConfig';

export type { AdminRole };
export type InboxKind = 'contact' | 'waitlist';
export type InboxFilter = 'all' | 'open' | 'handled';
export type UserFilter = 'all' | 'hosts' | 'renters' | 'restricted' | 'deleted_30d' | 'unverified';
export type TicketStatus = 'open' | 'waiting' | 'resolved';
export type TicketCategory = 'bug' | 'account' | 'safety' | 'billing' | 'general';
export type TicketPriority = 'normal' | 'urgent';
export type TicketSource = 'in_app_chat' | 'contact_form';
export type ListingFilter = 'all' | 'active' | 'paused' | 'unpublished' | 'deposit_over_cap' | 'reported';
export type ListingModAction = 'pause' | 'unpublish' | 'restore';
export type GroupModAction = 'archive' | 'unarchive' | 'hide' | 'show';
export type PhotoModStatus = 'pending' | 'approved' | 'rejected';

export interface AdminWhoami {
  role: AdminRole | null;
  mfa_enrolled?: boolean;
  aal?: string;
  recent_signin?: boolean;
  email?: string | null;
  display_name?: string | null;
}
export interface Paged<T> { total: number; rows: T[]; limit: number; offset: number }
export interface ContactRow { id: string; created_at: string; name: string; email: string; subject: string; message: string; status: string; handled_at: string | null }
export interface WaitlistRow { id: string; created_at: string; email: string; source: string | null; handled_at: string | null }
export interface AdminUserRow {
  id: string; full_name: string | null; email: string | null; role: string | null; status: string | null;
  account_restricted: boolean | null; restricted_reason: string | null;
  identity_verified: boolean | null; selfie_verified: boolean | null; license_verified: boolean | null;
  license_verification_status: string | null; background_check_status: string | null;
  premium_until: string | null; is_deleted: boolean | null; deleted_at?: string | null; recover_until?: string | null;
  created_at: string; email_confirmed_at?: string | null;
  has_raw_phone?: boolean; phone_verified_last4?: string | null; phone_masked?: string | null;
  plan: string; plan_status: string | null; group_count: number; report_count: number;
  blocked_by_count_30d?: number; prior_restrictions_count?: number;
  beta_tag?: string | null; founder_note?: string | null;
  admin_role?: AdminRole | null; is_admin: boolean;
}
export interface AdminUserDetail {
  id: string; full_name: string | null; email: string | null; role: string | null; status: string | null;
  account_restricted: boolean | null; restricted_reason: string | null;
  identity_verified: boolean | null; selfie_verified: boolean | null; license_verified: boolean | null;
  license_verification_status: string | null; background_check_status: string | null;
  is_deleted: boolean | null; deleted_at: string | null; recover_until: string | null;
  created_at: string; last_seen_at: string | null; email_confirmed_at: string | null; last_sign_in_at: string | null;
  has_raw_phone: boolean; phone_verified_last4: string | null; phone_masked: string | null;
  beta_tag: string | null; founder_note: string | null;
  blocked_by_count_30d: number; prior_reports_count: number; prior_restrictions_count: number;
  listing_count: number; group_count: number; admin_role: AdminRole | null; is_admin: boolean;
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
  open_tickets?: number; urgent_tickets?: number; flagged_deposit_listings?: number;
  active_listings?: number; paused_listings?: number; active_users_7d?: number;
  pending_photo_moderation?: number;
  waitlist_by_source?: { source: string; count: number }[];
}

export interface AdminFlagRow {
  key: string;
  category: 'kill_switch' | 'monetization' | 'beta_rule' | 'ui_banner';
  value_type: 'boolean' | 'integer' | 'text' | 'json';
  value: boolean | number | string;
  label: string;
  description: string;
  high_risk: boolean;
  updated_at: string;
  updated_by: string | null;
  updated_by_email: string | null;
}

export interface SupportTicketRow {
  id: string; ticket_number: number; source: TicketSource; source_id: string;
  user_id: string | null; related_report_id: string | null;
  category: TicketCategory; priority: TicketPriority; status: TicketStatus;
  subject: string | null; contact_email: string | null; contact_name: string | null;
  platform: string | null; last_reply_at: string | null; resolved_at: string | null;
  created_at: string; age_hours: number; user_name: string | null; user_email: string | null;
  note_count: number; reply_count: number;
}

export interface SupportTicketDetail {
  ticket: SupportTicketRow & { page_url: string | null; app_version: string | null; device_summary: string | null };
  user: {
    id: string; full_name: string | null; email: string | null; role: string | null; status: string | null;
    account_restricted: boolean | null; is_deleted: boolean | null; created_at: string; email_confirmed_at: string | null;
  } | null;
  source_message: string | null;
  thread_messages: { id: string; sender_id: string; content: string; created_at: string; is_support: boolean }[];
  notes: { id: string; body: string; created_at: string; author_id: string; author_email: string | null }[];
  replies: { id: string; body: string; delivery_status: 'sent_in_app' | 'pending_email' | 'sent_email' | 'failed_email'; created_at: string; author_id: string; author_email: string | null; recipient_email?: string | null; subject?: string | null; resend_message_id?: string | null; delivery_error?: string | null; sent_at?: string | null }[];
}

export interface AdminListingRow {
  id: string; host_id: string; host_name: string | null; title: string;
  rent: number | null; security_deposit: number | null; deposit_over_cap: boolean;
  bedrooms: number | null; bathrooms: number | null;
  city: string | null; state: string | null; neighborhood: string | null; room_type: string | null;
  is_active: boolean; is_paused: boolean; is_rented: boolean; auto_hidden: boolean;
  created_at: string; report_count: number; pending_reports: number;
}

export interface PhotoModRow {
  id: string; user_id: string; user_name: string | null; photo_url: string;
  status: PhotoModStatus; rejection_reason: string | null; reviewed_by: string | null;
  created_at: string; reviewed_at: string | null;
}

export interface ComplianceQueue {
  export_issues: {
    id: string; user_id: string; status: string; error_message: string | null;
    omissions: unknown; created_at: string; completed_at: string | null; expires_at: string | null;
  }[];
  pending_deletions: {
    user_id: string; full_name: string | null; deleted_at: string | null;
    recover_until: string | null; days_remaining: number;
  }[];
  exports_table_present: boolean;
}

export interface SystemHealth {
  computed_at: string;
  stuck_unconfirmed_signups_gt_1h: number;
  failed_exports_24h: number;
  pending_reports_gt_48h: number;
  open_tickets_gt_48h: number;
  pending_email_replies: number;
  last_purge_run_at: string | null;
  cron_jobs_status: { jobname: string; status: string | null; end_time: string | null }[];
}

export interface TeamMemberRow {
  user_id: string; role: AdminRole; added_at: string; added_by: string | null;
  note: string | null; updated_at: string; updated_by: string | null;
  email: string | null; email_confirmed_at: string | null; display_name: string | null; mfa_enrolled: boolean;
}

export interface TeamLookupUser {
  user_id: string; email: string | null; display_name: string | null;
  email_confirmed_at: string | null; existing_role: AdminRole | null; mfa_enrolled: boolean;
}

async function call<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.rpc(fn as any, args as any);
  if (error) throw new AdminError(classifyAdminError(error), error.message);
  return data as T;
}

export async function getAdminWhoami(): Promise<AdminWhoami> {
  try {
    const out = await call<AdminWhoami>('admin_whoami');
    const role = normalizeAdminRole(out?.role);
    return role ? { ...out, role } : { role: null };
  } catch {
    return { role: null };
  }
}

export const getAdminMetrics = () => call<AdminMetrics>('admin_metrics');
export const getSystemHealth = () => call<SystemHealth>('admin_system_health');
export const getComplianceQueue = () => call<ComplianceQueue>('admin_list_compliance_queue');

// ---- Team & Roles (super_admin only) ------------------------------------------------------------------
export const listTeam = () => call<{ rows: TeamMemberRow[]; super_admin_count: number }>('admin_list_team');
export const lookupUserForRole = (email: string) =>
  call<{ found: boolean; user: TeamLookupUser | null }>('admin_lookup_user_for_role', { p_email: email.trim() });
export const upsertTeamRole = (userId: string, role: AdminRole, reason: string) =>
  call<{ user_id: string; old_role: AdminRole | null; role: AdminRole }>('admin_upsert_team_role', {
    p_user_id: userId, p_role: role, p_reason: reason.trim(),
  });
export const revokeTeamRole = (userId: string, reason: string) =>
  call<{ user_id: string; revoked_role: AdminRole }>('admin_revoke_team_role', {
    p_user_id: userId, p_reason: reason.trim(),
  });

// ---- Feature Flags & Controls -------------------------------------------------------------------------
export const listFeatureFlags = () => call<{ rows: AdminFlagRow[] }>('admin_list_feature_flags');
export const setFeatureFlag = (key: string, value: boolean | number | string, reason: string) =>
  call<AdminFlagRow>('admin_set_feature_flag', { p_key: key, p_value: value, p_reason: reason.trim() });

// ---- Inbox & Tickets ----------------------------------------------------------------------------------
export const listInbox = (kind: InboxKind, opts: { search?: string; handled?: InboxFilter; limit?: number; offset?: number } = {}) =>
  call<Paged<ContactRow | WaitlistRow>>('admin_list_inbox', {
    p_kind: kind, p_search: opts.search?.trim() || null, p_handled: opts.handled || 'all', p_limit: opts.limit ?? 25, p_offset: opts.offset ?? 0,
  });

export const setInboxHandled = (kind: InboxKind, id: string, handled: boolean) =>
  call<{ id: string; handled_at: string | null }>('admin_set_inbox_handled', { p_kind: kind, p_id: id, p_handled: handled });

export const bulkHandleWaitlist = (ids: string[], handled: boolean) =>
  call<{ updated: number }>('admin_bulk_handle_waitlist', { p_ids: ids, p_handled: handled });

export const exportInboxCsv = (kind: InboxKind, opts: { search?: string; handled?: InboxFilter } = {}) =>
  call<string>('admin_export_inbox', { p_kind: kind, p_search: opts.search?.trim() || null, p_handled: opts.handled || 'all' });

export const listSupportTickets = (opts: {
  status?: TicketStatus | 'all'; category?: TicketCategory | 'all'; priority?: TicketPriority | 'all';
  search?: string; limit?: number; offset?: number;
} = {}) =>
  call<Paged<SupportTicketRow>>('admin_list_support_tickets', {
    p_status: opts.status ?? 'open',
    p_category: opts.category ?? 'all',
    p_priority: opts.priority ?? 'all',
    p_search: opts.search?.trim() || null,
    p_limit: opts.limit ?? 25,
    p_offset: opts.offset ?? 0,
  });

export const getSupportTicket = (ticketId: string) =>
  call<SupportTicketDetail>('admin_get_support_ticket', { p_ticket_id: ticketId });

export const updateSupportTicket = (ticketId: string, patch: {
  status?: TicketStatus; priority?: TicketPriority; category?: TicketCategory; userId?: string; reason?: string;
}) =>
  call<SupportTicketRow>('admin_update_support_ticket', {
    p_ticket_id: ticketId,
    p_status: patch.status ?? null,
    p_priority: patch.priority ?? null,
    p_category: patch.category ?? null,
    p_user_id: patch.userId ?? null,
    p_reason: patch.reason?.trim() || null,
  });

export const addTicketNote = (ticketId: string, body: string) =>
  call<{ id: string }>('admin_add_ticket_note', { p_ticket_id: ticketId, p_body: body.trim() });

export type TicketReplyDeliveryStatus = 'sent_in_app' | 'pending_email' | 'sent_email' | 'failed_email';

export interface TicketEmailReplyResult {
  ok: boolean;
  delivery_status?: 'sent_email';
  resend_message_id?: string;
  recipient?: string;
  error?: string;
  message?: string;
  recorded?: boolean;
  reply?: unknown;
}

/**
 * Sends an outbound email reply through the admin-reply-ticket Edge Function (Resend).
 * Throws an AdminError carrying the server's plain-language message when the email was not sent.
 */
export async function sendTicketEmailReply(input: {
  ticketId: string; body: string; subject?: string; replyId?: string | null;
}): Promise<TicketEmailReplyResult> {
  const { data, error } = await supabase.functions.invoke('admin-reply-ticket', {
    body: {
      ticket_id: input.ticketId,
      body: input.body.trim(),
      subject: input.subject?.trim() || undefined,
      reply_id: input.replyId || undefined,
    },
  });
  if (error) {
    let detail: any = null;
    try {
      const ctx = (error as any)?.context;
      if (ctx && typeof ctx.json === 'function') detail = await ctx.json();
    } catch { /* ignore */ }
    const msg = detail?.message || detail?.error || error.message || 'The email reply was not sent.';
    throw new AdminError(classifyAdminError({ message: detail?.error || msg }), msg);
  }
  const out = (data || {}) as TicketEmailReplyResult;
  if (!out.ok || out.delivery_status !== 'sent_email') {
    throw new AdminError('unknown', out.message || 'The email reply was not sent.');
  }
  return out;
}

// ---- Products & Pricing (Phase 2) -------------------------------------------------------------------
export const listProductConfigs = () => call<{ rows: AdminProductConfig[] }>('admin_list_product_configs');

export const updateProductConfig = (input: {
  key: string; isEnabled?: boolean | null; prices?: ProductPriceTier[] | null; reason: string; confirmEnable?: boolean;
}) =>
  call<AdminProductConfig>('admin_update_product_config', {
    p_key: input.key,
    p_is_enabled: input.isEnabled ?? null,
    p_prices: input.prices ?? null,
    p_reason: input.reason.trim(),
    p_confirm_enable: !!input.confirmEnable,
  });

export const replySupportTicket = (ticketId: string, body: string) =>
  call<{ id: string; delivery_status: 'sent_in_app' | 'pending_email' }>('admin_reply_support_ticket', {
    p_ticket_id: ticketId, p_body: body.trim(),
  });

// ---- Users (name, email, normalized phone search + masked detail + audited reveal) --------------------
export const searchUsers = (query: string, opts: { limit?: number; offset?: number; filter?: UserFilter } = {}) =>
  call<Paged<AdminUserRow>>('admin_search_users', {
    p_query: query.trim() || null,
    p_limit: opts.limit ?? 25,
    p_offset: opts.offset ?? 0,
    p_filter: opts.filter ?? 'all',
  });

export const getUserDetail = (userId: string) =>
  call<AdminUserDetail>('admin_get_user_detail', { p_user_id: userId });

export const revealUserPhone = (userId: string, reason: string) =>
  call<{ user_id: string; phone: string | null; phone_last4: string | null; phone_source: string | null }>('admin_reveal_user_phone', {
    p_user_id: userId, p_reason: reason.trim(),
  });

export const setUserMeta = (userId: string, betaTag: string | null, note: string | null) =>
  call<{ user_id: string; beta_tag: string | null; founder_note: string | null }>('admin_set_user_meta', {
    p_user_id: userId, p_beta_tag: betaTag?.trim() || null, p_note: note?.trim() || null,
  });

export const restrictUser = (userId: string, reason: string) =>
  call<{ id: string }>('admin_restrict_user', { p_user_id: userId, p_restricted: true, p_reason: reason });

export const setUserStatus = (userId: string, status: 'active' | 'suspended' | 'banned', reason: string | null) =>
  call<{ id: string; status: string }>('admin_set_user_status', { p_user_id: userId, p_status: status, p_reason: reason?.trim() || null });

export const restoreUser = async (u: Pick<AdminUserRow, 'id' | 'account_restricted' | 'status'>) => {
  if (u.account_restricted) await call('admin_restrict_user', { p_user_id: u.id, p_restricted: false, p_reason: null });
  if (u.status === 'suspended' || u.status === 'banned') await call('admin_set_user_status', { p_user_id: u.id, p_status: 'active', p_reason: null });
};

// ---- Audit log ----------------------------------------------------------------------------------------
export const listAudit = (opts: { limit?: number; offset?: number; action?: string } = {}) =>
  call<Paged<AuditRow>>('admin_audit_list', { p_limit: opts.limit ?? 50, p_offset: opts.offset ?? 0, p_action: opts.action?.trim() || null });

// ---- Moderation (Reports & Photos) --------------------------------------------------------------------
export type ReportStatus = 'pending' | 'reviewed' | 'resolved' | 'dismissed';
export interface ReportRow {
  id: string; created_at: string; reported_type: 'user' | 'listing' | 'group'; reported_id: string | null;
  reason: string | null; details: string | null; status: ReportStatus; severity: 'low' | 'medium' | 'high' | 'critical';
  evidence_count: number; resolution_note: string | null; resolved_at: string | null;
  reporter_id: string | null; reporter_name: string | null; reported_name: string | null;
  blocked_by_count_30d?: number; prior_reports_count?: number; prior_restrictions_count?: number;
}

export const listReports = (opts: { status?: ReportStatus | 'all'; limit?: number; offset?: number } = {}) =>
  call<Paged<ReportRow>>('admin_list_reports', { p_status: opts.status ?? 'pending', p_limit: opts.limit ?? 25, p_offset: opts.offset ?? 0 });

export const resolveReport = (id: string, status: Exclude<ReportStatus, 'pending'>, note?: string) =>
  call<{ id: string; status: ReportStatus; resolved_at: string | null }>('admin_resolve_report', { p_report_id: id, p_status: status, p_note: note?.trim() || null });

export const listPhotoModeration = (opts: { status?: PhotoModStatus | 'all'; limit?: number; offset?: number } = {}) =>
  call<Paged<PhotoModRow>>('admin_list_photo_moderation', { p_status: opts.status ?? 'pending', p_limit: opts.limit ?? 25, p_offset: opts.offset ?? 0 });

export const reviewPhotoModeration = (id: string, decision: 'approved' | 'rejected', reason?: string) =>
  call<{ id: string; status: PhotoModStatus }>('admin_review_photo_moderation', { p_id: id, p_decision: decision, p_reason: reason?.trim() || null });

// ---- Listings, Groups & Invites -----------------------------------------------------------------------
export const listListings = (opts: { search?: string; filter?: ListingFilter; limit?: number; offset?: number } = {}) =>
  call<Paged<AdminListingRow> & { deposit_column_present?: boolean }>('admin_list_listings', {
    p_search: opts.search?.trim() || null, p_filter: opts.filter ?? 'all', p_limit: opts.limit ?? 25, p_offset: opts.offset ?? 0,
  });

export const setListingStatus = (listingId: string, action: ListingModAction, reason: string) =>
  call<{ id: string; is_active: boolean; is_paused: boolean }>('admin_set_listing_status', {
    p_listing_id: listingId, p_action: action, p_reason: reason.trim(),
  });

export const setGroupModeration = (groupId: string, action: GroupModAction, reason: string) =>
  call<{ id: string; is_archived: boolean; is_discoverable: boolean }>('admin_set_group_moderation', {
    p_group_id: groupId, p_action: action, p_reason: reason.trim(),
  });

export const cancelHostInvite = (kind: 'renter' | 'group', inviteId: string, reason: string) =>
  call<{ id: string; kind: 'renter' | 'group'; status: string }>('admin_cancel_host_invite', {
    p_kind: kind, p_invite_id: inviteId, p_reason: reason.trim(),
  });

// ---- Read-only views for features that went live Dec 7, 2026 (draft 150) -------------------------------
export type AddonItem = 'all' | 'day_pass' | 'message_credits';
export interface AddonPurchaseRow {
  id: string; created_at: string; user_id: string; user_name: string | null;
  item: 'day_pass' | 'message_credits'; pack_id: string | null; quantity: number;
  pass_hours: number | null; pass_super_interests: number | null; pass_conversations: number | null;
  amount_cents: number; has_checkout_session: boolean;
  pass_expires_at: string | null; super_interests_left: number | null; conversations_left: number | null; pass_active: boolean;
}
export interface AddonSummary { day_pass_purchases: number; message_credit_purchases: number; revenue_cents: number; active_day_passes: number }
export const listAddonPurchases = (opts: { item?: AddonItem; limit?: number; offset?: number } = {}) =>
  call<Paged<AddonPurchaseRow> & { summary: AddonSummary }>('admin_list_addon_purchases', { p_item: opts.item ?? 'all', p_limit: opts.limit ?? 25, p_offset: opts.offset ?? 0 });

export interface AdminGroupRow {
  id: string; created_at: string; name: string; city: string | null; state: string | null; type: string | null; host_type: string | null;
  group_status: string | null; is_archived: boolean; is_discoverable: boolean; max_members: number | null;
  created_by: string | null; creator_name: string | null; active_members: number; pending_members: number; report_count: number; host_invites: number;
}
export const listGroups = (opts: { search?: string; limit?: number; offset?: number } = {}) =>
  call<Paged<AdminGroupRow>>('admin_list_groups', { p_search: opts.search?.trim() || null, p_limit: opts.limit ?? 25, p_offset: opts.offset ?? 0 });

export type InviteKind = 'all' | 'renter' | 'group';
export type InviteStatus = 'all' | 'pending' | 'accepted' | 'declined' | 'expired';
export interface HostInviteRow {
  kind: 'renter' | 'group'; id: string; created_at: string; host_id: string; host_name: string | null;
  target_id: string | null; target_name: string | null; group_id: string | null; listing_id: string | null; listing_title: string | null;
  status: Exclude<InviteStatus, 'all'>; expires_at: string | null; responded_at: string | null;
}
export const listHostInvites = (opts: { kind?: InviteKind; status?: InviteStatus; limit?: number; offset?: number } = {}) =>
  call<Paged<HostInviteRow>>('admin_list_host_invites', { p_kind: opts.kind ?? 'all', p_status: opts.status ?? 'all', p_limit: opts.limit ?? 25, p_offset: opts.offset ?? 0 });
