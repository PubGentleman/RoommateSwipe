/** Dec 7 2026, Errol 9:29 PM ET: Basic renters get 3 free undos a day (was 1). Plus 5, Elite unlimited. */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
const ROOT = path.resolve(__dirname, '..');
const read = (p: string) => readFileSync(path.join(ROOT, p), 'utf8');

describe('Basic renter 3 free undos a day (draft 111)', () => {
  it('native canRewind / useRewind use 3 for Basic', () => {
    const s = read('contexts/AuthContext.tsx');
    const basic = s.slice(s.indexOf("if (userPlan === 'basic') {", s.indexOf('const canRewind')), s.indexOf('const useRewind'));
    expect(basic).toContain('const limit = 3;');
    expect(basic).not.toContain('const limit = 1;');
    expect(s).toContain("'Daily rewinds used (3/3).");
    expect(s).not.toContain('Daily rewind used (1/1)');
    expect(s).toContain('if (rewindsUsed < 3) {');
  });
  it('draft 111 sets basic_daily_undos to 3 and the message states the limit; rollback restores 1', () => {
    const d = 'supabase/drafts/fixes/111_basic_renter_undo_3_per_day.sql';
    expect(existsSync(path.join(ROOT, d))).toBe(true);
    const sql = read(d);
    expect(sql).toContain('ALTER COLUMN basic_daily_undos SET DEFAULT 3');
    expect(sql).toContain('SET basic_daily_undos = 3');
    expect(sql).toContain("'You have used % free % for today. A 24-Hour Pass gives unlimited undos.'");
    const rb = read('supabase/drafts/fixes/111_basic_renter_undo_3_per_day.rollback.sql');
    expect(rb).toContain('SET basic_daily_undos = 1');
    expect(rb).toContain("'You have used your free undo for today. A 24-Hour Pass gives unlimited undos.'");
  });
});
