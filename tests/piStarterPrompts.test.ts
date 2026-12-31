import { describe, it, expect, beforeEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const mem = new Map<string, string>();
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (k: string) => (mem.has(k) ? mem.get(k)! : null),
    setItem: async (k: string, v: string) => { mem.set(k, v); },
    removeItem: async (k: string) => { mem.delete(k); },
  },
}));

import {
  PI_STARTER_PILL_CAP, PI_STARTER_CATALOG, rankPiStarterPrompts, matchPiStarterIntent, piStarterAudience,
  eligiblePiStarterPrompts, recordPiIntentUsage, loadPiIntentFrequency, recordPiBrowseContext, loadPiBrowseContext,
} from '../utils/piStarterPrompts';

const read = (f: string) => readFileSync(path.resolve(__dirname, '..', f), 'utf8');
const ids = (xs: { id: string }[]) => xs.map((x) => x.id);

beforeEach(() => mem.clear());

describe('Pi intelligent starter pills: cap', () => {
  it('caps at 4 pills for every audience, even if a larger limit is requested', () => {
    expect(PI_STARTER_PILL_CAP).toBe(4);
    for (const audience of ['room_renter', 'group_seeker', 'solo_whole', 'host'] as const) {
      expect(rankPiStarterPrompts({ audience }).length).toBeLessThanOrEqual(4);
      expect(rankPiStarterPrompts({ audience, limit: 10 }).length).toBeLessThanOrEqual(4);
    }
    expect(rankPiStarterPrompts({ audience: 'room_renter' })).toHaveLength(4);
  });

  it('Pi feed renders the Designer prompt chips and sends the selected question', () => {
    const v = read('components/pi/PiDailyFeedView.tsx');
    for (const prompt of ['Rooms under $1,700 in Brooklyn', 'Near the L or G train', 'How do group applications work?']) expect(v).toContain(prompt);
    expect(v).toContain('<Pressable key={prompt} onPress={() => pressFeedChip(chip)}');
    expect(v).toContain('void ask(chip.question');
    expect(v).not.toContain('SPEC_RAIL_PROMPTS');
    // Shared component: native iOS/Android via screens/renter/AIAssistantScreen, web via screens/web/WebAIAssistantScreen.
    expect(read('screens/renter/AIAssistantScreen.tsx')).toContain('<PiDailyFeedView />');
    expect(read('screens/web/WebAIAssistantScreen.tsx')).toContain('<PiDailyFeedView />');
  });
});

describe('Pi intelligent starter pills: frequency ranking', () => {
  it('promotes the most frequently asked intent to the front', () => {
    const base = ids(rankPiStarterPrompts({ audience: 'room_renter' }));
    expect(base[0]).not.toBe('lease_terms');
    const ranked = ids(rankPiStarterPrompts({ audience: 'room_renter', frequency: { lease_terms: 3, commute_subway: 1 } }));
    expect(ranked[0]).toBe('lease_terms');
    expect(ranked[1]).toBe('commute_subway');
    expect(ranked).toHaveLength(4);
  });

  it('records pill taps and typed questions as canonical intent counts only (no raw text)', async () => {
    expect(matchPiStarterIntent('Commute to Midtown')).toBe('commute_subway');
    expect(matchPiStarterIntent('how long is the subway ride to work?')).toBe('commute_subway');
    expect(matchPiStarterIntent('what is the rent split for our group')).toBe('rent_split_groups');
    expect(matchPiStarterIntent('Compare my saved apartments')).toBe('compare_saved');
    expect(matchPiStarterIntent('hello there')).toBeNull();
    await recordPiIntentUsage('u1', matchPiStarterIntent('is the lease month to month?'));
    await recordPiIntentUsage('u1', 'lease_terms');
    await recordPiIntentUsage('u1', matchPiStarterIntent('my email is me@example.com and I like quiet'));
    const f = await loadPiIntentFrequency('u1');
    expect(f).toEqual({ lease_terms: 2 });
    const stored = [...mem.values()].join(' ');
    expect(stored).not.toMatch(/example\.com|quiet|month to month/);
    expect(await loadPiIntentFrequency('other')).toEqual({});
  });

  it('personal frequency outranks a browsing-context boost', () => {
    const ranked = ids(rankPiStarterPrompts({
      audience: 'room_renter',
      frequency: { lease_terms: 1 },
      browse: { topics: ['roommate'], neighborhoods: [], updatedAt: 1 },
    }));
    expect(ranked[0]).toBe('lease_terms');
  });
});

