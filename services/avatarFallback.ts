import { supabase } from '../lib/supabase';
import { isRemotePhoto } from '../utils/avatar';

/**
 * For user rows whose avatar_url is missing or not loadable, fill avatar_url from profiles.photos[0] (public column).
 * Mutates and returns the rows. Never throws; on error rows are returned unchanged.
 */
export async function fillAvatarFallbacks<T extends { id?: string | null; avatar_url?: string | null }>(rows: (T | null | undefined)[]): Promise<(T | null | undefined)[]> {
  const need = rows.filter((r): r is T => !!r && !!r.id && !isRemotePhoto(r.avatar_url));
  const ids = Array.from(new Set(need.map((r) => r.id as string)));
  if (!ids.length) return rows;
  try {
    const { data } = await supabase.from('profiles').select('user_id, photos').in('user_id', ids);
    const byId = new Map<string, string>();
    for (const p of (data || []) as any[]) {
      const first = (p.photos || []).find((x: unknown) => isRemotePhoto(x));
      if (first) byId.set(p.user_id, first);
    }
    for (const r of need) { const u = byId.get(r.id as string); if (u) (r as any).avatar_url = u; }
  } catch { /* keep rows as they are */ }
  return rows;
}
