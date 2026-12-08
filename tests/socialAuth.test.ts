import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  resolveSocialAvailability, webRedirectTo, parseOAuthError, stripOAuthErrorParams, nameFromMetadata, isAppleWebConfigured, isAppleWebDisabled,
} from '../lib/socialAuthConfig';

const root = path.resolve(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');

const live = { external: { google: true, apple: true, facebook: false, email: true, github: false } };

describe('resolveSocialAvailability', () => {
  it('shows only providers enabled server-side', () => {
    expect(resolveSocialAvailability(live, { platform: 'web', appleWebConfigured: true })).toEqual({ google: true, apple: true, facebook: false });
    expect(resolveSocialAvailability({ external: { google: false, apple: false, facebook: true } }, { platform: 'ios', appleWebConfigured: false }))
      .toEqual({ google: false, apple: false, facebook: true });
  });
  it('hides Apple on the web until the Services ID is configured, never on Android, always allowed on iOS when enabled', () => {
    expect(resolveSocialAvailability(live, { platform: 'web', appleWebConfigured: false }).apple).toBe(false);
    expect(resolveSocialAvailability(live, { platform: 'android', appleWebConfigured: true }).apple).toBe(false);
    expect(resolveSocialAvailability(live, { platform: 'ios', appleWebConfigured: false }).apple).toBe(true);
  });
  it('shows nothing for a missing or malformed settings payload', () => {
    for (const bad of [null, undefined, {}, { external: null }, 'x', { external: { google: 'true' } }]) {
      expect(resolveSocialAvailability(bad, { platform: 'web', appleWebConfigured: true })).toEqual({ google: false, apple: false, facebook: false });
    }
  });
  it('parses the Apple-web flag strictly', () => {
    expect(isAppleWebConfigured('true')).toBe(true);
    expect(isAppleWebConfigured(' TRUE ')).toBe(true);
    for (const v of [undefined, '', 'false', '1', 'yes']) expect(isAppleWebConfigured(v)).toBe(false);
  });
});

describe('web redirect', () => {
  it('is the bare origin, matching the Supabase allow-list entry exactly', () => {
    expect(webRedirectTo('https://rhome-web-preview.pages.dev')).toBe('https://rhome-web-preview.pages.dev');
    expect(webRedirectTo('https://rhome-web-preview.pages.dev/')).toBe('https://rhome-web-preview.pages.dev');
  });
});

describe('OAuth error on the redirect URL', () => {
  it('reads query and hash errors with friendly text', () => {
    expect(parseOAuthError('https://x.dev/?error=access_denied&error_description=User+denied')?.description).toBe('Sign-in was cancelled.');
    expect(parseOAuthError('https://x.dev/#error=server_error&error_code=signup_disabled&error_description=Signups+not+allowed')?.description)
      .toBe('New sign-ups are turned off right now.');
    expect(parseOAuthError('https://x.dev/?error=server_error&error_description=Error+getting+user+email+from+external+provider')?.description)
      .toBe('Error getting user email from external provider');
  });
  it('returns null when there is no error and for the success URLs', () => {
    expect(parseOAuthError('https://x.dev/?code=abc')).toBeNull();
    expect(parseOAuthError('rhome://#access_token=a&refresh_token=b')).toBeNull();
    expect(parseOAuthError('not a url')).toBeNull();
  });
  it('strips only the error params and keeps the PKCE code', () => {
    const out = stripOAuthErrorParams('https://x.dev/login?error=access_denied&error_code=x&error_description=d&code=keep#error=a&foo=bar');
    expect(out).toBe('https://x.dev/login?code=keep#foo=bar');
  });
});

describe('nameFromMetadata', () => {
  it('shows Apple on the web by default; only an explicit EXPO_PUBLIC_APPLE_WEB_ENABLED=false hides it', () => {
    expect(isAppleWebDisabled(undefined)).toBe(false);
    expect(isAppleWebDisabled('')).toBe(false);
    expect(isAppleWebDisabled('true')).toBe(false);
    expect(isAppleWebDisabled(' FALSE ')).toBe(true);
    expect(isAppleWebDisabled('false')).toBe(true);
    const svc = read('services/socialAuthService.ts');
    expect(svc).toMatch(/appleWebConfigured: !isAppleWebDisabled\(process\.env\.EXPO_PUBLIC_APPLE_WEB_ENABLED\)/);
  });
  it('uses Google/Facebook name fields and Apple first/last names', () => {
    expect(nameFromMetadata({ full_name: 'Ada Lovelace' })).toEqual({ fullName: 'Ada Lovelace', firstName: 'Ada', lastName: 'Lovelace' });
    expect(nameFromMetadata({ name: 'Grace Brewster Hopper' })).toEqual({ fullName: 'Grace Brewster Hopper', firstName: 'Grace', lastName: 'Brewster Hopper' });
    expect(nameFromMetadata({ given_name: 'Linus', family_name: 'T' })?.fullName).toBe('Linus T');
  });
  it('returns null with no name', () => {
    expect(nameFromMetadata({})).toBeNull();
    expect(nameFromMetadata(null)).toBeNull();
    expect(nameFromMetadata({ full_name: '   ' })).toBeNull();
  });
});

describe('wiring (source checks)', () => {
  const svc = read('services/socialAuthService.ts');
  it('has Google, Apple and Facebook calls with the right provider names', () => {
    expect(svc).toMatch(/signInWithBrowserOAuth\('google'\)/);
    expect(svc).toMatch(/signInWithBrowserOAuth\('facebook'\)/);
    expect(svc).toMatch(/provider: 'apple'/);
    expect(svc).toMatch(/signInWithIdToken/);
  });
  it('web redirect is the bare origin (not origin + "/")', () => {
    expect(svc).toMatch(/webRedirectTo\(window\.location\.origin\)/);
    expect(svc).not.toMatch(/window\.location\.origin \+ '\/'/);
  });
  it('reads enabled providers from /auth/v1/settings', () => {
    expect(svc).toMatch(/\/auth\/v1\/settings/);
  });
  it('every login/signup surface renders the provider-gated components, with no hard-coded buttons', () => {
    expect(read('screens/web/WebLoginScreen.tsx')).toMatch(/<SocialAuthButtons mode="login"/);
    expect(read('screens/web/WebSignUpScreen.tsx')).toMatch(/<SocialAuthButtons mode="signup"/);
    expect(read('screens/auth/LoginScreen.tsx')).toMatch(/<SocialIconRow/);
    expect(read('screens/auth/SignUpFlow.tsx')).toMatch(/<SocialIconRow/);
    for (const f of ['screens/web/WebLoginScreen.tsx', 'screens/auth/LoginScreen.tsx', 'screens/auth/SignUpFlow.tsx']) {
      expect(read(f)).not.toMatch(/signInWith(Google|Apple)/);
    }
    expect(read('screens/web/SocialAuthButtons.tsx')).toMatch(/providers\.any/);
    expect(read('components/auth/SocialIconRow.tsx')).toMatch(/providers\.any/);
    expect(read('components/auth/SocialIconRow.tsx')).toMatch(/providers\.facebook/);
  });
  it('first social sign-in fills the name and creates the starter profile row', () => {
    const ctx = read('contexts/AuthContext.tsx');
    expect(ctx).toMatch(/signInProvider !== 'email'/);
    expect(ctx).toMatch(/nameFromMetadata\(meta\)/);
    // The starter row moved to lib/starterProfile.ts (no silent cleanliness/noise 3s, Dec 2 2026); AuthContext must still call it.
    expect(ctx).toMatch(/upsertStarterProfile\(session\.user\.id\)/);
    expect(read('lib/starterProfile.ts')).toMatch(/from\('profiles'\)\.upsert/);
  });
  it('only writes columns the client is allowed to write on users', () => {
    const ctx = read('contexts/AuthContext.tsx');
    const block = ctx.slice(ctx.indexOf('const signInProvider'), ctx.indexOf('const profileData = profileResult.data'));
    for (const forbidden of ['role', 'is_admin', 'verified', 'plan', 'premium', 'status']) {
      expect(block).not.toMatch(new RegExp(`patch\\.${forbidden}`));
    }
  });
});
