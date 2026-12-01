import type { LearningSignal } from './learning.ts';

export interface MatchingMetrics {
  likes: number;
  passes: number;
  matches: number;
  replies: number;
  deepConversations: number;
  /** matches / likes */
  matchRate: number;
  /** reply signals / matches */
  replyRate: number;
  /** multi_message threads / matches */
  conversationDepthRate: number;
}

/** Aggregate signals (one user's, or everyone's offline) into the headline metrics. */
export function computeMetrics(signals: Pick<LearningSignal, 'signal_type'>[]): MatchingMetrics {
  const count = (t: string) => signals.filter((s) => s.signal_type === t).length;
  const likes = count('like') + count('super_like');
  const matches = count('match');
  const replies = count('reply');
  const deep = count('multi_message');
  const r = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 1000) / 1000 : 0);
  return {
    likes, passes: count('pass'), matches, replies, deepConversations: deep,
    matchRate: r(matches, likes), replyRate: r(replies, matches), conversationDepthRate: r(deep, matches),
  };
}

/** AUC of score vs. positive outcome (higher = score separates good matches from bad). */
export function auc(points: Array<{ score: number; positive: boolean }>): number {
  const pos = points.filter((p) => p.positive), neg = points.filter((p) => !p.positive);
  if (!pos.length || !neg.length) return 0.5;
  let wins = 0;
  for (const p of pos) for (const n of neg) wins += p.score > n.score ? 1 : p.score === n.score ? 0.5 : 0;
  return Math.round((wins / (pos.length * neg.length)) * 1000) / 1000;
}

/** Outcome rate by score decile (calibration: do 80+ scores lead to conversations?). */
export function calibration(points: Array<{ score: number; positive: boolean }>): Array<{ bucket: string; n: number; rate: number }> {
  const buckets = new Map<number, { n: number; pos: number }>();
  for (const p of points) {
    const b = Math.min(9, Math.floor(p.score / 10));
    const cur = buckets.get(b) ?? { n: 0, pos: 0 };
    cur.n++; if (p.positive) cur.pos++;
    buckets.set(b, cur);
  }
  return [...buckets.entries()].sort((a, b) => a[0] - b[0]).map(([b, v]) => ({ bucket: `${b * 10}-${b * 10 + 9}`, n: v.n, rate: Math.round((v.pos / v.n) * 1000) / 1000 }));
}
