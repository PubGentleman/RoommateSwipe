import { useEffect, useMemo, useState } from 'react';
import { getGroupCardMembersBatch, getGroupMemberPreviews, type GroupMemberPreview } from '../services/groupMemberPreviewService';
import type { GroupCardMember } from '../utils/groupCardMembers';

/** Member previews (avatar + first name) for the group cards on screen, keyed by group id. */
export function useGroupCardMembers(groupIds: Array<string | null | undefined>, enabled = true): Record<string, GroupCardMember[]> {
  const key = useMemo(() => Array.from(new Set(groupIds.filter((x): x is string => !!x))).sort().join(','), [groupIds]);
  const [map, setMap] = useState<Record<string, GroupCardMember[]>>({});
  useEffect(() => {
    let live = true;
    if (!enabled || !key) return;
    getGroupCardMembersBatch(key.split(','))
      .then((m) => { if (live) setMap((prev) => ({ ...prev, ...m })); })
      .catch(() => {});
    return () => { live = false; };
  }, [key, enabled]);
  return map;
}

/** Full public member list for one group (detail view). */
export function useGroupMemberPreviews(groupId: string | null | undefined, viewer: any, enabled = true) {
  const [members, setMembers] = useState<GroupMemberPreview[]>([]);
  const [card, setCard] = useState<any>(null);
  const [loading, setLoading] = useState(!!groupId && enabled);
  const viewerKey = viewer?.id || '';
  useEffect(() => {
    let live = true;
    if (!groupId || !enabled) { setLoading(false); return; }
    setLoading(true);
    getGroupMemberPreviews(groupId, viewer)
      .then((r) => { if (live) { setMembers(r.members); setCard(r.card); } })
      .catch(() => { if (live) { setMembers([]); setCard(null); } })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groupId, viewerKey, enabled]);
  return { members, card, loading };
}
