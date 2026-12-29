import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { initialActiveMode, resolveAppRole, canAccessRoute, ROLE_HOME_WEB } from '../utils/roleAccess';
import { ownNameParts } from '../utils/displayName';

const root = path.resolve(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');

// Found by the prod screenshot test (Dec 2 2026): profiles.active_mode is NOT NULL DEFAULT 'renter', so every new host row says 'renter' and the
// host was shown the renter app on a fresh browser. The stored 'renter' of a host is not trusted; an explicit switch is kept per device.
describe('a host opens in host mode whatever profiles.active_mode says', () => {
  it('initialActiveMode', () => {
    expect(initialActiveMode('host', 'renter')).toBe('host');   // the column default
    expect(initialActiveMode('host', 'host')).toBe('host');
    expect(initialActiveMode('host', undefined)).toBe('host');
    expect(initialActiveMode('renter', 'renter')).toBe('renter');
    expect(initialActiveMode('renter', undefined)).toBe('renter');
    expect(initialActiveMode('renter', 'host')).toBe('host');   // first-time host keeps working
    expect(initialActiveMode(null, null)).toBe('renter');
  });
  it('fresh individual host (row says renter) resolves to the host app and its home', () => {
    const role = resolveAppRole({ role: 'host', hostType: 'individual', activeMode: initialActiveMode('host', 'renter') });
    expect(role).toBe('host');
    expect(ROLE_HOME_WEB[role]).toBe('WebHostDashboard');
  });
  it('that host is kept out of the renter routes by the guard', () => {
    const role = resolveAppRole({ role: 'host', hostType: 'individual', activeMode: initialActiveMode('host', 'renter') });
    for (const r of ['WebRoommates', 'WebGroups', 'WebMyGroup', 'WebWhoLikedMe']) expect(canAccessRoute(role, r), r).toBe(false);
    expect(canAccessRoute(role, 'WebMyListings')).toBe(true);
    // WebExplore (public listing search) is deliberately open to every signed-in role, see tests/roleAccess.test.ts.
    expect(canAccessRoute(role, 'WebExplore')).toBe(true);
  });
  it('a switch to renter mode made on this device (saved mode, applied after the default) still gives the renter app', () => {
    expect(resolveAppRole({ role: 'host', hostType: 'individual', activeMode: 'renter' })).toBe('renter');
    expect(resolveAppRole({ role: 'renter', activeMode: initialActiveMode('renter', 'renter') })).toBe('renter');
  });
  it('AuthContext maps the stored mode through initialActiveMode, and still applies the per-device saved mode afterwards', () => {
    const src = read('contexts/AuthContext.tsx');
    expect(src).toMatch(/activeMode: initialActiveMode\(supabaseUser\.role, profile\?\.active_mode\)/);
    expect(src).not.toMatch(/activeMode: profile\?\.active_mode \|\|/);
    expect(src.indexOf('initialActiveMode(supabaseUser.role')).toBeLessThan(src.indexOf("getItem(`@rhome/active_mode:${mappedUser.id}`)"));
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
