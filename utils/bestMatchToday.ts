import { supabase, isSupabaseConfigured } from '../lib/supabase';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { USER_WITH_PROFILE_PUBLIC_SELECT } from '../lib/publicColumns';
const TTL_MS = 24 * 60 * 60 * 1000;

export async function getBestMatchToday(userId: string): Promise<{
  profile: any; score: number; reason: string;
} | null> {
  if (!isSupabaseConfigured) return null;

  const cacheKey = `@rhome/best_match_today_${userId}`;
  try {
    const cached = await AsyncStorage.getItem(cacheKey);
    if (cached) {
      const parsed = JSON.parse(cached);
      if (Date.now() - parsed.cachedAt < TTL_MS) return parsed.data;
    }
  } catch {}

  const { data: scoreRows } = await supabase
    .from('match_scores')
    .select('user_id, target_id, score, breakdown')
    .or(`user_id.eq.${userId},target_id.eq.${userId}`)
    .gte('score', 70)
    .order('score', { ascending: false })
    .limit(1);

  if (!scoreRows || scoreRows.length === 0) return null;

  const row = scoreRows[0];
  const otherId = row.user_id === userId ? row.target_id : row.user_id;

  const { data: otherUser } = await supabase
    .from('users')
    .select(USER_WITH_PROFILE_PUBLIC_SELECT)
    .eq('id', otherId)
    .single();

  if (!otherUser) return null;

  let reason = '';
  const b = row.breakdown ?? {};

  const highlights: string[] = [];
  if (b.sleep >= 10) highlights.push('sleep schedule');
  if (b.cleanliness >= 10) highlights.push('cleanliness');
  if (b.budget >= 10) highlights.push('budget');
  if (b.location >= 12) highlights.push('neighborhood');
  if (b.age >= 6) highlights.push('age');
  if (b.personality >= 10) highlights.push('personality');

  if (highlights.length >= 2) {
    reason = `Strong match on ${highlights.slice(0, 3).join(', ')}`;
  } else if (highlights.length === 1) {
    reason = `Great ${highlights[0]} compatibility and solid overall match`;
  } else {
    reason = 'High compatibility across multiple factors';
  }

  const result = { profile: otherUser, score: row.score, reason };
  try {
    await AsyncStorage.setItem(cacheKey, JSON.stringify({ data: result, cachedAt: Date.now() }));
  } catch {}
  return result;
}

/**
 * Best match from the deck the person is already looking at (same score as the card chip). Needs a score of 70+ and at least
 * half of the score's weight answered on both sides; the reason is the first things the deck says you share.
 */
export function bestMatchFromDeck(deck: any[]): { profile: any; score: number; reason: string } | null {
  let best: any = null;
  for (const p of deck || []) {
    const score = typeof p?._match?.score === 'number' ? p._match.score : p?.compatibility;
    if (typeof score !== 'number' || !Number.isFinite(score) || score < 70) continue;
    if (typeof p?._match?.confidence === 'number' && p._match.confidence < 0.5) continue;
    if (!best || score > best.score) best = { p, score };
  }
  if (!best) return null;
  const reasons: string[] = (best.p._match?.why?.reasons ?? []).filter((r: unknown) => typeof r === 'string' && r);
  const reason = reasons.length >= 2 ? `${reasons[0]} · ${reasons[1]}` : reasons[0] ?? 'High compatibility across multiple factors';
  return { profile: best.p, score: Math.round(best.score), reason };
}
