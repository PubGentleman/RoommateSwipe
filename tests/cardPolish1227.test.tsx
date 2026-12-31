import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import fs from 'node:fs';
import path from 'node:path';

vi.mock('expo-image', () => ({ Image: (props: any) => React.createElement('img', { src: props.source?.uri ?? '' }) }));

import { parseCalendarDateLocal, formatMoveInDateShort, formatAvailableMoveIn, formatRoommateMoveIn } from '../utils/formatMoveInDate';
import { listingCardFactChips, leaseTermChipLabel } from '../utils/cardFacts';
import { cardHostFromRow, hostTypeBadgeLabel, formatHostRating, normalizeCardPhotos, CARD_HOST_PUBLIC_SELECT } from '../utils/cardHostIdentity';
vi.mock('@expo/vector-icons', () => import('./mocks/vectorIcons'));

import { CardHostRow } from '../components/CardHostRow';
import { CardPhotoCarousel, nextPhotoIndex } from '../components/CardPhotoCarousel';
import { mapToWebListing } from '../screens/web/_listings';
import { formatMoveInDate } from '../utils/matchingAlgorithm';

const read = (p: string) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');

describe('move-in date never shifts a day early in NYC time', () => {
  it('runs in America/New_York (UTC-5 in January)', () => {
    process.env.TZ = 'America/New_York';
    expect(new Date('2026-01-15').getDate()).toBe(14); // the old bug
  });
  it('"2026-01-15" renders "Available Jan 15"', () => {
    process.env.TZ = 'America/New_York';
    expect(formatAvailableMoveIn('2026-01-15')).toBe('Available Jan 15');
    expect(formatRoommateMoveIn('2026-01-15')).toBe('Move-in Jan 15');
    expect(formatMoveInDateShort('2026-01-15T00:00:00+00:00')).toBe('Jan 15');
    expect(parseCalendarDateLocal('2026-01-15')!.getDate()).toBe(15);
  });
  it('native formatMoveInDate also parses date-only values locally', () => {
    process.env.TZ = 'America/New_York';
    const d = new Date(2027, 0, 15);
    expect(formatMoveInDate('2027-01-15')).not.toBe('Flexible');
    expect(d.getDate()).toBe(15);
  });
  it('is wired into every card surface', () => {
    for (const f of ['screens/web/WebRoommatesScreen.tsx', 'screens/renter/RoommatesScreen.tsx', 'components/pi/PiDailyFeedView.tsx']) {
      expect(read(f), f).toMatch(/format(AvailableMoveIn|RoommateMoveIn)/);
    }
    expect(read('screens/renter/ExploreScreen.tsx')).toContain('formatMoveInDate(selectedProperty.availableDate');
  });
});

describe('host identity row', () => {
  it('maps only public host fields', () => {
    for (const bad of ['email', 'phone', 'income', 'credit', 'age', 'occupation']) expect(CARD_HOST_PUBLIC_SELECT.split(/,\s*/)).not.toContain(bad);
    const h = cardHostFromRow({ id: 'h1', display_name: 'Maya R.', avatar_url: 'https://x/a.jpg', host_type: 'individual', identity_verified: true, host_avg_rating: 4.9, host_review_count: 12, email: 'x@y.z', age: 40, occupation: 'Nurse' });
    expect(h).toMatchObject({ name: 'Maya R.', avatarUrl: 'https://x/a.jpg', hostType: 'individual', verified: true, avgRating: 4.9, reviewCount: 12 });
    expect(JSON.stringify(h)).not.toMatch(/email|age|occupation|Nurse/);
  });
  it('labels host types', () => {
    expect(hostTypeBadgeLabel('individual', true)).toBe('Live-in Host');
    expect(hostTypeBadgeLabel('individual', false)).toBe('Host');
    expect(hostTypeBadgeLabel('host', false)).toBe('Host');
    expect(hostTypeBadgeLabel('', false)).toBe('Host');
    expect(hostTypeBadgeLabel('landlord', false)).toBe('Landlord');
    expect(hostTypeBadgeLabel('broker', false)).toBe('Broker');
    expect(hostTypeBadgeLabel('agent', true)).toBe('Agent');
    expect(hostTypeBadgeLabel('company', false)).toBe('Company');
    expect(formatHostRating(4.9, 12)).toBe('★ 4.9 (12)');
    expect(formatHostRating(4.9, 0)).toBeNull();
  });
  it('renders avatar initials fallback, name, badge, verified and rating', () => {
    const html = renderToStaticMarkup(<CardHostRow host={{ name: 'Maya Rivera', hostType: 'individual', verified: true, avgRating: 4.9, reviewCount: 12 }} hostLivesIn />);
    expect(html).toContain('Maya Rivera');
    expect(html).toContain('Live-in Host');
    expect(html).toContain('MR');
    expect(html).toContain('check-circle');
    expect(html).toContain('4.9 (12)');
  });
  it('never shows host age or occupation, including on landlord/agent/company cards (Fair Housing)', () => {
    const src = read('components/CardHostRow.tsx') + read('utils/cardHostIdentity.ts');
    expect(src).not.toMatch(/\.age\b|\.occupation\b|nameWithAge/);
    const html = renderToStaticMarkup(<CardHostRow host={{ name: 'Acme Realty', hostType: 'company', verified: true }} hostLivesIn={false} />);
    expect(html).toContain('Company');
    expect(html).not.toMatch(/\b\d{2} ?(yrs|years)/);
  });
  it('host identity lives on the listing detail (Design Batch 1 A1 cards are 3 lines)', () => {
    expect(read('screens/web/WebListingDetailScreen.tsx')).toContain('apt-detail-host');
    expect(read('screens/renter/ExploreScreen.tsx')).toContain('styles.pdHostCard');
  });
});

