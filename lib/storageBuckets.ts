// Single source of truth for Storage bucket names and upload helpers.
// Buckets are created by supabase drafts fixes/01_storage_profile_photos.sql (not applied yet).
export const PROFILE_PHOTOS_BUCKET = 'profile-photos'; // public read, owner-only write under <auth.uid()>/
/**
 * Photos stage 2 (draft 28). While the profile-photos bucket is public (today) this stays false: a profile photo draws from its stored URL at once and is swapped
 * for the signed URL when that arrives. Set to true in the web deploy that goes out WITH draft 28: the first paint then waits for the signed URL (no request to a dead public URL).
 */
export const PROFILE_PHOTOS_PRIVATE = false;
export const LICENSE_DOCUMENTS_BUCKET = 'license-documents'; // private, owner-only, reviewers use the service role

export const PROFILE_PHOTO_MAX_BYTES = 10 * 1024 * 1024;
export const PROFILE_PHOTO_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'] as const;
export const LICENSE_DOC_MIME_TYPES = [...PROFILE_PHOTO_MIME_TYPES, 'application/pdf'] as const;

const EXT_BY_MIME: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/heic': 'heic',
  'image/heif': 'heif',
  'application/pdf': 'pdf',
};
const MIME_BY_EXT: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp',
  heic: 'image/heic', heif: 'image/heif', pdf: 'application/pdf',
};

/** Keep file names storage-safe: letters, digits, dot, dash, underscore. */
export function safeFileName(name: string, fallback = 'photo.jpg'): string {
  const cleaned = (name || '').split(/[\\/]/).pop()!.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/^\.+/, '').slice(-80);
  return cleaned || fallback;
}

/**
 * Work out the real content type of a picked file. Blob/data URIs have no extension, so the blob's own
 * type wins; the file name extension is the fallback. Returns null when it is not an allowed type.
 */
export function resolveUploadType(blobType: string | undefined, nameOrUri: string | undefined, allowed: readonly string[]): { contentType: string; ext: string } | null {
  const t = (blobType || '').toLowerCase();
  let contentType = t && EXT_BY_MIME[t] ? (t === 'image/jpg' ? 'image/jpeg' : t) : '';
  if (!contentType && nameOrUri && !/^(blob|data):/i.test(nameOrUri)) {
    const ext = nameOrUri.split('?')[0].split('#')[0].split('.').pop()?.toLowerCase() ?? '';
    contentType = MIME_BY_EXT[ext] ?? '';
  }
  if (!contentType || !allowed.includes(contentType)) return null;
  return { contentType, ext: EXT_BY_MIME[contentType] };
}
