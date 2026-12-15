/**
 * Website sidebar "Get set up" checklist (Dec 14 2026). Pure logic, unit tested in tests/webSidebar1214.test.ts.
 * Hosts: verify email, add a profile photo, publish your first listing.
 * Renters: verify email, add a profile photo, complete your profile (the existing completion rules in
 * utils/profileReminderUtils, with the photo judged by the file://-aware rule).
 * A phone-local file:// avatar (from before the Dec 7 upload fix) counts as NO photo, same as utils/avatar.
 */
import { isRemotePhoto } from './avatar';

export type SetupRole = 'host' | 'renter';
export type SetupAction = 'email' | 'photo' | 'listing' | 'profile';

export interface SetupItem {
  id: 'email' | 'photo' | 'listing' | 'profile';
  label: string;
  done: boolean;
  action: SetupAction;
}

export interface SetupStatus {
  items: SetupItem[];
  doneCount: number;
  total: number;
  allComplete: boolean;
}

export interface SetupInput {
  role: SetupRole;
  /** undefined = not known yet (treated as done so the item never flashes for a verified user). */
  emailVerified?: boolean | null;
  avatarUrl?: string | null;
  profilePicture?: string | null;
  photos?: readonly (string | null | undefined)[] | null;
  /** Host: number of listings ever created (any status). null = could not read, item hidden. */
  listingCount?: number | null;
  /** Renter: profile fields other than the photo are filled in. */
  profileComplete?: boolean | null;
}

/** True when the user has at least one loadable (http/https) profile picture. */
export function hasUsablePhoto(i: Pick<SetupInput, 'avatarUrl' | 'profilePicture' | 'photos'>): boolean {
  if (isRemotePhoto(i.avatarUrl) || isRemotePhoto(i.profilePicture)) return true;
  return (i.photos || []).some((p) => isRemotePhoto(p));
}

export function setupChecklist(i: SetupInput): SetupStatus {
  const items: SetupItem[] = [];
  items.push({ id: 'email', label: 'Verify your email', done: i.emailVerified !== false, action: 'email' });
  items.push({ id: 'photo', label: 'Add a profile photo', done: hasUsablePhoto(i), action: 'photo' });
  if (i.role === 'host') {
    if (i.listingCount != null) {
      items.push({ id: 'listing', label: 'Publish your first listing', done: i.listingCount > 0, action: 'listing' });
    }
  } else if (i.profileComplete != null) {
    items.push({ id: 'profile', label: 'Complete your profile', done: !!i.profileComplete, action: 'profile' });
  }
  const doneCount = items.filter((x) => x.done).length;
  return { items, doneCount, total: items.length, allComplete: doneCount === items.length };
}

/**
 * Renter "profile complete": the existing completion fields other than photos.
 * Place seekers (entire apartment etc.) need a bio; roommate seekers need bio, occupation, lifestyle, budget, interests, city.
 */
export function renterProfileFieldsComplete(user: any): boolean {
  if (!user) return false;
  const pd = user.profileData || {};
  const bioOk = !!(pd.bio && String(pd.bio).trim().length >= 20);
  const searchType = pd.apartment_search_type;
  const isPlaceSeeker = !!searchType && searchType !== 'with_roommates';
  if (isPlaceSeeker) return bioOk && !!user.birthday;
  const interests = Array.isArray(pd.interests) ? pd.interests.length : 0;
  return bioOk
    && !!(pd.occupation && String(pd.occupation).trim())
    && !!(pd.preferences?.sleepSchedule && pd.preferences?.cleanliness)
    && !!pd.budget
    && interests >= 3
    && !!(pd.city || pd.neighborhood);
}
