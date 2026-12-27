/**
 * Age display for renters and eligible live-in hosts (Errol, Dec 26 2026: "renters and live-in host have their age").
 *
 * Where the age comes from: users.birthday is private (own row only) and users.age is never written by the app or the
 * database (NULL for every account in prod, checked Dec 26 2026). So:
 *   - your OWN age is worked out from your own birthday (get_my_user returns it), falling back to users.age;
 *   - OTHER people's age is read from users.age, which only a server-side sync from birthday can fill
 *     (supabase/drafts/age-renters-livein-1226, NOT applied). Until that runs, other people's age is simply omitted.
 *
 * Fair Housing boundary (centralised here so no screen decides on its own):
 *   - A renter's age is shown only to roommate-side viewers (renters, and hosts browsing as roommates in renter mode).
 *     Any host-side viewer (host, agent, broker, company) never sees a renter's age.
 *   - A host's age is shown only on an eligible live-in shared-housing listing: host_lives_in === true, a room or shared
 *     room, an individual host (never agent / broker / company), and no agent assigned to the listing.
 *     Non-resident hosts, agents, brokers, companies and whole-unit / entire-place listings never show a host age.
 *   - Nothing here is sent to Pi / AI or used for scoring.
 */

export type AgeViewer = {
  id?: string | null;
  role?: string | null;
  hostType?: string | null;
  host_type?: string | null;
  activeMode?: string | null;
  active_mode?: string | null;
} | null | undefined;

export type AgePerson = {
  age?: unknown;
  birthday?: unknown;
  birthdate?: unknown;
  date_of_birth?: unknown;
} | null | undefined;

export const MIN_DISPLAY_AGE = 18;
export const MAX_DISPLAY_AGE = 120;

/** Whole years between a birthday and `now`, or null when the date is missing / invalid / not 18+. */
export function ageFromBirthday(birthday: unknown, now: Date = new Date()): number | null {
  if (birthday instanceof Date) birthday = birthday.toISOString();
  if (typeof birthday !== 'string') return null;
  const m = birthday.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || y < 1900) return null;
  let age = now.getFullYear() - y;
  const beforeBirthday = now.getMonth() + 1 < mo || (now.getMonth() + 1 === mo && now.getDate() < d);
  if (beforeBirthday) age -= 1;
  return age >= MIN_DISPLAY_AGE && age <= MAX_DISPLAY_AGE ? age : null;
}

/** A stored users.age value, or null when missing / invalid / under 18. */
export function normalizeStoredAge(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN;
  if (!Number.isFinite(n)) return null;
  const age = Math.floor(n);
  return age >= MIN_DISPLAY_AGE && age <= MAX_DISPLAY_AGE ? age : null;
}

/**
 * Age to display for a person. Birthday (only ever present on your own row) wins because it stays correct after each
 * birthday; otherwise the stored users.age. Null means "show nothing".
 */
export function displayAgeOf(person: AgePerson, now: Date = new Date()): number | null {
  if (!person) return null;
  const fromBirthday = ageFromBirthday(person.birthday ?? person.birthdate ?? person.date_of_birth, now);
  if (fromBirthday !== null) return fromBirthday;
  return normalizeStoredAge(person.age);
}

/** "Name, 27" when an age is available, otherwise just the name. */
export function nameWithAge(name: string, age: number | null | undefined): string {
  const a = normalizeStoredAge(age);
  return a !== null ? `${name}, ${a}` : name;
}

function hostTypeOf(v: AgeViewer): string {
  return String(v?.hostType ?? v?.host_type ?? 'individual');
}

/**
 * True when the viewer is on the housing-provider side: any host account that is not currently browsing in renter mode,
 * and every agent / broker / company account whatever the mode.
 */
export function viewerIsHostSide(viewer: AgeViewer): boolean {
  if (!viewer) return true; // signed out / unknown: never assume a roommate viewer
  if (viewer.role !== 'host') return false;
  const ht = hostTypeOf(viewer);
  if (ht === 'agent' || ht === 'company' || ht === 'broker') return true;
  const mode = viewer.activeMode ?? viewer.active_mode ?? null;
  return mode !== 'renter';
}

/**
 * May this viewer see this renter's age? Only roommate-side viewers, or the renter looking at their own profile.
 */
export function canShowRenterAgeToViewer(viewer: AgeViewer, subject?: { id?: string | null; role?: string | null } | null): boolean {
  if (viewer && subject?.id && viewer.id && subject.id === viewer.id) return canShowOwnAge(viewer);
  if (subject?.role === 'host') {
    // A host in the roommate deck is shown like a roommate only to roommate-side viewers.
    return !viewerIsHostSide(viewer) && !!viewer;
  }
  return !!viewer && !viewerIsHostSide(viewer);
}

