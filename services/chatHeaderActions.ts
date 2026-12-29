/**
 * CTO-63 chat header data and actions (logic only; layout waits for Designer's Messages spec).
 *
 * Header data: avatar, name, verified, one Pi entry.
 * Menu actions: shared media, report (existing public.reports queue), block, leave (group or inquiry).
 */
import { supabase } from '../lib/supabase';
import { displayNameOf } from '../utils/displayName';
import { reportUser, reportGroup, blockUser } from './moderationService';
import { chatReportDetails } from '../utils/chatSafety';
import { leaveGroup, leaveInquiry } from './groupService';

export type ChatThreadKind = 'direct' | 'group' | 'inquiry';
export type ChatMenuActionId = 'media' | 'report' | 'block' | 'leave_group' | 'leave_inquiry';

export interface ChatHeaderData {
  kind: ChatThreadKind;
  threadId: string;
  avatarUrl: string | null;
  name: string;
  verified: boolean;
  /** One Pi entry, with the chat it should talk about. */
  pi: { conversationId: string; kind: ChatThreadKind; otherUserId: string | null; groupId: string | null };
  menu: ChatMenuActionId[];
}

export interface ChatHeaderInput {
  kind: ChatThreadKind;
  threadId: string;
  viewerId: string;
  otherUserId?: string | null;
  groupId?: string | null;
  fallbackName?: string | null;
}

export function chatMenuActions(kind: ChatThreadKind, hasOtherUser: boolean): ChatMenuActionId[] {
  if (kind === 'inquiry') return ['media', 'report', 'block', 'leave_inquiry'];
  if (kind === 'group') return ['media', 'report', 'leave_group'];
  return hasOtherUser ? ['media', 'report', 'block'] : ['media'];
}

export async function loadChatHeader(input: ChatHeaderInput): Promise<ChatHeaderData> {
  let avatarUrl: string | null = null;
  let name = input.fallbackName || '';
  let verified = false;

  if (input.kind === 'direct' && input.otherUserId) {
    const { data } = await supabase
      .from('users')
      .select('id, display_name, avatar_url, identity_verified, selfie_verified')
      .eq('id', input.otherUserId)
      .maybeSingle();
    if (data) {
      avatarUrl = (data as any).avatar_url ?? null;
      name = displayNameOf(data as any, name || 'Unknown');
      verified = !!(data as any).identity_verified || !!(data as any).selfie_verified;
    }
  } else if (input.groupId) {
    const { data } = await supabase
      .from('groups')
      .select('id, name, photo_url')
      .eq('id', input.groupId)
      .maybeSingle();
    if (data) {
      avatarUrl = (data as any).photo_url ?? null;
      name = (data as any).name || name || (input.kind === 'inquiry' ? 'Inquiry' : 'Group chat');
    }
  }

  return {
    kind: input.kind,
    threadId: input.threadId,
    avatarUrl,
    name: name || 'Unknown',
    verified,
    pi: {
      conversationId: input.threadId,
      kind: input.kind,
      otherUserId: input.otherUserId ?? null,
      groupId: input.groupId ?? null,
    },
    menu: chatMenuActions(input.kind, !!input.otherUserId),
  };
}

/** Report goes into the existing reports queue (reported_type user or group). */
export async function reportFromChatHeader(
  viewerId: string,
  target: { kind: ChatThreadKind; otherUserId?: string | null; groupId?: string | null; matchId?: string | null },
  reason: string,
  details?: string,
) {
  if (target.kind === 'direct' && target.otherUserId) {
    return reportUser(viewerId, target.otherUserId, reason, chatReportDetails(target.matchId || '', details));
  }
  if (target.groupId) return reportGroup(viewerId, target.groupId, reason, details);
  throw new Error('Nothing to report');
}

export async function blockFromChatHeader(viewerId: string, otherUserId: string) {
  return blockUser(viewerId, otherUserId);
}

export async function leaveFromChatHeader(
  viewerId: string,
  target: { kind: ChatThreadKind; groupId?: string | null },
): Promise<'left' | 'archived' | 'deleted'> {
  if (!target.groupId) throw new Error('Nothing to leave');
  if (target.kind === 'inquiry') return leaveInquiry(target.groupId);
  return leaveGroup(viewerId, target.groupId);
}

/** Shared media route params for the existing shared-media screen. */
export function sharedMediaParams(target: { kind: ChatThreadKind; matchId?: string | null; groupId?: string | null }) {
  return target.kind === 'direct'
    ? { matchId: target.matchId ?? undefined }
    : { groupId: target.groupId ?? undefined };
}
