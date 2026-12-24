import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { ACCOUNT_PURGE_LIVE, APPLE_SUBSCRIPTION_NOTICE, DELETION_COPY, deleteConfirmText } from '../constants/deletionCopy';

const read = (f: string) => readFileSync(join(__dirname, '..', f), 'utf8');

describe('Profile Wave 1 (CTO-69, Dec 14 2026)', () => {
  it('delete wording: permanent-delete copy stays off until the purge job is live; iOS gets the Apple subscription notice', () => {
    expect(ACCOUNT_PURGE_LIVE).toBe(false);
    expect(deleteConfirmText('android')).toBe(DELETION_COPY.confirmMessage);
    expect(deleteConfirmText('web', 'modalBody')).toBe(DELETION_COPY.modalBody);
    const ios = deleteConfirmText('ios');
    expect(ios.startsWith(DELETION_COPY.confirmMessage)).toBe(true);
    expect(ios).toContain(APPLE_SUBSCRIPTION_NOTICE);
    expect(ios).not.toMatch(/permanently delete/i);
  });

  it('native Change Password is real (re-auth then updateUser) and offers a reset email', () => {
    const s = read('screens/shared/PrivacySecurityScreen.tsx');
    expect(s).toContain('supabase.auth.signInWithPassword');
    expect(s).toContain('supabase.auth.updateUser');
    expect(s).toContain('resetPassword');
  });

  it('dead 2FA and fake privacy toggles are gone (native and web)', () => {
    for (const f of ['screens/shared/PrivacySecurityScreen.tsx', 'screens/web/WebPrivacySecurityScreen.tsx', 'screens/web/WebSettingsScreen.tsx']) {
      const s = read(f);
      expect(s, f).not.toMatch(/Two-Factor|twoFactor/);
      expect(s, f).not.toMatch(/Online Status|Last Active/);
    }
  });

  it('web logout-all-devices signs out every session; notification toggles persist to the server', () => {
    const s = read('screens/web/WebSettingsScreen.tsx');
    expect(s).toMatch(/scope: 'global'|remoteScope: 'global'/);
    expect(s).toContain('notification_preferences');
    expect(s).not.toContain('writeStoredJson');
  });

  it('native Download My Data uses the server export, not an in-memory placeholder', () => {
    const s = read('screens/shared/DownloadDataScreen.tsx');
    expect(s).toContain("invokeEdge<any>('request-data-export'");
    expect(s).toContain("invokeEdge<any>('get-data-export-link'");
    expect(s).toContain('Linking.openURL');
  });

  it('the fake $9.99 host verification badge is not sold anywhere', () => {
    expect(read('screens/shared/VerificationScreen.tsx')).not.toMatch(/9\.99/);
    expect(read('contexts/AuthContext.tsx')).toContain("message: 'The host verification badge is not available.'");
    expect(read('screens/renter/ExploreScreen.tsx')).not.toContain('hostVerificationBadge');
  });
});
