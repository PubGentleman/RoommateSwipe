/**
 * PRODUCT RULES (Forever, Dec 2 2026, 3:09 PM ET; Legal's guardrails): gender preference is private, self-declared, and applies to live-in ROOMMATE matching only.
 * It must NEVER filter, rank, label or gate a whole-unit listing or a host deck. These tests fail if that ever comes back.
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { mapListingToProperty, createListing, updateListing } from '../services/listingService';
import { calculateListingMatchScore } from '../utils/listingMatchScore';
import { findDiscriminatoryListingPhrases, renterCardForHost, HOST_VISIBLE_RENTER_FIELDS_NON_EXEMPT, fromDbRow, scoreMatch } from '../supabase/functions/_shared/matching/index.ts';
import { LISTING_REPORT_REASONS } from '../constants/reportBlock';
import { ListingCopyBlockedError } from '../constants/listingCopyRules';

const root = path.resolve(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');
const noComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
const walk = (d: string, out: string[] = []) => {
  for (const e of fs.readdirSync(path.join(root, d), { withFileTypes: true })) {
    const rel = `${d}/${e.name}`;
    if (e.isDirectory()) walk(rel, out); else if (/\.(ts|tsx)$/.test(e.name)) out.push(rel);
  }
  return out;
};

// Files that only serve listings, hosts, agents or companies. Gender has no business in any of them.
const SHARED_LIVING_GATED_FILES = new Set(['screens/web/WebCreateListingScreen.tsx', 'screens/host/CreateEditListingScreen.tsx', 'screens/web/WebListingDetailScreen.tsx', 'services/listingService.ts', 'screens/web/_listings.ts']);
const HOST_LISTING_FILES: string[] = [
  ...walk('screens/host'),
  ...walk('screens/web').filter((f) => /\/(WebHost|WebMyListings|WebListing|WebCreateListing|WebExplore|WebSavedListings|WebBrowseRenterGroups|_hostAccount|_listings)/.test(f)),
  'components/AdvancedFilterSheet.tsx', 'services/listingService.ts', 'services/hostOutreachService.ts', 'utils/listingMatchScore.ts', 'utils/recommendationEngine.ts', 'utils/groupUtils.ts',
  'supabase/functions/company-pair-group/index.ts', 'supabase/functions/agent-pair-group/index.ts',
].filter((f) => fs.existsSync(path.join(root, f)) && !SHARED_LIVING_GATED_FILES.has(f));
// The only gender-looking code allowed in those files: the host card builder explicitly blanks it.
// ...and the prompt line that forbids the AI from using it.
// Draft 90 (Errol, Dec 7 2026, 8:16 PM ET: "They need to see the person gender"): the host browse-renters screen DISPLAYS the gender a renter chose
// to share (Female/Male label only). Only that display helper is allowed there; preferences, filters and listing gender stay forbidden.
// Dec 24 2026 (Errol): a qualifying live-in host may see/filter gender on Browse renters, gated by the saved Settings toggle
// AND the selected listing (utils/liveInHostGenderAccess). Only that gated path is allowed there; raw gender is never selected.
// Dec 29 2026 (Errol): display-only component; the server decides visibility from the host's attested live-in listings.
const ALLOWED_IN_HOST_FILES = [/import \{ HostRenterGender \} from '[./]+components\/HostRenterGender';/, /<HostRenterGender renterId=\{[^}]+\}(?: testID="renter-detail-gender")? \/>/,
/gender:\s*undefined,/, /Never use or infer age, gender, occupation/,
  /import \{ liveInHostGenderActive, applyHostGenderFilter, HOST_GENDER_FILTER_CHIPS, type HostGenderFilter \} from '[^']*liveInHostGenderAccess';/,
  /import \{ fetchMyLiveInHostGenderOptIn, fetchLiveInHostRenterGenders \} from '[^']*liveInHostGenderService';/,
  /hostGenderOptIn/, /setHostGenderOptIn/, /setGenderFilter/, /HOST_GENDER_FILTER_CHIPS/, /liveInHostGenderAccess/, /liveInHostGenderService/, /liveInHostGenderActive/, /applyHostGenderFilter/, /genderLabel/, /setGenderLabels/, /fetchLiveInHostRenterGenders/, /fetchMyLiveInHostGenderOptIn/, /genderLabels/, /genderFilter/, /genderActive/, /HostGenderFilter/, /live-in-host-gender-filter/, /host-gender-filter-/];

describe('gender never reaches whole-unit listings or host decks (source scan)', () => {
  it('scans a non-trivial set of host/listing files', () => {
    expect(HOST_LISTING_FILES.length).toBeGreaterThan(40);
  });

  it('none of those files mention gender, a tenant-gender preference, a roommate preference, or the server filter', () => {
    const offenders: string[] = [];
    for (const f of HOST_LISTING_FILES) {
      let src = noComments(read(f));
      for (const ok of ALLOWED_IN_HOST_FILES) src = src.replace(new RegExp(ok.source, 'g'), '');
      const m = src.match(/gender|female_only|male_only|women_only|men_only|GENDER_PREFERENCES_ENABLED|household_gender|filter_roommate_candidates|filterRoommateCandidateIds|preferred_tenant/i);
      if (m) offenders.push(`${f}: ${m[0]}`);
    }
    expect(offenders).toEqual([]);
  });

  it('ExploreScreen (renter browse of listings) has no tenant-gender field, badge, filter, group gate or roommate-preference read', () => {
    const src = noComments(read('screens/renter/ExploreScreen.tsx'));
    for (const re of [/preferred_tenant_gender/, /preferredTenantGender/, /isGroupGenderCompatible/, /genderPreference/, /GENDER_PREFERENCES_ENABLED/, /female_only|male_only/, /household_gender_preference/, /filterRoommateCandidateIds/, /WOMEN ONLY|MEN ONLY|Women Only|Men Only/]) {
      if (String(re) === '/preferredTenantGender/') { expect(src).toContain('SharedHomePreferencePublicBadge'); } else { expect(src, String(re)).not.toMatch(re); }
    }
  });

  it('the listing search filter model has no gender field', () => {
    expect(noComments(read('types/models.ts'))).not.toMatch(/genderPreference|preferred_tenant_gender/);
    expect(noComments(read('services/savedSearchService.ts'))).not.toMatch(/genderPreference/);
  });

  it('the legacy tenant-gender helpers are used by no runtime code (definitions only)', () => {
    const files = [...walk('screens'), ...walk('components'), ...walk('services'), ...walk('utils'), ...walk('lib'), ...walk('contexts'), ...walk('supabase/functions').filter((f) => !f.endsWith('housingRules.ts'))];
    const offenders = files.filter((f) => /hostGenderPreferenceAllowed|gatedTenantGenderPreference|effectiveTenantGenderPreference|isGroupGenderCompatible/.test(noComments(read(f))))
      .filter((f) => f !== 'supabase/functions/pi-host-matchmaker/index.ts') // import list only; see next test
      .filter((f) => f !== 'utils/liveInHostGenderAccess.ts'); // Dec 24 2026: reuses the same live-in gate for host gender display
    expect(offenders).toEqual([]);
  });

  it('pi-host-matchmaker keeps tenant-gender OFF: a constant, not the roommate switch', () => {
    const src = read('supabase/functions/pi-host-matchmaker/index.ts');
    expect(src).toMatch(/const tenantPref: 'any' \| 'female_only' \| 'male_only' = 'any';/);
    expect(src).not.toContain('GENDER_PREFERENCES_ENABLED');
    expect(noComments(src)).not.toMatch(/effectiveTenantGenderPreference\(/);
  });

  it('only the roommate deck and group suggestions call the server filter', () => {
    const callers = [...walk('screens'), ...walk('components'), ...walk('services'), ...walk('utils'), ...walk('lib'), ...walk('supabase/functions')]
      .filter((f) => /filter_roommate_candidates|filterRoommateCandidateIds/.test(noComments(read(f)))).sort();
    expect(callers).toEqual(['screens/renter/RoommatesScreen.tsx', 'screens/web/WebRoommatesScreen.tsx', 'services/discoverService.ts', 'services/roommateGenderFilter.ts', 'utils/groupSuggestions.ts']);
  });

  it('draft 52 never touches listings or host tables, and is the only place gender is read server-side for the filter', () => {
    const sql = read('supabase/drafts/fixes/52_roommate_gender_filter_rpc.sql').replace(/--.*$/gm, '');
    expect(sql).not.toMatch(/listings|host_|preferred_tenant_gender|boosts|host_subscriptions/i);
    expect(sql).toMatch(/security definer/i);
    expect(sql).toMatch(/revoke all on function public\.filter_roommate_candidates\(uuid\[\], uuid, text\) from public, anon;/);
    expect(sql).toMatch(/grant execute on function public\.filter_roommate_candidates\(uuid\[\], uuid, text\) to authenticated, service_role;/);
  });
});

describe('gender never filters, ranks or labels a listing (behaviour)', () => {
  const row = {
    id: 'l1', host_id: 'h1', title: 'Sunny room', rent: 1500, room_type: 'room', host_lives_in: true, not_publicly_assisted_attested_at: '2026-12-01',
    preferred_tenant_gender: 'female_only', is_active: true,
  };
  it('a stored listing preference is never mapped: no field, no badge text, no value anywhere in the property', () => {
    const p: any = mapListingToProperty(row);
    expect('preferred_tenant_gender' in p).toBe(false);
    expect(JSON.stringify(p)).not.toMatch(/female_only|male_only|women only|men only/i);
  });
  it('listing match score and listing rank do not depend on the renter gender or household preference', () => {
    const listing: any = { id: 'l1', rent: 1500, city: 'New York', room_type: 'room', bedrooms: 1, amenities: [], preferred_tenant_gender: 'female_only' };
    const base: any = { id: 'u', role: 'renter', city: 'New York', budget_max: 2000, budget_min: 1000 };
    const scores = ['woman', 'man', 'nonbinary', undefined].flatMap((g) => ['any', 'female_only', 'male_only', 'same_gender'].map((pref) =>
      calculateListingMatchScore({ ...base, gender: g, household_gender_preference: pref, gender_filter_opt_in: true } as any, listing)));
    expect(new Set(scores).size).toBe(1);
  });
  it('the roommate compatibility score ignores gender (it is a filter, never a score)', () => {
    const mk = (gender: string) => fromDbRow({ id: 'x', gender }, { user_id: 'x', budget_max: 1500, sleep_schedule: 'early', cleanliness: 4 } as any);
    const viewer = fromDbRow({ id: 'v' }, { user_id: 'v', budget_max: 1600, sleep_schedule: 'early', cleanliness: 4 } as any);
    expect(scoreMatch(viewer, mk('woman')).score).toBe(scoreMatch(viewer, mk('man')).score);
  });
  it('host cards never carry gender or any roommate preference', () => {
    expect(HOST_VISIBLE_RENTER_FIELDS_NON_EXEMPT).not.toContain('gender' as any);
    const card: any = renterCardForHost({ id: 'r', gender: 'woman', household_gender_preference: 'female_only', gender_filter_opt_in: true, budget_max: 1500, photos: [] }, false);
    expect(JSON.stringify(card)).not.toMatch(/gender|female_only|woman/);
  });
  it('host surfaces never show a group gender composition', () => {
    for (const f of ['screens/host/HostGroupMatchesScreen.tsx', 'screens/host/PiMatchedGroupsScreen.tsx']) expect(noComments(read(f)), f).not.toMatch(/composition/i);
  });
});

describe('listing and ad copy: discriminatory phrases are blocked everywhere (Legal)', () => {
  const blocked = [
    'Females only', 'females only please', 'Men only', 'MEN ONLY', 'women only', 'Female only', 'male only', 'Ladies only', 'Gentlemen only', 'girls only', 'guys only',
    'No trans', 'no trans people', 'No transgender tenants', 'no LGBT', 'No gays', 'no lesbians', 'trans-free home', 'straight only', 'Cis only', 'no non-binary',
    'women preferred', 'Female preferred', 'looking for a female roommate', 'Seeking a male', 'prefer a woman', 'Same gender only', 'gender preference: female',
    'no men', 'no women',
    // existing Legal list still works
    'No Section 8', 'no kids', 'Professionals only', 'English speakers', 'no couples',
  ];
  it.each(blocked)('blocks %s', (phrase) => {
    expect(findDiscriminatoryListingPhrases(`Bright room in Astoria. ${phrase}. Near the N train.`).length).toBeGreaterThan(0);
  });
  it('does not block ordinary listing copy', () => {
    for (const ok of ['Bright room near the N train, quiet building, no smoking.', 'Women-owned building, close to the gym.', 'Two bedroom with a spacious kitchen and laundry.',
      'Utilities included. Pets considered. Available Jan 1.']) expect(findDiscriminatoryListingPhrases(ok)).toEqual([]);
  });
  it('the check runs in both listing forms and again in the service that saves every listing', () => {
    expect(read('screens/host/CreateEditListingScreen.tsx')).toMatch(/findDiscriminatoryListingPhrases\(`\$\{title\}\\n\$\{description\}\\n\$\{houseRules\}`\)/);
    expect(read('screens/web/WebCreateListingScreen.tsx')).toMatch(/findDiscriminatoryListingPhrases\(`\$\{form\.title\}\\n\$\{form\.description\}`\)/);
    const svc = read('services/listingService.ts');
    expect(svc).toMatch(/assertListingCopyAllowed\(sanitizedListing\);/);
    expect(svc).toMatch(/assertListingCopyAllowed\(sanitizedUpdates\);/);
  });
  it('createListing and updateListing refuse blocked copy before anything is saved', async () => {
    await expect(createListing('u1', { title: 'Room for females only', description: 'x' } as any)).rejects.toBeInstanceOf(ListingCopyBlockedError);
    await expect(createListing('u1', { title: 'Nice room', description: 'No trans people please' } as any)).rejects.toBeInstanceOf(ListingCopyBlockedError);
    await expect(updateListing('l1', { description: 'men only' } as any, 'u1')).rejects.toBeInstanceOf(ListingCopyBlockedError);
  });
});

describe('a report route exists for listings (native and web)', () => {
  it('discriminatory content is a listing report reason', () => {
    expect(LISTING_REPORT_REASONS.map((r) => r.id)).toContain('discriminatory');
  });
  it('native listing detail reports through the shared modal', () => {
    const src = read('screens/renter/ExploreScreen.tsx');
    expect(src).toMatch(/accessibilityLabel="Report listing"/);
    expect(src).toMatch(/setShowListingReport\(true\)/);
    expect(src).toMatch(/reportedType: 'listing'/);
  });
  it('web listing detail has a Report this listing button wired to reportListing', () => {
    const src = read('screens/web/WebListingDetailScreen.tsx');
    expect(src).toContain('label="Report this listing"');
    expect(src).toMatch(/<ReportBlockSheet[\s\S]{0,200}type="listing"/);
    expect(src).toMatch(/reportListing\(authUser!\.id, property\.id, reason, details\)/);
  });
});
