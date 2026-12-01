/**
 * Nightly license re-verification, as a script (same runner as the reverify-licenses function).
 *   node --experimental-transform-types --no-warnings scripts/reverify-licenses.ts --dry-run --fixtures
 * --fixtures uses tests/fixtures/license/* (FAKE records) and an in-memory store; nothing is written.
 * Live mode needs SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY in the environment and Errol's OK;
 * it was NOT run against hosted Supabase in this build.
 */
import { reverifyAll, type LicenseStore } from '../supabase/functions/_shared/license/index.ts';
import { FIXTURE_RECORDS, fixtureFetch } from '../tests/fixtures/license/nyFixtures.ts';

const args = new Set(process.argv.slice(2));
if (!args.has('--fixtures')) {
  console.error('Live mode is disabled in this local build (no Supabase writes). Use --fixtures.');
  process.exit(2);
}
const log: string[] = [];
const memStore: LicenseStore = {
  async listForRecheck() { return FIXTURE_RECORDS.map((r) => ({ ...r })); },
  async updateStatus(u, p) { log.push(`update ${u} ${JSON.stringify(p)}`); },
  async appendAudit(e) { log.push(`audit ${e.user_id} ${e.event} ${e.outcome} [${e.failed_checks}]`); },
  async enqueueReview(r) { log.push(`review ${r.userId}`); },
  async notify(u, t) { log.push(`notify ${u}: ${t}`); },
};
const summary = await reverifyAll(memStore, { fetch: fixtureFetch(), now: new Date('2026-11-30T23:30:00Z') });
console.log('FIXTURE RUN (fake records) —', JSON.stringify(summary));
for (const l of log) console.log(' ', l);
