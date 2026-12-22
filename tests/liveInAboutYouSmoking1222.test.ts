import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import { aboutYouProfileUpdates, aboutYouFromProfile } from '../supabase/functions/_shared/liveInHost';

vi.mock('../lib/supabase', () => ({ supabase: { from: () => ({}), rpc: async () => ({ data: null, error: null }) } }));
vi.mock('../lib/publicColumns', () => ({ fetchMyUserRow: async () => ({ data: null, error: null }), fetchMyProfileRow: async () => ({ data: null, error: null }) }));

import { aboutYouDbUpdates } from '../supabase/functions/_shared/liveInHost';

describe('About you smoking fits the boolean profiles.smoking column', () => {
  it("maps 'no' to false and 'yes' / 'only_outside' to true", () => {
    expect(aboutYouDbUpdates({ smoking: 'no' }).smoking).toBe(false);
    expect(aboutYouDbUpdates({ smoking: 'yes' }).smoking).toBe(true);
    expect(aboutYouDbUpdates({ smoking: 'only_outside' }).smoking).toBe(true);
  });
  it('leaves updates without a smoking answer, or with a boolean, unchanged', () => {
    expect(aboutYouDbUpdates({ cleanliness: 3 })).toEqual({ cleanliness: 3 });
    expect(aboutYouDbUpdates({ smoking: false })).toEqual({ smoking: false });
  });
  it('keeps the other answers and reads the stored boolean back', () => {
    const u = aboutYouDbUpdates(aboutYouProfileUpdates({ sleep_schedule: 'early_bird', cleanliness: 5, smoking: 'only_outside' } as any, true));
    expect(u.sleep_schedule).toBe('early_bird');
    expect(u.cleanliness).toBe(5);
    expect(u.smoking).toBe(true);
    expect(aboutYouFromProfile({ smoking: false } as any).smoking ?? 'no').toBe('no');
  });
  it('saveMyAboutYou writes through the conversion', () => {
    const src = fs.readFileSync('services/liveInHostService.ts', 'utf8');
    expect(src).toContain('aboutYouDbUpdates(aboutYouProfileUpdates(answers, GENDER_PREFERENCES_ENABLED))');
  });
});
