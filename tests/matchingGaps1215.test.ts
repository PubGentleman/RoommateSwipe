/** Matching gaps (Dec 15 2026): move-in, budget (incl. No limit), lease, ideal-renter prefs (fair housing), pets fixes, host alerts. */
import { describe, it, expect, vi } from 'vitest';
import fs from 'fs';
vi.mock('../utils/errorLogger', () => ({ createErrorHandler: () => () => {}, logError: () => {} }));
vi.mock('../lib/sentry', () => ({}));
import {
  budgetAnswerOf, moveBasicsMissing, moveBasicsFromRow, moveBasicsProblem, moveBasicsToSave, moveBasicsSummary, normalizeLeaseWant,
  EMPTY_MOVE_BASICS, MOVE_BUDGET_NO_LIMIT_VALUE,
} from '../supabase/functions/_shared/matching/moveBasics';
import {
  sanitizeIdealRenterPrefs, mentionsProtectedClass, idealRenterFit, lifestyleFromRow, IDEAL_RENTER_PREF_KEYS, PROTECTED_PREF_TERMS,
} from '../supabase/functions/_shared/matching/idealRenter';
import {
  moveInCloseness, leaseFit, budgetFit, listingLeaseTerms, listingPassesLeaseFilter, scoreRenterForListing, renterFactsFromRow,
  hostListingFactsFromRow, HOST_PET_CONFLICT_SCORE, renterFactsLine,
} from '../supabase/functions/_shared/matching/listingFit';
import { pickHighMatchRenters, hostDigestCopy, hostDigestDue, digestDate } from '../supabase/functions/_shared/matching/hostAlerts';
import { stripMatchingGapsColumns, withGapsProfileColumns } from '../constants/matchingGapsFlags';
import { flagFromEnv, HOST_MATCH_ALERTS_ENABLED, MATCHING_GAPS_ENABLED } from '../supabase/functions/_shared/matchingGapsFlags';
import { scoreApartmentFit, type FitNeeds, type FitListing } from '../utils/apartmentFit';
import { calculateRenterRelevance, agentPetFields, renterFitReason, type AgentRenter } from '../services/agentMatchmakerService';
import { listingPetBlockedForUser } from '../utils/listingMatchScore';
import { normalizeOfferedTerms } from '../components/IdealRenterPrefsFields';

const NOW = new Date('2026-12-15T12:00:00');
const read = (p: string) => fs.readFileSync(p, 'utf8');

describe('flags', () => {
  it('both default off; env override parses', () => {
    expect(MATCHING_GAPS_ENABLED).toBe(false);
    expect(HOST_MATCH_ALERTS_ENABLED).toBe(false);
    expect(flagFromEnv('true', false)).toBe(true);
    expect(flagFromEnv('0', true)).toBe(false);
    expect(flagFromEnv(undefined, false)).toBe(false);
  });
  it('draft-193 columns are stripped while the flag is off and kept when on', () => {
    expect(stripMatchingGapsColumns({ a: 1, budget_no_limit: true, lease_flexible: false }, 'profile', false)).toEqual({ a: 1 });
    expect(stripMatchingGapsColumns({ a: 1, budget_no_limit: true }, 'profile', true)).toEqual({ a: 1, budget_no_limit: true });
    expect(stripMatchingGapsColumns({ a: 1, lease_terms_offered: ['6_months'], ideal_renter_prefs: {} }, 'listing', false)).toEqual({ a: 1 });
    expect(withGapsProfileColumns('id, profile:profiles(budget_max)')).toBe('id, profile:profiles(budget_max)');
  });
});

