import React, { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { fetchMyProfileRow } from '../../lib/publicColumns';
import { RENTER_PAYWALL_ENABLED } from '../../constants/renterPaywall';
import { assertRoommateChatAllowed } from '../../services/renterPaywallService';
import { DraftWithPiButton, fillIfComposerEmpty } from './DraftWithPiButton';
import type { DraftThreadKind } from '../../services/piDraftWithPi';

/** Same support account as services/supportChatService.ts. */
const PI_SUPPORT_USER_ID = '00000000-0000-0000-0000-000000000001';

export function useWebPiProfile(userId?: string | null): any {
  const [profile, setProfile] = useState<any>(null);
  useEffect(() => {
    if (!userId) return;
    fetchMyProfileRow().then(({ data }) => setProfile(data ?? null)).catch(() => undefined);
  }, [userId]);
  return profile;
}

export function webChatPiVisible(o: {
  loading: boolean;
  loadedForMatchId: string | null;
  matchId?: string | null;
  messageCount: number;
  isGroup: boolean;
}): boolean {
  return !o.loading && o.loadedForMatchId === o.matchId && o.messageCount === 0 && !o.isGroup && !!o.matchId;
}

/** Renter and host use the same inputs: a conversation attached to a listing drafts a listing message. */
export function webChatPiContext(listingId: string | null | undefined, listingTitle: string | null | undefined, myProfile: any) {
  return {
    kind: (listingId ? 'host' : 'roommate') as DraftThreadKind,
    myProfile,
    otherFirstName: null,
    listing: listingId ? { title: listingTitle } : null,
  };
}

/** Hidden, support, closed or non-direct conversations in the Messages inbox. */
export function inboxPiConversationEligible(conv: any, activeMatchId: string | null | undefined, userId?: string | null): boolean {
  if (!conv || !activeMatchId || !userId || conv.matchId !== activeMatchId) return false;
  const otherId = conv.participant?.id;
  if (!otherId || String(otherId) === String(userId)) return false;
  if (conv.isGroup || conv.groupId || ['group', 'inquiry'].includes(String(conv.matchType || ''))) return false;
  if (/^(group-|inquiry_|conv-interest-|support)/.test(String(activeMatchId))) return false;
  if (conv.isSupportThread || conv.isSupport || conv.is_support_thread || conv.matchType === 'support'
    || String(otherId) === PI_SUPPORT_USER_ID || String(userId) === PI_SUPPORT_USER_ID) return false;
  if (conv.isBlocked || conv.blocked || conv.closed || conv.isClosed || conv.closed_at || conv.closedAt
    || conv.readOnly || conv.isReadOnly || conv.read_only) return false;
  return true;
}

/** Re-read the conversation before offering a draft. Any failed check hides it. */
export async function canOfferInboxPiDraft(userId: string, matchId: string, otherId: string): Promise<boolean> {
  try {
    const [match, blocks] = await Promise.all([
      supabase.from('matches')
        .select('id, user_id_1, user_id_2, match_type, status, is_support_thread, support_status, closed_at')
        .eq('id', matchId).maybeSingle(),
      supabase.from('blocked_users').select('id')
        .or(`and(blocker_id.eq.${userId},blocked_id.eq.${otherId}),and(blocker_id.eq.${otherId},blocked_id.eq.${userId})`)
        .limit(1),
      assertRoommateChatAllowed(userId, { matchId }, { enabled: RENTER_PAYWALL_ENABLED, openSheet: false }),
    ]);
    if (match.error || !match.data || blocks.error || !Array.isArray(blocks.data) || blocks.data.length > 0) return false;
    const m: any = match.data;
    const participants = [String(m.user_id_1), String(m.user_id_2)];
    if (!participants.includes(String(userId)) || !participants.includes(String(otherId))) return false;
    if (m.status !== 'matched' || m.closed_at) return false;
    if (m.is_support_thread || ['support', 'group', 'inquiry'].includes(String(m.match_type || ''))) return false;
    if (m.support_status && m.support_status !== 'open') return false;
    return true;
  } catch {
    return false;
  }
}

/** Mount with a key per user and conversation so leaving that conversation discards pending drafts. */
export function InboxPiDraft({
  userId,
  conversation,
  value,
  setValue,
  myProfile,
  sending,
}: {
  userId: string;
  conversation: any;
  value: string;
  setValue: React.Dispatch<React.SetStateAction<string>>;
  myProfile: any;
  sending: boolean;
}) {
  const matchId: string = conversation.matchId;
  const otherId: string = conversation.participant?.id;
  const checkKey = JSON.stringify([userId, matchId, otherId]);
  const [checked, setChecked] = useState<{ key: string; allowed: boolean } | null>(null);

  useEffect(() => {
    let alive = true;
    setChecked(null);
    canOfferInboxPiDraft(userId, matchId, otherId).then((allowed) => {
      if (alive) setChecked({ key: checkKey, allowed });
    });
    return () => { alive = false; };
  }, [userId, matchId, otherId, checkKey]);

  const allowed = checked?.key === checkKey && checked.allowed && inboxPiConversationEligible(conversation, matchId, userId);
  return (
    <DraftWithPiButton
      key={checkKey}
      {...webChatPiContext(conversation.listingId, conversation.listingTitle, myProfile)}
      visible={allowed && !sending}
      value={value}
      onPrefill={(text) => fillIfComposerEmpty(setValue, text)}
    />
  );
}
