/**
 * Unified signup + 4-role host onboarding (Errol, Dec 27 2026).
 *
 * Top-level signup is a clean two-button choice on every surface (mobile web, desktop web, native iOS, native Android):
 *   Looking for a Place (renter)  |  Listing a Place (host)
 * Anyone who picks Listing a Place chooses ONE of four host roles once, during host onboarding:
 *   Live-in Host | Landlord / Owner | Licensed Agent | Management Company
 *
 * Storage (Errol approved Dec 27 2026 11:32 AM ET): migration 20261227130000 lets users.host_type be
 * 'individual' | 'landlord' | 'agent' | 'company' and lifts the Dec 2 legal hold in set_my_host_setup.
 *   Live-in Host -> 'individual', Landlord / Owner -> 'landlord', Licensed Agent -> 'agent', Management Company -> 'company'.
 * The chosen role is also remembered in users.privacy_settings.listing_role (owner-only) so Live-in Host vs plain Host is known.
 *
 * Pure metadata + helpers (no React), shared by web and native so all four surfaces stay in sync.
 */

export type SignupTopLevelRole = 'renter' | 'host';

export interface SignupTopLevelRoleDef {
  key: SignupTopLevelRole;
  title: string;
  description: string;
  icon: string;
}

export const SIGNUP_TOP_LEVEL_ROLES: ReadonlyArray<SignupTopLevelRoleDef> = [
  { key: 'renter', title: 'Looking for a Place', description: 'Find a room, apartment or roommates in NYC', icon: 'search' },
  { key: 'host', title: 'Listing a Place', description: 'List a room or apartment for rent', icon: 'home' },
];

export type HostListingRole = 'live_in_host' | 'landlord' | 'agent' | 'company';
export type StoredHostType = 'individual' | 'landlord' | 'agent' | 'company';

export interface HostListingRoleDef {
  key: HostListingRole;
  title: string;
  description: string;
  /** Card badge this role locks to. */
  badge: 'Live-in Host' | 'Landlord' | 'Agent' | 'Company';
  /** Value written to users.host_type (DB allows only individual | agent | company). */
  hostType: StoredHostType;
  icon: string;
  color: string;
  /** Agent / company accounts are host-only. */
  hostOnly: boolean;
  /** Eligible for live-in roommate matching (only when the listing is a shared room the host lives in). */
  liveInEligible: boolean;
  /**
   * Dec 2 2026 legal hold, kept by Errol on Dec 27 2026 11:38 AM ET: shown with a "Coming soon" badge and not selectable.
   * set_my_host_setup still rejects 'agent' / 'company'.
   */
  comingSoon: boolean;
}

export const HOST_LISTING_ROLES: ReadonlyArray<HostListingRoleDef> = [
  {
    key: 'live_in_host',
    title: 'Live-in Host',
    description: 'Renting a spare room in the home you live in',
    badge: 'Live-in Host',
    hostType: 'individual',
    icon: 'home',
    color: '#6C63FF',
    hostOnly: false,
    liveInEligible: true,
    comingSoon: false,
  },
  {
    key: 'landlord',
    title: 'Landlord / Owner',
    description: "Renting whole apartments or units you don't live in",
    badge: 'Landlord',
    hostType: 'landlord',
    icon: 'key',
    color: '#3B82F6',
    hostOnly: false,
    liveInEligible: false,
    comingSoon: false,
  },
  {
    key: 'agent',
    title: 'Licensed Agent',
    description: 'Licensed NYC real estate agent or broker',
    badge: 'Agent',
    hostType: 'agent',
    icon: 'award',
    color: '#F59E0B',
    hostOnly: true,
    liveInEligible: false,
    comingSoon: true,
  },
  {
    key: 'company',
    title: 'Management Company',
    description: 'Property management company or brokerage team',
    badge: 'Company',
    hostType: 'company',
    icon: 'briefcase',
    color: '#22C55E',
    hostOnly: true,
    liveInEligible: false,
    comingSoon: true,
  },
];

export const LISTING_ROLE_SETTINGS_KEY = 'listing_role';

