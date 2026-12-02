import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { defaultActiveMode, resolveAppRole, canAccessRoute, ROLE_HOME_WEB } from '../utils/roleAccess';
import { ownNameParts } from '../utils/displayName';

const root = path.resolve(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');

// Found by the prod screenshot test (Dec 2 2026): a host with no stored mode (profiles.active_mode empty, fresh browser) was shown the renter app.
describe('a host with no stored mode opens in host mode', () => {
  it('defaultActiveMode', () => {
    expect(defaultActiveMode('host')).toBe('host');
    expect(defaultActiveMode('renter')).toBe('renter');
    expect(defaultActiveMode(undefined)).toBe('renter');
    expect(defaultActiveMode(null)).toBe('renter');
  });
  it('fresh individual host resolves to the host app and its home', () => {
    const role = resolveAppRole({ role: 'host', hostType: 'individual', activeMode: defaultActiveMode('host') });
    expect(role).toBe('host');
    expect(ROLE_HOME_WEB[role]).toBe('WebMyListings');
  });
  it('that host is kept out of the renter routes by the guard', () => {
    const role = resolveAppRole({ role: 'host', hostType: 'individual', activeMode: defaultActiveMode('host') });
    for (const r of ['WebRoommates', 'WebGroups', 'WebMyGroup', 'WebWhoLikedMe']) expect(canAccessRoute(role, r), r).toBe(false);
    expect(canAccessRoute(role, 'WebMyListings')).toBe(true);
    // WebExplore (public listing search) is deliberately open to every signed-in role, see tests/roleAccess.test.ts.
    expect(canAccessRoute(role, 'WebExplore')).toBe(true);
  });
  it('an explicit stored renter mode is still respected (host who switched), and renters stay renters', () => {
    expect(resolveAppRole({ role: 'host', hostType: 'individual', activeMode: 'renter' })).toBe('renter');
    expect(resolveAppRole({ role: 'renter', activeMode: defaultActiveMode('renter') })).toBe('renter');
  });
  it('AuthContext uses the default when profiles.active_mode is empty (no blanket "renter")', () => {
    const src = read('contexts/AuthContext.tsx');
    expect(src).toMatch(/activeMode: profile\?\.active_mode \|\| defaultActiveMode\(supabaseUser\.role\)/);
    expect(src).not.toMatch(/activeMode: profile\?\.active_mode \|\| 'renter'/);
  });
});

describe('ownNameParts (own heading on the profile screen)', () => {
  it('uses the users-table names, not the e-mail address', () => {
    expect(ownNameParts({ firstName: 'Htest', lastName: 'Throwaway', email: 'cto-test-host-x@example.invalid', profileData: {} })).toEqual({ first: 'Htest', last: 'Throwaway' });
  });
  it('falls back to the full name, then profile data, then the e-mail local part', () => {
    expect(ownNameParts({ name: 'Jane Marie Doe' })).toEqual({ first: 'Jane', last: 'Marie Doe' });
    expect(ownNameParts({ profileData: { first_name: 'Ana', last_name: 'Cruz' } })).toEqual({ first: 'Ana', last: 'Cruz' });
    expect(ownNameParts({ email: 'sam@example.com' })).toEqual({ first: 'sam', last: '' });
    expect(ownNameParts(null)).toEqual({ first: '', last: '' });
  });
});

describe('own heading and avatar initial no longer depend on a profiles.first_name that does not exist', () => {
  it.each(['screens/web/WebProfileScreen.tsx', 'screens/web/_hostAccount.tsx', 'screens/web/WebSettingsScreen.tsx', 'screens/web/WebExploreScreen.tsx'])('%s uses ownNameParts', (f) => {
    const src = read(f);
    expect(src).toMatch(/ownNameParts\(user\)/);
    expect(src).not.toMatch(/profileData\??\.first_name|pd\.first_name/);
  });
  it('host profile heading shows the host name, never the e-mail handle', () => {
    const src = read('screens/web/_hostAccount.tsx');
    expect(src).not.toMatch(/split\('@'\)/);
    const own = ownNameParts({ firstName: 'Htest', lastName: 'Throwaway', name: 'Htest Throwaway', email: 'cto-test-host-xj5a661a@example.invalid', profileData: {} });
    expect([own.first, own.last].filter(Boolean).join(' ')).toBe('Htest Throwaway');
  });
});
