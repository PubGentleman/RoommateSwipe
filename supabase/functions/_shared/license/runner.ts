/**
 * Nightly re-verification runner, shared by the Supabase scheduled function
 * (reverify-licenses) and the node script (scripts/reverify-licenses.ts). Storage is injected.
 */
import type { ProviderContext, StoredLicense, VerificationResult } from './types.ts';
import { auditEntry, providerFor, recheckAction, suspensionNotice } from './service.ts';

export interface LicenseStore {
  listForRecheck(): Promise<StoredLicense[]>;               // verified + suspended rows
  updateStatus(userId: string, patch: Partial<Pick<StoredLicense, 'status' | 'expiresOn' | 'checkedAt'>> & { provider?: string }): Promise<void>;
  appendAudit(entry: ReturnType<typeof auditEntry>): Promise<void>;
  enqueueReview(rec: StoredLicense, r: VerificationResult): Promise<void>;
  notify(userId: string, title: string, body: string): Promise<void>;
}

export interface RunSummary { checked: number; kept: number; suspended: number; restored: number; review: number; unavailable: number }

export async function reverifyAll(store: LicenseStore, ctx: ProviderContext): Promise<RunSummary> {
  const sum: RunSummary = { checked: 0, kept: 0, suspended: 0, restored: 0, review: 0, unavailable: 0 };
  for (const rec of await store.listForRecheck()) {
    sum.checked++;
    let r: VerificationResult;
    try { r = await providerFor(rec.state).recheck(rec, ctx); }
    catch (e) { r = { outcome: 'unavailable', provider: providerFor(rec.state).id, checks: [], licenseNumber: rec.licenseNumber, expiresOn: rec.expiresOn, sourceStatus: 'unknown', sourceUpdatedAt: null, sourceUrl: null, reason: String(e) }; }
    if (r.outcome === 'unavailable') sum.unavailable++;
    const action = recheckAction(rec, r, ctx.now);
    const checkedAt = ctx.now.toISOString();
    if (action === 'suspend') {
      await store.updateStatus(rec.userId, { status: 'suspended', expiresOn: r.expiresOn ?? rec.expiresOn, checkedAt, provider: r.provider });
      await store.appendAudit(auditEntry(rec.userId, 'suspend', r, { fromStatus: rec.status, toStatus: 'suspended' }));
      const n = suspensionNotice(r.provider === 'manual_review' ? { ...r, outcome: 'expired', expiresOn: rec.expiresOn } : r);
      await store.notify(rec.userId, n.title, n.body);
      sum.suspended++;
    } else if (action === 'restore') {
      await store.updateStatus(rec.userId, { status: 'verified', expiresOn: r.expiresOn, checkedAt, provider: r.provider });
      await store.appendAudit(auditEntry(rec.userId, 'restore', r, { fromStatus: rec.status, toStatus: 'verified' }));
      await store.notify(rec.userId, 'License verified again', 'Your license shows as active with the state. Group claims, outreach and listings are back on.');
      sum.restored++;
    } else if (action === 'review') {
      await store.enqueueReview(rec, r);
      await store.appendAudit(auditEntry(rec.userId, 'nightly_check', r, { fromStatus: rec.status, toStatus: rec.status, note: 'sent to manual review' }));
      sum.review++;
    } else {
      await store.updateStatus(rec.userId, { checkedAt, expiresOn: r.expiresOn ?? rec.expiresOn });
      await store.appendAudit(auditEntry(rec.userId, 'nightly_check', r, { fromStatus: rec.status, toStatus: rec.status }));
      sum.kept++;
    }
  }
  return sum;
}