export const HOST_ROLE_COMING_SOON_LABEL = 'Coming soon';

/** True when the role is visible but cannot be chosen yet (Agent / Company legal hold). */
export function isHostListingRoleComingSoon(role: HostListingRole | string | null | undefined): boolean {
  return HOST_LISTING_ROLES.find((r) => r.key === role)?.comingSoon === true;
}

export function hostListingRoleDef(role: HostListingRole | null | undefined): HostListingRoleDef | null {
  return HOST_LISTING_ROLES.find((r) => r.key === role) ?? null;
}

export function isHostListingRole(v: unknown): v is HostListingRole {
  return v === 'live_in_host' || v === 'landlord' || v === 'agent' || v === 'company';
}

/** users.host_type value for a chosen role (1-to-1; Live-in Host is stored as 'individual'). */
export function storedHostTypeForRole(role: HostListingRole): StoredHostType {
  return hostListingRoleDef(role)?.hostType ?? 'individual';
}

/** Read the remembered role from users.privacy_settings. */
export function listingRoleFromSettings(settings: unknown): HostListingRole | null {
  if (!settings || typeof settings !== 'object') return null;
  const v = (settings as Record<string, unknown>)[LISTING_ROLE_SETTINGS_KEY];
  return isHostListingRole(v) ? v : null;
}

/** Merge the chosen role into existing privacy_settings without dropping other keys. */
export function settingsWithListingRole(settings: unknown, role: HostListingRole): Record<string, unknown> {
  const base = settings && typeof settings === 'object' && !Array.isArray(settings) ? { ...(settings as Record<string, unknown>) } : {};
  base[LISTING_ROLE_SETTINGS_KEY] = role;
  return base;
}

/**
 * Has this host already picked a role? Agent / company host_type counts. A locked individual host_type means the
 * host confirmed "Host" on the old picker, so existing hosts are not asked again. Everyone else picks once.
 */
export function hostRoleAlreadyChosen(u: {
  hostType?: string | null;
  host_type?: string | null;
  hostTypeLockedAt?: string | null;
  privacySettings?: unknown;
  privacy_settings?: unknown;
} | null | undefined): boolean {
  if (!u) return false;
  if (listingRoleFromSettings(u.privacySettings ?? u.privacy_settings)) return true;
  const ht = u.hostType ?? u.host_type ?? null;
  if (ht === 'agent' || ht === 'company' || ht === 'landlord') return true;
  // Locked individual host_type = confirmed on the previous host-type picker; don't ask existing hosts again.
  return !!u.hostTypeLockedAt;

}

/** Fair Housing: Landlord / Owner, Licensed Agent, Broker and Management Company are never live-in exempt. */
export function isNonExemptHostRole(roleOrHostType: string | null | undefined, listingRole?: HostListingRole | null): boolean {
  const t = String(roleOrHostType ?? '').trim().toLowerCase();
  if (t === 'agent' || t === 'broker' || t === 'company' || t === 'landlord') return true;
  if (listingRole === 'landlord' || listingRole === 'agent' || listingRole === 'company') return true;
  return false;
}

/**
 * Save the chosen role for the signed-in host. Writes host_type through the server RPC (individual / landlord /
 * agent / company), then remembers the role in privacy_settings. Throws with a user-facing message.
 */
export async function saveHostListingRole(userId: string, role: HostListingRole, opts: { lock?: boolean } = {}): Promise<Record<string, unknown>> {
  const { supabase } = await import('../lib/supabase');
  const { setMyHostSetup } = await import('../services/accountSetupService');
  const { fetchMyUserRow } = await import('../lib/publicColumns');
  await setMyHostSetup({ role: 'host', hostType: storedHostTypeForRole(role), lock: !!opts.lock });
  const { data } = await fetchMyUserRow();
  const merged = settingsWithListingRole((data as any)?.privacy_settings, role);
  const { error } = await supabase.from('users').update({ privacy_settings: merged }).eq('id', userId);
  if (error) throw new Error(error.message);
  return merged;
}
