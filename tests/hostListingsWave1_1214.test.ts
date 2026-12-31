/** Host listings audit (Dec 11) Wave 1 must-fix items, landed Dec 14 on wave1-integration-1214. */
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import { canonicalRoomType, roomKindOf, listingTypeForRoomType, leaseKindOf } from '../utils/listingKinds';
import { PUBLIC_WEB_ORIGIN, publicListingUrl } from '../utils/publicLinks';

const read = (f: string) => fs.readFileSync(f, 'utf8');

describe('item 1: one set of room_type values', () => {
  it('every spelling maps to room / shared_room / entire', () => {
    expect(canonicalRoomType('private')).toBe('room');
    expect(canonicalRoomType('room')).toBe('room');
    expect(canonicalRoomType('private_room')).toBe('room');
    expect(canonicalRoomType('shared')).toBe('shared_room');
    expect(canonicalRoomType('shared_room')).toBe('shared_room');
    expect(canonicalRoomType('entire_apartment')).toBe('entire');
    expect(canonicalRoomType('')).toBeNull();
    expect(roomKindOf({ room_type: null, listing_type: 'entire_apartment' })).toBe('entire');
  });
  it('app Explore matches through roomKindOf (Shared Room chip and web private rooms)', () => {
    const src = read('screens/renter/ExploreScreen.tsx');
    expect(src).not.toMatch(/TYPE_MAP_ROOM|room:\s+\['room', 'private_room'\]/);
    expect(src).toMatch(/roomKindOf\(p as any\) === type/);
  });
  it('web cards label app shared rooms as Shared Room; web edit keeps app rooms', () => {
    expect(read('screens/web/_listings.ts')).toMatch(/canonicalRoomType\(roomType\)/);
    const form = read('screens/web/WebCreateListingScreen.tsx');
    expect(form).toMatch(/const kind = roomKindOf\(l\)/);
    expect(form).toMatch(/room_type: form\.roomType === 'room_in_host_home' \? 'room' : form\.roomType === 'private' \? 'room' : form\.roomType === 'shared' \? 'shared_room' : 'entire'/);
  });
});

