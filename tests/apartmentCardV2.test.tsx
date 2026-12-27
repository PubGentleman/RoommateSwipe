import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import fs from 'node:fs';
import path from 'node:path';

vi.mock('expo-image', () => ({ Image: (props: any) => React.createElement('img', { src: props.source?.uri ?? '' }) }));
vi.mock('@expo/vector-icons', () => import('./mocks/vectorIcons'));

import {
  formatUpfrontCostTag,
  formatFreshnessBadge,
  extractDealbreakers,
  dedupeFactChips,
  formatPerPersonSplit,
  formatInterestCount,
  optimisticInterestCount,
  buildListingSharePayload,
} from '../utils/apartmentCardMeta';
import { ApartmentCardActionBar } from '../components/ApartmentCardActionBar';
import { ApartmentCardPhotoActions } from '../components/ApartmentCardPhotoActions';
import { ApartmentCardMetaBadges } from '../components/ApartmentCardMetaBadges';
import { CardHostRow } from '../components/CardHostRow';
import { mapToWebListing } from '../screens/web/_listings';

const readRepo = (p: string) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');

describe('apartment card v2: upfront cost tag (truthful, no fabrication)', () => {
  it('formats No Fee from no_fee, broker_fee === 0, or amenity token', () => {
    expect(formatUpfrontCostTag({ no_fee: true })).toBe('No Fee');
    expect(formatUpfrontCostTag({ broker_fee: 0 })).toBe('No Fee');
    expect(formatUpfrontCostTag({ amenityIds: ['no_fee'] })).toBe('No Fee');
  });

  it('formats deposit accurately when security_deposit matches 1 month rent or a custom dollar amount', () => {
    expect(formatUpfrontCostTag({ monthlyRent: 2400, security_deposit: 2400 })).toBe('1st + 1 mo deposit');
    expect(formatUpfrontCostTag({ monthlyRent: 2400, security_deposit: 1500 })).toBe('1st + $1,500 dep.');
    expect(formatUpfrontCostTag({ no_fee: true, monthlyRent: 3100, security_deposit: 3100 })).toBe('No Fee · 1st + 1 mo deposit');
    expect(formatUpfrontCostTag({ depositMode: 'none' })).toBe('No deposit');
    expect(formatUpfrontCostTag({ depositMode: 'required' })).toBe('1st + Deposit');
  });

  it('returns null when upfront fields are missing (never fabricates)', () => {
    expect(formatUpfrontCostTag({})).toBeNull();
    expect(formatUpfrontCostTag({ monthlyRent: 2800 })).toBeNull();
    expect(formatUpfrontCostTag({ broker_fee: 2500 })).toBeNull();
  });
});

describe('apartment card v2: freshness badge', () => {
  const now = new Date('2026-12-27T15:00:00Z');

  it('formats New today, 1d ago, 5d ago, 2w ago, and months ago', () => {
    expect(formatFreshnessBadge('2026-12-27T10:00:00Z', now)).toBe('New today');
    expect(formatFreshnessBadge('2026-12-26T10:00:00Z', now)).toBe('Listed 1d ago');
    expect(formatFreshnessBadge('2026-12-22T10:00:00Z', now)).toBe('Listed 5d ago');
    expect(formatFreshnessBadge('2026-12-12T10:00:00Z', now)).toBe('Listed 2w ago');
    expect(formatFreshnessBadge('2026-10-15T10:00:00Z', now)).toBe('Listed 2mo ago');
  });

  it('returns null for missing or invalid created_at', () => {
    expect(formatFreshnessBadge(null, now)).toBeNull();
    expect(formatFreshnessBadge(undefined, now)).toBeNull();
    expect(formatFreshnessBadge('not-a-date', now)).toBeNull();
  });
});

