import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  resolveAdminMfaGate,
  canShowPiProfilesTab,
  verifiedTotpFactors,
  unverifiedTotpFactors,
  isValidTotpCode,
  normalizeTotpCode,
  totpQrToImageUri,
  ADMIN_MFA_RECOVERY_TEXT,
} from '../utils/adminMfaGate';

const root = path.resolve(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');

describe('Admin MFA gate states', () => {
  it('no verified TOTP factor -> enroll', () => {
    expect(resolveAdminMfaGate({ verifiedTotpCount: 0, currentLevel: 'aal1' })).toBe('enroll');
    expect(resolveAdminMfaGate({ verifiedTotpCount: 0, currentLevel: 'aal2' })).toBe('enroll');
    expect(resolveAdminMfaGate({ verifiedTotpCount: 0, currentLevel: null })).toBe('enroll');
  });

  it('verified factor with aal1 session -> challenge', () => {
    expect(resolveAdminMfaGate({ verifiedTotpCount: 1, currentLevel: 'aal1' })).toBe('challenge');
    expect(resolveAdminMfaGate({ verifiedTotpCount: 1, currentLevel: null })).toBe('challenge');
  });

  it('verified factor with aal2 session -> ready', () => {
    expect(resolveAdminMfaGate({ verifiedTotpCount: 1, currentLevel: 'aal2' })).toBe('ready');
  });

  it('Pi Profiles tab content only renders when ready', () => {
    expect(canShowPiProfilesTab('enroll')).toBe(false);
    expect(canShowPiProfilesTab('challenge')).toBe(false);
    expect(canShowPiProfilesTab('ready')).toBe(true);
  });

  it('counts only verified TOTP factors (unverified or phone factors do not count)', () => {
    const factors = {
      totp: [{ id: 'a', factor_type: 'totp', status: 'verified' }],
      all: [
        { id: 'a', factor_type: 'totp', status: 'verified' },
        { id: 'b', factor_type: 'totp', status: 'unverified' },
        { id: 'c', factor_type: 'phone', status: 'verified' },
      ],
    };
    expect(verifiedTotpFactors(factors).map((f) => f.id)).toEqual(['a']);
    expect(unverifiedTotpFactors(factors).map((f) => f.id)).toEqual(['b']);
    expect(verifiedTotpFactors({ totp: [], all: [{ id: 'c', factor_type: 'phone', status: 'verified' }] })).toEqual([]);
    expect(verifiedTotpFactors(null)).toEqual([]);
  });

  it('accepts exactly 6 digits', () => {
    expect(isValidTotpCode('123456')).toBe(true);
    expect(isValidTotpCode('123 456')).toBe(true);
    expect(isValidTotpCode('12345')).toBe(false);
    expect(isValidTotpCode('1234567')).toBe(false);
    expect(normalizeTotpCode('12a34-56')).toBe('123456');
  });

  it('normalizes the Supabase QR (SVG or data URL) for <Image>', () => {
    expect(totpQrToImageUri('data:image/svg+xml;utf-8,abc')).toBe('data:image/svg+xml;utf-8,abc');
    expect(totpQrToImageUri('<svg></svg>')).toBe('data:image/svg+xml;utf-8,' + encodeURIComponent('<svg></svg>'));
    expect(totpQrToImageUri(null)).toBeNull();
    // supabase-js hands back 'data:image/svg+xml;utf-8,' + raw SVG; '#' must be encoded or the QR renders blank.
    const raw = '<svg xmlns="http://www.w3.org/2000/svg"><rect fill="#000"/></svg>';
    const uri = totpQrToImageUri('data:image/svg+xml;utf-8,' + raw)!;
    expect(uri).not.toContain('#');
    expect(decodeURIComponent(uri.split(',')[1])).toBe(raw);
    expect(totpQrToImageUri(uri)).toBe(uri);
  });
});

describe('Admin MFA wiring', () => {
  it('AdminGate sends admins without a verified TOTP factor to the Enroll screen', () => {
    const gate = read('screens/web/admin/AdminGate.tsx');
    expect(gate).toContain("if (mfaState === 'enroll') return <AdminMfaEnrollScreen");
    expect(gate).toContain('supabase.auth.mfa.listFactors()');
    expect(gate).toContain('supabase.auth.mfa.getAuthenticatorAssuranceLevel()');
  });

  it('Pi Profiles tab shows the Challenge screen unless the session is aal2', () => {
    const console_ = read('screens/web/admin/WebAdminConsoleScreen.tsx');
    expect(console_).toContain("ctx.mfaState === 'ready' ? <AdminPiProfilesTab /> : <AdminMfaChallengeScreen");
  });

  it('Enroll uses mfa.enroll (totp) with QR + manual secret and verifies a 6-digit code', () => {
    const s = read('screens/web/admin/AdminMfaScreens.tsx');
    expect(s).toContain("supabase.auth.mfa.enroll({ factorType: 'totp'");
    expect(s).toContain('testID="admin-mfa-qr"');
    expect(s).toContain('testID="admin-mfa-secret"');
    expect(s).toContain('supabase.auth.mfa.challengeAndVerify({ factorId, code');
  });

  it('Challenge uses mfa.challenge + mfa.verify, and both screens refresh the session so the JWT carries aal2', () => {
    const s = read('screens/web/admin/AdminMfaScreens.tsx');
    expect(s).toContain('supabase.auth.mfa.challenge({ factorId: factor.id })');
    expect(s).toContain('supabase.auth.mfa.verify({ factorId: factor.id, challengeId: ch.id, code');
    expect((s.match(/await supabase\.auth\.refreshSession\(\)/g) || []).length).toBe(1);
    expect(s).toContain("return data?.currentLevel === 'aal2';");
    expect((s.match(/const ok = await refreshToAal2\(\);/g) || []).length).toBe(2);
  });

  it('shows recovery guidance', () => {
    expect(ADMIN_MFA_RECOVERY_TEXT).toMatch(/Lost access to your authenticator app/);
    const s = read('screens/web/admin/AdminMfaScreens.tsx');
    expect((s.match(/<RecoveryNote \/>/g) || []).length).toBe(2);
  });
});
