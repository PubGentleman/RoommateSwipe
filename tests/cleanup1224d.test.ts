import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

// Dec 24 2026 (cleanup 1224d): Instagram verified trigger service-role exception + generate-daily-question real columns.
const root = path.resolve(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');

describe('cleanup 1224d', () => {
  it('migration lets service_role Instagram connects keep instagram_verified = true, others still reset', () => {
    const mig = read('supabase/migrations/20261224193910_cleanup_1224d_ig_verified_trigger_service_role.sql');
    expect(mig).toContain('create or replace function public.reset_instagram_verified_on_handle_change()');
    expect(mig).toContain('security definer');
    expect(mig).toContain("set search_path to 'public', 'pg_temp'");
    expect(mig).toContain("coalesce(auth.role(), '') = 'service_role'");
    expect(mig).toContain('new.instagram_handle is not null');
    expect(mig).toContain('new.instagram_verified is true');
    expect(mig).toContain('new.instagram_verified := false;');
    expect(mig).not.toMatch(/drop trigger|create trigger/i);
  });

  it('generate-daily-question reads real profiles columns and user_ai_memory.memory_notes (drafts mirror identical)', () => {
    const src = read('supabase/functions/generate-daily-question/index.ts');
    expect(src).not.toMatch(/profile\??\.profile_data|profileData\?\./);
    expect(src).not.toMatch(/select\('memory_text'\)|m\.memory_text/);
    expect(src).toContain(".select('memory_notes')");
    expect(src).toContain('m.memory_notes ?? []');
    for (const col of ['sleep_schedule', 'cleanliness', 'noise_tolerance', 'guests', 'work_location', 'smoking', 'pets', 'dealbreakers', 'budget_min', 'budget_max'])
      expect(src, col).toContain('profile?.' + col);
    expect(src).toContain(".eq('user_id', user.id)");
    expect(read('supabase/drafts/fixes/functions/generate-daily-question/index.ts')).toBe(src);
  });
});