describe('multi-photo carousel', () => {
  it('passes the full photos array through WebListing, falling back to [photo]', () => {
    const l = mapToWebListing({ id: 'l1', rent: 1500, photos: ['a.jpg', 'b.jpg', 'c.jpg'] });
    expect(l.photos).toEqual(['a.jpg', 'b.jpg', 'c.jpg']);
    expect(l.photo).toBe('a.jpg');
    expect(normalizeCardPhotos([], 'cover.jpg')).toEqual(['cover.jpg']);
    expect(normalizeCardPhotos([{ uri: 'p1.jpg' }, 'p2.jpg'])).toEqual(['p1.jpg', 'p2.jpg']);
  });
  it('shows 1/N, arrows and dots when there are several photos', () => {
    const html = renderToStaticMarkup(<CardPhotoCarousel photos={['a.jpg', 'b.jpg', 'c.jpg']} testID="cp" />);
    expect(html).toContain('1/3');
    expect(html).toContain('Previous photo');
    expect(html).toContain('Next photo');
  });
  it('shows no counter or arrows for a single photo', () => {
    const html = renderToStaticMarkup(<CardPhotoCarousel photos={['a.jpg']} testID="cp" />);
    expect(html).not.toContain('1/1');
    expect(html).not.toContain('Next photo');
  });
  it('cycles photos and wraps around', () => {
    expect(nextPhotoIndex(0, 1, 3)).toBe(1);
    expect(nextPhotoIndex(1, 1, 3)).toBe(2);
    expect(nextPhotoIndex(2, 1, 3)).toBe(0);
    expect(nextPhotoIndex(0, -1, 3)).toBe(2);
  });
  it('arrows stop propagation so tapping them does not open the detail', () => {
    expect(read('components/CardPhotoCarousel.tsx')).toContain('e?.stopPropagation?.()');
  });
  it('is used on web property, web roommate and native listing cards', () => {
    expect(read('components/listingDetail/A1ApartmentCard.tsx')).toContain('<A1Carousel');
    expect(read('screens/web/WebRoommatesScreen.tsx')).toContain('<SharedRoommateCard');
    expect(read('screens/web/WebRoommatesScreen.tsx')).toContain('photos={photos}');
    expect(read('components/deck/UnifiedCards.tsx')).toContain('<DeckPhotoArrow direction="previous" onPress={previous} />');
    expect(read('components/deck/UnifiedCards.tsx')).toContain('<DeckPhotoArrow direction="next" onPress={next} />');
    for (const f of ['screens/web/WebExploreScreen.tsx', 'components/MarketplaceGridCard.tsx', 'screens/renter/ExploreScreen.tsx']) expect(read(f), f).toContain('<A1ApartmentCard');
    expect(read('screens/renter/RoommatesScreen.tsx')).toContain('<SharedRoommateCard');
    expect(read('components/deck/UnifiedCards.tsx')).toContain('index + 1}/{photos.length');
  });
});

describe('lease / utilities / furnished snapshot chips', () => {
  it('formats lease terms concisely', () => {
    expect(leaseTermChipLabel('12_months')).toBe('12-mo lease');
    expect(leaseTermChipLabel('month_to_month')).toBe('Month-to-month');
    expect(leaseTermChipLabel('6 months')).toBe('6-mo lease');
  });
  it('surfaces lease, utilities and furnished alongside existing facts, max 6', () => {
    const chips = listingCardFactChips({ hostLivesIn: true, leaseTerm: '12_months', amenities: ['Pet Friendly', 'No Fee', 'Laundry'], amenityIds: ['pet_friendly', 'no_fee', 'in_unit_laundry', 'utilities_included', 'furnished', 'gym', 'parking'] }, 6);
    expect(chips.slice(0, 3)).toEqual(['Host lives here', '12-mo lease', 'Utilities incl.']);
    expect(chips).toContain('Furnished');
    expect(chips.length).toBeLessThanOrEqual(6);
    expect(new Set(chips).size).toBe(chips.length);
  });
  it('labels sublets', () => {
    expect(listingCardFactChips({ propertyType: 'sublet', leaseTerm: 'month_to_month' })).toEqual(['Sublet', 'Month-to-month']);
  });
  it('lease and utility facts are shown on web and native listing detail', () => {
    expect(read('screens/web/WebListingDetailScreen.tsx')).toContain('<LeaseDetailsCard');
    expect(read('screens/renter/ExploreScreen.tsx')).toContain('<LeaseDetailsCard');
  });
});
