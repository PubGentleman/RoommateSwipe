import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { resolveUploadType, safeFileName, PROFILE_PHOTO_MIME_TYPES, LICENSE_DOC_MIME_TYPES, PROFILE_PHOTOS_BUCKET } from '../lib/storageBuckets';

const root = path.resolve(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');

describe('fix 01: profile photo storage', () => {
  it('derives content type from the blob, not from a blob: URL', () => {
    expect(resolveUploadType('image/png', 'blob:http://x/abc-123', PROFILE_PHOTO_MIME_TYPES)).toEqual({ contentType: 'image/png', ext: 'png' });
    expect(resolveUploadType('', 'file:///a/b/photo.JPG?x=1', PROFILE_PHOTO_MIME_TYPES)).toEqual({ contentType: 'image/jpeg', ext: 'jpg' });
    expect(resolveUploadType('image/jpg', undefined, PROFILE_PHOTO_MIME_TYPES)?.contentType).toBe('image/jpeg');
  });
  it('rejects non-photo types for photos but allows PDF for license documents', () => {
    expect(resolveUploadType('application/pdf', 'a.pdf', PROFILE_PHOTO_MIME_TYPES)).toBeNull();
    expect(resolveUploadType('text/html', 'a.html', PROFILE_PHOTO_MIME_TYPES)).toBeNull();
    expect(resolveUploadType('application/pdf', 'a.pdf', LICENSE_DOC_MIME_TYPES)?.ext).toBe('pdf');
    expect(resolveUploadType('', 'blob:http://x/1', PROFILE_PHOTO_MIME_TYPES)).toBeNull();
  });
  it('sanitises file names', () => {
    expect(safeFileName('../../my pic (1).jpg')).toBe('my_pic__1_.jpg');
    expect(safeFileName('')).toBe('photo.jpg');
  });
  it('client uses only buckets that the draft migration creates', () => {
    const sql = read('supabase/drafts/fixes/01_storage_profile_photos.sql');
    expect(sql).toContain("'profile-photos'");
    expect(sql).toContain("'license-documents'");
    const files = ['services/profileService.ts', 'screens/auth/SignUpFlow.tsx'];
    for (const f of files) {
      const src = read(f);
      expect(src).not.toMatch(/\.from\('avatars'\)/);
      expect(src).not.toMatch(/\.from\('profile-photos'\)/); // via constants only
    }
    expect(PROFILE_PHOTOS_BUCKET).toBe('profile-photos');
  });
  it('license documents never go to the public photo bucket', () => {
    const svc = read('services/profileService.ts');
    const fn = svc.slice(svc.indexOf('export async function uploadAgentLicenseDocument'), svc.indexOf('export async function deleteProfilePhoto'));
    expect(fn).toContain('LICENSE_DOCUMENTS_BUCKET');
    expect(fn).not.toContain('getPublicUrl');
    expect(fn).not.toContain('PROFILE_PHOTOS_BUCKET');
  });
  it('storage policies are owner-folder scoped and the draft is idempotent with a rollback', () => {
    const sql = read('supabase/drafts/fixes/01_storage_profile_photos.sql');
    expect(sql).toContain('(storage.foldername(name))[1] = (select auth.uid())::text');
    expect(sql).toMatch(/on conflict \(id\) do update/);
    expect((sql.match(/create policy/g) || []).length).toBe((sql.match(/drop policy if exists/g) || []).length);
    expect(read('supabase/drafts/fixes/01_storage_profile_photos.rollback.sql')).toContain('drop policy if exists');
  });
  it('profile photo delete stays inside the caller folder', () => {
    const svc = read('services/profileService.ts');
    expect(svc).toContain('path.startsWith(`${userId}/`)');
  });
});
