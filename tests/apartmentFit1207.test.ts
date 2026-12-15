/** Apartment fit (Dec 7 2026). Pure scorer + type rules + privacy guards. Live checks: /home/box/shared/roommateswipe/apartment-fit-1207.md */
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import {
  scoreApartmentFit, fitNeedsFromProfile, listingKindOf, renterKindOf, groupApartmentFit, fitReason, FIT_WEIGHTS,
  type FitNeeds, type FitListing,
} from '../utils/apartmentFit';

const base: FitNeeds = {
  kind: 'room', budgetMax: 1800, moveInDate: '2027-01-01', preferredAreas: [], roomType: null, bedroomsNeeded: null,
  groupSize: null, hasDogs: false, hasCats: false, leaseMonths: null,
};
const room: FitListing = { rent: 1500, roomType: 'private', listingType: 'room', availableDate: '2026-12-15', neighborhood: 'Greenpoint' };
const whole: FitListing = { rent: 3000, roomType: 'entire', listingType: 'entire_apartment', bedrooms: 2, availableDate: '2026-12-15', neighborhood: 'Astoria' };

describe('weights', () => {
  it('sum to 100', () => expect(Object.values(FIT_WEIGHTS).reduce((a, b) => a + b, 0)).toBe(100));
});

describe('listing and renter kinds', () => {
  it('room_type wins over listing_type (web rows stored entire as listing_type room)', () => {
    expect(listingKindOf({ roomType: 'entire', listingType: 'room' })).toBe('whole');
    expect(listingKindOf({ roomType: 'shared', listingType: 'entire_apartment' })).toBe('room');
    expect(listingKindOf({ roomType: null, listingType: 'shared_room' })).toBe('room');
    expect(listingKindOf({ roomType: null, listingType: 'entire_apartment' })).toBe('whole');
  });
  it('renter kinds from the intent fields', () => {
    expect(renterKindOf('entire_apartment', 'entire_apartment')).toBe('whole');
    expect(renterKindOf('with_roommates', 'room')).toBe('room');
    expect(renterKindOf('have_group', 'room')).toBe('group');
    expect(renterKindOf('with_roommates', 'any')).toBe('any');
    expect(renterKindOf(null, null)).toBe('any');
    expect(renterKindOf('solo', 'room')).toBe('room');
  });
});

describe('type-aware scoring', () => {
  it('room renter on a whole unit: no score, clear reason', () => {
    expect(scoreApartmentFit(base, whole)).toEqual({ status: 'type_mismatch', reason: 'Not a room listing', listingKind: 'whole' });
  });
  it('whole-apartment renter on a room: no score', () => {
    const r = scoreApartmentFit({ ...base, kind: 'whole' }, room);
    expect(r.status).toBe('type_mismatch');
    expect((r as any).reason).toBe('Not a whole-apartment listing');
  });
  it('group renter on a room: no score', () => {
    expect(scoreApartmentFit({ ...base, kind: 'group', groupSize: 2 }, room).status).toBe('type_mismatch');
  });
  it('a listing with no type fields is scored, not rejected', () => {
    expect(scoreApartmentFit(base, { rent: 1500 }).status).toBe('ok');
  });
  it('"any" renter gets both kinds scored', () => {
    expect(scoreApartmentFit({ ...base, kind: 'any' }, room).status).toBe('ok');
    expect(scoreApartmentFit({ ...base, kind: 'any' }, whole).status).toBe('ok');
  });
  it('whole renter: total rent vs budget and bedrooms needed', () => {
    const r: any = scoreApartmentFit({ ...base, kind: 'whole', budgetMax: 3200, bedroomsNeeded: 2 }, whole);
    expect(r.status).toBe('ok');
    expect(r.parts.find((p: any) => p.factor === 'budget').text).toBe('In budget');
    expect(r.parts.find((p: any) => p.factor === 'size').text).toBe('2 BR as needed');
    const small: any = scoreApartmentFit({ ...base, kind: 'whole', budgetMax: 3200, bedroomsNeeded: 3 }, whole);
    expect(small.parts.find((p: any) => p.factor === 'size').text).toBe('2 BR, you need 3');
  });
  it('group renter: own share of the rent vs per-person budget', () => {
    const r: any = scoreApartmentFit({ ...base, kind: 'group', groupSize: 2, budgetMax: 1600 }, whole);
    expect(r.parts.find((p: any) => p.factor === 'budget').text).toBe('Your share $1,500, in budget');
    expect(r.parts.find((p: any) => p.factor === 'size').text).toBe('Fits 2');
    const tight: any = scoreApartmentFit({ ...base, kind: 'group', groupSize: 3, budgetMax: 1600 }, whole);
    expect(tight.parts.find((p: any) => p.factor === 'size').text).toBe('Too small for 3');
  });
  it('room renter: room type match', () => {
    const r: any = scoreApartmentFit({ ...base, roomType: 'private' }, { ...room, roomType: 'shared' });
    expect(r.parts.find((p: any) => p.factor === 'size')).toMatchObject({ score: 0, text: 'Shared room' });
  });
});

