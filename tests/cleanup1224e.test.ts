import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

// Dec 24 2026 (cleanup 1224e): user_ai_memory stores notes in memory_notes text[] (one row per user);
// prod has no memory_text / memory_type columns.
const root = path.resolve(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');

describe('cleanup 1224e: stale user_ai_memory memory_text references', () => {
  it('ai-ask-about-profile reads memory_notes (drafts mirror identical)', () => {
    const src = read('supabase/functions/ai-ask-about-profile/index.ts');
    expect(src).toContain(".select('memory_notes')");
    expect(src).toContain('m.memory_notes ?? []');
    expect(src).not.toMatch(/select\('memory_text'\)|m\.memory_text/);
    expect(read('supabase/drafts/fixes/functions/ai-ask-about-profile/index.ts')).toBe(src);
  });

  it('discoverService saveRefinementAnswer is a successful no-op until Pi profile ships', () => {
    const src = read('services/discoverService.ts');
    const fn = src.slice(src.indexOf('export async function saveRefinementAnswer'));
    const body = fn.slice(0, fn.indexOf('\n}\n') + 3);
    expect(body).not.toMatch(/supabase|user_ai_memory|memory_(notes|text|type)/);
    expect(body).toContain('return { success: true };');
  });

});