/** The renter's age for this viewer, or null when it must not be shown / is unknown. */
export function renterAgeForViewer(viewer: AgeViewer, subject: (AgePerson & { id?: string | null; role?: string | null }) | null | undefined, now: Date = new Date()): number | null {
  if (!canShowRenterAgeToViewer(viewer, subject)) return null;
  return displayAgeOf(subject, now);
}

/** Own profile: renters and individual hosts see their own age. Agents / brokers / companies do not. */
export function canShowOwnAge(user: AgeViewer): boolean {
  if (!user) return false;
  if (user.role === 'host') {
    const ht = hostTypeOf(user);
    return ht !== 'agent' && ht !== 'company' && ht !== 'broker';
  }
  return true;
}

export function ownAgeOf(user: (AgePerson & NonNullable<AgeViewer>) | null | undefined, now: Date = new Date()): number | null {
  if (!canShowOwnAge(user)) return null;
  return displayAgeOf(user, now);
}

export type HostAgeListing = Record<string, any> | null | undefined;
export type HostAgeHost = { role?: string | null; host_type?: string | null; hostType?: string | null } | null | undefined;

const ROOM_KINDS = new Set(['room', 'shared_room', 'private', 'shared']);

function listingIsRoom(listing: Record<string, any>): boolean | null {
  const raw = listing.room_type ?? listing.roomTypeRaw ?? listing.roomType ?? null;
  const lt = listing.listing_type ?? listing.listingType ?? listing.listing_type_ ?? null;
  const label = listing.type ?? null; // web display label: 'Entire Unit' | 'Private Room' | 'Shared Room'
  const vals = [raw, lt, label].filter((v) => v !== null && v !== undefined && v !== '').map((v) => String(v).toLowerCase());
  if (vals.length === 0) return null;
  // Any column saying whole unit wins.
  if (vals.some((v) => v === 'entire' || v === 'entire_apartment' || v === 'entire unit' || v === 'whole_apartment' || v === 'apartment')) return false;
  return vals.some((v) => ROOM_KINDS.has(v));
}

/**
 * Eligible live-in host for showing the HOST's age:
 *   host_lives_in === true AND room / shared room AND individual host AND no assigned agent.
 * Host type: the listing's host type, else the host row's host_type. Unknown host type is treated as NOT eligible.
 */
export function canShowLiveInHostAge(listing: HostAgeListing, host?: HostAgeHost): boolean {
  if (!listing) return false;
  const livesIn = listing.host_lives_in ?? listing.hostLivesIn;
  if (livesIn !== true) return false;
  if (listingIsRoom(listing) !== true) return false;
  if (listing.assigned_agent_id ?? listing.assignedAgentId) return false;
  const ht = listing.hostType ?? listing.host_type ?? host?.hostType ?? host?.host_type ?? null;
  if (ht === null || ht === undefined) {
    // Fall back to the host row role: a renter never hosts; unknown stays hidden.
    return false;
  }
  return String(ht) === 'individual';
}

/** The host's age for a listing, or null when the listing is not an eligible live-in room or the age is unknown. */
export function liveInHostAgeForListing(listing: HostAgeListing, host: (AgePerson & NonNullable<HostAgeHost>) | null | undefined, now: Date = new Date()): number | null {
  if (!canShowLiveInHostAge(listing, host)) return null;
  // Other people's birthday is never available; only the stored public users.age is used.
  return normalizeStoredAge(host?.age);
}

/**
 * Host public profile (not tied to one listing): show the host's age only when the host is an individual and has at
 * least one active eligible live-in room listing.
 */
export function canShowLiveInHostAgeOnProfile(host: (HostAgeHost & { host_type?: string | null }) | null | undefined, listings: HostAgeListing[], routeHostType?: string | null): boolean {
  const ht = routeHostType ?? host?.hostType ?? host?.host_type ?? null;
  if (ht !== 'individual') return false;
  return (listings || []).some((l) => canShowLiveInHostAge({ ...(l || {}), hostType: (l as any)?.hostType ?? (l as any)?.host_type ?? 'individual' }, { host_type: 'individual' }));
}

export function liveInHostAgeOnProfile(
  host: (AgePerson & NonNullable<HostAgeHost>) | null | undefined,
  listings: HostAgeListing[],
  routeHostType?: string | null,
): number | null {
  if (!canShowLiveInHostAgeOnProfile(host, listings, routeHostType)) return null;
  return normalizeStoredAge(host?.age);
}

/**
 * users.age to save for the signed-in user so other roommate-side viewers can see it, or null when nothing should be written.
 * Only renters and individual hosts; only when the birthday gives a valid 18+ age that differs from the stored value.
 */
export function ownAgeSyncValue(row: { role?: string | null; host_type?: string | null; birthday?: unknown; age?: unknown } | null | undefined, now: Date = new Date()): number | null {
  if (!row) return null;
  if (!canShowOwnAge({ role: row.role, host_type: row.host_type })) return null;
  const derived = ageFromBirthday(row.birthday, now);
  if (derived === null) return null;
  const stored = normalizeStoredAge(row.age);
  return stored === derived ? null : derived;
}
