/**
 * Admin MFA gate states (Legal, Dec 29 2026: admin Pi profile access requires MFA).
 * Pure decision logic so it can be unit tested without Supabase.
 *
 * - enroll:    the admin has no verified TOTP factor -> show the Enroll screen (whole admin panel).
 * - challenge: the admin has a verified TOTP factor but the session is aal1 -> Pi Profiles tab shows the Challenge screen.
 * - ready:     verified TOTP factor and session aal2.
 */
export type AdminMfaGateState = 'enroll' | 'challenge' | 'ready';

export interface MfaFactorLike {
  id: string;
  factor_type?: string;
  status?: string;
}

export function verifiedTotpFactors<T extends MfaFactorLike>(factors: { totp?: T[] | null; all?: T[] | null } | null | undefined): T[] {
  if (!factors) return [];
  const totp = Array.isArray(factors.totp) ? factors.totp : [];
  const all = Array.isArray(factors.all) ? factors.all : [];
  const merged = [...totp, ...all.filter((f) => f.factor_type === 'totp')];
  const seen = new Set<string>();
  return merged.filter((f) => {
    if (f.status !== 'verified' || seen.has(f.id)) return false;
    seen.add(f.id);
    return true;
  });
}

export function unverifiedTotpFactors<T extends MfaFactorLike>(factors: { all?: T[] | null } | null | undefined): T[] {
  const all = Array.isArray(factors?.all) ? (factors!.all as T[]) : [];
  return all.filter((f) => f.factor_type === 'totp' && f.status !== 'verified');
}

export function resolveAdminMfaGate(input: { verifiedTotpCount: number; currentLevel: string | null | undefined }): AdminMfaGateState {
  if (!(input.verifiedTotpCount > 0)) return 'enroll';
  if (input.currentLevel !== 'aal2') return 'challenge';
  return 'ready';
}

/** Pi Profiles tab content is only shown when the gate is ready (aal2 with a verified factor). */
export function canShowPiProfilesTab(state: AdminMfaGateState): boolean {
  return state === 'ready';
}

export function normalizeTotpCode(raw: string): string {
  return String(raw || '').replace(/\D/g, '').slice(0, 6);
}

export function isValidTotpCode(raw: string): boolean {
  return /^\d{6}$/.test(normalizeTotpCode(raw)) && String(raw || '').replace(/\s/g, '').length === 6;
}

/** Supabase returns the QR as an SVG string or a data: URL; normalize to an <Image> source URI. */
export function totpQrToImageUri(qr: string | null | undefined): string | null {
  if (!qr) return null;
  const s = qr.trim();
  if (s.startsWith('data:')) {
    // supabase-js prefixes the raw SVG without encoding it; an unencoded '#' (fill="#000") would cut the image off.
    const comma = s.indexOf(',');
    if (comma > 0 && !/;base64/i.test(s.slice(0, comma))) {
      const payload = s.slice(comma + 1);
      if (payload.includes('<') || payload.includes('#')) {
        let decoded = payload;
        try { decoded = decodeURIComponent(payload); } catch { decoded = payload; }
        return s.slice(0, comma + 1) + encodeURIComponent(decoded);
      }
    }
    return s;
  }
  if (s.startsWith('<svg') || s.startsWith('<?xml')) return 'data:image/svg+xml;utf-8,' + encodeURIComponent(s);
  return s;
}

export const ADMIN_MFA_RECOVERY_TEXT =
  'Lost access to your authenticator app? Rhome does not issue recovery codes. Email hello@rhomeapp.io from your staff email address and ask for an MFA reset. After the reset, sign in again and set up a new authenticator.';
