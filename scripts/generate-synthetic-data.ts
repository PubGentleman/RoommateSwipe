/**
 * Writes SYNTHETIC profiles + events in the same shape as a Supabase export:
 *   data/synthetic/profiles.json  ({ users:[], profiles:[] })
 *   data/synthetic/events.json    (match_learning_signals rows)
 *   data/synthetic/protected.json (protected attributes, for the fairness script ONLY)
 * Usage: node --experimental-transform-types scripts/generate-synthetic-data.ts [n=600]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { generatePeople, simulateEvents, SYNTHETIC_LABEL } from './lib/synthetic.ts';

const n = Number(process.argv[2] ?? 600);
const people = generatePeople(n);
const events = simulateEvents(people);
mkdirSync('data/synthetic', { recursive: true });
writeFileSync('data/synthetic/profiles.json', JSON.stringify({ label: SYNTHETIC_LABEL, users: people.map((p) => p.userRow), profiles: people.map((p) => p.profileRow) }, null, 1));
writeFileSync('data/synthetic/events.json', JSON.stringify({ label: SYNTHETIC_LABEL, events }, null, 1));
writeFileSync('data/synthetic/protected.json', JSON.stringify({ label: SYNTHETIC_LABEL, protected: Object.fromEntries(people.map((p) => [p.id, p.protected])) }, null, 1));
console.log(`${SYNTHETIC_LABEL}\nWrote ${people.length} profiles and ${events.length} events to data/synthetic/`);
