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
