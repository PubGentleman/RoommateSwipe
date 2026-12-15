/**
 * Profile picture rules (Dec 14 2026).
 * users.avatar_url is what host profile, chat and headers read; profiles.photos[0] is the main profile photo.
 * Only http(s) URLs can be shown: 115 live accounts still hold a phone-local file:// path from before the Dec 7
 * upload fix, which no device (not even the same phone after an update) can load, so those count as no photo.
 */
export function isRemotePhoto(u: unknown): u is string {
  return typeof u === 'string' && /^https?:\/\//i.test(u.trim());
}

/** The picture to show: avatar_url, else the first loadable profile photo, else null (show initials). */
export function pickAvatar(avatarUrl?: string | null, photos?: readonly (string | null | undefined)[] | null): string | null {
  if (isRemotePhoto(avatarUrl)) return avatarUrl.trim();
  for (const p of photos || []) if (isRemotePhoto(p)) return p.trim();
  return null;
}

/** avatar_url to store after photos change: photos[0] when it is a loadable URL, else leave avatar_url alone (undefined). */
export function avatarForPhotos(photos?: readonly (string | null | undefined)[] | null): string | undefined {
  const first = photos?.[0];
  return isRemotePhoto(first) ? first.trim() : undefined;
}
