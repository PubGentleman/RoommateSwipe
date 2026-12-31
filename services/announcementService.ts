/**
 * CTO-246: admin announcements client service. Super-admin only on the server
 * (each RPC calls require_admin_role(['super_admin'])). Nothing sends automatically:
 * sendAnnouncement only marks the announcement 'sending' and enqueues deliveries; the
 * send-announcement Edge Function then processes that one announcement when invoked.
 */
import { supabase } from '../lib/supabase';

export type AnnouncementAudience = 'all' | 'renters' | 'hosts' | 'self';
export type AnnouncementChannel = 'email' | 'in_app' | 'push' | 'sms';
export type AnnouncementStatus = 'draft' | 'sending' | 'sent' | 'cancelled';

export interface Announcement {
  id: string;
  title: string;
  body_markdown: string;
  audience: AnnouncementAudience;
  channels: AnnouncementChannel[];
  status: AnnouncementStatus;
  is_test: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  send_requested_at: string | null;
  sent_at: string | null;
  cancelled_at: string | null;
  recipient_count: number;
  queued_count: number;
  sent_count: number;
  failed_count: number;
  skipped_count: number;
}

export interface AnnouncementResult {
  ok: boolean;
  status: string;
  announcement?: Announcement;
  enqueued?: number;
  current?: string;
  error?: string;
}

export interface AudiencePreview {
  ok: boolean;
  status?: string;
  audience?: AnnouncementAudience;
  is_test?: boolean;
  recipients?: number;
  by_channel?: Partial<Record<AnnouncementChannel, number>>;
  email_ready?: boolean;
  by_role?: Record<string, number>;
  error?: string;
}

async function rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) return { ok: false, status: 'error', error: error.message } as unknown as T;
  return data as T;
}

export function createAnnouncement(input: { title: string; bodyMarkdown: string; audience: AnnouncementAudience; channels: AnnouncementChannel[] }) {
  return rpc<AnnouncementResult>('admin_create_announcement', {
    p_title: input.title, p_body_markdown: input.bodyMarkdown, p_audience: input.audience, p_channels: input.channels,
  });
}

export function updateAnnouncement(id: string, patch: { title?: string; bodyMarkdown?: string; audience?: AnnouncementAudience; channels?: AnnouncementChannel[] }) {
  return rpc<AnnouncementResult>('admin_update_announcement', {
    p_id: id,
    p_title: patch.title ?? null,
    p_body_markdown: patch.bodyMarkdown ?? null,
    p_audience: patch.audience ?? null,
    p_channels: patch.channels ?? null,
  });
}

export function listAnnouncements(limit = 50, offset = 0) {
  return rpc<{ ok: boolean; items?: Announcement[]; total?: number; error?: string }>('admin_list_announcements', { p_limit: limit, p_offset: offset });
}

/** Server signal for the admin composer. Missing or failed reads keep Email disabled. */
export async function getAnnouncementEmailReady(): Promise<boolean> {
  try {
    const { data, error } = await (supabase as any).rpc('get_public_app_flags');
    return !error && !!data && data.announcement_email_ready === true;
  } catch {
    return false;
  }
}

export function previewAudienceCount(input: { id?: string; audience?: AnnouncementAudience; channels?: AnnouncementChannel[] }) {
  return rpc<AudiencePreview>('admin_preview_audience_count', {
    p_audience: input.audience ?? null, p_channels: input.channels ?? null, p_id: input.id ?? null,
  });
}

/** Call only from the admin's explicit Send button. */
export function sendAnnouncement(id: string) {
  return rpc<AnnouncementResult>('admin_send_announcement', { p_id: id });
}

export function cancelAnnouncement(id: string) {
  return rpc<AnnouncementResult>('admin_cancel_announcement', { p_id: id });
}

/** Asks the Edge Function to process queued deliveries for an announcement the admin already sent. */
export async function processAnnouncementDeliveries(id: string) {
  const { data, error } = await supabase.functions.invoke('send-announcement', { body: { announcement_id: id } });
  if (error) return { ok: false, status: 'error', error: error.message };
  return data;
}

// ---------- CTO-246 step 2 ----------
export interface AnnouncementExtras { cta_label?: string | null; cta_url?: string | null; image_url?: string | null }
export interface ChannelStats { channel: AnnouncementChannel; queued: number; sent: number; delivered: number; failed: number; skipped: number; opened: number | null; clicks: number | null }

export function setAnnouncementExtras(id: string, extras: { ctaLabel?: string | null; ctaUrl?: string | null; imageUrl?: string | null }) {
  return rpc<AnnouncementResult>('admin_set_announcement_extras', {
    p_id: id, p_cta_label: extras.ctaLabel ?? null, p_cta_url: extras.ctaUrl ?? null, p_image_url: extras.imageUrl ?? null,
  });
}

export function getAnnouncementDetail(id: string) {
  return rpc<{ ok: boolean; announcement?: Announcement & AnnouncementExtras; by_channel?: ChannelStats[]; opened_tracked?: boolean; status?: string; error?: string }>('admin_get_announcement', { p_id: id });
}

/** Re-queues only the failed deliveries of one channel. Call only from the admin's explicit Retry button. */
export function retryAnnouncementChannel(id: string, channel: AnnouncementChannel) {
  return rpc<AnnouncementResult & { requeued?: number }>('admin_retry_announcement_channel', { p_id: id, p_channel: channel });
}

export interface MyAnnouncement {
  id: string;
  title: string;
  body: string;
  cta_label: string | null;
  cta_url: string | null;
  image_url: string | null;
  is_test: boolean;
  notification_id: string;
  created_at: string;
  read: boolean;
  card_dismissed: boolean;
  row_dismissed: boolean;
}

export async function getMyAnnouncements(): Promise<MyAnnouncement[]> {
  const { data, error } = await supabase.rpc('get_my_announcements');
  if (error || !data?.ok) return [];
  return (data.items ?? []) as MyAnnouncement[];
}

export async function setMyAnnouncementState(id: string, action: 'dismiss_card' | 'undo_card' | 'dismiss_row' | 'read' | 'seen' | 'click'): Promise<boolean> {
  const { data, error } = await supabase.rpc('set_my_announcement_state', { p_announcement_id: id, p_action: action });
  return !error && !!data?.ok;
}

/** Button links may only point at rhomeapp.io. */
export function isRhomeLink(u: string | null | undefined): boolean {
  const t = (u ?? '').trim();
  if (!t) return true;
  return /^(\/[A-Za-z0-9/_?=&.%#-]*|(https:\/\/)?(www\.)?rhomeapp\.io(\/[A-Za-z0-9/_?=&.%#-]*)?)$/.test(t);
}

export function rhomeLinkPath(u: string | null | undefined): string | null {
  const t = (u ?? '').trim();
  if (!t || !isRhomeLink(t)) return null;
  if (t.startsWith('/')) return t;
  const rest = t.replace(/^(https:\/\/)?(www\.)?rhomeapp\.io/, '');
  return rest || '/';
}
