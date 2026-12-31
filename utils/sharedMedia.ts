/** Shared-media link parsing. Only exact Rhome hosts are treated as Rhome listings. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isHttpUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  try {
    const u = new URL(url);
    return (u.protocol === 'https:' || u.protocol === 'http:') && !!u.hostname;
  } catch {
    return false;
  }
}

export function rhomeListingIdFromUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    if (u.username || u.password || u.port) return null;
    let m: RegExpMatchArray | null = null;
    if ((u.protocol === 'https:' || u.protocol === 'http:') && (u.hostname === 'rhomeapp.io' || u.hostname === 'www.rhomeapp.io')) {
      m = u.pathname.match(/^\/(?:l|listing)\/([^/]+)\/?$/);
    } else if (u.protocol === 'rhome:' && u.hostname === 'l') {
      m = u.pathname.match(/^\/([^/]+)\/?$/);
    }
    return m && UUID.test(m[1]) ? m[1].toLowerCase() : null;
  } catch {
    return null;
  }
}

export function isUuid(id: unknown): id is string {
  return typeof id === 'string' && UUID.test(id);
}

export function sharedMediaDate(iso?: string | null, now: Date = new Date()): string {
  if (!iso) return '';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  const year = (d: Date) => d.toLocaleDateString('en-US', { year: 'numeric', timeZone: 'America/New_York' });
  return dt.toLocaleDateString('en-US', {
    month: 'short', day: 'numeric', timeZone: 'America/New_York',
    ...(year(dt) !== year(now) ? { year: 'numeric' as const } : {}),
  });
}

export function attachmentSizeBytes(meta: any): number | undefined {
  for (const v of [meta?.sizeBytes, meta?.size, meta?.fileSize, meta?.size_bytes]) {
    const n = typeof v === 'string' && v.trim() ? Number(v) : v;
    if (typeof n === 'number' && Number.isFinite(n) && n > 0) return n;
  }
  return undefined;
}
