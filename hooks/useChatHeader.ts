import { useCallback, useEffect, useState } from 'react';
import {
  loadChatHeader,
  reportFromChatHeader,
  blockFromChatHeader,
  leaveFromChatHeader,
  sharedMediaParams,
  type ChatHeaderData,
  type ChatHeaderInput,
} from '../services/chatHeaderActions';

/** CTO-63: header data (avatar, name, verified, Pi, menu actions) and the menu actions themselves. */
export function useChatHeader(input: ChatHeaderInput | null) {
  const [header, setHeader] = useState<ChatHeaderData | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    if (!input?.threadId) { setHeader(null); return; }
    try {
      setHeader(await loadChatHeader(input));
      setError(null);
    } catch (e: any) {
      setError(e?.message || 'Could not load chat header');
    }
  }, [input?.threadId, input?.kind, input?.otherUserId, input?.groupId, input?.viewerId]);

  useEffect(() => { reload(); }, [reload]);

  return {
    header,
    error,
    reload,
    report: (reason: string, details?: string) =>
      reportFromChatHeader(input!.viewerId, { kind: input!.kind, otherUserId: input!.otherUserId, groupId: input!.groupId, matchId: input!.threadId }, reason, details),
    block: () => blockFromChatHeader(input!.viewerId, input!.otherUserId || ''),
    leave: () => leaveFromChatHeader(input!.viewerId, { kind: input!.kind, groupId: input!.groupId }),
    mediaParams: () => sharedMediaParams({ kind: input!.kind, matchId: input!.threadId, groupId: input!.groupId }),
  };
}