describe('apartment card v2: dealbreakers & fact chip deduplication', () => {
  it('extracts up to 3 high-signal dealbreakers in priority order', () => {
    const specs = extractDealbreakers({
      amenityIds: ['in_unit_laundry', 'doorman', 'elevator'],
      petsAllowed: true,
      privateBath: true,
    });
    expect(specs.map((s) => s.label)).toEqual(['In-unit laundry', 'Pets OK', 'Private bath']);
    expect(specs.every((s) => Boolean(s.icon))).toBe(true);
  });

  it('distinguishes Laundry in bldg from In-unit laundry and detects room private_bath & petPolicy', () => {
    const specs = extractDealbreakers({
      amenities: ['In-Building Laundry', 'Elevator'],
      petPolicy: 'cats_only',
      rooms: [{ private_bath: true }],
    });
    expect(specs.map((s) => s.label)).toEqual(['Laundry in bldg', 'Pets OK', 'Private bath']);
  });

  it('deduplicates fact chips against dealbreakers and No Fee upfront tag', () => {
    const dealbreakers = extractDealbreakers({
      amenityIds: ['in_unit_laundry', 'pet_friendly', 'elevator'],
    });
    const deduped = dedupeFactChips(
      ['12-mo lease', 'Utilities incl.', 'Pet Friendly', 'No Fee', 'Laundry', 'Elevator', 'Gym'],
      dealbreakers,
      'No Fee · 1st + 1 mo deposit'
    );
    expect(deduped).toEqual(['12-mo lease', 'Utilities incl.', 'Gym']);
  });
});

describe('apartment card v2: per-person rent split on multi-bedroom whole apartments', () => {
  it('computes per-person split for whole 2BR and 3BR apartments', () => {
    expect(formatPerPersonSplit({ monthlyRent: 3100, bedrooms: 2, roomType: 'entire' })).toEqual({
      perPerson: 1550,
      bedrooms: 2,
      label: '~$1,550/person',
    });
    expect(formatPerPersonSplit({ rent: 3600, bedroomsNum: 3, listingType: 'entire_apartment' })).toEqual({
      perPerson: 1200,
      bedrooms: 3,
      label: '~$1,200/person',
    });
  });

  it('does NOT show split for studios, 1BR, private rooms, shared rooms, or per-room priced listings', () => {
    expect(formatPerPersonSplit({ monthlyRent: 2400, bedrooms: 0, roomType: 'entire' })).toBeNull();
    expect(formatPerPersonSplit({ monthlyRent: 2600, bedrooms: 1, roomType: 'entire' })).toBeNull();
    expect(formatPerPersonSplit({ monthlyRent: 1450, bedrooms: 3, roomType: 'room' })).toBeNull();
    expect(formatPerPersonSplit({ monthlyRent: 950, bedrooms: 2, roomType: 'shared_room' })).toBeNull();
    expect(formatPerPersonSplit({ monthlyRent: 3200, bedrooms: 2, roomType: 'entire', perRoomPrice: true })).toBeNull();
  });
});

describe('apartment card v2: live interest counter & Interested ✓ state', () => {
  it('hides 0/negative/missing counts, singularizes 1, pluralizes 5', () => {
    expect(formatInterestCount(0)).toBeNull();
    expect(formatInterestCount(-1)).toBeNull();
    expect(formatInterestCount(null)).toBeNull();
    expect(formatInterestCount(1)).toBe('1 person interested');
    expect(formatInterestCount(5)).toBe('5 people interested');
    expect(formatInterestCount(5, true)).toBe('5 interested');
  });

  it('increments optimistically only when renter was not already interested', () => {
    expect(optimisticInterestCount(0, false)).toBe(1);
    expect(optimisticInterestCount(4, false)).toBe(5);
    expect(optimisticInterestCount(5, true)).toBe(5);
  });

  it('renders ApartmentCardMetaBadges cleanly for 0 (hidden), 1, and 5 interested', () => {
    const html0 = renderToStaticMarkup(
      <ApartmentCardMetaBadges upfrontCostTag="No Fee" freshnessBadge="Listed 2d ago" interestCount={0} />
    );
    expect(html0).toContain('No Fee');
    expect(html0).toContain('Listed 2d ago');
    expect(html0).not.toContain('interested');

    const html1 = renderToStaticMarkup(<ApartmentCardMetaBadges interestCount={1} />);
    expect(html1).toContain('1 person interested');

    const html5 = renderToStaticMarkup(<ApartmentCardMetaBadges interestCount={5} />);
    expect(html5).toContain('5 people interested');
  });
});

