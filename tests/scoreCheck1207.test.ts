// Compatibility score check, Dec 7 2026: regressions for the current roommate score (deck, detail page, host browse).
import { describe, it, expect, vi } from 'vitest';
vi.mock('../utils/errorLogger', () => ({ createErrorHandler: () => () => {}, logError: () => {} }));
vi.mock('../lib/sentry', () => ({}));
import { fromDbRow, fromClientUser, scoreMatch, normPets } from '../supabase/functions/_shared/matching/index';
import { breakdownFromDeckMatch, getRoommateBreakdown } from '../services/compatibilityBreakdownService';
import { calculateRenterRelevance, renterRelevancePercent } from '../services/agentMatchmakerService';

const STARTER = { sleep_schedule: 'flexible', smoking: false, pets: 'no_pets', drinking: 'sometimes', budget_max: 0, budget_min: 0 };
const A = { budget_max: 2000, cleanliness: 4, noise_tolerance: 2, sleep_schedule: 'early_bird', smoking: false, pets: 'no_pets', drinking: 'socially', move_in_date: '2027-01-15', preferred_neighborhoods: ['Astoria'], guest_policy: 'rarely', work_hours: 'day', wfh_days: 2 };
const B = { ...A, budget_max: 2100, move_in_date: '2027-01-20' };
const C = { budget_max: 3600, cleanliness: 1, noise_tolerance: 5, sleep_schedule: 'night_owl', smoking: true, pets: 'has_dogs', drinking: 'regularly', move_in_date: '2027-08-01', preferred_neighborhoods: ['Harlem'], guest_policy: 'frequently', work_hours: 'night', wfh_days: 0 };
const row = (id: string, p: any, extra: any = {}) => fromDbRow({ id, city: 'New York', ...extra, profile: p });

describe('roommate score: similar high, mismatched low, blank is not a match', () => {
  it('twin profiles score high, opposite profiles score low', () => {
    expect(scoreMatch(row('a', A), row('b', B)).score).toBeGreaterThan(90);
    expect(scoreMatch(row('a', A), row('c', C)).score).toBeLessThan(35);
  });
  it('two sign-up starter profiles (nothing answered) do not count the starter values as answers', () => {
    const blank = row('d', STARTER);
    expect(blank.sleep).toBeUndefined();
    expect(blank.smoking).toBeUndefined();
    expect(blank.petsAccept).toBeUndefined();
    const m = scoreMatch(row('a', A), blank);
    expect(m.confidence).toBeLessThan(0.3);
    expect(scoreMatch(blank, row('g', STARTER)).score).toBeLessThanOrEqual(40);
  });
  it('a profile with any real answer keeps its sleep/smoking/pets values', () => {
    expect(row('x', { ...STARTER, cleanliness: 4 }).sleep).toBe('flexible');
    expect(row('x', { ...STARTER, sleep_schedule: 'night_owl' }).sleep).toBe('late');
    expect(row('x', { ...STARTER, smoking: true }).smoking).toBe('yes');
  });
  it('never NaN, never above 100 or below 0, even with empty input', () => {
    for (const [x, y] of [[A, B], [A, C], [STARTER, STARTER], [{}, {}], [A, {}]] as any[]) {
      const s = scoreMatch(row('1', x), row('2', y)).score;
      expect(Number.isFinite(s) && s >= 0 && s <= 100).toBe(true);
    }
  });
});

describe('pets values the database really holds', () => {
  it('has_dogs / has_cats / pet_friendly are read, not dropped', () => {
    expect(normPets('has_dogs')).toEqual({ own: true, accept: true });
    expect(normPets('has_cats')).toEqual({ own: true, accept: true });
    expect(normPets('pet_friendly')).toEqual({ accept: true });
    expect(normPets('no_pets')).toEqual({ own: false, accept: false });
  });
  it('a dog owner against a no-pets renter is a pets conflict', () => {
    const m = scoreMatch(row('a', A), row('c', { ...A, pets: 'has_dogs' }));
    expect(m.categories.find((c) => c.category === 'pets')?.similarity).toBe(0);
  });
});

