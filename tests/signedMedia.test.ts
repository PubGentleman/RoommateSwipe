import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const store = vi.hoisted(() => ({
  calls: [] as any[],
  fail: false,
  impl: null as null | ((bucket: string, paths: string[]) => any),
}));
vi.mock('../lib/supabase', () => ({
  supabase: {
    storage: {
      from: (bucket: string) => ({
        createSignedUrls: async (paths: string[], ttl: number) => {
          store.calls.push({ bucket, paths, ttl });
          if (store.fail) throw new Error('offline');
          return { data: paths.map((p) => ({ path: p, signedUrl: `https://x.supabase.co/storage/v1/object/sign/${bucket}/${p}?token=t`, error: null })), error: null };
        },
      }),
    },
  },
}));

import { storagePathFrom, pathOfRef, resolveMediaUrls, initialMediaUrls, clearSignedUrlCache, peekSignedUrl } from '../services/signedMediaService';

const root = path.resolve(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');
const PUB = 'https://x.supabase.co/storage/v1/object/public/chat-attachments/';

beforeEach(() => { store.calls.length = 0; store.fail = false; clearSignedUrlCache(); });

describe('storagePathFrom', () => {
  it('reads a stored path, a public URL and a signed URL of the bucket', () => {
    expect(storagePathFrom('chat-attachments', 'u1/1-a.jpg')).toBe('u1/1-a.jpg');
    expect(storagePathFrom('chat-attachments', `${PUB}u1/1-a.jpg`)).toBe('u1/1-a.jpg');
    expect(storagePathFrom('chat-attachments', `${PUB}u1/thumbnails/1-t%20x.jpg?v=3`)).toBe('u1/thumbnails/1-t x.jpg');
    expect(storagePathFrom('chat-media', 'https://x.supabase.co/storage/v1/object/sign/chat-media/voice-messages/m/v.m4a?token=abc')).toBe('voice-messages/m/v.m4a');
  });
  it('refuses other buckets, external links, absolute and traversal paths', () => {
    expect(storagePathFrom('chat-attachments', 'https://x.supabase.co/storage/v1/object/public/listing-photos/u/a.jpg')).toBeNull();
    expect(storagePathFrom('chat-attachments', 'https://evil.example/a.jpg')).toBeNull();
    expect(storagePathFrom('chat-attachments', '/etc/passwd')).toBeNull();
    expect(storagePathFrom('chat-attachments', '../x')).toBeNull();
    expect(storagePathFrom('chat-attachments', '')).toBeNull();
    expect(storagePathFrom('chat-attachments', null)).toBeNull();
  });
  it('prefers the stored path over the legacy url', () => {
    expect(pathOfRef('chat-attachments', { path: 'u1/new.jpg', url: `${PUB}u1/old.jpg` })).toBe('u1/new.jpg');
    expect(pathOfRef('chat-attachments', { url: `${PUB}u1/old.jpg` })).toBe('u1/old.jpg');
  });
});

describe('resolveMediaUrls (existing messages keep rendering during and after the bucket goes private)', () => {
  it('a message written by an old build (public URL only) is signed', async () => {
    const [u] = await resolveMediaUrls('chat-attachments', [{ url: `${PUB}u1/1-a.jpg` }]);
    expect(u).toContain('/object/sign/chat-attachments/u1/1-a.jpg');
    expect(store.calls).toEqual([{ bucket: 'chat-attachments', paths: ['u1/1-a.jpg'], ttl: 3600 }]);
  });
  it('a new message (path + legacy url) is signed from the path', async () => {
    const [u] = await resolveMediaUrls('chat-attachments', [{ path: 'u1/2-b.jpg', url: `${PUB}u1/2-b.jpg` }]);
    expect(u).toContain('/sign/chat-attachments/u1/2-b.jpg');
  });
  it('one batch call for many images, duplicates once, then served from cache', async () => {
    const refs = [{ path: 'u1/a.jpg' }, { path: 'u1/b.jpg' }, { path: 'u1/a.jpg' }];
    const urls = await resolveMediaUrls('chat-attachments', refs);
    expect(urls).toHaveLength(3);
    expect(urls[0]).toBe(urls[2]);
    expect(store.calls).toHaveLength(1);
    expect(store.calls[0].paths.sort()).toEqual(['u1/a.jpg', 'u1/b.jpg']);
    await resolveMediaUrls('chat-attachments', refs);
    expect(store.calls).toHaveLength(1);
    expect(peekSignedUrl('chat-attachments', 'u1/a.jpg')).toContain('token=t');
    expect(initialMediaUrls('chat-attachments', [{ path: 'u1/a.jpg' }])[0]).toContain('token=t');
  });
  it('an external link is returned unchanged and never signed', async () => {
    const [u] = await resolveMediaUrls('chat-attachments', [{ url: 'https://example.com/pic.jpg' }]);
    expect(u).toBe('https://example.com/pic.jpg');
    expect(store.calls).toHaveLength(0);
  });
  it('offline or denied: falls back to the legacy url, never throws', async () => {
    store.fail = true;
    const [u, v] = await resolveMediaUrls('chat-attachments', [{ url: `${PUB}u1/1-a.jpg` }, { path: 'u1/only-path.jpg' }]);
    expect(u).toBe(`${PUB}u1/1-a.jpg`);
    expect(v).toBe('');
  });
  it('the voice message audio is signed from filePath in chat-media', async () => {
    const [u] = await resolveMediaUrls('chat-media', [{ path: 'voice-messages/m1/v.m4a', url: 'https://x.supabase.co/expired?token=old' }]);
    expect(u).toContain('/sign/chat-media/voice-messages/m1/v.m4a');
  });
});

describe('wiring (regression: client change must be in before the bucket flips)', () => {
  const svc = read('services/chatAttachmentService.ts');
  it('uploads stay inside <uid>/ (storage policy) including thumbnails, and report the path', () => {
    expect(svc).toMatch(/const storagePath = `\$\{userId\}\//);
    expect(svc).toMatch(/const thumbPath = `\$\{userId\}\/thumbnails\//);
    expect(svc).not.toMatch(/`thumbnails\/\$\{userId\}/);
    expect(svc).toMatch(/path: storagePath,/);
  });
  it('message metadata carries path and thumbnailPath plus the legacy url fields', () => {
    expect(svc).toMatch(/path: a\.path, thumbnailPath: a\.thumbnailPath,\s*url: a\.url, thumbnailUrl: a\.thumbnailUrl/);
    const chat = read('screens/shared/ChatScreen.tsx');
    expect(chat.match(/attachmentMeta\(attachment\)/g)?.length).toBe(4);
    expect(chat).not.toMatch(/url: attachment\.url, filename:/);
  });
  it('the chat renders both new (path) and old (url only) messages', () => {
    const chat = read('screens/shared/ChatScreen.tsx');
    expect(chat).toMatch(/msgType === 'image' && \(\(msg as any\)\.metadata\?\.path \|\| \(msg as any\)\.metadata\?\.url\)/);
    expect(chat).toMatch(/msgType === 'file' && \(\(msg as any\)\.metadata\?\.path \|\| \(msg as any\)\.metadata\?\.url\)/);
    expect(chat).toMatch(/filePath=\{\(msg as any\)\.metadata\.filePath\}/);
    expect(read('components/ChatImageMessage.tsx')).toContain("useSignedMediaUrls('chat-attachments'");
    expect(read('components/VoiceMessageBubble.tsx')).toContain("useSignedMediaUrls('chat-media'");
  });
  it('shared-media lists are signed', () => {
    expect(svc).toMatch(/resolveMediaUrls\(BUCKET, raw\.map/);
  });
  it('draft 27: private bucket, scoped inserts, restored by the rollback, nothing else changed', () => {
    const sql = read('supabase/drafts/fixes/27_storage_stage1_chat_private.sql').replace(/--.*$/gm, '');
    expect(sql).toMatch(/update storage\.buckets set public = false, file_size_limit = 10485760 where id = 'chat-attachments'/);
    expect(sql).toMatch(/for insert to authenticated\s+with check \(bucket_id = 'chat-attachments' and \(storage\.foldername\(name\)\)\[1\] = \(select auth\.uid\(\)\)::text\)/);
    expect(sql).toMatch(/report_evidence_staff_or_owner_select/);
    expect(sql).not.toMatch(/listing-photos|profile-photos/);
    const rb = read('supabase/drafts/fixes/27_storage_stage1_chat_private.rollback.sql');
    expect(rb).toMatch(/update storage\.buckets set public = true, file_size_limit = null where id = 'chat-attachments'/);
    expect(rb).toMatch(/create policy "Public read for chat attachments"/);
    expect(read('supabase/drafts/fixes/27_storage_stage1_chat_private.test_always_aborts.sql')).toMatch(/raise exception 'RESULT%'/);
  });
});