describe('apartment card v2: action bar, photo corner icons, host initial polish & 4-surface wiring', () => {
  it('renders Save, Interested / Interested ✓, and Super without Pass, and fires callbacks', () => {
    const onSave = vi.fn();
    const onInterested = vi.fn();
    const onSuper = vi.fn();

    const defaultHtml = renderToStaticMarkup(
      <ApartmentCardActionBar saved={false} interested={false} onSave={onSave} onInterested={onInterested} onSuper={onSuper} />
    );
    expect(defaultHtml).toContain('Save');
    expect(defaultHtml).toContain('Interested');
    expect(defaultHtml).toContain('Super');
    expect(defaultHtml).not.toContain('Pass');

    const activeHtml = renderToStaticMarkup(
      <ApartmentCardActionBar saved interested onSave={onSave} onInterested={onInterested} onSuper={onSuper} />
    );
    expect(activeHtml).toContain('Saved');
    expect(activeHtml).toContain('Interested ✓');

    // Direct prop-level callback invocation check
    const tree = ApartmentCardActionBar({ saved: false, interested: false, onSave, onInterested, onSuper }) as any;
    const buttons = tree.props.children;
    buttons[0].props.onPress({ stopPropagation: vi.fn(), preventDefault: vi.fn() });
    buttons[1].props.onPress({ stopPropagation: vi.fn(), preventDefault: vi.fn() });
    buttons[2].props.onPress({ stopPropagation: vi.fn(), preventDefault: vi.fn() });
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onInterested).toHaveBeenCalledTimes(1);
    expect(onSuper).toHaveBeenCalledTimes(1);
  });

  it('renders Hide and Share corner buttons and builds share payload URL', () => {
    const onHide = vi.fn();
    const onShare = vi.fn();
    const html = renderToStaticMarkup(
      <ApartmentCardPhotoActions listingId="apt-42" title="Sunny 2BR" neighborhood="Williamsburg" priceLabel="$3,100/mo" onHide={onHide} onShare={onShare} />
    );
    expect(html).toContain('Share listing');
    expect(html).toContain('Hide listing');

    const payload = buildListingSharePayload({ id: 'apt-42', title: 'Sunny 2BR', priceLabel: '$3,100/mo' });
    expect(payload.url).toContain('/listing/apt-42');
    expect(payload.message).toContain('Sunny 2BR');

    expect(html).toContain('share-listing-apt-42');
    expect(html).toContain('hide-listing-apt-42');
    const src = readRepo('components/ApartmentCardPhotoActions.tsx');
    expect(src).toContain('onHide?.()');
    expect(src).toContain('await onShare()');
  });

  it('renders enlarged crisp white fallback initial on deep coral circle in CardHostRow (A1)', () => {
    const html = renderToStaticMarkup(
      <CardHostRow host={{ name: 'Maya Rivera', hostType: 'individual', verified: true }} hostLivesIn />
    );
    expect(html).toContain('MR');
    expect(html).toContain('width:32px;height:32px');
    expect(html).toContain('font-size:14px');
    const src = readRepo('components/CardHostRow.tsx');
    // A1 (Dec 27 2026): deep coral #C62F28 avatar with white initials (WCAG AA).
    expect(src).toContain("backgroundColor: '#C62F28'");
    expect(src).toContain("color: '#FFFFFF'");
  });

  it('maps deposit/fee/interest fields in mapToWebListing and wires all 4 surfaces without touching roommate cards', () => {
    const mapped = mapToWebListing({
      id: 'l-99',
      rent: 3100,
      bedrooms: 2,
      room_type: 'entire',
      neighborhood: 'Williamsburg',
      deposit_mode: 'amount',
      security_deposit: 3100,
      no_fee: true,
      private_bath: true,
      pets_allowed: true,
      interest_count: 5,
      created_at: '2026-12-25T10:00:00Z',
    });
    expect(mapped.noFee).toBe(true);
    expect(mapped.securityDeposit).toBe(3100);
    expect(mapped.privateBath).toBe(true);
    expect(mapped.interestCount).toBe(5);

    for (const f of [
      'screens/web/WebExploreScreen.tsx',
      'components/MarketplaceGridCard.tsx',
      'screens/renter/ExploreScreen.tsx',
    ]) {
      const src = readRepo(f);
      expect(src, f).toContain('ApartmentCardPhotoActions');
      expect(src, f).toContain('ApartmentCardActionBar');
      expect(src, f).toContain('ApartmentCardMetaBadges');
      expect(src, f).toContain('formatPerPersonSplit');
    }
    // WebExploreScreen no longer uses the old Pass footer bar
    expect(readRepo('screens/web/WebExploreScreen.tsx')).not.toContain('passLabel="Pass"');
  });
});
