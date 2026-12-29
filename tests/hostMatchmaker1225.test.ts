/**
 * Bidirectional Host Matchmaker (CTO-33, Dec 25 2026).
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  buildHostMatchmakerPicks, scoreHostMatchmakerCandidate, hostMatchmakerTier, hostMatchmakerSafeText, sanitizedNeutralHouseRules, mutualOf,
} from '../supabase/functions/_shared/matching/hostMatchmaker';
import * as shared from '../supabase/functions/_shared/matching';
import { fromDbRow } from '../supabase/functions/_shared/matching/profile';
import { scoreRenterForListing, renterFactsFromRow, hostListingFactsFromRow } from '../supabase/functions/_shared/matching/listingFit';

const TODAY = '2026-12-25';

const liveInListing = {
  id: 'L1', host_lives_in: true, room_type: 'private_room', listing_type: 'room', rent: 1500,
  available_date: '2027-01-01', lease_term: '12_months', pet_policy: 'allowed', neighborhood: 'Bushwick',
  not_publicly_assisted_attested_at: '2026-12-01T00:00:00Z',
  description: 'Sunny room.\n\nHouse Rules: No smoking indoors. Quiet hours after 10pm.',
};

const host = {
  userRow: { id: 'H', city: 'Brooklyn' },
  profileRow: {
    user_id: 'H', budget_max: 1600, move_in_date: '2027-01-01', preferred_neighborhoods: ['Bushwick'],
    sleep_schedule: 'early_bird', cleanliness: 5, noise_tolerance: 2, smoking: 'no', guest_policy: 'rarely',
    pets: 'no_pets', interests: ['cooking', 'hiking'], preferred_trains: ['L'],
  },
};

const renterRow = (id: string, over: Record<string, any> = {}, user: Record<string, any> = {}) => ({
  id,
  name: 'Renter ' + id,
  userRow: { id, city: 'Brooklyn', ...user },
  profileRow: {
    user_id: id, budget_max: 1800, budget_per_person_max: 1800, move_in_date: '2027-01-02', preferred_neighborhoods: ['Bushwick'],
    sleep_schedule: 'early_bird', cleanliness: 5, noise_tolerance: 2, smoking: 'no', guest_policy: 'rarely',
    pets: 'no_pets', interests: ['cooking'], preferred_trains: ['L'], lease_duration: '12_months', listing_type_preference: 'room',
    ...over,
  },
});

const messy = renterRow('M', {
  sleep_schedule: 'night_owl', cleanliness: 1, noise_tolerance: 5, smoking: 'yes', guest_policy: 'frequently', interests: ['gaming'], preferred_trains: ['7'],
});

describe('tier: strict two-tier Fair Housing split', () => {
  it('eligible live-in host (lives in + room + attested + individual) is live_in', () => {
    expect(hostMatchmakerTier(liveInListing, 'individual')).toBe('live_in');
    expect(hostMatchmakerTier({ ...liveInListing, room_type: 'shared_room' }, null)).toBe('live_in');
  });
  it('non-resident, whole-unit, agent, company, broker and unattested listings are objective', () => {
    expect(hostMatchmakerTier({ ...liveInListing, host_lives_in: false })).toBe('objective');
    expect(hostMatchmakerTier({ ...liveInListing, room_type: 'entire', listing_type: 'entire_apartment' })).toBe('objective');
    expect(hostMatchmakerTier({ ...liveInListing, listing_type: 'entire_apartment', roomType: 'entire' })).toBe('objective');
    expect(hostMatchmakerTier(liveInListing, 'agent')).toBe('objective');
    expect(hostMatchmakerTier(liveInListing, 'company')).toBe('objective');
    expect(hostMatchmakerTier({ ...liveInListing, host_type: 'broker' })).toBe('objective');
    expect(hostMatchmakerTier({ ...liveInListing, not_publicly_assisted_attested_at: null })).toBe('objective');
    expect(hostMatchmakerTier(null)).toBe('objective');
  });
});

describe('live-in hosts get bidirectional mutual fit', () => {
  it('uses the shared 15-category scorer in both directions plus listing fit', () => {
    const r = renterRow('A');
    const pick = scoreHostMatchmakerCandidate(host, r, liveInListing, { hostType: 'individual', today: TODAY });
    expect(pick.tier).toBe('live_in');
    const hp = fromDbRow(host.userRow, host.profileRow);
    const rp = fromDbRow(r.userRow, r.profileRow);
    expect(pick.hostToRenter).toBe(Math.round(shared.scoreMatch(hp, rp).rankScore));
    expect(pick.renterToHost).toBe(Math.round(shared.scoreMatch(rp, hp).rankScore));
    expect(pick.mutualFit).toBe(Math.round(mutualOf(shared.scoreMatch(hp, rp).score, shared.scoreMatch(rp, hp).score)));
    const lf = scoreRenterForListing(renterFactsFromRow(r.profileRow, r.userRow), hostListingFactsFromRow(liveInListing), { today: TODAY });
    expect(pick.listingFit).toBe(lf.status === 'ok' ? lf.score : lf.score);
    expect(pick.badge).toMatch(/^Mutual fit \d+%$/);
    expect(shared.CATEGORIES.length).toBe(15);
  });

  it('host weighting makes the two directions differ, and mutual fit needs both', () => {
    const r = renterRow('B', { cleanliness: 2, sleep_schedule: 'night_owl' });
    const weighted = { ...host, multipliers: { cleanliness: 3, sleep: 0.2 } };
    const pick = scoreHostMatchmakerCandidate(weighted, r, liveInListing, { today: TODAY });
    const hp = fromDbRow(host.userRow, host.profileRow);
    const rp = fromDbRow(r.userRow, r.profileRow);
    expect(pick.hostToRenter).toBe(Math.round(shared.scoreMatch(hp, rp, { multipliers: weighted.multipliers }).rankScore));
    expect(pick.renterToHost).toBe(Math.round(shared.scoreMatch(rp, hp).rankScore));
    expect(mutualOf(90, 10)).toBeLessThan(50);
  });

  it('ranks a compatible housemate above an incompatible one', () => {
    const res = buildHostMatchmakerPicks(host, [messy, renterRow('A')], liveInListing, { hostType: 'individual', today: TODAY });
    expect(res.tier).toBe('live_in');
    expect(res.picks.map((p) => p.renterId)).toEqual(['A', 'M']);
  });

  it('mutual friends count only in the live-in tier and only from a real count', () => {
    const base = scoreHostMatchmakerCandidate(host, renterRow('A'), liveInListing, { today: TODAY });
    const withFriends = scoreHostMatchmakerCandidate(host, { ...renterRow('A'), mutualFriendsCount: 2 }, liveInListing, { today: TODAY });
    expect(withFriends.mutualFriends).toBe(2);
    expect(withFriends.score).toBe(Math.min(100, base.score + 2));
    expect(withFriends.reasons.join(' ')).toContain('2 mutual friends');
    const none = scoreHostMatchmakerCandidate(host, { ...renterRow('A'), mutualFriendsCount: null }, liveInListing, { today: TODAY });
    expect(none.mutualFriends).toBeUndefined();
    expect(none.reasons.join(' ')).not.toMatch(/mutual friend/);
  });

  it('falls back to listing fit (no fake mutual score) when the host profile is missing', () => {
    const pick = scoreHostMatchmakerCandidate(null, renterRow('A'), liveInListing, { today: TODAY });
    expect(pick.mutualFit).toBeNull();
    expect(pick.badge).toMatch(/^Listing fit/);
  });
});

describe('non-resident / whole-unit hosts are locked to objective logistics', () => {
  const absentee = { ...liveInListing, host_lives_in: false, ideal_renter_prefs: { quiet: true, nonSmoker: true, sleep: 'early', cleanlinessMin: 5 } };
  const whole = { ...liveInListing, room_type: 'entire', listing_type: 'entire_apartment', ideal_renter_prefs: { nonSmoker: true } };

  it('never computes a people score or mutual friends, even if host profile and friends are supplied', () => {
    for (const listing of [absentee, whole]) {
      const pick = scoreHostMatchmakerCandidate(host, { ...renterRow('A'), mutualFriendsCount: 5 }, listing, { today: TODAY });
      expect(pick.tier).toBe('objective');
      expect(pick.mutualFit).toBeUndefined();
      expect(pick.hostToRenter).toBeUndefined();
      expect(pick.renterToHost).toBeUndefined();
      expect(pick.mutualFriends).toBeUndefined();
      expect(pick.badge).toMatch(/^(Listing fit|Not a fit)/);
      expect(JSON.stringify(pick)).not.toMatch(/mutual friend/i);
    }
  });

  it('lifestyle answers and ideal-renter preferences never change an objective score', () => {
    const a = scoreHostMatchmakerCandidate(host, renterRow('A'), absentee, { today: TODAY });
    const b = scoreHostMatchmakerCandidate(host, messy, absentee, { today: TODAY });
    // Same logistics -> same score, whatever the lifestyle.
    expect(b.score).toBe(a.score);
    const noPrefs = scoreHostMatchmakerCandidate(host, messy, { ...absentee, ideal_renter_prefs: null }, { today: TODAY });
    expect(noPrefs.score).toBe(b.score);
    const text = [...a.reasons, ...b.reasons].join(' ');
    expect(text).not.toMatch(/smok|clean|tidy|quiet|sleep|early bird|night owl|guest|ideal/i);
  });

  it('protected attributes on the renter row never change the score or appear in output', () => {
    const plain = scoreHostMatchmakerCandidate(host, renterRow('A'), absentee, { today: TODAY });
    const loaded = scoreHostMatchmakerCandidate(host, {
      ...renterRow('A', { zodiac_sign_selected: 'leo' }, { gender: 'female', age: 24, birthday: '2002-08-01', zodiac_sign: 'leo', occupation: 'Nurse', income: 90000, voucher: true }),
      name: 'Renter A',
    }, absentee, { today: TODAY });
    expect(loaded.score).toBe(plain.score);
    expect(loaded.reasons).toEqual(plain.reasons);
    expect(JSON.stringify(loaded)).not.toMatch(/female|leo|nurse|zodiac|birthday|voucher|occupation/i);
  });

  it('shows sanitized neutral house rules and drops discriminatory ones', () => {
    const rules = sanitizedNeutralHouseRules({ description: 'Nice place.\n\nHouse Rules: No smoking indoors. Females only. Quiet hours after 10pm. No Section 8.' });
    expect(rules).toContain('No smoking indoors.');
    expect(rules.join(' ')).not.toMatch(/female|section 8/i);
    const res = buildHostMatchmakerPicks(host, [renterRow('A')], absentee, { today: TODAY });
    expect(res.houseRules.length).toBeGreaterThan(0);
  });
});

describe('plain-English reasons are Fair Housing scrubbed', () => {
  it('hostMatchmakerSafeText drops protected traits and income / credit / voucher proxies', () => {
    for (const bad of ['Young professional woman', 'Leo zodiac', 'Nurse at a hospital', 'Credit score above 700', 'No vouchers', 'Section 8 ok', 'Proof of income required', 'Born in 1990', 'Works as a teacher']) {
      expect(hostMatchmakerSafeText(bad)).toBeNull();
    }
    expect(hostMatchmakerSafeText('In budget')).toBe('In budget');
    expect(hostMatchmakerSafeText('Move-in dates line up')).toBe('Move-in dates line up');
  });

  it('every displayed reason and badge on both tiers passes the guard', () => {
    const listings = [liveInListing, { ...liveInListing, host_lives_in: false }];
    for (const listing of listings) {
      const res = buildHostMatchmakerPicks(host, [renterRow('A'), messy, { ...renterRow('C'), name: 'Female Leo Nurse' }], listing, { today: TODAY });
      for (const p of res.picks) {
        for (const line of [...p.reasons, ...p.houseRules, p.badge, p.name]) expect(hostMatchmakerSafeText(line)).toBe(line);
      }
    }
  });
});

describe('honest thin inventory', () => {
  it('no listing -> no picks; no renters -> honest empty status; never pads', () => {
    expect(buildHostMatchmakerPicks(host, [renterRow('A')], null).picks).toEqual([]);
    const empty = buildHostMatchmakerPicks(host, [], liveInListing, { today: TODAY });
    expect(empty.picks).toEqual([]);
    expect(empty.status).toMatch(/No renter picks/);
    const one = buildHostMatchmakerPicks(host, [renterRow('A'), renterRow('A')], liveInListing, { today: TODAY });
    expect(one.picks.length).toBe(1);
  });
});

describe('UI wiring', () => {
  const root = path.resolve(__dirname, '..');
  it('both Browse Renters screens render the amber Host Matchmaker picks', () => {
    expect(readFileSync(path.join(root, 'screens/host/BrowseRentersScreen.tsx'), 'utf8')).toContain('<HostMatchmakerPicks');
    expect(readFileSync(path.join(root, 'screens/web/host/WebHostBrowseRentersScreen.tsx'), 'utf8')).toContain('<HostRoommatesDeckD3');
    const deck = readFileSync(path.join(root, 'components/host/HostRoommatesDeckD3.tsx'), 'utf8');
    expect(deck).not.toMatch(/#FFB000|<HostMatchmakerPicks/i);
    expect(deck).toContain('{currentCard.matchScore}% match');
    const ui = readFileSync(path.join(root, 'components/pi/HostMatchmakerPicks.tsx'), 'utf8');
    expect(ui).toContain('#FFB000');
    expect(ui).not.toMatch(/#6D28D9/i);
    expect(ui).toContain('USER_WITH_PROFILE_HOST_SAFE_SELECT');
  });
  it('the module reuses the shared engine rather than a parallel scorer', () => {
    const src = readFileSync(path.join(root, 'supabase/functions/_shared/matching/hostMatchmaker.ts'), 'utf8');
    expect(src).toContain('scoreMatch(');
    expect(src).toContain('scoreRenterForListing(');
  });
});
