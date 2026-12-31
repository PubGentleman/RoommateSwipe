/**
 * Designer A1 (Apartment Card, "Clean Marketplace") and R1 (Roommate Card, "Clean Profile"), Dec 27 2026.
 * Verifies the D3 tokens, WCAG AA contrast, 14px type floor / 44px tap targets, and that no existing card element was dropped.
 */
import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import fs from 'node:fs';
import path from 'node:path';

vi.mock('expo-image', () => ({ Image: (props: any) => React.createElement('img', { src: props.source?.uri ?? '' }) }));
vi.mock('@expo/vector-icons', () => import('./mocks/vectorIcons'));
vi.mock('react-native-svg', () => import('./mocks/svg'));

import { CARD_A1R1, factChipIcon, roommateTagIcon } from '../theme/cardDesignA1R1';
import { ApartmentCardActionBar } from '../components/ApartmentCardActionBar';
import { ApartmentCardMetaBadges } from '../components/ApartmentCardMetaBadges';
import { ApartmentCardPhotoActions } from '../components/ApartmentCardPhotoActions';
import { CardHostRow } from '../components/CardHostRow';
import { CardPhotoCarousel } from '../components/CardPhotoCarousel';

const root = path.resolve(__dirname, '..');
const read = (f: string) => fs.readFileSync(path.join(root, f), 'utf8');

