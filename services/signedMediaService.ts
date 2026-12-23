// Private chat media (photos 1): chat-attachments and chat-media buckets become private (draft 27), so files are shown through signed URLs.
//
// Messages written by this client store a storage PATH (metadata.path / thumbnailPath, voice: filePath). Messages written by older builds
// store a PUBLIC URL (metadata.url / thumbnailUrl) or a 7-day signed URL (voice audioUrl). Both resolve here: a public or signed URL of one of
// our buckets is turned back into its path and signed again, so old messages keep rendering after the bucket goes private. Anything that is
// not a URL of that bucket (an external link) is returned unchanged. Signing also works while the bucket is still public, so this client is safe
// to deploy BEFORE the bucket flips (that order is required: plan-photos-stages.md).
import { supabase } from '../lib/supabase';

export type MediaBucket = 'chat-attachments' | 'chat-media' | 'profile-photos';
export interface MediaRef { path?: string | null; url?: string | null }

export const SIGNED_URL_TTL_SECONDS = 60 * 60;
const REFRESH_MARGIN_MS = 5 * 60 * 1000;

const cache = new Map<string, { url: string; expiresAt: number }>();
const missingCache = new Map<string, number>();
const MISSING_TTL_MS = 5 * 60 * 1000;
const key = (bucket: string, path: string) => `${bucket}/${path}`;

/** Path inside `bucket` for a stored path, a public URL or a signed URL of that bucket; null for anything else. */
export function storagePathFrom(bucket: MediaBucket, urlOrPath: string | null | undefined): string | null {
  if (!urlOrPath || typeof urlOrPath !== 'string') return null;
  const s = urlOrPath.trim();
  if (!/^https?:\/\//i.test(s)) return s.startsWith('/') || s.includes('..') ? null : s;
  const m = s.match(new RegExp(`/storage/v1/object/(?:public|sign|authenticated)/${bucket}/([^?#]+)`));
  if (!m) return null;
  try { return decodeURIComponent(m[1]); } catch { return null; }
}

/** The path to sign for one message reference: the stored path when there is one, else the path inside a legacy URL. */
export function pathOfRef(bucket: MediaBucket, ref: MediaRef): string | null {
  return storagePathFrom(bucket, ref.path) ?? storagePathFrom(bucket, ref.url);
}

/** A still-valid cached signed URL, or null. Lets a component render a known URL on its first paint. */
export function peekSignedUrl(bucket: MediaBucket, path: string): string | null {
  const hit = cache.get(key(bucket, path));
  return hit && hit.expiresAt - Date.now() > REFRESH_MARGIN_MS ? hit.url : null;
}

/** Sign many paths of one bucket in one call (cached). Paths that fail are left out of the result. Never throws. */
export async function signPaths(bucket: MediaBucket, paths: string[], ttlSeconds = SIGNED_URL_TTL_SECONDS): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  const need: string[] = [];
  const now = Date.now();
  for (const p of Array.from(new Set(paths.filter(Boolean)))) {
    const hit = peekSignedUrl(bucket, p);
    if (hit) { out[p] = hit; continue; }
    const missUntil = missingCache.get(key(bucket, p));
    if (missUntil && missUntil > now) continue;
    need.push(p);
  }
  if (need.length === 0) return out;
  try {
    const { data, error } = await supabase.storage.from(bucket).createSignedUrls(need, ttlSeconds);
    if (error || !data) return out;
    for (const row of data as any[]) {
      if (row?.signedUrl && row.path && !row.error) {
        out[row.path] = row.signedUrl;
        cache.set(key(bucket, row.path), { url: row.signedUrl, expiresAt: Date.now() + ttlSeconds * 1000 });
        missingCache.delete(key(bucket, row.path));
      } else if (row?.path && row?.error) {
        missingCache.set(key(bucket, row.path), Date.now() + MISSING_TTL_MS);
      }
    }
  } catch { /* offline: callers fall back to the legacy URL */ }
  return out;
}

/** The URL to show for each ref, in order: the signed URL, else the legacy `url` (an old public link or an external link), else ''. */
export async function resolveMediaUrls(bucket: MediaBucket, refs: MediaRef[]): Promise<string[]> {
  const paths = refs.map((r) => pathOfRef(bucket, r));
  const signed = await signPaths(bucket, paths.filter((p): p is string => !!p));
  return refs.map((r, i) => (paths[i] && signed[paths[i] as string]) || r.url || '');
}

/** Same as resolveMediaUrls but the first paint can already use a cached URL (or the legacy one). */
export function initialMediaUrls(bucket: MediaBucket, refs: MediaRef[]): string[] {
  return refs.map((r) => {
    const p = pathOfRef(bucket, r);
    return (p && peekSignedUrl(bucket, p)) || r.url || '';
  });
}

// Many avatars on one screen ask for their URL in the same tick: collect them and sign in one request per bucket (photos stage 2).
const pending = new Map<MediaBucket, { paths: Set<string>; waiters: Array<() => void>; timer: ReturnType<typeof setTimeout> }>();
export function signPathBatched(bucket: MediaBucket, path: string, delayMs = 15): Promise<string | null> {
  const hit = peekSignedUrl(bucket, path);
  if (hit) return Promise.resolve(hit);
  return new Promise((resolve) => {
    let b = pending.get(bucket);
    if (!b) {
      const created = { paths: new Set<string>(), waiters: [] as Array<() => void>, timer: setTimeout(async () => {
        pending.delete(bucket);
        await signPaths(bucket, Array.from(created.paths));
        created.waiters.forEach((w) => w());
      }, delayMs) };
      pending.set(bucket, created);
      b = created;
    }
    b.paths.add(path);
    b.waiters.push(() => resolve(peekSignedUrl(bucket, path)));
  });
}

export function clearSignedUrlCache() { cache.clear(); }
