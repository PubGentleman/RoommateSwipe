/**
 * Offline evaluation of smart-v1 on SYNTHETIC data (no network, no DB).
 *   node --experimental-transform-types scripts/evaluate-matching.ts [--n 400] [--json out.json]
 * Reports: AUC of score vs. positive outcome (like / match / conversation), calibration by score
 * band, headline metrics, and the old-vs-new comparison of the deck (repeats shown in a session).
 * Real numbers need a Supabase export of match_learning_signals; these are a sanity check only.
 */
import { writeFileSync } from 'node:fs';
import { scoreMatch, auc, calibration, computeMetrics, rankDeck, buildExclusionSet } from '../supabase/functions/_shared/matching/index.ts';
import { generatePeople, simulateEvents, toMatchProfile, SYNTHETIC_LABEL } from './lib/synthetic.ts';

const arg = (k: string, d?: string) => { const i = process.argv.indexOf(`--${k}`); return i > -1 ? process.argv[i + 1] : d; };
const n = Number(arg('n', '400'));
const people = generatePeople(n);
const profiles = new Map(people.map((p) => [p.id, toMatchProfile(p)]));
const events = simulateEvents(people, 40);

const pairOutcome = new Map<string, Set<string>>();
for (const e of events) { const k = `${e.user_id}|${e.target_user_id}`; (pairOutcome.get(k) ?? pairOutcome.set(k, new Set()).get(k)!).add(e.signal_type); }
const points = (pred: (s: Set<string>) => boolean) => [...pairOutcome].map(([k, s]) => {
  const [a, b] = k.split('|');
  return { score: scoreMatch(profiles.get(a)!, profiles.get(b)!).score, positive: pred(s) };
});
const like = points((s) => s.has('like'));
const match = points((s) => s.has('match'));
const convo = points((s) => s.has('multi_message'));

// Deck hygiene: simulate one session where the user swipes the whole deck twice.
const viewer = people[0];
const swipes = events.filter((e) => e.user_id === viewer.id).map((e) => ({ recipient_id: e.target_user_id, action: e.signal_type === 'like' ? 'like' : 'pass', created_at: e.created_at }))
  .filter((s) => ['like', 'pass'].includes(s.action));
const excl = buildExclusionSet({ userId: viewer.id, blockedIds: [], swipes, stage: 'normal' });
const cands = people.filter((p) => !excl.has(p.id)).map((p) => ({ item: p.id, profile: profiles.get(p.id)! }));
const seen = new Set<string>();
const first = rankDeck({ viewer: profiles.get(viewer.id)!, candidates: cands, signalCount: swipes.length, seed: 'eval' });
first.forEach((r) => seen.add(r.item));
const second = rankDeck({ viewer: profiles.get(viewer.id)!, candidates: cands, signalCount: swipes.length, seed: 'eval', sessionSeen: seen });
const swipedShown = first.filter((r) => swipes.some((s) => s.recipient_id === r.item)).length;

const out = {
  label: SYNTHETIC_LABEL, people: n, pairs: pairOutcome.size,
  auc: { like: auc(like), match: auc(match), conversation: auc(convo) },
  calibration_match: calibration(match),
  metrics: computeMetrics(events as any),
  deck: { size: first.length, previouslySwipedShown: swipedShown, repeatsInSameSession: second.length, belowThresholdShown: first.filter((r) => r.match.rankScore < 40).length },
};
console.log(JSON.stringify(out, null, 2));
const j = arg('json'); if (j) writeFileSync(j, JSON.stringify(out, null, 2));