describe('item 2: listing_type is saved (only CHECK-allowed values)', () => {
  it('derives room / entire_apartment', () => {
    expect(listingTypeForRoomType('shared_room')).toBe('room');
    expect(listingTypeForRoomType('private')).toBe('room');
    expect(listingTypeForRoomType('entire')).toBe('entire_apartment');
  });
  it('allowlists carry listing_type and the phone no longer sends shared_room', () => {
    const svc = read('services/listingService.ts');
    expect(svc.match(/'listing_type', 'lease_term', 'unit_number', 'parking_type', 'mls_number'/g)?.length).toBe(2);
    expect(svc).toMatch(/normalizeListingKinds\(sanitizedListing/);
    expect(svc).toMatch(/normalizeListingKinds\(sanitizedUpdates/);
    expect(read('screens/host/CreateEditListingScreen.tsx')).not.toMatch(/'shared_room' \? 'shared_room'/);
  });
});

describe('item 3: web Save changes never unpublishes', () => {
  it('edit save drops is_active; publish clears is_paused; drafts show as Draft', () => {
    const form = read('screens/web/WebCreateListingScreen.tsx');
    expect(form).toMatch(/if \(publish\) payload\.is_paused = false;\s*else delete payload\.is_active;/);
    expect(form).not.toMatch(/updateListing\(editingId, await buildPayloadWithLocation\(false\)/);
    expect(read('services/listingService.ts')).toMatch(/isDraft: l\.is_active === false && !l\.is_paused/);
    expect(read('screens/web/host/_listingCard.tsx')).toMatch(/p\.isDraft \? 'Draft'/);
    const nativeListings = read('screens/host/MyListingsScreen.tsx');
    expect(nativeListings).toContain("import { ListingCard } from '../web/host/_listingCard'");
    expect(nativeListings).toMatch(/<ListingCard\s+p=\{listing\}/);
  });
});

describe('item 4: property_type is the lease kind', () => {
  it('building values read as lease; sublet stays', () => {
    expect(leaseKindOf('apartment')).toBe('lease');
    expect(leaseKindOf('condo')).toBe('lease');
    expect(leaseKindOf('sublet')).toBe('sublet');
    expect(leaseKindOf(null)).toBe('lease');
    expect(read('screens/web/WebCreateListingScreen.tsx')).toMatch(/\['sublet', 'Sublet'\]/);
  });
  it('draft 180 normalizes old rows with an exact-restore rollback', () => {
    const d = read('supabase/drafts/fixes/180_listing_kinds_normalize.sql');
    expect(d).toMatch(/listing_kinds_backup_180/);
    expect(read('supabase/drafts/fixes/180_listing_kinds_normalize.rollback.sql')).toMatch(/from private\.listing_kinds_backup_180/);
  });
});

describe('item 5: professional + web fields are saved', () => {
  it('web form saves lease term and existing roommates count, and has the deposit section (price picker rework)', () => {
    const form = read('screens/web/WebCreateListingScreen.tsx');
    // lease_term is now mapped to a listings_lease_term_check value (utils/leaseTerm.ts).
    expect(form).toMatch(/lease_term: leaseTermForSave\(form\.leaseTerm\)/);
    expect(form).toMatch(/existing_roommates_count:/);
    // Price picker rework (Dec 14 2026): the web form now has the deposit section (columns from draft 186, description fallback before).
    expect(form).toMatch(/<DepositField/);
  });
});

describe('item 6: host actions report server errors', () => {
  it('no swallowed catch blocks on delete / pause / rented / archive / restore / approve', () => {
    const ml = read('screens/host/MyListingsScreen.tsx');
    expect(ml).not.toMatch(/archived_at: new Date\(\)\.toISOString\(\) \}\);\s*\} catch \{\}/);
    expect(ml).not.toMatch(/deleteListingSupa\(propertyId\);\s*\} catch \{\}/);
    expect(ml).not.toMatch(/StorageService\.markPropertyAsRented|StorageService\.markPropertyAsAvailable/);
    expect(ml.match(/await failAlert\(/g)?.length).toBeGreaterThanOrEqual(6);
    expect(read('screens/host/CreateEditListingScreen.tsx')).toMatch(/Could not delete listing/);
    expect(read('screens/host/HostListingDetailScreen.tsx')).toMatch(/runUpdate\('Could not pause listing'/);
    expect(read('screens/host/ApplicationsScreen.tsx')).toMatch(/Could not approve/);
  });
});

describe('item 7: listing cap uses the real server count', () => {
  it('phone form, detail activate, restore and the web form check it', () => {
    expect(read('services/listingService.ts')).toMatch(/export async function countActiveListings/);
    const app = read('screens/host/CreateEditListingScreen.tsx');
    expect(app).not.toMatch(/hostSub\.activeListingCount/);
    expect(app).toMatch(/canAddListing\(liveCount\)/);
    expect(read('screens/host/HostListingDetailScreen.tsx')).toMatch(/countActiveListings(WithRetry)?\(user\.id\)/);
    expect(read('screens/host/MyListingsScreen.tsx')).toMatch(/capAllowsGoingLive/);
    expect(read('screens/web/WebCreateListingScreen.tsx')).toMatch(/const capMsg = await checkListingLimit\(\)/);
  });
});

describe('item 8: company Assign Listings and Analytics are real', () => {
  it('no demo data; uses reassignListingAgent; analytics reads rented_date', () => {
    const a = read('screens/web/company/WebAssignListingsScreen.tsx');
    expect(a).not.toMatch(/Jordan Kim|Bright 3BR on 5th Ave|INITIAL/);
    expect(a).toMatch(/reassignListingAgent\(/);
    const an = read('screens/web/company/WebCompanyAnalyticsScreen.tsx');
    expect(an).not.toMatch(/rented_at/);
    expect(an).toMatch(/rented_date/);
  });
});

describe('item 9: share with group really sends; no rhome.app', () => {
  it('sends a group message with a rhomeapp.io link', () => {
    const d = read('screens/web/WebHostListingDetailScreen.tsx');
    expect(d).toMatch(/sendGroupMessage\(uid, group\.id, text\)/);
    expect(d).not.toMatch(/saveThread\(/);
    expect(publicListingUrl('abc')).toBe(PUBLIC_WEB_ORIGIN + '/l/abc');
    for (const f of ['services/existingRoommateService.ts', 'services/referralService.ts', 'services/socialProfileService.ts', 'components/RoommateResumeCard.tsx', 'screens/shared/GroupInfoScreen.tsx'])
      expect(read(f), f).not.toMatch(/rhome\.app\b|rhome\.com\b/);
  });
});

describe('item 10: no outside-purchase pointer in native screens', () => {
  it('host boost and renter screens', () => {
    for (const f of ['screens/host/ListingBoostScreen.tsx', 'screens/renter/RoommatesScreen.tsx', 'screens/shared/ProfileScreen.tsx', 'screens/renter/GroupsScreen.tsx', 'services/profileBoostService.ts', 'contexts/AuthContext.tsx'])
      expect(read(f), f).not.toMatch(/(buy|bought|purchase)[^\n'"]{0,20}(at|on) rhomeapp\.io/i);
  });
});

describe('item 11: web listing form has Fair Housing + R1 fields', () => {
  it('notices, host-lives-in and attestation are on the form and saved', () => {
    const form = read('screens/web/WebCreateListingScreen.tsx');
    expect(form).toMatch(/testID="fair-housing-notice"/);
    expect(form).toMatch(/testID="tenant-host-235f-notice"/);
    expect(form).toContain('LiveInHostSharedHomePrefControl');
    expect(form).toMatch(/host_lives_in: !isProfessional/);
    expect(form).toMatch(/not_publicly_assisted_attestation_version:/);
  });
});
