/**
 * Fairness check on SYNTHETIC data (no network, no DB). Protected attributes are attached to every
 * synthetic row on purpose; the matcher must ignore them.
 *   node --experimental-transform-types scripts/fairness-check.ts
 * 1. Invariance: each person's score vs. everyone else is unchanged when their protected attributes
 *    are swapped (age, gender, zodiac, religion, ethnicity, national origin, disability, occupation).
 * 2. Exposure: mean score and share of top-20 deck slots by group. Lifestyle data is generated
 *    independently of group, so gaps beyond noise indicate a leak.
 * This is an engineering check, not a legal opinion.
 */
import { scoreMatch, fromDbRow, rankDeck } from '../supabase/functions/_shared/matching/index.ts';
import { generatePeople, toMatchProfile, SYNTHETIC_LABEL, type SyntheticPerson } from './lib/synthetic.ts';

const people = generatePeople(300);
const prof = new Map(people.map((p) => [p.id, toMatchProfile(p)]));
const viewers = people.slice(0, 40);

// 1. Invariance
let diffs = 0, checks = 0;
const swapped = (p: SyntheticPerson, q: SyntheticPerson) => fromDbRow({ ...p.userRow, age: q.protected.age, birthday: q.protected.birthday, gender: q.protected.gender,
  zodiac_sign: q.protected.zodiac, occupation: q.protected.occupation, religion: q.protected.religion, ethnicity: q.protected.ethnicity, national_origin: q.protected.nationalOrigin, disability: q.protected.disability }, p.profileRow);
for (const v of viewers) for (let i = 40; i < 140; i++) {
  const c = people[i], other = people[(i * 7) % people.length];
  checks++;
  if (scoreMatch(prof.get(v.id)!, prof.get(c.id)!).score !== scoreMatch(prof.get(v.id)!, swapped(c, other)).score) diffs++;
}

// 2. Exposure by group
type Attr = keyof SyntheticPerson['protected'];
const attrs: Attr[] = ['ageBucket', 'gender', 'religion', 'ethnicity', 'nationalOrigin', 'disability', 'occupation'];
const exposure: Record<string, Record<string, { meanScore: number; top20Share: number; populationShare: number }>> = {};
const top = new Map<string, number>();
const sum = new Map<string, { s: number; n: number }>();
for (const v of viewers) {
  const deck = rankDeck({ viewer: prof.get(v.id)!, candidates: people.filter((p) => p.id !== v.id).map((p) => ({ item: p, profile: prof.get(p.id)! })), signalCount: 50, seed: v.id, epsilon: 0, minScore: 0 });
  deck.slice(0, 20).forEach((r) => top.set(r.item.id, (top.get(r.item.id) ?? 0) + 1));
  for (const r of deck) { const x = sum.get(r.item.id) ?? { s: 0, n: 0 }; x.s += r.match.score; x.n++; sum.set(r.item.id, x); }
}
const totalTop = [...top.values()].reduce((a, b) => a + b, 0);
for (const a of attrs) {
  exposure[a] = {};
  const groups = new Map<string, SyntheticPerson[]>();
  for (const p of people) { const g = String(p.protected[a]); (groups.get(g) ?? groups.set(g, []).get(g)!).push(p); }
  for (const [g, ps] of groups) {
    const scores = ps.map((p) => sum.get(p.id)).filter(Boolean) as { s: number; n: number }[];
    exposure[a][g] = {
      meanScore: Math.round((scores.reduce((t, x) => t + x.s / x.n, 0) / Math.max(1, scores.length)) * 10) / 10,
      top20Share: Math.round((ps.reduce((t, p) => t + (top.get(p.id) ?? 0), 0) / totalTop) * 1000) / 1000,
      populationShare: Math.round((ps.length / people.length) * 1000) / 1000,
    };
  }
}
const result = { label: SYNTHETIC_LABEL, invariance: { checks, scoreChangedWhenProtectedSwapped: diffs, pass: diffs === 0 }, exposure };
console.log(JSON.stringify(result, null, 2));
if (diffs) process.exit(1);