describe('missing data', () => {
  it('no budget and no move-in: prompt, no score', () => {
    expect(scoreApartmentFit({ ...base, budgetMax: null, moveInDate: null }, room)).toEqual({ status: 'need_data', prompt: 'Add your budget and move-in date to see fit', missing: ['budget', 'moveIn'] });
  });
  it('one missing: prompt names it', () => {
    expect((scoreApartmentFit({ ...base, moveInDate: null }, room) as any).prompt).toBe('Add your move-in date to see fit');
    expect((scoreApartmentFit({ ...base, budgetMax: null }, room) as any).prompt).toBe('Add your budget to see fit');
  });
  it('unknown factors are skipped and the rest re-weighted', () => {
    const r: any = scoreApartmentFit(base, { rent: 1500, roomType: 'private' }); // only budget known
    expect(r.parts.map((p: any) => p.factor)).toEqual(['budget']);
    expect(r.score).toBe(100);
  });
  it('type mismatch is reported before asking for data', () => {
    expect(scoreApartmentFit({ ...base, budgetMax: null }, whole).status).toBe('type_mismatch');
  });
});

describe('scores and reason line', () => {
  it('example card: in budget, commute, pets OK', () => {
    const r: any = scoreApartmentFit({ ...base, hasDogs: true }, { ...room, petPolicy: 'all_pets' }, { minutes: 25, maxMinutes: 40 });
    expect(r.reason).toBe('In budget · 25 min commute · Pets OK');
    expect(r.score).toBe(100);
  });
  it('over budget shows the gap first and caps the score', () => {
    const r: any = scoreApartmentFit(base, { ...room, rent: 2100 }, { minutes: 20, maxMinutes: 40 });
    expect(r.reason.startsWith('$300 over budget')).toBe(true);
    expect(r.score).toBeLessThanOrEqual(59);
  });
  it('late availability and long commute', () => {
    const r: any = scoreApartmentFit(base, { ...room, availableDate: '2027-01-22' }, { minutes: 55, maxMinutes: 40 });
    expect(r.reason).toBe('55 min commute, over your 40 · Available 3 weeks after your move-in · In budget');
    expect(r.score).toBeLessThan(60);
  });
  it('pets (Dec 7 pets rules, reconciled Dec 14): no_pets rules the place out; no_pets + Pet-friendly amenity is unknown, never a guess', () => {
    const miss: any = scoreApartmentFit({ ...base, hasCats: true }, { ...room, petPolicy: 'no_pets' });
    expect(miss).toMatchObject({ status: 'not_a_fit', code: 'pets_policy', reason: 'Not a fit, no pets allowed' });
    const contradiction: any = scoreApartmentFit({ ...base, hasCats: true }, { ...room, petPolicy: 'no_pets', amenities: ['Pet-friendly'] });
    expect(contradiction.status).not.toBe('not_a_fit');
    expect(contradiction.parts.find((p: any) => p.factor === 'pets')).toBeUndefined();
    const ok: any = scoreApartmentFit({ ...base, hasCats: true }, { ...room, petPolicy: 'cats_and_dogs' });
    expect(ok.parts.find((p: any) => p.factor === 'pets').text).toBe('Pets OK');
    const other: any = scoreApartmentFit({ ...base, hasOther: true }, { ...room, petPolicy: 'cats_and_dogs' });
    expect(other.status).not.toBe('not_a_fit');
    expect(other.parts.find((p: any) => p.factor === 'pets')).toBeUndefined();
    const otherNo: any = scoreApartmentFit({ ...base, hasOther: true }, { ...room, petPolicy: 'no_pets' });
    expect(otherNo).toMatchObject({ status: 'not_a_fit', code: 'pets_policy' });
  });
  it('areas, lease and Walk Score/Transit Score count', () => {
    const r: any = scoreApartmentFit({ ...base, preferredAreas: ['greenpoint'], leaseMonths: 6 }, { ...room, leaseTerm: '12_months', walkScore: 90, transitScore: 97 });
    expect(r.parts.find((p: any) => p.factor === 'area').text).toBe('In Greenpoint');
    expect(r.parts.find((p: any) => p.factor === 'lease')).toMatchObject({ text: '12-month lease', bad: true });
    expect(r.parts.find((p: any) => p.factor === 'walkTransit').text).toBe('Transit 97');
  });
  it('reason has at most 3 parts', () => {
    const r: any = scoreApartmentFit({ ...base, hasDogs: true, preferredAreas: ['Greenpoint'], leaseMonths: 12 }, { ...room, petPolicy: 'all_pets', leaseTerm: '12_months' }, { minutes: 10, maxMinutes: 30 });
    expect(r.reason.split(' · ').length).toBeLessThanOrEqual(3);
    expect(fitReason([])).toBe('');
  });
  it('is deterministic', () => {
    const a = scoreApartmentFit(base, room, { minutes: 30, maxMinutes: 40 });
    expect(scoreApartmentFit(base, room, { minutes: 30, maxMinutes: 40 })).toEqual(a);
  });
});

