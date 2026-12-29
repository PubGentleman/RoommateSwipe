/**
 * Deck basics shared by the /Roommates deck and the Create Group picker (Elon guard, Dec 28 2026):
 * paused search, at least one photo, and a roommate search type. Keep in sync with services/discoverService.
 */
export function rowPassesBasics(p: any): boolean {
  if (p.profile?.search_paused === true) return false;
  const photos = p.profile?.photos || p.photos || [];
  if (!Array.isArray(photos) || photos.length < 1) return false;
  const pSearchType = p.profile?.apartment_search_type;
  if (pSearchType === 'solo' || pSearchType === 'with_partner') return false;
  return true;
}