describe('move basics (renter)', () => {
  it('budget: 0 / empty is unanswered, 10001+ or the flag is No limit', () => {
    expect(budgetAnswerOf({ budget_max: 0 })).toBeNull();
    expect(budgetAnswerOf({ budget_max: null })).toBeNull();
    expect(budgetAnswerOf({ budget_max: '' })).toBeNull();
    expect(budgetAnswerOf({ budget_max: 1800 })).toEqual({ kind: 'amount', max: 1800 });
    expect(budgetAnswerOf({ budget_max: 10001 })).toEqual({ kind: 'no_limit' });
    expect(budgetAnswerOf({ budget_max: null, budget_no_limit: true })).toEqual({ kind: 'no_limit' });
  });
  it('missing list drives the onboarding step and the prompt for existing users', () => {
    expect(moveBasicsMissing({ budget_max: 0 })).toEqual(['moveIn', 'budget']);
    expect(moveBasicsMissing({ move_in_date: '2027-02-01', budget_max: 0 })).toEqual(['budget']);
    expect(moveBasicsMissing({ move_in_date: '2027-02-01', budget_no_limit: true })).toEqual([]);
  });
  it('validation: date required, not past (unless on file), within 2 years; budget >= $100 or No limit', () => {
    const f = { ...EMPTY_MOVE_BASICS, moveInDate: '2027-01-10', budgetMax: 1500 };
    expect(moveBasicsProblem({ ...f, moveInDate: '' }, { now: NOW })).toMatch(/move-in date/);
    expect(moveBasicsProblem({ ...f, moveInDate: '2026-12-01' }, { now: NOW })).toMatch(/from today/);
    expect(moveBasicsProblem({ ...f, moveInDate: '2026-12-01' }, { now: NOW, savedMoveIn: '2026-12-01' })).toBeNull();
    expect(moveBasicsProblem({ ...f, moveInDate: '2029-06-01' }, { now: NOW })).toMatch(/2 years/);
    expect(moveBasicsProblem({ ...f, budgetMax: null }, { now: NOW })).toMatch(/budget/);
    expect(moveBasicsProblem({ ...f, budgetMax: 0 }, { now: NOW })).toMatch(/budget/);
    expect(moveBasicsProblem({ ...f, budgetMax: 50 }, { now: NOW })).toMatch(/\$100/);
    expect(moveBasicsProblem({ ...f, budgetMax: null, noLimit: true }, { now: NOW })).toBeNull();
    expect(moveBasicsProblem(f, { now: NOW })).toBeNull();
  });
  it('save keeps No limit readable with the flag off (budget_max 10001) and round-trips', () => {
    const save = moveBasicsToSave({ moveInDate: '2027-01-10', budgetMax: null, noLimit: true, lease: '12_months', leaseFlexible: true });
    expect(save).toEqual({ move_in_date: '2027-01-10', budget_no_limit: true, budget_max: MOVE_BUDGET_NO_LIMIT_VALUE, lease_duration: '12_months', lease_flexible: true });
    const { budget_no_limit, lease_flexible, ...flagOff } = save;
    expect(moveBasicsFromRow(flagOff).noLimit).toBe(true);
    expect(moveBasicsFromRow(save)).toEqual({ moveInDate: '2027-01-10', budgetMax: null, noLimit: true, lease: '12_months', leaseFlexible: true });
    expect(moveBasicsSummary(moveBasicsFromRow(save))).toBe('Moves in 2027-01-10 · No budget limit · 12 months (flexible)');
  });
  it('legacy lease values normalize (1_year -> 12_months)', () => {
    expect(normalizeLeaseWant('1_year')).toBe('12_months');
    expect(normalizeLeaseWant('6_months')).toBe('6_months');
    expect(normalizeLeaseWant('month_to_month')).toBe('month_to_month');
  });
});

