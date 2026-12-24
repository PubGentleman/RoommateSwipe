import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

// Dec 24 2026 (cleanup 1224c): profiles.id is the profile row id, not the auth user id
// (profiles.id = user id on 0 of 260 live rows). Look up the caller's profile by profiles.user_id.
const root = path.resolve(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');

describe('profiles lookups use user_id, not id', () => {
  it('instagram-oauth updates the caller profile by user_id', () => {
    const src = read('supabase/functions/instagram-oauth/index.ts');
    expect(src).toMatch(/\.from\('profiles'\)[\s\S]*?\.eq\('user_id', user\.id\)/);
    expect(src).not.toMatch(/\.eq\('id', user\.id\)/);
  });

  it('disconnectInstagram clears the caller profile by user_id', () => {
    const src = read('services/instagramService.ts');
    expect(src).toMatch(/\.from\('profiles'\)[\s\S]*?\.eq\('user_id', userId\)/);
    expect(src).not.toMatch(/\.eq\('id', userId\)/);
  });

  it('generate-daily-question reads the caller profile by user_id (and its drafts mirror stays identical)', () => {
    const src = read('supabase/functions/generate-daily-question/index.ts');
    expect(src).toMatch(/\.from\('profiles'\)[\s\S]*?\.eq\('user_id', user\.id\)/);
    expect(src).not.toMatch(/\.eq\('id', user\.id\)/);
    expect(read('supabase/drafts/fixes/functions/generate-daily-question/index.ts')).toBe(src);
  });
});
