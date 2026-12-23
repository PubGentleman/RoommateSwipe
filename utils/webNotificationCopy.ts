/**
 * Web notification text (QA batch 2, Dec 22 2026). The database stores generic bodies
 * ("You matched with someone!") and push bodies written for the phone ("Open Rhome to see who sent you interest").
 * On the website we show the person's name when it is known, and web wording otherwise.
 */
export function webNotificationText(n: { body?: string | null; title?: string | null; message?: string | null; type?: string | null }, names: Record<string, string> = {}): string {
  const raw = String(n.body || n.title || n.message || 'Notification');
  const d: any = (n as any).data || (n as any).metadata || {};
  const otherId = d.other_user_id || d.otherUserId || d.sender_id || d.senderId || d.from_user_id || d.fromUserId || d.matched_user_id;
  const name = (otherId && names[String(otherId)]) || d.other_user_name || d.sender_name || d.name || '';
  if (/^You matched with someone!?/i.test(raw)) {
    return name ? raw.replace(/someone/i, String(name)) : raw;
  }
  if (/^Open Rhome to see who sent you interest\.?$/i.test(raw.trim())) return name ? `${name} sent you interest. Open it to see.` : 'Someone sent you interest. Open your matches to see who.';
  if (/^Open Rhome to see who is interested\.?$/i.test(raw.trim())) return 'Someone is interested in your listing. Open your inquiries to see who.';
  if (/^Open Rhome to /i.test(raw)) return raw.replace(/^Open Rhome to /i, 'Open this to ').replace(/^Open this to see/, 'See');
  return raw;
}

/** User ids whose names a notification list needs (match / interest notifications with generic text). */
export function notificationNameIds(items: any[]): string[] {
  const ids = new Set<string>();
  for (const n of items || []) {
    const raw = String(n?.body || '');
    if (!/someone|Open Rhome/i.test(raw)) continue;
    const d = n?.data || n?.metadata || {};
    const id = d.other_user_id || d.otherUserId || d.sender_id || d.senderId || d.from_user_id || d.fromUserId || d.matched_user_id;
    if (id) ids.add(String(id));
  }
  return [...ids];
}

const MATCH_DEDUPE_WINDOW_MS = 5 * 60 * 1000;

function matchDedupeKey(n: any): string | null {
  const type = String(n?.type || '').toLowerCase();
  if (type !== 'match' && type !== 'interest_accepted') return null;
  const d = n?.data || n?.metadata || {};
  const matchId = d.matchId || d.match_id;
  if (matchId) return `match:${String(matchId)}`;
  const otherId = d.other_user_id || d.otherUserId || d.matched_user_id || d.sender_id || d.senderId || d.from_user_id || d.fromUserId;
  const msg = String(n?.body || n?.title || n?.message || '').trim().toLowerCase();
  if (otherId) return `match_user:${String(otherId)}:${msg}`;
  return null;
}

/**
 * Deduplicate notifications for client rendering across initial fetch + realtime INSERT races.
 * - Always dedupes exact id matches (preserving read=true if either copy is read).
 * - Coalesces duplicate match notifications for the same matchId (or same other user + body within 5 min).
 * - Keeps distinct notifications intact.
 */
function interestSenderKey(n: any): { key: string; isSuper: boolean } | null {
  const type = String(n?.type || '').toLowerCase();
  if (type !== 'interest_received' && type !== 'super_interest') return null;
  const d = n?.data || n?.metadata || {};
  const senderId = d.sender_id || d.senderId || d.from_user_id || d.fromUserId || d.other_user_id || d.otherUserId;
  if (!senderId) return null;
  return { key: `interest:${String(senderId)}`, isSuper: type === 'super_interest' };
}

export function dedupeNotifications<T extends Record<string, any>>(items: readonly T[]): T[] {
  const out: T[] = [];
  const byId = new Map<string, number>();
  const byMatchKey = new Map<string, { index: number; ts: number }>();
  const byInterestKey = new Map<string, { index: number; ts: number; isSuper: boolean }>();

  for (const n of items || []) {
    if (!n) continue;
    const id = n.id != null ? String(n.id) : null;
    if (id && byId.has(id)) {
      const idx = byId.get(id)!;
      if ((n.is_read || n.read) && !(out[idx].is_read || out[idx].read)) {
        out[idx] = { ...out[idx], is_read: true, read: true };
      }
      continue;
    }

    const ts = n.created_at ? Date.parse(String(n.created_at)) : NaN;
    const mk = matchDedupeKey(n);
    if (mk && byMatchKey.has(mk)) {
      const prev = byMatchKey.get(mk)!;
      const isMatchIdKey = mk.startsWith('match:');
      const withinWindow = !Number.isFinite(ts) || !Number.isFinite(prev.ts) || Math.abs(prev.ts - ts) <= MATCH_DEDUPE_WINDOW_MS;
      if (isMatchIdKey || withinWindow) {
        if ((n.is_read || n.read) && !(out[prev.index].is_read || out[prev.index].read)) {
          out[prev.index] = { ...out[prev.index], is_read: true, read: true };
        }
        if (id) byId.set(id, prev.index);
        continue;
      }
    }

    const ik = interestSenderKey(n);
    if (ik && byInterestKey.has(ik.key)) {
      const prev = byInterestKey.get(ik.key)!;
      const withinWindow = !Number.isFinite(ts) || !Number.isFinite(prev.ts) || Math.abs(prev.ts - ts) <= MATCH_DEDUPE_WINDOW_MS;
      if (withinWindow) {
        const mergedRead = !!(n.is_read || n.read || out[prev.index].is_read || out[prev.index].read);
        if (ik.isSuper && !prev.isSuper) {
          out[prev.index] = mergedRead ? { ...n, is_read: true, read: true } : n;
          byInterestKey.set(ik.key, { index: prev.index, ts: Number.isFinite(ts) ? ts : prev.ts, isSuper: true });
        } else if (mergedRead && !(out[prev.index].is_read || out[prev.index].read)) {
          out[prev.index] = { ...out[prev.index], is_read: true, read: true };
        }
        if (id) byId.set(id, prev.index);
        continue;
      }
    }

    const idx = out.length;
    out.push(n);
    if (id) byId.set(id, idx);
    if (mk) byMatchKey.set(mk, { index: idx, ts });
    if (ik) byInterestKey.set(ik.key, { index: idx, ts, isSuper: ik.isSuper });
  }
  return out;
}
