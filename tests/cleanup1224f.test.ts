import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

// Dec 24 2026 (cleanup 1224f): user_ai_memory own-row write policies + client writers, ai-ask-about-profile real columns.
const root = path.resolve(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');

describe('cleanup 1224f', () => {
  it('migration adds own-row INSERT/UPDATE policies and trims anon/authenticated privileges', () => {
    const mig = read('supabase/migrations/20261224203725_cleanup_1224f_user_ai_memory_rls.sql');
    expect(mig).toMatch(/for insert\s+to authenticated\s+with check \(auth\.uid\(\) = user_id\)/);
    expect(mig).toMatch(/for update\s+to authenticated\s+using \(auth\.uid\(\) = user_id\)\s+with check \(auth\.uid\(\) = user_id\)/);
    expect(mig).not.toMatch(/for delete/i);
    expect(mig).toContain('revoke all on public.user_ai_memory from anon;');
    expect(mig).toContain('revoke delete, truncate, trigger, references on public.user_ai_memory from authenticated;');
  });

  it('client writers only use real user_ai_memory columns', () => {
    const sheet = read('components/RhomeAISheet.tsx');
    expect(sheet).not.toMatch(/memoryUpdate\.(commute_preference|priority_factor)/);
    expect(sheet).toContain("memoryUpdate.memory_notes = [...keptNotes.slice(-10), label + ': ' + optionLabel];");
    expect(sheet).toContain("if (question.profileField === 'roommateRelationship') memoryUpdate.social_preference = value;");
    for (const f of ['screens/renter/onboarding/PlaceSeekerOnboardingScreen.tsx', 'screens/renter/onboarding/RoommateOnboardingScreen.tsx']) {
      const src = read(f);
      const i = src.indexOf("from('user_ai_memory').upsert({");
      const block = src.slice(i, src.indexOf('onConflict', i));
      expect(block, f).toContain('last_updated:');
      expect(block, f).not.toMatch(/\bupdated_at:/);
    }
  });

  it('ai-ask-about-profile queries real columns and excludes Legal-restricted fields (drafts mirror identical)', () => {
    const src = read('supabase/functions/ai-ask-about-profile/index.ts');
    expect(src).not.toMatch(/cleanliness_level,|noise_level,|guest_preference,|work_style,|smoking_preference,|pet_preference,|personality_answers|neighborhoods, instagram_verified/);
    expect(src).not.toMatch(/overall_score, category_scores|target_user_id|user1_id|conversation_id/);
    expect(src).not.toMatch(/\.(age|occupation|bio|what_i_do|gender|zodiac_sign)\b/);
    expect(src).toContain(".eq('target_id', targetProfileId)");
    expect(src).toContain(".select('match_id')");
    expect(src).toContain(".eq('match_id', conversation.match_id)");
    expect(src).toContain(".in('sender_id', [user.id, targetProfileId])");
    expect(read('supabase/drafts/fixes/functions/ai-ask-about-profile/index.ts')).toBe(src);
  });
});
