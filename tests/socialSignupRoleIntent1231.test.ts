import { describe, it, expect, beforeEach, vi } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';

const store = new Map<string, string>();
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: vi.fn(async (k: string) => store.get(k) ?? null),
    setItem: vi.fn(async (k: string, v: string) => { store.set(k, v); }),
    removeItem: vi.fn(async (k: string) => { store.delete(k); }),
  },
}));

vi.mock('react-native', () => ({
  Platform: { OS: 'ios' },
}));

import {
  savePendingSocialSignup,
  consumePendingSocialSignup,
  clearPendingSocialSignup,
  isNewSocialAccount,
  PENDING_SOCIAL_SIGNUP_TTL_MS,
} from '../utils/pendingSocialSignup';

const read = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');

describe('Social sign-up role and renter intent preservation (CTO-249)', () => {
  beforeEach(async () => {
    store.clear();
    await clearPendingSocialSignup();
  });

  it('saves and consumes host role choice once', async () => {
    const now = 1_700_000_000_000;
    await savePendingSocialSignup({ role: 'host', renterIntent: 'roommate' }, now);
    const consumed = await consumePendingSocialSignup(now + 1000);
    expect(consumed).toEqual({ role: 'host' });
    // Second consume returns null (one-time use)
    expect(await consumePendingSocialSignup(now + 2000)).toBeNull();
  });

  it('saves and consumes renter intent, listing pref and bedrooms', async () => {
    const now = 1_700_000_000_000;
    await savePendingSocialSignup({
      role: 'renter',
      renterIntent: 'finding_place',
      renterListingPref: 'whole_apartment',
      renterBedrooms: 2,
    }, now);
    const consumed = await consumePendingSocialSignup(now + 5000);
    expect(consumed).toEqual({
      role: 'renter',
      renterIntent: 'finding_place',
      renterListingPref: 'whole_apartment',
      renterBedrooms: 2,
    });
  });

  it('expires stale pending social sign-up choices past TTL', async () => {
    const now = 1_700_000_000_000;
    await savePendingSocialSignup({ role: 'host' }, now);
    expect(await consumePendingSocialSignup(now + PENDING_SOCIAL_SIGNUP_TTL_MS + 1)).toBeNull();
  });

  it('clearPendingSocialSignup removes stored choice (e.g. on login or cancel)', async () => {
    const now = 1_700_000_000_000;
    await savePendingSocialSignup({ role: 'host' }, now);
    await clearPendingSocialSignup();
    expect(await consumePendingSocialSignup(now + 100)).toBeNull();
  });

  it('isNewSocialAccount returns true for a brand-new social account', () => {
    const now = Date.parse('2026-12-31T10:05:00Z');
    expect(isNewSocialAccount({
      userData: { onboarding_step: 'profile', onboarding_completed: false, host_type: null, role: 'renter' },
      sessionUser: { created_at: '2026-12-31T10:04:30Z', last_sign_in_at: '2026-12-31T10:04:31Z' },
      hadProfileBefore: false,
      wasJustCreated: false,
      now,
    })).toBe(true);
  });

  it('isNewSocialAccount returns false for existing accounts so their role is never changed', () => {
    const now = Date.parse('2026-12-31T10:05:00Z');
    // Existing account created days ago
    expect(isNewSocialAccount({
      userData: { onboarding_step: 'profile', onboarding_completed: false, host_type: null, role: 'renter' },
      sessionUser: { created_at: '2026-12-01T10:00:00Z', last_sign_in_at: '2026-12-31T10:05:00Z' },
      hadProfileBefore: false,
      wasJustCreated: false,
      now,
    })).toBe(false);
    // Existing account with completed onboarding
    expect(isNewSocialAccount({
      userData: { onboarding_step: 'complete', onboarding_completed: true, host_type: null, role: 'renter' },
      sessionUser: { created_at: '2026-12-31T10:04:30Z' },
      hadProfileBefore: true,
      wasJustCreated: false,
      now,
    })).toBe(false);
    // Existing host account
    expect(isNewSocialAccount({
      userData: { onboarding_step: 'profile', onboarding_completed: false, host_type: 'individual', role: 'host' },
      sessionUser: { created_at: '2026-12-31T10:04:30Z' },
      hadProfileBefore: false,
      wasJustCreated: false,
      now,
    })).toBe(false);
    // Existing renter with a profile row already present
    expect(isNewSocialAccount({
      userData: { onboarding_step: 'profile', onboarding_completed: false, host_type: null, role: 'renter' },
      sessionUser: { created_at: '2026-12-31T10:04:30Z' },
      hadProfileBefore: true,
      wasJustCreated: false,
      now,
    })).toBe(false);
  });

  it('wires SignUpFlow, SocialIconRow, WebSignUpScreen, SocialAuthButtons and AuthContext using setMyHostSetup', () => {
    expect(read('screens/auth/SignUpFlow.tsx')).toContain('savePendingSocialSignup');
    expect(read('components/auth/SocialIconRow.tsx')).toContain('beforeSignIn');
    expect(read('screens/web/WebSignUpScreen.tsx')).toContain('savePendingSocialSignup');
    expect(read('screens/web/SocialAuthButtons.tsx')).toContain('beforeSignIn');
    const authCtx = read('contexts/AuthContext.tsx');
    expect(authCtx).toContain('consumePendingSocialSignup');
    expect(authCtx).toContain('isNewSocialAccount');
    expect(authCtx).toContain('applySocialHostSignup');
    expect(read('services/socialHostSignupService.ts')).toContain("setMyHostSetup({ role: 'host' })");
  });
});