describe('listing fit factors', () => {
  it('move-in closeness: on time = 1, a bit late is soft, far mismatches are penalized but never zero', () => {
    expect(moveInCloseness('2027-02-01', '2027-02-10', '2026-12-15')!.score).toBe(1);
    expect(moveInCloseness('2027-02-01', '2027-02-25', '2026-12-15')!.score).toBe(0.6);
    expect(moveInCloseness('2027-02-01', '2027-03-20', '2026-12-15')!.score).toBe(0.3);
    expect(moveInCloseness('2027-02-01', '2027-06-01', '2026-12-15')!.score).toBe(0.1);
    expect(moveInCloseness('2027-02-01', '2027-01-15', '2026-12-15')!.score).toBe(1);
    expect(moveInCloseness('2027-06-01', '2027-01-01', '2026-12-15')!.score).toBeLessThan(0.6);
    expect(moveInCloseness(null, '2027-01-01')).toBeNull();
  });
  it('lease: exact 1, flexible 0.85, shorter offered 0.6, otherwise 0.3', () => {
    expect(leaseFit('12_months', false, ['12_months'])!.score).toBe(1);
    expect(leaseFit('12_months', true, ['24_months'])!.score).toBe(0.85);
    expect(leaseFit('12_months', false, ['6_months'])!.score).toBe(0.6);
    expect(leaseFit('6_months', false, ['24_months'])!.score).toBe(0.3);
    expect(leaseFit(null, null, ['12_months'])).toBeNull();
    expect(listingLeaseTerms({ leaseTerm: '12_months', leaseTermsOffered: null })).toEqual(['12_months']);
    expect(listingLeaseTerms({ leaseTerm: '12_months', leaseTermsOffered: ['6_months', '12_months'] })).toEqual(['6_months', '12_months']);
  });
  it('lease filter hides only clear mismatches', () => {
    expect(listingPassesLeaseFilter({ leaseTerm: '12_months' }, ['6_months'])).toBe(false);
    expect(listingPassesLeaseFilter({ leaseTerm: '12_months', leaseTermsOffered: ['6_months', '12_months'] }, ['6_months'])).toBe(true);
    expect(listingPassesLeaseFilter({ leaseTerm: null }, ['6_months'])).toBe(true);
    expect(listingPassesLeaseFilter({ leaseTerm: '12_months' }, [])).toBe(true);
  });
  it('offered terms always include the main term, in order', () => {
    expect(normalizeOfferedTerms(['24_months', 'month_to_month'], '12_months')).toEqual(['month_to_month', '12_months', '24_months']);
    expect(normalizeOfferedTerms([], null)).toEqual([]);
  });
  it('budget: No limit always fits; over budget is graded', () => {
    expect(budgetFit({ kind: 'no_limit' }, 5000)!.score).toBe(1);
    expect(budgetFit({ kind: 'amount', max: 2000 }, 1900)!.score).toBe(1);
    expect(budgetFit({ kind: 'amount', max: 2000 }, 2500)!.score).toBe(0);
    expect(budgetFit(null, 2000)).toBeNull();
  });
});

