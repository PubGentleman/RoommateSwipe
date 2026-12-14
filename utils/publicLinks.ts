/**
 * Public links shared outside the app (Wave 1, host listings audit item 9 + profile audit "rhome.app / rhome.com links").
 * rhome.app is a parked domain that Rhome does not own and rhome.com is not ours either: every shared link uses rhomeapp.io.
 * Pure: no imports.
 */
export const PUBLIC_WEB_ORIGIN = 'https://rhomeapp.io';

/** Origin for links: the current site on the web (preview/prod), else rhomeapp.io. */
export function publicWebOrigin(): string {
  try {
    const loc = (globalThis as any)?.location;
    const origin = typeof loc?.origin === 'string' ? loc.origin : '';
    if (/^https:\/\/([a-z0-9-]+\.)*rhomeapp\.io$/i.test(origin)) return origin;
  } catch { /* not a browser */ }
  return PUBLIC_WEB_ORIGIN;
}

/** Public, signed-out-friendly listing page (route WebListingDetail 'l/:listingId'). */
export const publicListingUrl = (listingId: string): string => publicWebOrigin() + '/l/' + encodeURIComponent(listingId);
