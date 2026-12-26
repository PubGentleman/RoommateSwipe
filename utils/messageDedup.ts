/**
 * Message list deduplication helpers shared by ChatScreen (and unit tests).
 * Prevents optimistic / local temp messages and realtime + send-response races
 * from rendering duplicate sent bubbles.
 */

export interface DedupableMessage {
  id: string;
  senderId?: string;
  text?: string;
  content?: string;
  timestamp?: string | number | Date;
  message_type?: string;
}

const OPTIMISTIC_WINDOW_MS = 60_000;

export function isOptimisticMessageId(id: string | undefined | null): boolean {
  if (!id || typeof id !== 'string') return false;
  return (
    id.startsWith('temp-') ||
    id.startsWith('temp_') ||
    id.startsWith('msg_') ||
    id.startsWith('voice-')
  );
}

function messageText(m: DedupableMessage): string {
  return String(m.text ?? m.content ?? '').trim();
}

function messageTimeMs(m: DedupableMessage): number {
  if (m.timestamp == null) return NaN;
  if (m.timestamp instanceof Date) return m.timestamp.getTime();
  if (typeof m.timestamp === 'number') return m.timestamp;
  const parsed = Date.parse(m.timestamp);
  return Number.isNaN(parsed) ? NaN : parsed;
}

function isSameOptimisticPayload(optimistic: DedupableMessage, incoming: DedupableMessage): boolean {
  if (!isOptimisticMessageId(optimistic.id) || isOptimisticMessageId(incoming.id)) return false;
  if (!optimistic.senderId || optimistic.senderId !== incoming.senderId) return false;

  // Optimistic voice messages match the real server voice message from the same sender.
  if (optimistic.id.startsWith('voice-') && incoming.message_type === 'voice') {
    return true;
  }

  const optText = messageText(optimistic);
  const incText = messageText(incoming);
  if (!optText || optText !== incText) return false;

  const t1 = messageTimeMs(optimistic);
  const t2 = messageTimeMs(incoming);
  if (Number.isNaN(t1) || Number.isNaN(t2)) return true;
  return Math.abs(t1 - t2) <= OPTIMISTIC_WINDOW_MS;
}

/**
 * Append an incoming (send-response, realtime, or optimistic) message without duplicating
 * an existing message with the same id or leaving a stale optimistic bubble behind.
 */
export function appendMessageDedup<T extends DedupableMessage>(prev: T[], incoming: T): T[] {
  const existingIdx = prev.findIndex((m) => m.id === incoming.id);
  if (existingIdx >= 0) {
    // Keep existing position; prefer incoming fields when defined so server metadata/read state wins.
    const next = prev.slice();
    next[existingIdx] = { ...prev[existingIdx], ...incoming };
    return next;
  }

  if (!isOptimisticMessageId(incoming.id)) {
    const optIdx = prev.findIndex((m) => isSameOptimisticPayload(m, incoming));
    if (optIdx >= 0) {
      const next = prev.slice();
      next[optIdx] = incoming;
      // Drop any additional duplicate optimistic copies matching the same server message.
      return next.filter((m, idx) => idx === optIdx || !isSameOptimisticPayload(m, incoming));
    }
  }

  return [...prev, incoming];
}

/**
 * Deduplicate an entire loaded message list by id and collapse optimistic temp rows
 * that match a real server row from the same sender with identical text.
 */
export function dedupeMessages<T extends DedupableMessage>(messages: T[]): T[] {
  const out: T[] = [];
  for (const msg of messages) {
    if (!msg || !msg.id) continue;
    const idx = out.findIndex((m) => m.id === msg.id);
    if (idx >= 0) {
      out[idx] = { ...out[idx], ...msg };
      continue;
    }
    if (!isOptimisticMessageId(msg.id)) {
      const filtered = out.filter((m) => !isSameOptimisticPayload(m, msg));
      filtered.push(msg);
      out.length = 0;
      out.push(...filtered);
      continue;
    }
    const alreadyOnServer = out.some((m) => isSameOptimisticPayload(msg, m));
    if (!alreadyOnServer) {
      out.push(msg);
    }
  }
  return out;
}
