/** Listing photo URL helpers (pure, no React Native) - Dec 25 2026 blank listing photo fix. */

export function isUsablePhotoUrl(uri: unknown): uri is string {
  if (typeof uri !== 'string') return false;
  const s = uri.trim();
  if (!s) return false;
  // via.placeholder.com renders the literal "400 x 260" text; treat it as no photo.
  if (/via\.placeholder\.com/i.test(s)) return false;
  return /^(https?:\/\/|file:\/\/|data:image\/|blob:)/i.test(s);
}

/** First usable photo URL from a listing's photos array (also accepts a Postgres array literal or JSON string). */
export function firstListingPhoto(photos: unknown): string | null {
  let list: unknown = photos;
  if (typeof list === 'string') {
    const s = list.trim();
    if (s.startsWith('[')) { try { list = JSON.parse(s); } catch { list = []; } }
    else if (s.startsWith('{') && s.endsWith('}')) list = s.slice(1, -1).split(',').map((x) => x.replace(/^"|"$/g, ''));
    else list = [s];
  }
  if (!Array.isArray(list)) return null;
  for (const p of list) {
    const u = typeof p === 'string' ? p : (p && typeof p === 'object' ? ((p as any).url ?? (p as any).uri) : null);
    if (isUsablePhotoUrl(u)) return u.trim();
  }
  return null;
}

