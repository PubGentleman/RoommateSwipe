/**
 * Client & Admin RPC service for Rhome Pi profiles.
 */
import { supabase } from '../lib/supabase';
import { PI_PROFILE_EFFECTIVE_DATE } from '../constants/piProfileStrings';
import { setPiProfileTrackingEnabled } from '../utils/piProfileTracking';

export interface PiProfileSettings {
  /** False when the settings RPC is missing, fails, or returns malformed data. */
  available: boolean;
  piLearningEnabled: boolean;
  piAiSummaryAllowed: boolean | null;
  piChatLearningOptIn: boolean;
  effectiveDate: string;
  collectionActive: boolean;
}

export async function getMyPiProfileSettings(): Promise<PiProfileSettings> {
  try {
    const { data, error } = await (supabase as any).rpc('get_my_pi_profile_settings');
    const answer = data?.pi_ai_summary_allowed;
    if (error || !data || typeof data !== 'object' || Array.isArray(data)
        || !(answer === null || typeof answer === 'boolean')) {
      throw new Error('Pi profile settings unavailable');
    }
    const settings: PiProfileSettings = {
      available: true,
      piLearningEnabled: data.pi_learning_enabled !== false,
      piAiSummaryAllowed: typeof answer === 'boolean' ? answer : null,
      piChatLearningOptIn: data.pi_chat_learning_opt_in === true,
      effectiveDate: data.effective_date || PI_PROFILE_EFFECTIVE_DATE,
      collectionActive: data.collection_active === true,
    };
    setPiProfileTrackingEnabled(settings.piLearningEnabled);
    return settings;
  } catch {
    // Missing function (PGRST202), network failure, or any other error: never treat as unanswered consent.
    setPiProfileTrackingEnabled(false);
    return {
      available: false,
      piLearningEnabled: false,
      piAiSummaryAllowed: null,
      piChatLearningOptIn: false,
      effectiveDate: PI_PROFILE_EFFECTIVE_DATE,
      collectionActive: false,
    };
  }
}

export async function setPiLearningEnabled(enabled: boolean): Promise<void> {
  const { error } = await (supabase as any).rpc('set_pi_learning_enabled', { p_enabled: enabled });
  if (error) throw new Error(error.message || 'Could not update Pi learning.');
  setPiProfileTrackingEnabled(enabled);
}

export async function setPiAiSummaryAllowed(allowed: boolean): Promise<void> {
  const { error } = await (supabase as any).rpc('set_pi_ai_summary_allowed', { p_allowed: allowed });
  if (error) throw new Error(error.message || 'Could not update AI summary preference.');
}

export async function deleteMyPiProfile(): Promise<void> {
  const { error } = await (supabase as any).rpc('delete_my_pi_profile');
  if (error) throw new Error(error.message || 'Could not delete Pi profile.');
  setPiProfileTrackingEnabled(false);
}

export async function submitPiPrivacyRequest(
  requestType: 'copy' | 'correction',
  details?: string,
  relatedExportId?: string,
): Promise<{ ticketId: string; ticketNumber: number; slaDueAt: string }> {
  const { data, error } = await (supabase as any).rpc('submit_pi_privacy_request', {
    p_request_type: requestType,
    p_details: details ?? null,
    p_related_export_id: relatedExportId ?? null,
  });
  if (error) throw new Error(error.message || 'Could not submit privacy request.');
  return {
    ticketId: String(data.ticket_id),
    ticketNumber: Number(data.ticket_number),
    slaDueAt: String(data.sla_due_at),
  };
}

// ---------- Admin-only Pi Profiles APIs (super_admin + MFA enforced server-side) ----------

export interface AdminPiProfileRow {
  id: string;
  full_name: string | null;
  email: string | null;
  signed_up_at: string;
  pi_learning_enabled: boolean;
  pi_ai_summary_allowed: boolean | null;
  refresh_required: boolean;
  updated_at: string | null;
  version: number;
  ai_summary_used: boolean;
  summary: string | null;
}

export interface AdminPiProfileDetail {
  user_id: string;
  full_name: string | null;
  email: string | null;
  signed_up_at: string;
  pi_learning_enabled: boolean;
  pi_ai_summary_allowed: boolean | null;
  summary: string;
  data: Record<string, any>;
  sources: Record<string, any>;
  document_md: string;
  version: number;
  updated_at: string;
  model_used: string;
  ai_summary_used: boolean;
}

export interface AdminPiAuditRow {
  id: number;
  created_at: string;
  actor_id: string;
  actor_label: string;
  actor_role: string;
  action: string;
  target_type: string | null;
  target_id: string | null;
  target_label: string | null;
  reason: string | null;
  meta: Record<string, any> | null;
}