describe('Pi intelligent starter pills: browsing-context boost', () => {
  it('boosts prompts matching what the user browsed when usage is tied', () => {
    const roommate = ids(rankPiStarterPrompts({ audience: 'room_renter', browse: { topics: ['roommate'], neighborhoods: [], updatedAt: 1 } }));
    expect(roommate[0]).toBe('roommates_compatibility');
    const group = ids(rankPiStarterPrompts({ audience: 'room_renter', browse: { topics: ['group'], neighborhoods: [], updatedAt: 1 } }));
    expect(group[0]).toBe('rent_split_groups');
    const hood = ids(rankPiStarterPrompts({ audience: 'room_renter', browse: { topics: ['listing', 'rooms', 'neighborhood'], neighborhoods: ['Bushwick'], updatedAt: 1 } }));
    expect(hood).toContain('commute_subway');
    expect(ids(rankPiStarterPrompts({ audience: 'room_renter' }))).not.toContain('commute_subway');
    const rooms = ids(rankPiStarterPrompts({ audience: 'room_renter', browse: { topics: ['rooms'], neighborhoods: [], updatedAt: 1 } }));
    expect(rooms[0]).toBe('rooms_budget');
  });

  it('persists coarse browse topics and neighborhoods locally, most recent first', async () => {
    await recordPiBrowseContext('u1', { topic: 'roommate' });
    await recordPiBrowseContext(undefined, { topic: 'listing', whole: false, neighborhood: 'Bushwick' });
    await recordPiBrowseContext('u2', { topic: 'group' });
    const b = await loadPiBrowseContext('u1');
    expect(b?.topics[0]).toBe('group');
    expect(b?.topics).toContain('roommate');
    expect(b?.topics).toContain('rooms');
    expect(b?.neighborhoods).toEqual(['Bushwick']);
  });
});

describe('Pi intelligent starter pills: role and solo whole-apartment gating', () => {
  const solo = { id: 's', role: 'renter', profileData: { apartment_search_type: 'entire_apartment' } };
  const group = { id: 'g', role: 'renter', profileData: { apartment_search_type: 'have_group' } };

  it('detects audiences', () => {
    expect(piStarterAudience(solo)).toBe('solo_whole');
    expect(piStarterAudience(group)).toBe('group_seeker');
    expect(piStarterAudience({ id: 'r', role: 'renter' })).toBe('room_renter');
    expect(piStarterAudience({ id: 'h', role: 'host' })).toBe('host');
  });

  it('solo whole-apartment renters never get roommate or group prompts, even when frequently asked or browsed', () => {
    const pills = rankPiStarterPrompts({
      audience: 'solo_whole',
      frequency: { roommates_compatibility: 50, rent_split_groups: 40 },
      browse: { topics: ['roommate', 'group'], neighborhoods: [], updatedAt: 1 },
    });
    expect(pills.some((p) => p.roommateOrGroup)).toBe(false);
    expect(pills.map((p) => p.label).join(' ')).not.toMatch(/roommate|group|rent split/i);
    expect(eligiblePiStarterPrompts('solo_whole').map((p) => p.id)).toContain('solo_whole_apartments');
    expect(pills.find((p) => p.id === 'compare_saved')?.label ?? 'Compare my saved apartments').toBe('Compare my saved apartments');
    // Across rotations too.
    for (const last of [null, 'refine_filters', 'compare_saved', 'solo_whole_apartments'] as const) {
      const r = rankPiStarterPrompts({ audience: 'solo_whole', lastAskedIntent: last });
      expect(r.some((p) => p.roommateOrGroup)).toBe(false);
      expect(r.length).toBeLessThanOrEqual(4);
    }
  });

  it('hosts and group seekers get no roommate-compatibility prompt', () => {
    expect(eligiblePiStarterPrompts('host').map((p) => p.id)).not.toContain('roommates_compatibility');
    expect(eligiblePiStarterPrompts('group_seeker').map((p) => p.id)).not.toContain('roommates_compatibility');
  });
});

describe('Pi intelligent starter pills: rotation', () => {
  it('excludes the intent asked in the current turn and brings in the next one', () => {
    const before = ids(rankPiStarterPrompts({ audience: 'room_renter' }));
    const after = ids(rankPiStarterPrompts({ audience: 'room_renter', lastAskedIntent: before[0] as any }));
    expect(after).not.toContain(before[0]);
    expect(after).toHaveLength(4);
    expect(after).toContain(before[3]);
  });

  it('a frequently asked prompt still rotates out right after it is asked', () => {
    const freq = { commute_subway: 9 };
    expect(ids(rankPiStarterPrompts({ audience: 'room_renter', frequency: freq }))[0]).toBe('commute_subway');
    expect(ids(rankPiStarterPrompts({ audience: 'room_renter', frequency: freq, lastAskedIntent: 'commute_subway' }))).not.toContain('commute_subway');
  });
});

describe('Pi intelligent starter pills: Fair Housing and privacy guardrails', () => {
  it('catalog has no protected-class wording', () => {
    const text = PI_STARTER_CATALOG.map((p) => p.label + ' ' + p.question).join(' | ');
    expect(text).not.toMatch(/\b(race|racial|religio|gender|women|men only|female|male|ethnic|national origin|disab|familial|children|christian|jewish|muslim|gay|straight)\w*/i);
  });

  it('module never writes to shared/aggregate storage or reads chat text', () => {
    const src = read('utils/piStarterPrompts.ts');
    expect(src).not.toMatch(/supabase|\.rpc\(|\.from\(/);
  });
});
