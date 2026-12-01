/** LicenseStore backed by a Supabase service-role client (Edge Functions / script). */
import type { LicenseStore } from './runner.ts';
import type { StoredLicense } from './types.ts';

export function supabaseLicenseStore(sb: any): LicenseStore {
  return {
    async listForRecheck() {
      const { data, error } = await sb.from('license_records').select('user_id, state, license_type, license_number, status, expires_on, checked_at').in('status', ['verified', 'suspended']);
      if (error) throw new Error(error.message);
      return (data ?? []).map((r: any): StoredLicense => ({ userId: r.user_id, state: r.state, licenseType: r.license_type, licenseNumber: r.license_number, status: r.status, expiresOn: r.expires_on, checkedAt: r.checked_at }));
    },
    async updateStatus(userId, p) {
      const patch: Record<string, unknown> = {};
      if (p.status) patch.status = p.status;
      if (p.expiresOn !== undefined) patch.expires_on = p.expiresOn;
      if (p.checkedAt) patch.checked_at = p.checkedAt;
      if (p.provider) patch.provider = p.provider;
      const { error } = await sb.from('license_records').update(patch).eq('user_id', userId);
      if (error) throw new Error(error.message);
    },
    async appendAudit(entry) {
      const { error } = await sb.from('license_audit_log').insert(entry);
      if (error) throw new Error(error.message);
    },
    async enqueueReview(rec, r) {
      await sb.from('license_review_queue').insert({ user_id: rec.userId, state: rec.state, license_type: rec.licenseType, license_number: rec.licenseNumber, reason: r.reason ?? r.outcome, failed_checks: r.checks.filter((c) => !c.ok).map((c) => c.field), lookup_url: r.sourceUrl });
    },
    async notify(userId, title, body) {
      await sb.from('notifications').insert({ user_id: userId, type: 'license_status', title, body, read: false });
    },
  };
}