export interface AdminPiPrivacyRequestRow {
  ticket_id: string;
  ticket_number: number;
  source: string;
  user_id: string | null;
  full_name: string | null;
  email: string | null;
  status: 'open' | 'waiting' | 'resolved';
  subject: string | null;
  related_export_request_id: string | null;
  created_at: string;
  resolved_at: string | null;
  sla_due_at: string;
  days_remaining: number;
  sla_status: 'overdue' | 'due_soon' | 'on_track' | 'resolved';
  has_pi_profile: boolean;
  profile_version: number | null;
  profile_updated_at: string | null;
}

export async function adminListPiProfiles(opts: {
  query?: string; limit?: number; offset?: number; reason?: string;
} = {}): Promise<{ total: number; rows: AdminPiProfileRow[] }> {
  const { data, error } = await (supabase as any).rpc('pi_admin_list_profiles', {
    p_query: opts.query ?? null,
    p_limit: opts.limit ?? 25,
    p_offset: opts.offset ?? 0,
    p_reason: opts.reason ?? null,
  });
  if (error) throw new Error(error.message || 'Could not load Pi profiles.');
  return { total: Number(data?.total ?? 0), rows: Array.isArray(data?.rows) ? data.rows : [] };
}

export async function adminViewPiProfile(userId: string, reason = 'Admin viewed Pi profile'): Promise<AdminPiProfileDetail> {
  const { data, error } = await (supabase as any).rpc('pi_admin_view_profile', {
    p_target: userId,
    p_reason: reason,
  });
  if (error) throw new Error(error.message || 'Could not load Pi profile.');
  return data as AdminPiProfileDetail;
}

export async function adminDownloadPiProfile(
  userId: string,
  format: 'markdown' | 'json' | 'pdf',
  reason: string,
): Promise<{ document_md: string; summary: string; data: Record<string, any>; version: number; updated_at: string }> {
  const { data, error } = await (supabase as any).rpc('pi_admin_download_profile', {
    p_target: userId,
    p_format: format,
    p_reason: reason,
  });
  if (error) throw new Error(error.message || 'Could not download Pi profile.');
  return data;
}

export async function adminBulkExportPiProfiles(input: {
  from: string; to: string; basis: 'signup' | 'last_updated'; reason: string;
}): Promise<{ ok: boolean; count: number; exportId?: string; fileName?: string; signedUrl: string | null; expiresInSeconds: number }> {
  const { data, error } = await supabase.functions.invoke('pi-profile-bulk-export', { body: input });
  if (error) throw new Error(error.message || 'Bulk export failed.');
  if (data?.error) throw new Error(data.error);
  return data;
}

export async function adminListPiAuditLog(opts: {
  query?: string; action?: 'all' | 'viewed' | 'downloaded' | 'exported' | 'deleted';
  from?: string; to?: string; limit?: number; offset?: number;
} = {}): Promise<{ total: number; rows: AdminPiAuditRow[] }> {
  const { data, error } = await (supabase as any).rpc('pi_admin_list_audit_log', {
    p_query: opts.query ?? null,
    p_action: opts.action ?? 'all',
    p_from: opts.from ?? null,
    p_to: opts.to ?? null,
    p_limit: opts.limit ?? 25,
    p_offset: opts.offset ?? 0,
  });
  if (error) throw new Error(error.message || 'Could not load Pi audit log.');
  return { total: Number(data?.total ?? 0), rows: Array.isArray(data?.rows) ? data.rows : [] };
}

export async function adminListPiPrivacyRequests(opts: {
  status?: 'open' | 'waiting' | 'resolved' | 'all'; limit?: number; offset?: number;
} = {}): Promise<{ total: number; overdue_count: number; due_soon_count: number; rows: AdminPiPrivacyRequestRow[] }> {
  const { data, error } = await (supabase as any).rpc('pi_admin_list_privacy_requests', {
    p_status: opts.status ?? 'open',
    p_limit: opts.limit ?? 25,
    p_offset: opts.offset ?? 0,
  });
  if (error) throw new Error(error.message || 'Could not load privacy requests.');
  return {
    total: Number(data?.total ?? 0),
    overdue_count: Number(data?.overdue_count ?? 0),
    due_soon_count: Number(data?.due_soon_count ?? 0),
    rows: Array.isArray(data?.rows) ? data.rows : [],
  };
}

export async function adminFulfillPiPrivacyRequest(ticketId: string, reason: string, resolutionNote?: string): Promise<void> {
  const { error } = await (supabase as any).rpc('pi_admin_fulfill_privacy_request', {
    p_ticket_id: ticketId,
    p_reason: reason,
    p_resolution_note: resolutionNote ?? null,
  });
  if (error) throw new Error(error.message || 'Could not fulfill privacy request.');
}
