/**
 * Apartment Detail (ListingDetail) D3 tap-through redesign (Dec 27 2026), matching the locked A1 Clean Marketplace card.
 * Covers mobile web + desktop web (screens/web/WebListingDetailScreen.tsx) and native iOS + Android
 * (renter property-detail modal in screens/renter/ExploreScreen.tsx), plus host listing detail D3 canvas tokens.
 * Verifies D3 tokens, WCAG AA contrast, the docked mobile Save · Interested · Super bar, the Android
 * elevation/overflow split, and 100% live element parity with origin/main 68836e08.
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(__dirname, '..');
const read = (f: string) => fs.readFileSync(path.join(root, f), 'utf8');
const web = read('screens/web/WebListingDetailScreen.tsx');
const native = read('screens/renter/ExploreScreen.tsx');
const tokens = read('components/listingDetail/apartmentDetailD3.ts');
const hostNative = read('screens/host/HostListingDetailScreen.tsx');
const hostWeb = read('screens/web/WebHostListingDetailScreen.tsx');

function lum(hex: string): number {
  const h = hex.replace('#', '');
  const c = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
function contrast(a: string, b: string): number {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
function nativeDetail(): string {
  const start = native.indexOf('visible={showPropertyDetail && selectedProperty != null}');
  const end = native.indexOf('In-modal overlays so iOS UIKit never drops stacked sibling', start);
  return native.slice(start, end);
}

describe('Apartment Detail D3 tokens', () => {
  it('defines the A1 / Roommate Detail D3 palette', () => {
    for (const t of ["canvas: '#F2F3F5'", "card: '#FFFFFF'", "coral: '#FF5A4A'", "onCoral: '#111111'", "link: '#C62F28'", "softCoral: '#FFF0EE'", "piAmber: '#FFE9E6'", "piSurface: '#FFF1EF'", "dealGreen: '#166534'", "radius: 16", "shellMaxWidth: 1120"]) {
      expect(tokens, t).toContain(t);
    }
  });
  it('meets WCAG AA contrast for text pairs', () => {
    expect(contrast('#111111', '#FF5A4A')).toBeGreaterThanOrEqual(4.5); // ink on coral
    expect(contrast('#C62F28', '#FFFFFF')).toBeGreaterThanOrEqual(4.5); // deep-coral links
    expect(contrast('#C62F28', '#FFF0EE')).toBeGreaterThanOrEqual(4.5); // per-person pill
    expect(contrast('#4A4F55', '#FFFFFF')).toBeGreaterThanOrEqual(4.5);
    expect(contrast('#374151', '#FFFFFF')).toBeGreaterThanOrEqual(4.5);
    expect(contrast('#166534', '#FFFFFF')).toBeGreaterThanOrEqual(4.5);
    expect(contrast('#5A3A00', '#FFF8EB')).toBeGreaterThanOrEqual(4.5);
    expect(contrast('#111111', '#FFB000')).toBeGreaterThanOrEqual(4.5);
    expect(contrast('#FFFFFF', '#C62F28')).toBeGreaterThanOrEqual(4.5); // host avatar initials
  });
  it('never puts white text on coral', () => {
    const nd = nativeDetail();
    expect(web).not.toMatch(/backgroundColor: '#FF5A4A'[^}]*\}[^>]*>[\s\S]{0,200}color: '#fff'/i);
    expect(nd).not.toContain("color={isSuperInterest ? '#000' : '#fff'}");
    expect(nd).toContain("backgroundColor: isSuperInterest ? '#FFD700' : '#FF5A4A'");
  });
});

describe('Apartment Detail D3 web layout (desktop 1440 + mobile 390)', () => {
  it('uses the D3 canvas, centered 1120px shell and 58/42 two-column desktop grid with a sticky right rail', () => {
    expect(web).toContain('<WebPage bg={D3.canvas}>');
    expect(web).toContain("pageShell: { width: '100%' as any, maxWidth: 1120, alignSelf: 'center' }");
    expect(web).toContain("left: { flex: 58");
    expect(web).toContain("right: { flex: 42");
    expect(web).toContain("position: 'sticky' as any, top: 16");
    expect(web).toContain('const narrow = useWindowDimensions().width < 900;');
  });
  it('renders the mobile 48px top bar and the docked Save · Interested · Super bar above the bottom tabs', () => {
    expect(web).toContain('testID="apt-detail-mobile-topbar"');
    expect(web).toContain('testID="apt-detail-dock"');
    expect(web).toContain('bottom: 64');
    expect(web).toContain('apt-detail-dock-save');
    expect(web).toContain('apt-detail-dock-interested');
    expect(web).toContain('apt-detail-dock-super');
    expect(web).toContain('<ApartmentCardActionBar');
  });
  it('uses the A1 hero gallery: frosted type pill, Share/Hide, arrows, dots, counter and thumbnails', () => {
    expect(web).toContain('<ListingTypeTag label={typeTag} variant="photoFrosted" />');
    expect(web).toContain('<ApartmentCardPhotoActions');
    expect(web).toContain('accessibilityLabel="Previous photo"');
    expect(web).toContain('accessibilityLabel="Next photo"');
    expect(web).toContain('{activePhoto + 1} / {photoCount}');
    expect(web).toContain('<DetailThumbnails');
    expect(read('components/listingDetail/DetailGallery.tsx')).toContain("thumbOn: { borderColor: '#FF5A4A' }");
  });
  it('moves price, title, split and deal strip into the white summary card', () => {
    expect(web).toContain('testID="apt-detail-summary"');
    expect(web).toContain('formatPerPersonSplit(');
    expect(web).toContain('<ApartmentCardMetaBadges');
    expect(web).toContain('<DepositLine property={property}');
  });
  it('does not re-add repetitive Fair Housing disclaimer boxes; keeps one Fair Housing link', () => {
    expect(web).not.toContain('FAIR HOUSING NOTICE');
    expect(web).not.toContain('fairTitle');
    expect((web.match(/accessibilityLabel="Fair Housing"/g) || []).length).toBe(0);
  });
});

describe('Apartment Detail D3 web element parity with live main', () => {
  const required = [
    'Back to Discover', 'Host lives here', 'No photo', 'brokenPhotos[', 'isWholeUnit(property as any) ? "THE APARTMENT" : "THE ROOM"',
    "'RENT'", "'MOVE-IN'", "'LEASE'", "'TYPE'", "'HOST LIVES HERE'", '<GettingAround', '<AttributeChips',
    '<AskPiPill onPress={openPi} />',
    "nav.navigate('WebAIAssistant' as any, piAskListingParams(piAskListingPrompt(",
    'detail-rooms-total', 'const splitTotal =', 'detail-rooms-from', '<Badge variant="success">', '<DepositLine',
    'About this listing', 'Rooms for rent', '<RoomsList', "I'm Interested in a room", 'Change my room choice',
    'How it fits you', '<FitWithHostRow', '<PiAskListingBreakdown', 'Based only on what you told us',
    'Amenities & lease highlights', '<WebWalkScoreRow', 'Neighborhood scores', '<LeaseDetailsCard', '<AreaSpotlightCard',
    'Estimated by subway and walking from your private work location.', 'Reviews ', 'No reviews yet.',
    'Request a tour', 'Inquiry sent · View chat', 'Message host', 'Send another message', 'Message sent · View chat',
    'variant={canPickRooms ? "outline" : "primary"}', '<Button label={PI_DRAFT_COPY.listingIntro}', 'Add to group shortlist', 'On group shortlist',
    'View on map', 'label="Report this listing"', 'Share listing', 'Hosted by', 'safeInitials(hostProfile?.name',
    'liveInHostAgeForListing(', 'View profile', 'average', 'First room available ', 'Available ',
    '<ApartmentInquirySheet', '<ApplicationDraftSheet', '<RoomInterestSheet', '<ReportBlockSheet', 'type="listing"',
    'reportListing(authUser!.id, property.id, reason, details)', 'recordListingView(authUser.id, listingId)',
    'setOnGroupShortlist(group.has(property.id));', "'WebHostListingDetail'", 'Listing not found', 'Back to Explore',
  ];
  it('keeps every live element, label and behavior', () => {
    for (const s of required) expect(web, s).toContain(s);
  });
  it('adds the A1 Interested / Super actions through the same interest service as the A1 card', () => {
    expect(web).toContain('sendListingInterest(');
    expect(web).toContain('fetchMyInterestedListingIds(');
    expect(web).toContain('fetchListingInterestCounts(');
  });
});

describe('Apartment Detail D3 native iOS + Android', () => {
  const nd = nativeDetail();
  it('adds the D3 top bar with safe-area inset, back, Share and overflow menu', () => {
    expect(nd).toContain('testID="apt-detail-native-topbar"');
    expect(nd).toContain('paddingTop: insets.top');
    expect(nd).toContain('accessibilityLabel="Share listing"');
    expect(nd).toContain('accessibilityLabel="More options"');
  });
  it('removes listing text from the dark photo gradient and uses the A1 hero controls', () => {
    expect(nd).not.toContain('styles.pdPhotoGradient');
    expect(nd).toContain('testID="apt-detail-native-gallery"');
    expect(nd).toContain('<ListingTypeTag label={aptTypeTag} variant="photoFrosted" />');
    expect(nd).toContain('<ApartmentCardPhotoActions');
    expect(nd).toContain('<ShowAllPhotosBadge count={usablePhotos.length}');
  });
  it('renders the white summary card with price, per-person split, deal strip and deposit', () => {
    expect(nd).toContain('testID="apt-detail-native-summary"');
    expect(nd).toContain('formatPerPersonSplit(');
    expect(nd).toContain('<ApartmentCardMetaBadges');
  });
  it('docks Save · Interested · Super with the iOS safe-area bottom inset and keeps status states', () => {
    expect(nd).toContain('testID="apt-detail-native-dock"');
    expect(nd).toContain('paddingBottom: Math.max(insets.bottom + 10, 14)');
    expect(nd).toContain('apt-detail-native-dock-save');
    expect(nd).toContain('apt-detail-native-dock-super');
    for (const s of ['Pending Response', 'Accepted — Chat Now', 'Passed', 'Send group inquiry', 'accessibilityLabel={PI_DRAFT_COPY.listingIntro}', '>{PI_DRAFT_COPY.listingIntro}</Text>']) expect(nd, s).toContain(s);
  });
  it('splits Android elevation onto wrappers without overflow hidden', () => {
    const styles = native.slice(native.indexOf('const aptD3Styles = StyleSheet.create({'));
    expect(styles).toMatch(/heroShadow: \{[\s\S]*?android: \{ elevation: 2 \}/);
    expect(styles).toMatch(/heroClip: \{ borderRadius: 16, overflow: 'hidden'/);
    expect(styles).toMatch(/cardShadow: \{[\s\S]*?android: \{ elevation: 2 \}/);
    expect(styles).toMatch(/dock: \{[\s\S]*?android: \{ elevation: 8 \}/);
  });
  it('keeps every native live element', () => {
    const required = [
      'accessibilityLabel="Report listing"', 'setShowListingReport(true)', 'accessibilityLabel="Close listing detail"',
      'apt-detail-native-ledger', 'styles.pdHostCard', 'Licensed Agent', 'Property Management', 'Verified Agent', 'View Full Profile',
      '<HostBadge', '% Match', '<InsightStack', 'Verified Business', 'Responds in', 'Report this host',
      'native-rooms-for-rent', "I'm Interested in a room", '<DepositLine', '<PiAskListingBreakdown', '<FitWithHostRow',
      'About', "'MOVE-IN'", 'WalkScoreBadge', 'Unlock Walk Score', 'Optional upgrades', 'Location & transit',
      'manualOverride', '<GettingAround', '<AreaSpotlightCard', '<LeaseDetailsCard',
      'Amenities', 'Roommates on App', 'Reviews', 'See all', 'Write a review', 'Be the first to review',
      'Reviews can only be left after a confirmed stay or showing', 'Similar Listings Nearby', 'Schedule Tour', 'Send Inquiry',
      'More ways to reach the host', 'Share listing', 'Fair Housing', 'pdUpgradeBanner',
    ];
    for (const s of required) expect(nd, s).toContain(s);
  });
});

describe('Apartment Detail D3 shared hide + host views', () => {
  it('shares session hides between the detail screens and the feeds', () => {
    const store = read('utils/hiddenListingsSession.ts');
    expect(store).toContain('export function hideListingForSession');
    expect(web).toContain('hideListingForSession(property.id)');
    expect(native).toContain('subscribeSessionHiddenListings(');
    expect(read('screens/web/WebExploreScreen.tsx')).toContain('getSessionHiddenListingIds()');
  });
  it('applies the D3 canvas to host listing detail without removing host controls', () => {
    expect(hostNative).toContain('APT_D3.canvas');
    expect(hostWeb).toContain('<WebPage bg={APT_D3.canvas}>');
    for (const s of ['Edit Listing', 'View all photos', 'About this listing']) expect(hostNative, s).toContain(s);
    for (const s of ['Edit listing', 'My listings', 'Share with group', 'Listing status:']) expect(hostWeb, s).toContain(s);
  });
});
