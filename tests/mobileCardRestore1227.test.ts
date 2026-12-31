import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { listingEligibleForGroup } from '../utils/wholeApartment';
import { transitForCard } from '../utils/transitFit';

const read = (p: string) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');

describe('Dec 27 mobile card restore (Errol: cards look like the old app)', () => {
  it('Group action is never offered on a single Private Room or Shared Room card', () => {
    expect(listingEligibleForGroup({ type: 'Private Room' })).toBe(false);
    expect(listingEligibleForGroup({ type: 'Shared Room' })).toBe(false);
    expect(listingEligibleForGroup({ roomType: 'room' })).toBe(false);
    expect(listingEligibleForGroup({ roomType: 'shared_room' })).toBe(false);
    expect(listingEligibleForGroup({ room_type: 'private_room', rooms_available: 3 })).toBe(false);
  });

  it('Group action is offered on whole apartments and multi-room listings with 2+ rooms open', () => {
    expect(listingEligibleForGroup({ type: 'Entire Unit' })).toBe(true);
    expect(listingEligibleForGroup({ roomType: 'entire' })).toBe(true);
    expect(listingEligibleForGroup({ listing_type: 'entire_apartment' })).toBe(true);
    expect(listingEligibleForGroup({ openRoomsCount: 2 })).toBe(true);
    expect(listingEligibleForGroup({ openRoomsCount: 1 })).toBe(false);
  });

  it('transitForCard returns subway lines for a listing with saved transit info', () => {
    const t = transitForCard({
      neighborhood: 'Williamsburg',
      transitInfo: { stops: [{ name: 'Bedford Ave (L)', type: 'subway', walkMinutes: 4, lines: ['L'] }] },
    }, {});
    expect(t.view).toBeTruthy();
    expect((t.view?.lines || []).map((x) => x.line)).toContain('L');
    expect(t.view?.stop?.walkMin).toBe(4);
  });

  it('mobile web Discover renders the rich original listing card, not the stripped compact card', () => {
    const src = read('screens/web/WebExploreScreen.tsx');
    expect(src).not.toContain('if (compactMobile) {\n              const whole');
    // Design Batch 1 (Dec 28 2026): shared A1 card with MTA bullets.
    expect(src).toContain('<A1ApartmentCard');
    expect(src).toContain('transitInfo: l.transitInfo');
    expect(src).toContain('groupSeeker && !!myGroupId && listingEligibleForGroup(l as any)');
    expect(src).toContain("compactMobile ? { width: '100%' }");
  });

  it('mobile web roommates render the shared roommate card with profile info', () => {
    const src = read('screens/web/WebRoommatesScreen.tsx');
    expect(src).toContain('if (false && mobileDeck) {');
    expect(src).toContain('<SharedRoommateCard');
    for (const needle of ['bio={!renterHostViewer ? c.bio : hostSafeText(c.bio)}', 'moveIn={c.moveInDate ? formatRoommateMoveIn(c.moveInDate) : null}', 'tags={!renterHostViewer ? renterTags(c)', 'idChecked={verificationStatuses[c.id]?.id === true}', 'location={c.neighborhood}', 'match={c.match > 0 && c.matchKnown ? c.match : null}']) {
      expect(src, needle).toContain(needle);
    }
  });

  it('native Explore defaults to the rich original list card and hides group badges on single rooms', () => {
    const explore = read('screens/renter/ExploreScreen.tsx');
    expect(explore).toContain("useState<'grid' | 'list' | 'map'>('list')");
    expect(explore).toContain('shouldShowGroupFeatures(user) && listingEligibleForGroup(item as any)');
    const grid = read('components/MarketplaceGridCard.tsx');
    expect(grid).toContain('listingEligibleForGroup');
    expect(grid).toContain('<A1ApartmentCard');
  });
});
