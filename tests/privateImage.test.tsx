import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import fs from 'node:fs';
import path from 'node:path';

const store = vi.hoisted(() => ({ calls: [] as any[] }));
vi.mock('../lib/supabase', () => ({
  supabase: { storage: { from: (bucket: string) => ({
    createSignedUrls: async (paths: string[]) => { store.calls.push({ bucket, paths }); return { data: paths.map((p) => ({ path: p, signedUrl: `https://x.supabase.co/storage/v1/object/sign/${bucket}/${p}?token=t`, error: null })), error: null }; },
  }) } },
}));
vi.mock('expo-image', () => ({ Image: (props: any) => React.createElement('img', { 'data-uri': props.source?.uri ?? '', 'data-has-source': props.source ? 'y' : 'n' }) }));

import { PrivateRNImage, PrivateImage, profilePhotoPath, firstPaintUri } from '../components/PrivateImage';
import { signPathBatched, clearSignedUrlCache, peekSignedUrl } from '../services/signedMediaService';

const PUB = 'https://x.supabase.co/storage/v1/object/public/profile-photos/';
beforeEach(() => { store.calls.length = 0; clearSignedUrlCache(); });

describe('profilePhotoPath', () => {
  it('only profile-photos URLs are signed', () => {
    expect(profilePhotoPath(`${PUB}u1/p.jpg?v=123`)).toBe('u1/p.jpg');
    expect(profilePhotoPath('https://x.supabase.co/storage/v1/object/public/listing-photos/u1/l.jpg')).toBeNull();
    expect(profilePhotoPath('https://example.com/a.jpg')).toBeNull();
    expect(profilePhotoPath('file:///tmp/a.jpg')).toBeNull();
    expect(profilePhotoPath(undefined)).toBeNull();
    expect(profilePhotoPath(5)).toBeNull();
  });
});

describe('PrivateImage', () => {
  it('passes every non-profile source through unchanged (listing photos, external, local, require)', () => {
    const listing = 'https://x.supabase.co/storage/v1/object/public/listing-photos/u1/l.jpg';
    expect(renderToStaticMarkup(<PrivateImage source={{ uri: listing }} />)).toContain(`data-uri="${listing}"`);
    expect(renderToStaticMarkup(<PrivateImage source={{ uri: 'file:///a.jpg' }} />)).toContain('data-uri="file:///a.jpg"');
    expect(renderToStaticMarkup(<PrivateImage source={5 as any} />)).toContain('data-has-source="y"');
  });
  it('before signing: the stored URL while the bucket is public, nothing once it is private', () => {
    expect(firstPaintUri(`${PUB}u1/p.jpg`, null, false)).toBe(`${PUB}u1/p.jpg`);
    expect(firstPaintUri(`${PUB}u1/p.jpg`, null, true)).toBeUndefined();
    expect(firstPaintUri(`${PUB}u1/p.jpg`, 'https://signed', true)).toBe('https://signed');
    expect(firstPaintUri(`${PUB}u1/p.jpg`, 'https://signed', false)).toBe('https://signed');
  });
  it('the shipped default keeps the legacy first paint (draft 28 is not applied yet)', async () => {
    const mod = await import('../lib/storageBuckets');
    expect(mod.PROFILE_PHOTOS_PRIVATE).toBe(false);
  });
  it('a cached signed URL is used on first paint', async () => {
    await signPathBatched('profile-photos', 'u1/p.jpg', 0);
    expect(renderToStaticMarkup(<PrivateImage source={{ uri: `${PUB}u1/p.jpg?v=9` }} />)).toContain('/object/sign/profile-photos/u1/p.jpg?token=t');
  });
});

describe('signPathBatched', () => {
  it('collects the paths asked for in the same tick into one request', async () => {
    const r = await Promise.all(['u1/a.jpg', 'u2/b.jpg', 'u1/a.jpg'].map((p) => signPathBatched('profile-photos', p, 5)));
    expect(store.calls).toHaveLength(1);
    expect(store.calls[0].paths.sort()).toEqual(['u1/a.jpg', 'u2/b.jpg']);
    expect(r.every((u) => !!u)).toBe(true);
    expect(peekSignedUrl('profile-photos', 'u2/b.jpg')).toContain('token=t');
  });
});

describe('codemod and draft 28', () => {
  const read = (p: string) => fs.readFileSync(path.resolve(__dirname, '..', p), 'utf8');
  it('draft 28 makes only profile-photos private and keeps the rollback', () => {
    const sql = read('supabase/drafts/fixes/28_storage_stage2_profile_photos_private.sql').replace(/--.*$/gm, '');
    expect(sql).toMatch(/update storage\.buckets set public = false where id = 'profile-photos'/);
    expect(sql).not.toMatch(/listing-photos|chat-/);
    expect(read('supabase/drafts/fixes/28_storage_stage2_profile_photos_private.rollback.sql')).toMatch(/set public = true where id = 'profile-photos'/);
  });
  it('the codemod is dry-run unless --write is passed', () => {
    const src = read('scripts/codemod-private-image.mjs');
    expect(src).toMatch(/const write = process\.argv\.includes\('--write'\)/);
    expect(src).toMatch(/if \(write\) fs\.writeFileSync/);
  });
});