describe('ideal-renter preferences: lifestyle only (fair housing)', () => {
  it('only the six allow-listed lifestyle keys survive', () => {
    const raw = { quiet: true, nonSmoker: true, guestsMax: 'rarely', cleanlinessMin: 4, sleep: 'early', wfhFriendly: false,
      gender: 'female', age: '25-35', religion: 'x', race: 'x', nationalOrigin: 'x', familyStatus: 'no kids', children: false,
      disability: false, sourceOfIncome: 'no vouchers', section8: false, maritalStatus: 'single' };
    expect(sanitizeIdealRenterPrefs(raw)).toEqual({ quiet: true, nonSmoker: true, guestsMax: 'rarely', cleanlinessMin: 4, sleep: 'early' });
    expect(sanitizeIdealRenterPrefs({ guestsMax: 'never', cleanlinessMin: 9, sleep: 'noon', quiet: 'yes' })).toEqual({});
    expect(sanitizeIdealRenterPrefs(null)).toEqual({});
    expect(sanitizeIdealRenterPrefs([1, 2])).toEqual({});
  });
  it('no allow-listed key names a protected class; every protected word is detected', () => {
    for (const k of IDEAL_RENTER_PREF_KEYS) expect(mentionsProtectedClass(k)).toBe(false);
    for (const w of ['gender', 'Age', 'religion', 'race', 'national origin', 'familyStatus', 'children', 'disability', 'source of income', 'Section 8', 'voucher'])
      expect(mentionsProtectedClass(w)).toBe(true);
    expect(PROTECTED_PREF_TERMS.length).toBeGreaterThan(20);
  });
  it('the SQL CHECK allow-list matches the TypeScript allow-list', () => {
    const sql = read('supabase/drafts/193_matching_gaps_PROPOSED_NOT_APPLIED.sql');
    const m = sql.match(/k <> all \(array\[([^\]]+)\]\)/);
    expect(m).toBeTruthy();
    const keys = m![1].split(',').map((x) => x.trim().replace(/'/g, ''));
    expect(keys.sort()).toEqual([...IDEAL_RENTER_PREF_KEYS].sort());
  });
  it('the host form asks no protected question', () => {
    const src = read('components/IdealRenterPrefsFields.tsx').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')
      .replace(/Lifestyle only\.[\s\S]*?never asked\./, ''); // the fair-housing notice names the classes it rules out
    for (const w of ['gender', 'religio', 'race', 'national', 'children', 'kids', 'disabilit', 'voucher', 'income', 'married', ' age']) expect(src.toLowerCase()).not.toContain(w);
  });
  it('fit uses the renter lifestyle and ignores missing answers', () => {
    const life = lifestyleFromRow({ noise_tolerance: 2, smoking: 'no', guests: 'rarely', cleanliness: 5, sleep_schedule: 'Early bird', work_location: 'wfh' });
    expect(idealRenterFit({ quiet: true, nonSmoker: true }, life)!.score).toBe(1);
    const party = lifestyleFromRow({ noise_tolerance: 5, smoking: 'yes', guests: 'frequently' });
    expect(idealRenterFit({ quiet: true, nonSmoker: true, guestsMax: 'rarely' }, party)!.score).toBeLessThan(0.4);
    expect(idealRenterFit({}, life)).toBeNull();
    expect(idealRenterFit({ quiet: true }, lifestyleFromRow({}))).toBeNull();
  });
});

const renterRow = (over: Record<string, any> = {}) => ({
  move_in_date: '2027-02-01', budget_max: 2000, lease_duration: '12_months', lease_flexible: false,
  has_pets: false, pets_okay: 'yes', apartment_search_type: 'with_roommates', listing_type_preference: 'room',
  noise_tolerance: 2, smoking: 'no', guests: 'rarely', cleanliness: 4, ...over,
});
const listingRow = (over: Record<string, any> = {}) => ({
  id: 'L1', host_id: 'H1', title: 'Sunny room', rent: 1800, room_type: 'room', listing_type: 'room', available_date: '2027-02-05',
  lease_term: '12_months', pet_policy: 'no_pets', home_pet_kinds: [], host_lives_in: false, neighborhood: 'Astoria', ...over,
});

describe('host-side fit', () => {
  it('a renter who fits on every factor scores high', () => {
    const fit = scoreRenterForListing(renterFactsFromRow(renterRow()), hostListingFactsFromRow(listingRow()), { today: '2026-12-15' });
    expect(fit.status).toBe('ok');
    expect(fit.score).toBeGreaterThanOrEqual(90);
  });
  it('pets: a dog on a no-pets listing is Not a fit (score 10)', () => {
    const fit = scoreRenterForListing(renterFactsFromRow(renterRow({ has_pets: true, pet_kinds: ['dog'] })), hostListingFactsFromRow(listingRow()));
    expect(fit.status).toBe('not_a_fit');
    expect(fit.score).toBe(HOST_PET_CONFLICT_SCORE);
  });
  it('pets: a dog on a dogs-allowed listing is fine', () => {
    const fit = scoreRenterForListing(renterFactsFromRow(renterRow({ has_pets: true, pet_kinds: ['dog'] })), hostListingFactsFromRow(listingRow({ pet_policy: 'dogs_only' })));
    expect(fit.status).toBe('ok');
  });
  it('host side never reads the renter allergy', () => {
    const facts = renterFactsFromRow(renterRow({ pet_allergy: true }));
    expect(facts.pets.allergy).toBeUndefined();
    expect(agentPetFields({ has_pets: false, pet_allergy: true }).petFacts!.allergy).toBeUndefined();
    const fit = scoreRenterForListing(facts, hostListingFactsFromRow(listingRow({ pet_policy: 'all_pets', home_pet_kinds: ['cat'] })));
    expect(fit.status).toBe('ok');
  });
  it('No limit budget is never penalized; over budget caps at 59', () => {
    const nl = scoreRenterForListing(renterFactsFromRow(renterRow({ budget_max: null, budget_no_limit: true })), hostListingFactsFromRow(listingRow({ rent: 6000 })), { today: '2026-12-15' });
    expect(nl.status === 'ok' && nl.score).toBeGreaterThanOrEqual(90);
    const over = scoreRenterForListing(renterFactsFromRow(renterRow({ budget_max: 1200 })), hostListingFactsFromRow(listingRow()), { today: '2026-12-15' });
    expect(over.score).toBeLessThanOrEqual(59);
  });
  it('ideal prefs apply to non-live-in listings only', () => {
    const smoker = renterFactsFromRow(renterRow({ smoking: 'yes', noise_tolerance: 5, guests: 'frequently' }));
    const prefs = { quiet: true, nonSmoker: true, guestsMax: 'rarely' };
    const off = scoreRenterForListing(smoker, hostListingFactsFromRow(listingRow({ ideal_renter_prefs: prefs })), { today: '2026-12-15' });
    const liveIn = scoreRenterForListing(smoker, hostListingFactsFromRow(listingRow({ ideal_renter_prefs: prefs, host_lives_in: true })), { today: '2026-12-15' });
    expect(off.status === 'ok' && off.parts.some((p) => p.factor === 'ideal')).toBe(true);
    expect(liveIn.status === 'ok' && liveIn.parts.some((p) => p.factor === 'ideal')).toBe(false);
    expect(off.score).toBeLessThan(liveIn.score);
  });
  it('the Pi summary line has no names or protected traits', () => {
    const line = renterFactsLine(renterFactsFromRow(renterRow({ budget_no_limit: true })));
    expect(line).toBe('Move-in: 2027-02-01 | Budget: no limit | Lease: 12 months | Pets: no pets');
  });
});

describe('agent matchmaker (Browse renters ranking) pets bug', () => {
  const listing: any = { id: 'L1', price: 1800, bedrooms: 1, roomType: 'room', listing_type: 'room', neighborhood: 'Astoria',
    availableDate: new Date('2027-02-05'), petPolicy: 'no_pets', leaseTerm: '12_months', amenities: [] };
  const renter = (over: Partial<AgentRenter> = {}): AgentRenter => ({ id: 'R1', name: 'R', photos: [], budgetMax: 2000, moveInDate: '2027-02-01', roomType: 'room', ...over } as AgentRenter);
  it('a renter with a dog (draft-170 fields) no longer ranks high on a no-pets listing', () => {
    const dog = renter(agentPetFields({ has_pets: true, pet_kinds: ['dog'] }));
    expect(calculateRenterRelevance(dog, listing)).toBe(HOST_PET_CONFLICT_SCORE);
    expect(calculateRenterRelevance(renter(agentPetFields({ has_pets: false, pets_okay: 'yes' })), listing)).toBeGreaterThan(HOST_PET_CONFLICT_SCORE);
  });
  it('legacy pets text (has_dogs) is read; the never-stored "yes" no longer matters', () => {
    expect(agentPetFields({ pets: 'has_dogs' }).hasPets).toBe(true);
    expect(agentPetFields({ pets: 'no_pets' }).hasPets).toBe(false);
  });
  it('No limit renters are affordable; reason text is shown to hosts', () => {
    expect(calculateRenterRelevance(renter({ budgetMax: undefined, budgetNoLimit: true }), { ...listing, price: 9000 })).toBeGreaterThan(HOST_PET_CONFLICT_SCORE);
    expect(renterFitReason(renter(), listing)).toMatch(/budget|move-in|Ready|time/i);
  });
});

describe('renter side: pets + no-limit in Apartment fit and For You', () => {
  const needs: FitNeeds = { kind: 'room', budgetMax: null, budgetNoLimit: true, moveInDate: '2027-02-01', preferredAreas: [], roomType: null,
    bedroomsNeeded: null, groupSize: null, hasDogs: false, hasCats: false, leaseMonths: 12, leaseFlexible: true } as any;
  const room: FitListing = { rent: 4000, roomType: 'private', listingType: 'room', availableDate: '2027-02-01', neighborhood: 'Astoria',
    leaseTerm: '24_months' } as any;
  it('No limit is scored, not "need data"', () => {
    const r = scoreApartmentFit(needs, room);
    expect(r.status).toBe('ok');
    expect(r.status === 'ok' && r.parts.some((p: any) => p.factor === 'budget' && p.score === 1)).toBe(true);
  });
  it('For You skips listings that block the user pet', () => {
    expect(listingPetBlockedForUser({ profileData: { preferences: { hasPets: true, petKinds: ['dog'] } } } as any, { petPolicy: 'no_pets' } as any)).toBe(true);
    expect(listingPetBlockedForUser({ profileData: { preferences: { hasPets: false } } } as any, { petPolicy: 'no_pets' } as any)).toBe(false);
  });
});

describe('server pets fixes are wired', () => {
  it('scoring functions select the draft-170 pet columns', () => {
    for (const f of ['supabase/functions/calculate-match-scores/index.ts', 'supabase/functions/notify-new-matches/index.ts', 'supabase/functions/ai-match-assistant/index.ts']) {
      const src = read(f);
      for (const c of ['has_pets', 'pet_kinds', 'pets_okay']) expect(src).toContain(c);
    }
  });
  it('ai-match-assistant no longer treats a $0 budget as a real ceiling and drops pet-blocked listings', () => {
    const src = read('supabase/functions/ai-match-assistant/index.ts');
    expect(src).toContain('budgetAnswerOf');
    expect(src).toMatch(/listingPetCheck|petBlocked/);
  });
  it('pi-host-matchmaker ranks with the shared fit, includes interested renters and never sends the allergy to the model', () => {
    const src = read('supabase/functions/pi-host-matchmaker/index.ts');
    expect(src).toContain('scoreRenterForListing');
    expect(src).toMatch(/interested/i);
    expect(src).not.toMatch(/allergy:\s*(p|profile|r)\./);
  });
});

describe('host high-match alerts', () => {
  const renters = [
    { user_id: 'A', ...renterRow() },
    { user_id: 'B', ...renterRow({ has_pets: true, pet_kinds: ['dog'] }) },
    { user_id: 'C', ...renterRow({ budget_max: 900 }) },
    { user_id: 'D', ...renterRow({ budget_max: null, budget_no_limit: true }) },
    { user_id: 'H1', ...renterRow() },
  ];
  it('keeps only strong, not-yet-alerted renters; never pet conflicts or the host', () => {
    const picks = pickHighMatchRenters(listingRow(), renters, { today: '2026-12-15' });
    expect(picks.map((p) => p.id).sort()).toEqual(['A', 'D']);
    expect(pickHighMatchRenters(listingRow(), renters, { today: '2026-12-15', alreadyAlerted: ['A'] }).map((p) => p.id)).toEqual(['D']);
  });
  it('one digest per day; copy carries a count and the title only', () => {
    expect(hostDigestDue(null, NOW)).toBe(true);
    expect(hostDigestDue('2026-12-15T02:00:00Z', NOW)).toBe(false);
    expect(hostDigestDue('2026-12-14T10:00:00Z', NOW)).toBe(true);
    expect(digestDate(new Date('2026-12-16T03:00:00Z'))).toBe('2026-12-15');
    expect(hostDigestCopy(2, 'Sunny room')).toEqual({ title: '2 strong renter matches', body: '2 new renters look like a great fit for Sunny room.' });
    expect(hostDigestCopy(1, '')).toEqual({ title: 'A strong renter match', body: 'A new renter looks like a great fit for your listing.' });
  });
  it('the cron function is flag-gated, cron-authed, uses notifyUser and the one-per-day table', () => {
    const src = read('supabase/functions/notify-host-match-alerts/index.ts');
    expect(src).toContain('verifyCronAuth(req)');
    expect(src).toMatch(/flagFromEnv\(Deno\.env\.get\('HOST_MATCH_ALERTS_ENABLED'\), HOST_MATCH_ALERTS_ENABLED\)/);
    expect(src).toContain("from('host_match_alert_digests').insert");
    expect(src).toContain('notifyUser(');
    expect(src).toContain('hostMatchAlerts === false');
    const codeOnly = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    expect(codeOnly).not.toMatch(/pet_allergy|gender|birthday|full_name/);
  });
});

describe('UI wiring', () => {
  it('web + phone onboarding/editor ask move basics behind the flag; listings ask terms + ideal prefs', () => {
    expect(read('screens/web/WebProfileQuestionnaireScreen.tsx')).toContain("'Your move'");
    expect(read('screens/shared/ProfileQuestionnaireScreen.tsx')).toContain("case 'moveBasics':");
    for (const f of ['screens/web/WebCreateListingScreen.tsx', 'screens/host/CreateEditListingScreen.tsx']) {
      const src = read(f);
      expect(src).toContain('LeaseTermsOfferedField');
      expect(src).toContain('IdealRenterPrefsFields');
      expect(src).toContain('MATCHING_GAPS_ENABLED');
    }
    expect(read('screens/web/WebExploreScreen.tsx')).toContain('web-explore-lease-filter');
    expect(read('components/AdvancedFilterSheet.tsx')).toContain("set('leaseLengths'");
    expect(read('screens/renter/ExploreScreen.tsx')).toContain('MoveBasicsNudge');
  });
});