describe('groups: every-member rule', () => {
  const m = (budget: number | null, inArea?: boolean) => ({ needs: { ...base, budgetMax: budget }, commute: inArea === undefined ? null : { minutes: null, maxMinutes: null, inArea } });
  it('group fit is the lowest member fit, high only when it works for everyone', () => {
    const ok = groupApartmentFit([m(1600, true), m(1700, true)], whole, 2);
    expect(ok.worksForEveryone).toBe(true);
    expect(ok.reason).toBe('Works for everyone');
    const oneFails = groupApartmentFit([m(1600, true), m(1100, true)], whole, 2);
    expect(oneFails.worksForEveryone).toBe(false);
    expect(oneFails.reason).toContain('Over budget for someone');
    const each = [m(1600, true), m(1100, true)].map((x) => (scoreApartmentFit({ ...x.needs, kind: 'group', groupSize: 2 }, whole, x.commute) as any).score);
    expect(oneFails.score).toBe(Math.min(...each));
    expect(oneFails.score!).toBeLessThan(60);
  });
  it('commute outside one member area breaks "works for everyone"', () => {
    const r = groupApartmentFit([m(1600, true), m(1600, false)], whole, 2);
    expect(r.worksForEveryone).toBe(false);
    expect(r.reason).toContain('Long commute for someone');
  });
  it('room listings and too few scored members give no group fit', () => {
    expect(groupApartmentFit([m(1600), m(1600)], room, 2).score).toBeNull();
    expect(groupApartmentFit([m(1600), m(null)], whole, 2)).toMatchObject({ score: null, membersScored: 1 });
  });
});

