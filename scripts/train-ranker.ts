/**
 * Offline trainer for the layer-2 logistic-regression ranker. FILE-BASED, nothing live.
 *   node --experimental-transform-types scripts/train-ranker.ts \
 *     --profiles data/export/profiles.json --events data/export/events.json --out models/ranker.json [--synthetic]
 * Inputs: a Supabase export ({ users, profiles } and match_learning_signals rows).
 * Features: PAIR_FEATURES (lifestyle category similarities + cosine + confidence) only.
 * --synthetic marks the model trainedOn:'synthetic'; the app refuses such models (setRankerModel).
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { fromDbRow, pairFeatures, trainLogisticRegression, type MatchProfile, type RankerModel } from '../supabase/functions/_shared/matching/index.ts';
import { labelPairs, SYNTHETIC_LABEL } from './lib/synthetic.ts';

export function buildExamples(profiles: Map<string, MatchProfile>, labels: Map<string, number>) {
  const ex: Array<{ x: number[]; level: number; key: string }> = [];
  for (const [key, level] of labels) {
    const [a, b] = key.split('|');
    const pa = profiles.get(a), pb = profiles.get(b);
    if (!pa || !pb) continue;
    ex.push({ x: pairFeatures(pa, pb), level, key });
  }
  return ex;
}

export function loadProfiles(path: string): Map<string, MatchProfile> {
  const raw = JSON.parse(readFileSync(path, 'utf8'));
  const byUser = new Map<string, any>((raw.profiles ?? []).map((p: any) => [p.user_id, p]));
  return new Map((raw.users ?? []).map((u: any) => [u.id, fromDbRow(u, byUser.get(u.id))]));
}

export function train(profilesPath: string, eventsPath: string, synthetic: boolean): RankerModel {
  const profiles = loadProfiles(profilesPath);
  const events = JSON.parse(readFileSync(eventsPath, 'utf8')).events ?? [];
  const examples = buildExamples(profiles, labelPairs(events));
  const model = trainLogisticRegression(examples, { trainedOn: synthetic ? 'synthetic' : 'export' });
  model.ageBoostWeight = 0.5; // capped (0..1) × AGE_BOOST_MAX; only learned from opted-in pairs in exports (TODO)
  model.metrics = { examples: examples.length };
  return model;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const arg = (k: string, d?: string) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : d; };
  const synthetic = process.argv.includes('--synthetic');
  const out = arg('--out', synthetic ? 'models/ranker.synthetic.json' : 'models/ranker.json')!;
  const model = train(arg('--profiles', 'data/synthetic/profiles.json')!, arg('--events', 'data/synthetic/events.json')!, synthetic);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify(model, null, 2));
  if (synthetic) console.log(SYNTHETIC_LABEL);
  console.log(`Trained on ${model.metrics?.examples} pairs (${model.trainedOn}) → ${out}`);
  for (let i = 0; i < model.features.length; i++) console.log(`  ${model.features[i].padEnd(18)} ${model.weights[i]}`);
}