describe('gender never feeds the score', () => {
  it('changing gender / gender preference changes nothing', () => {
    const base = scoreMatch(row('a', A), row('b', B));
    const g = scoreMatch(
      row('a', { ...A, household_gender_preference: 'female_only', gender_filter_opt_in: true }, { gender: 'female' }),
      row('b', { ...B, household_gender_preference: 'male_only' }, { gender: 'male' }),
    );
    expect(g.score).toBe(base.score);
    expect(g.categories).toEqual(base.categories);
  });
});

describe('detail page uses the deck score', () => {
  it('breakdownFromDeckMatch total is the card number and keeps the legacy bar keys', () => {
    const m = scoreMatch(row('a', A), row('b', B));
    const b = breakdownFromDeckMatch(m, { overallScore: 88, overallLabel: '', overallColor: '', categories: [], strengths: [], frictionPoints: [], aiInsight: null });
    expect(b.overallScore).toBe(Math.round(m.score));
    expect(b.categories.length).toBeGreaterThan(5);
    expect(b.categories.every((c) => c.score >= 0 && c.score <= 100)).toBe(true);
    expect(b.categories.map((c) => c.key)).toContain('sleepSchedule');
    expect(typeof getRoommateBreakdown).toBe('function');
  });
  it('skips categories nobody answered instead of inventing a bar', () => {
    const m = scoreMatch(row('a', A), row('d', STARTER));
    const b = breakdownFromDeckMatch(m, { overallScore: 0, overallLabel: '', overallColor: '', categories: [], strengths: [], frictionPoints: [], aiInsight: null });
    expect(b.categories.map((c) => c.key)).not.toContain('sleepSchedule');
  });
});

describe('host browse renters relevance', () => {
  const listing: any = { id: 'l', price: 1800, bedrooms: 1, neighborhood: 'Astoria', city: 'New York', listing_type: 'entire_apartment', roomType: 'entire', availableDate: '2027-01-15' };
  const renter: any = { id: 'r', roomType: 'entire_apartment', budgetMax: 2500, moveInDate: '2027-01-16', preferred_neighborhoods: ['Astoria'], cleanliness: 4, sleepSchedule: 'early', guestPolicy: 'rarely', smoking: false, bio: 'x'.repeat(60), lastActiveAt: new Date().toISOString(), commuteAddress: 'Astoria, NY', workLocation: 'wfh_fulltime', city: 'New York' };
  it('a perfect fit is shown as at most 100', () => {
    const room: any = { ...listing, listing_type: 'room', roomType: 'room' };
    const raw = calculateRenterRelevance({ ...renter, roomType: 'private' }, room);
    expect(raw).toBeGreaterThan(100); // the raw points are open ended: this is why the display must clamp
    expect(renterRelevancePercent(raw)).toBe(100);
    expect(renterRelevancePercent(NaN)).toBe(0);
    expect(renterRelevancePercent(-40)).toBe(0);
  });
  it('1..5 cleanliness (what the database stores) earns the tidy points', () => {
    const room: any = { ...listing, listing_type: 'room', roomType: 'room' };
    const base = { ...renter, roomType: 'private', cleanliness: 2 };
    expect(calculateRenterRelevance({ ...base, cleanliness: 4 }, room) - calculateRenterRelevance(base, room)).toBe(5);
  });
});

describe('web card', () => {
  it('shows New instead of a percent when the score has almost no answers behind it', () => {
    const src = require('node:fs').readFileSync(require('node:path').resolve(__dirname, '../screens/web/WebRoommatesScreen.tsx'), 'utf8');
    expect(src).toContain('matchKnown');
    expect(src).toMatch(/c\.match > 0 && c\.matchKnown/);
  });
});

describe('group score path (client user shape)', () => {
  const starterUser = (id: string) => ({ id, profileData: { city: 'New York', budget: 0, preferences: { sleepSchedule: 'flexible', smoking: false, pets: 'no_pets', drinking: 'sometimes' } } });
  it('two blank sign-up profiles are not a 100% group', () => {
    expect(scoreMatch(fromClientUser(starterUser('a')), fromClientUser(starterUser('b'))).score).toBeLessThanOrEqual(40);
  });
  it('a user who answered keeps their values', () => {
    const u = fromClientUser({ ...starterUser('a'), profileData: { ...starterUser('a').profileData, budget: 2000, preferences: { ...starterUser('a').profileData.preferences, cleanliness: 4 } } });
    expect(u.sleep).toBe('flexible');
    expect(u.smoking).toBe('no');
  });
});