function lum(hex: string): number {
  const h = hex.replace('#', '');
  const c = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
function contrast(a: string, b: string): number {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

describe('A1/R1 D3 tokens', () => {
  it('uses the D3 light palette and 16px card radius', () => {
    expect(CARD_A1R1.canvas).toBe('#F2F3F5');
    expect(CARD_A1R1.surface).toBe('#FFFFFF');
    expect(CARD_A1R1.hairline).toBe('#E4E6EB');
    expect(CARD_A1R1.ink).toBe('#111111');
    expect(CARD_A1R1.coral).toBe('#FF5A4A');
    expect(CARD_A1R1.onCoral).toBe('#111111');
    expect(CARD_A1R1.coralText).toBe('#C62F28');
    expect(CARD_A1R1.radius).toBe(16);
    expect(CARD_A1R1.minText).toBe(14);
    expect(CARD_A1R1.tapTarget).toBe(44);
  });

  it('maps fact and roommate tag labels to icons without dropping labels', () => {
    expect(factChipIcon('12-mo lease')).toBe('calendar');
    expect(factChipIcon('Utilities incl.')).toBe('zap');
    expect(factChipIcon('Elevator')).toBe('arrow-up');
    expect(roommateTagIcon('Wants: Bushwick, Bed-Stuy')).toBe('map-pin');
    expect(roommateTagIcon('Cleanliness: Very tidy')).toBe('star');
    expect(roommateTagIcon('Pets: Yes')).toBe('heart');
  });
});

describe('A1/R1 WCAG AA contrast', () => {
  it('Interested uses #111111 ink on #FF5A4A (>= 4.5:1), never white on coral', () => {
    expect(contrast('#111111', '#FF5A4A')).toBeGreaterThanOrEqual(4.5);
    expect(contrast('#FFFFFF', '#FF5A4A')).toBeLessThan(4.5);
    const html = renderToStaticMarkup(
      React.createElement(ApartmentCardActionBar, { saved: false, onSave: () => {}, onInterested: () => {}, onSuper: () => {} }),
    );
    expect(html).toContain('Interested');
    expect(html).not.toMatch(/color:\s*(#FFFFFF|rgb\(255,\s*255,\s*255\)|white)/i);
    const src = read('components/ApartmentCardActionBar.tsx');
    expect(src).toContain("color={interested ? interestedActiveInk : '#111111'}");
    expect(src).toContain("color: interested ? interestedActiveInk : '#111111'");
  });

  it('deep coral text and host initials pass AA on light surfaces', () => {
    expect(contrast('#C62F28', '#FFFFFF')).toBeGreaterThanOrEqual(4.5);
    expect(contrast('#C62F28', '#FFF0EE')).toBeGreaterThanOrEqual(4.5);
    expect(contrast('#FFFFFF', '#C62F28')).toBeGreaterThanOrEqual(4.5);
    expect(contrast('#166534', '#F8F9FA')).toBeGreaterThanOrEqual(4.5);
    expect(contrast('#7A4100', '#FFF8EB')).toBeGreaterThanOrEqual(4.5);
    expect(contrast('#111111', '#FFB000')).toBeGreaterThanOrEqual(4.5);
    const host = renderToStaticMarkup(React.createElement(CardHostRow, { host: { name: 'Maya Rivera', hostType: 'individual' } as any }));
    expect(host).toContain('MR');
    expect(read('components/CardHostRow.tsx')).toContain("initials: { backgroundColor: '#C62F28'");
  });
});

describe('A1 apartment card elements kept and restyled', () => {
  it('action bar keeps Save / Interested / Super with 44px+ targets and 14px+ labels', () => {
    const html = renderToStaticMarkup(
      React.createElement(ApartmentCardActionBar, { saved: true, interested: true, compact: true, onSave: () => {}, onInterested: () => {}, onSuper: () => {} }),
    );
    for (const t of ['Saved', 'Interested ✓', 'Super']) expect(html).toContain(t);
    const src = read('components/ApartmentCardActionBar.tsx');
    expect(src).toMatch(/minHeight: 46/);
    expect(src).toMatch(/minHeight: 44/);
    expect(src).toMatch(/borderRadius: 12/);
    expect(src).not.toMatch(/fontSize: 1[0-3](\.5)?,/);
  });

  it('meta badges keep upfront cost, freshness, interest count and dealbreaker icons in the A1 deal strip + icon flow', () => {
    const html = renderToStaticMarkup(
      React.createElement(ApartmentCardMetaBadges, {
        upfrontCostTag: 'No Fee · 1st + 1 mo deposit',
        freshnessBadge: 'Listed 2d ago',
        interestCount: 5,
        dealbreakers: [
          { key: 'laundry', label: 'In-unit laundry', icon: 'wind' },
          { key: 'pets', label: 'Pets OK', icon: 'heart' },
        ] as any,
        testIDPrefix: 'card-meta-x',
      }),
    );
    for (const t of ['No Fee · 1st + 1 mo deposit', 'Listed 2d ago', '5 people interested', 'In-unit laundry', 'Pets OK', 'card-meta-x-upfront', 'card-meta-x-freshness', 'card-meta-x-interest-count', 'card-meta-x-dealbreakers', 'card-meta-x-deal-strip']) {
      expect(html, t).toContain(t);
    }
    expect(read('components/ApartmentCardMetaBadges.tsx')).not.toMatch(/fontSize: (10\.5|11|12|13),/);
  });

  it('photo actions are 44px and carousel arrows are 44px with a 14px 1/N counter', () => {
    const actions = renderToStaticMarkup(
      React.createElement(ApartmentCardPhotoActions, { listingId: 'a1', compact: true, onHide: () => {} }),
    );
    expect(actions).toContain('Share listing');
    expect(actions).toContain('Hide listing');
    expect(actions).toMatch(/width:\s*44px/);
    const car = renderToStaticMarkup(
      React.createElement(CardPhotoCarousel, { photos: ['a.jpg', 'b.jpg', 'c.jpg'], compact: true }),
    );
    expect(car).toContain('1/3');
    expect(car).toMatch(/width:\s*44px/);
    expect(read('components/CardPhotoCarousel.tsx')).toContain("counterText: { color: '#FFFFFF', fontSize: 14");
  });

  it('web Places card uses the Design Batch 1 A1 card', () => {
    const src = read('screens/web/WebExploreScreen.tsx');
    expect(src).not.toContain('<View style={s.cardTagBar}>');
    for (const needle of ['<A1ApartmentCard', '<FitReasonLine', 'group-shortlist-btn-', 'Add to group shortlist', 'On group shortlist']) expect(src, needle).toContain(needle);
    const card = read('components/listingDetail/A1ApartmentCard.tsx');
    for (const needle of ['BOOSTED', 'photo-carousel', 'card-per-person-', 'card-line-price', 'card-line-specs', 'card-line-address', 'card-action-strip', 'card-subway-bullets']) expect(card, needle).toContain(needle);
    expect(card).toMatch(/price: \{ \.\.\.DISPLAY, fontSize: 22/);
  });

  it('native MarketplaceGridCard separates elevation from overflow clipping', () => {
    const src = read('components/MarketplaceGridCard.tsx');
    expect(src).toContain('<A1ApartmentCard');
    expect(src).toContain('marketplace-shortlist-btn-');
    const card = read('components/listingDetail/A1ApartmentCard.tsx');
    expect(card).toMatch(/outer: \{ borderRadius: 16, minWidth: 0, \.\.\.APT_D3_CARD_SHADOW \}/);
    expect(card).toMatch(/inner: \{[^}]*overflow: 'hidden'/);
  });

  it('native list card (ExploreScreen) uses the shared A1 card', () => {
    const src = read('screens/renter/ExploreScreen.tsx');
    for (const needle of ['<A1ApartmentCard', 'explore-card-save-', 'explore-card-tour-', 'explore-card-interested-']) {
      expect(src, needle).toContain(needle);
    }
    expect(src).not.toContain("fontSize: 11, fontWeight: '700', color: '#FFFFFF' }}>{split.label}");
  });
});

describe('R1 roommate card elements kept and restyled', () => {
  it('web roommate deck keeps the shared card and action testIDs', () => {
    const src = read('screens/web/WebRoommatesScreen.tsx');
    for (const needle of [
      "testID={'roommate-card-' + c.id}", "testID: 'roommate-shortlist-' + c.id",
      'idChecked={verificationStatuses[c.id]?.id === true}', 'moveIn={c.moveInDate ? formatRoommateMoveIn(c.moveInDate) : null}',
      'bio={!renterHostViewer ? c.bio : hostSafeText(c.bio)}', 'tags={!renterHostViewer ? renterTags(c)',
      'Also hosting', '<RoommateSwipeDeck', "testID={`why-panel-${piCard?.id ?? 'none'}`}", '<ReportBlockSheet',
    ]) expect(src, needle).toContain(needle);
    expect(src).not.toContain('roommate-view-toggle');
    expect(src).not.toContain('Interested ✓');
    const shared = read('components/deck/SharedDeckCard.tsx');
    for (const action of ['pass', 'undo', 'super', 'like']) expect(shared).toContain("testIDPrefix + '-" + action + "-btn'");
  });

  it('keeps the existing attribute chip wiring unchanged', () => {
    const src = read('screens/web/WebRoommatesScreen.tsx');
    expect(src).toContain('gender: c.genderLabel || null');
    expect(src).toContain('<SharedRoommateCard');
  });

  it('native roommate swipe card uses the single Undo / Pass / Super Like / Connect bar and lifts card text to the 14px floor', () => {
    const src = read('screens/renter/RoommatesScreen.tsx');
    for (const needle of ['<SharedDeckActionRow', 'rowTestID="native-roommate-actions"', '<SharedRoommateCard', 'deck-also-hosting']) {
      expect(src, needle).toContain(needle);
    }
    for (const k of ['cardJob', 'cardBio', 'tagDarkText', 'photoCountPillText']) {
      const i = src.indexOf('\n  ' + k + ': {');
      expect(i, k).toBeGreaterThan(0);
      const blk = src.slice(i, src.indexOf('}', i + 4));
      const m = blk.match(/fontSize: ([0-9.]+)/);
      expect(m, k).toBeTruthy();
      expect(Number(m![1]), k).toBeGreaterThanOrEqual(14);
    }
  });

  it('mobile roommate deck keeps Pass / Save / Connect', () => {
    const src = read('components/web/MobileRoommateDeck.tsx');
    for (const needle of ['mobile-roommate-pass', 'mobile-roommate-save', 'mobile-roommate-connect']) expect(src).toContain(needle);
  });
});