describe('privacy: no protected or personal field is read', () => {
  const PROTECTED = ['gender', 'household_gender_preference', 'gender_filter_opt_in', 'gender_self_description', 'age', 'birthday',
    'preferred_age_min', 'preferred_age_max', 'age_range_opt_in', 'zodiac', 'zodiac_sign', 'zodiac_sign_selected', 'religion', 'race',
    'ethnicity', 'nationality', 'interests', 'photos', 'bio', 'first_name', 'last_name', 'full_name', 'occupation', 'ideal_roommate_text',
    'pi_parsed_preferences', 'instagram_handle', 'drinking', 'smoking'];
  it('fitNeedsFromProfile output does not change with protected fields and contains none of them', () => {
    const p = { apartment_search_type: 'with_roommates', listing_type_preference: 'room', budget_max: 1800, move_in_date: '2027-01-01', pets: 'has_dogs' };
    const loaded: any = { ...p };
    for (const k of PROTECTED) loaded[k] = k === 'interests' || k === 'photos' ? ['x'] : 'female';
    expect(fitNeedsFromProfile(loaded, { gender: 'male', age: 30 })).toEqual(fitNeedsFromProfile(p));
    const keys = Object.keys(fitNeedsFromProfile(loaded));
    for (const k of PROTECTED) expect(keys).not.toContain(k);
  });
  it('the scorer source reads only allow-listed profile keys and never a protected one', () => {
    const src = fs.readFileSync('utils/apartmentFit.ts', 'utf8');
    const read = [...src.matchAll(/\b[pu]\.([a-z_]+)/g)].map((x) => x[1]);
    const ALLOWED = ['apartment_search_type', 'listing_type_preference', 'budget_per_person_max', 'budget_max', 'preferred_neighborhoods',
      'room_type', 'desired_bedrooms', 'desired_bedroom_count', 'preferred_bedrooms', 'desired_roommate_count', 'pets', 'move_in_date', 'lease_duration',
      'factor', 'score', 'bad', 'text'];
    for (const k of read) expect(ALLOWED).toContain(k);
    for (const word of ['gender', 'religio', 'race', 'ethnic', 'zodiac', 'birthday', 'age_', '.age']) {
      const code = src.split('\n').filter((l) => !l.trim().startsWith('*') && !l.trim().startsWith('//')).join('\n');
      expect(code.toLowerCase()).not.toContain(word);
    }
  });
  it('no AI or network calls in the scorer, the hook or the group function change', () => {
    for (const f of ['utils/apartmentFit.ts', 'hooks/useMyApartmentFit.ts', 'components/ApartmentFitRow.tsx']) {
      const src = fs.readFileSync(f, 'utf8');
      expect(src).not.toMatch(/fetch\(|x\.ai|openai|anthropic|grok|functions\.invoke/i);
    }
    // Its only imports are pure, shared modules (no network, no AI): matching pets / moveBasics / listingFit / idealRenter
    // (matching gaps, Dec 15 2026) and roomsForRent (rooms for rent, Dec 15 2026).
    const PURE = ['pets', 'moveBasics', 'listingFit', 'idealRenter'];
    const imports = (fs.readFileSync('utils/apartmentFit.ts', 'utf8').match(/^import [\s\S]*?from '[^']+';/gm) ?? []);
    expect(imports.length).toBeGreaterThan(0);
    expect(imports.every((l) => PURE.some((m) => l.includes("from '../supabase/functions/_shared/matching/" + m + "'"))
      || l.includes("from '../supabase/functions/_shared/roomsForRent'"))).toBe(true);
    for (const m of PURE) {
      const src = fs.readFileSync('supabase/functions/_shared/matching/' + m + '.ts', 'utf8');
      expect(src).not.toMatch(/fetch\(|functions\.invoke|x\.ai|openai/i);
      for (const imp of src.match(/from '[^']+'/g) ?? []) expect(PURE.map((x) => "from './" + x + ".ts'")).toContain(imp);
    }
    expect(fs.readFileSync('supabase/functions/_shared/roomsForRent.ts', 'utf8')).not.toMatch(/^import |fetch\(|functions\.invoke/m);
    const fn = fs.readFileSync('supabase/functions/match-groups-to-listings/index.ts', 'utf8');
    expect(fn).not.toMatch(/x\.ai|openai|anthropic|grok/i);
    // group fit goes to the members-only table, never into host-readable score_breakdown
    expect(fn).toContain('from("group_listing_fit")');
    expect(fn).not.toMatch(/score_breakdown:[^\n]*groupFit/);
  });
  it('the hook only reads the viewer\'s own rows and shows nothing to non-renters', () => {
    const src = fs.readFileSync('hooks/useMyApartmentFit.ts', 'utf8');
    expect(src).toContain('fetchMyProfileRow');
    expect(src).toContain('fetchMyUserRow');
    expect(src).not.toMatch(/from\('profiles'\)|from\('users'\)|renter_commute_prefs/);
    expect(src).toContain("resolveAppRole(user) === 'renter'");
  });
});
