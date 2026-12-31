import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildDailyPicks, buildActionCards, buildFilterNudge, buildIcebreaker, computeRentSplit, viewerPrefsFromRows, piSafeText,
} from '../services/piDailyFeedModel';
import { sortListingsByFit, sortedByFitInputsFromProfile, scoreSortedByFit } from '../utils/sortedByFit';
import { draftWithPi, buildInstantDraft, prefillComposerOnly } from '../services/piDraftWithPi';
import { localListingBreakdown } from '../utils/piLocalListingBreakdown';
import { mentionsProtectedCharacteristic } from '../supabase/functions/_shared/matching/fairHousing';

const root = path.resolve(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');

const viewer = viewerPrefsFromRows({ budget_max: 1800, move_in_date: '2027-01-15', preferred_neighborhoods: ['Bushwick'] });

const deckItem = (id: string, score: number, reasons: string[], extra: any = {}) => ({
  id, first_name: 'Sam', compatibility: score, profile: { budget_max: 1700, preferred_neighborhoods: ['Bushwick'], photos: [] , ...extra },
  _match: { score, why: { reasons } },
});

describe('Pi Daily Feed picks', () => {
  it('returns at most 3 picks in order roommate, group, listing from live inventory', () => {
    const picks = buildDailyPicks({
      deck: [deckItem('r1', 70, ['Both want Bushwick']), deckItem('r2', 88, ['Budgets line up', 'Similar sleep schedule'])],
      groups: [{ id: 'g1', members: [{}, {}], spotsOpen: 1, maxSize: 3, neighborhoods: ['Bushwick'], budgetMax: 1500, createdAt: '2026-12-01' }],
      listings: [
        { id: 'l1', title: 'Sunny room', rent: 1600, neighborhood: 'Bushwick', photos: [], available_date: '2027-01-10', is_active: true },
        { id: 'l2', title: 'Rented', rent: 1500, is_rented: true },
      ],
      viewer,
    });
    expect(picks.map((p) => p.kind)).toEqual(['roommate', 'group', 'listing']);
    expect(picks[0].id).toBe('r2');
    expect(picks[0].why).toContain('Budgets line up');
    expect(picks[1].tag).toBe('GROUP · 2/3 FILLED');
    expect(picks[2].id).toBe('l1');
  });

  it('never pads missing kinds and skips inactive listings', () => {
    const picks = buildDailyPicks({ deck: [], groups: [], listings: [{ id: 'x', is_active: false }], viewer });
    expect(picks).toEqual([]);
    const one = buildDailyPicks({ deck: [deckItem('r1', 60, [])], groups: [], listings: [], viewer });
    expect(one).toHaveLength(1);
  });

  it('shows "No limit" for budget_max null-with-flag or >= 10000, never $10,001', () => {
    const picks = buildDailyPicks({ deck: [deckItem('r1', 60, [], { budget_max: 10001 })], viewer });
    expect(picks[0].price).toBe('No limit');
    const v2 = viewerPrefsFromRows({ budget_max: 10001 });
    expect(v2.budgetNoLimit).toBe(true);
    const lp = buildDailyPicks({ listings: [{ id: 'l', title: 'A', rent: 3000 }], viewer: viewerPrefsFromRows({ budget_no_limit: true }) });
    expect(lp[0].why).toContain('No limit');
    expect(JSON.stringify(lp)).not.toMatch(/10,?001/);
  });

  it('drops protected-characteristic text from why lines', () => {
    const picks = buildDailyPicks({ deck: [deckItem('r1', 90, ['Both are women', 'Similar budget'])], viewer });
    expect(picks[0].why).not.toMatch(/women/i);
    expect(picks[0].why).toContain('Similar budget');
    expect(piSafeText('Works as a nurse')).toBeNull();
    expect(piSafeText('Quiet weeknights')).toBe('Quiet weeknights');
  });
});

describe('Proactive one-tap cards', () => {
  const saved = [
    { id: 'a', rent: 1500, neighborhood: 'Bushwick' },
    { id: 'b', rent: 1550, neighborhood: 'Bushwick' },
    { id: 'c', rent: 1600, neighborhood: 'Bushwick' },
    { id: 'd', rent: 2400, neighborhood: 'SoHo' },
  ];

  it('filter nudge is strictly gated on pi_chat_learning_opt_in === true', () => {
    expect(buildFilterNudge(saved, false)).toBeNull();
    expect(buildFilterNudge(saved, undefined)).toBeNull();
    expect(buildFilterNudge(saved, 'true')).toBeNull();
    const n = buildFilterNudge(saved, true);
    expect(n).not.toBeNull();
    expect(n!.pattern).toMatch(/You saved \d+ rooms in Bushwick/);
    const base = { picks: [{ kind: 'listing' } as any, { kind: 'group' } as any, { kind: 'roommate' } as any], activeListingCount: 20, nudge: n };
    expect(buildActionCards({ ...base, learningOptIn: false }).some((c) => c.kind === 'swipe_filter_nudge')).toBe(false);
    expect(buildActionCards({ ...base, learningOptIn: true }).some((c) => c.kind === 'swipe_filter_nudge')).toBe(true);
  });

  it('shows at most 4 cards and respects same-day dismissals', () => {
    const split = computeRentSplit(3900, [{ sizeSqft: 200 }, { sizeSqft: 150 }, { sizeSqft: 100 }])!;
    const cards = buildActionCards({
      picks: [], activeListingCount: 1, rentSplit: { split }, learningOptIn: true, nudge: buildFilterNudge(saved, true),
      icebreaker: { data: { matchLine: 'x', starter: 'y', habits: [] }, targetUserId: 'u' },
    });
    expect(cards.length).toBeLessThanOrEqual(4);
    expect(cards[0].kind).toBe('nyc_beta_empty_rescue');
    const next = buildActionCards({ picks: [], activeListingCount: 1, rentSplit: { split }, learningOptIn: false, dismissed: ['nyc_beta_empty_rescue'] });
    expect(next.map((c) => c.kind)).toEqual(['rent_split_proposal']);
  });

  it('rent split by room size uses concise descriptors and sums to the total', () => {
    const split = computeRentSplit(3900, [{ sizeSqft: 220 }, { sizeSqft: 160 }, { sizeSqft: 110 }])!;
    expect(split.rows.map((r) => r.descriptor)).toEqual(['LARGE', 'MID', 'SMALL']);
    expect(split.rows.reduce((a, r) => a + r.amount, 0)).toBe(3900);
    expect(split.rows[0].amount).toBeGreaterThan(split.rows[2].amount);
    const eq = computeRentSplit(3000, [{}, {}, {}])!;
    expect(eq.rows.map((r) => r.amount)).toEqual([1000, 1000, 1000]);
    expect(computeRentSplit(3000, [{}])).toBeNull();
  });

  it('icebreaker uses shared household habits only', () => {
    const ice = buildIcebreaker({ noise_tolerance: 'quiet', smoking: 'no' }, { noise_tolerance: 'quiet', smoking: 'no' }, 'Alex B');
    expect(ice!.starter).toMatch(/^Hi Alex!/);
    expect(buildIcebreaker({ noise_tolerance: 'quiet' }, { noise_tolerance: 'loud' })).toBeNull();
  });

  it('icebreaker and rent split never auto-send (prefill only)', () => {
    const view = read('components/pi/PiDailyFeedView.tsx');
    expect(view).toContain('Prefill only');
    expect(view).not.toMatch(/sendMessage\(|sendGroupMessage\(/);
  });
});

describe('Draft with Pi', () => {
  it('uses live AI answer when live, otherwise instant allow-listed fallback', async () => {
    const live = await draftWithPi({ kind: 'roommate', myProfile: {} }, async () => ({ live: true, source: 'ai', answer: 'Hi! Want to chat about neighborhoods?' } as any));
    expect(live).toMatchObject({ source: 'ai', autoSend: false });
    const paused = await draftWithPi({ kind: 'roommate', myProfile: { move_in_date: '2027-02-01', preferred_neighborhoods: ['Bushwick'], budget_max: 10001 } }, async () => ({ live: false, source: 'fallback', answer: null } as any));
    expect(paused.source).toBe('fallback');
    expect(paused.text).toMatch(/no limit/i);
    expect(paused.text).not.toMatch(/10,?001/);
    const thrown = await draftWithPi({ kind: 'host', listing: { title: 'Sunny room' } }, async () => { throw new Error('offline'); });
    expect(thrown.text).toContain('Sunny room');
    expect(thrown.autoSend).toBe(false);
  });

  it('drops AI drafts that mention protected characteristics', async () => {
    const r = await draftWithPi({ kind: 'roommate' }, async () => ({ live: true, source: 'ai', answer: 'Hi, I am a 25 year old nurse' } as any));
    expect(r.source).toBe('fallback');
  });

  it('instant draft never includes protected fields from profiles', () => {
    const t = buildInstantDraft({ kind: 'roommate', myProfile: { gender: 'female', age: 30, occupation: 'nurse', move_in_date: '2027-01-01' }, otherProfile: { gender: 'male', zodiac: 'leo' } });
    expect(t).not.toMatch(/female|male|nurse|leo|30/);
    expect(mentionsProtectedCharacteristic(t)).toBe(false);
  });

  it('prefill only sets composer text and chat screens never send from the draft button', () => {
    const set = vi.fn();
    prefillComposerOnly(set, 'Hello');
    expect(set).toHaveBeenCalledWith('Hello');
    const btn = read('components/pi/DraftWithPiButton.tsx');
    expect(btn).not.toMatch(/sendMessage|onSend|handleSend/);
    for (const f of ['screens/shared/ChatScreen.tsx', 'screens/web/WebChatScreen.tsx']) {
      const src = read(f);
      expect(src).toContain('<DraftWithPiButton');
      expect(src).toMatch(/onPrefill=\{\(text\) => fillIfComposerEmpty\(set(InputText|Draft), text\)\}/);
    }
  });
});

describe('Explore Sorted by Fit', () => {
  const listings = [
    { id: '1', rent: 2500, room_type: 'private', bedrooms: 1, available_date: '2027-03-01', amenities: [] },
    { id: '2', rent: 1600, room_type: 'private', bedrooms: 1, available_date: '2027-01-10', amenities: ['laundry'] },
    { id: '3', rent: 1900, room_type: 'shared', bedrooms: 2, available_date: '2027-01-20', amenities: ['laundry'] },
    { id: '4', rent: null },
  ];
  const inputs = sortedByFitInputsFromProfile({ budget_max: 1800, move_in_date: '2027-01-15', room_type: 'private', amenity_must_haves: ['laundry'] }, { maxCommuteMin: 30 });

  it('reads only the 5 neutral inputs from the profile', () => {
    const withProtected = sortedByFitInputsFromProfile({ budget_max: 1800, gender: 'female', age: 30, occupation: 'nurse', source_of_income: 'voucher' });
    expect(Object.keys(withProtected).sort()).toEqual(['amenities', 'bedroomsNeeded', 'budgetMax', 'budgetNoLimit', 'maxCommuteMin', 'moveInDate', 'roomType', 'weights']);
  });

  it('ranks better fits first and never hides a listing', () => {
    const out = sortListingsByFit(listings, inputs, undefined, '2026-12-25');
    expect(out).toHaveLength(listings.length);
    expect(new Set(out.map((r) => r.item.id))).toEqual(new Set(listings.map((l) => l.id)));
    expect(out[0].item.id).toBe('2');
    expect(out[out.length - 1].item.id).not.toBe('2');
    expect(out[0].reason).toMatch(/within your \$1,800 budget/);
    for (const r of out) expect(mentionsProtectedCharacteristic(r.reason)).toBe(false);
  });

  it('is invariant to protected attributes attached to listings or profile', () => {
    const a = sortListingsByFit(listings, inputs, undefined, '2026-12-25').map((r) => r.item.id);
    const b = sortListingsByFit(listings.map((l) => ({ ...l, preferred_tenant_gender: 'female', host_age: 50 })), sortedByFitInputsFromProfile({ budget_max: 1800, move_in_date: '2027-01-15', room_type: 'private', amenity_must_haves: ['laundry'], gender: 'male' }, { maxCommuteMin: 30 }), undefined, '2026-12-25').map((r) => r.item.id);
    expect(b).toEqual(a);
  });

  it('editable weights change the order; turning an input off ignores it', () => {
    const commute = (l: any) => ({ id: l.id, rent: l.rent, commuteMin: l.id === '1' ? 10 : 50 });
    const byCommute = sortListingsByFit(listings, { budgetMax: null, maxCommuteMin: 30, weights: { budget: 0, commute: 100, size: 0, moveIn: 0, amenities: 0 } }, commute);
    expect(byCommute[0].item.id).toBe('1');
  });

  it('No limit budget scores as a fit', () => {
    const r = scoreSortedByFit({ budgetMax: null, budgetNoLimit: true }, { id: 'x', rent: 5000 });
    expect(r.parts.budget).toBe(1);
    expect(r.reason).toContain('No limit');
  });

  it('Explore screens expose the Sorted by Fit option', () => {
    expect(read('components/pi/SortedByFitBar.tsx')).toContain('Sorted by Fit');
    expect(read('screens/renter/ExploreScreen.tsx')).toContain('<SortedByFitBar');
    // DES-66: web Places offers Fit inside the Sort dropdown (same fitSortOn state).
    expect(read('screens/web/WebExploreScreen.tsx')).toContain("if (k === 'fit') { setFitSortOn(true);");
    expect(read('components/web/DiscoverPlacesLayout.tsx')).toContain("{ key: 'fit', label: 'Best fit' }");
    expect(read('components/AdvancedFilterSheet.tsx')).toContain("'Sorted by Fit'");
  });
});

describe('Pi Daily Feed wiring and guardrails', () => {
  it('Pi screens render the dedicated feed and renter Pi buttons open it instead of the old sheet', () => {
    expect(read('screens/renter/AIAssistantScreen.tsx')).toContain('<PiDailyFeedView />');
    expect(read('screens/web/WebAIAssistantScreen.tsx')).toContain('<PiDailyFeedView />');
    expect(read('screens/renter/ExploreScreen.tsx')).not.toContain('setShowAISheet(true)');
    expect(read('screens/renter/GroupsScreen.tsx')).not.toContain('setShowAISheet(true)');
  });

  it('live Q&A bar uses piLiveAiService with the 3 chips and paused fallback', () => {
    const v = read('components/pi/PiDailyFeedView.tsx');
    expect(v).toContain('askPiLive(');
    expect(v).toContain('PI_LIVE_CHIPS');
    expect(v).toContain('PI_PAUSED_MESSAGE');
  });

  it('listing detail has Ask Pi on iOS and web', () => {
    expect(read('screens/renter/ExploreScreen.tsx')).toContain('<PiAskListingBreakdown');
    expect(read('screens/web/WebListingDetailScreen.tsx')).toContain('<PiAskListingBreakdown');
    const local = localListingBreakdown({ rent: 1700, room_type: 'private', neighborhood: 'Bushwick' });
    expect(local.rows.map((r) => r.label)).toEqual(['Rent', 'Room type', 'Neighborhood & transit', 'Move-in & lease', 'House rules']);
    expect(local.hostQuestions).toHaveLength(2);
  });

  it('no fabricated stats, violet, or paid boost CTAs in new Pi surfaces', () => {
    for (const f of ['components/pi/PiDailyFeedView.tsx', 'components/pi/DraftWithPiButton.tsx', 'components/pi/PiAskListingBreakdown.tsx', 'components/pi/SortedByFitBar.tsx', 'services/piDailyFeedModel.ts']) {
      const src = read(f);
      expect(src, f).not.toMatch(/Match Rate|more matches|6D28D9|A78BFA/i);
      expect(src, f).not.toMatch(/Upgrade|Boost Profile|Paywall/);
    }
    const view = read('components/pi/PiDailyFeedView.tsx');
    const sizes = [...view.matchAll(/fontSize: (\d+)/g)].map((m) => Number(m[1]));
    expect(sizes.filter((n) => n < 14)).toEqual([]);
    expect(view).toMatch(/input: \{[^}]*fontSize: 16/);
  });
});
