
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { photoSwipeStep, photoWheelStep, stepPhotoIndex, PHOTO_SWIPE_THRESHOLD_PX } from '../utils/photoSwipe';
import { deckLoopCandidates, DECK_LOOP_NOTE } from '../utils/roommateSwipe';

const root = path.resolve(__dirname, '..');
const read = (f: string) => fs.readFileSync(path.join(root, f), 'utf8');

describe('roommate detail photo swipe threshold', () => {
  it('uses a 35px horizontal threshold', () => {
    expect(PHOTO_SWIPE_THRESHOLD_PX).toBe(35);
  });

  it('swipe left goes to the next photo and swipe right goes to the previous photo', () => {
    expect(photoSwipeStep(-40, 4)).toBe(1);
    expect(photoSwipeStep(40, -4)).toBe(-1);
    expect(photoSwipeStep(-35, 0)).toBe(1);
    expect(photoSwipeStep(35, 0)).toBe(-1);
  });

  it('ignores short moves and vertical scrolling', () => {
    expect(photoSwipeStep(-34, 0)).toBe(0);
    expect(photoSwipeStep(20, 2)).toBe(0);
    expect(photoSwipeStep(-60, 80)).toBe(0);
    expect(photoSwipeStep(50, 50)).toBe(0);
    expect(photoSwipeStep(0, -90)).toBe(0);
  });

  it('wraps the photo index at both ends', () => {
    expect(stepPhotoIndex(0, 1, 3)).toBe(1);
    expect(stepPhotoIndex(2, 1, 3)).toBe(0);
    expect(stepPhotoIndex(0, -1, 3)).toBe(2);
    expect(stepPhotoIndex(1, -1, 3)).toBe(0);
    expect(stepPhotoIndex(0, 1, 0)).toBe(0);
    expect(stepPhotoIndex(9, 1, 3)).toBe(0);
  });

  it('horizontal wheel follows the same threshold and ignores vertical wheel', () => {
    expect(photoWheelStep(48, 2)).toBe(1);
    expect(photoWheelStep(-48, 2)).toBe(-1);
    expect(photoWheelStep(10, 0)).toBe(0);
    expect(photoWheelStep(40, 60)).toBe(0);
  });
});

describe('photo swipe wiring on all four surfaces', () => {
  it('web roommate detail wires touch, pointer drag and horizontal wheel to the hero', () => {
    const web = read('screens/web/WebRoommateDetailScreen.tsx');
    expect(web).toContain('onTouchStart');
    expect(web).toContain('onTouchEnd');
    expect(web).toContain('onPointerDown');
    expect(web).toContain('onPointerUp');
    expect(web).toContain('onWheel');
    expect(web).toContain('photoSwipeStep');
    expect(web).toContain('testID="roommate-detail-hero"');
    expect(web).toContain("touchAction: 'pan-y'");
    expect(web).toContain('roommate-detail-prev');
    expect(web).toContain('roommate-detail-next');
    expect(web).toContain('roommate-detail-counter');
    expect(web).toContain("objectPosition: 'center 18%'");
    expect(web).toContain('stepPhotoIndex');
  });

  it('native roommate detail keeps horizontal paging and syncs the photo index after a drag', () => {
    const native = read('screens/renter/RoommatesScreen.tsx');
    const start = native.indexOf('visible={showProfileDetail}');
    const end = native.indexOf('visible={showPhotoGrid}', start);
    const detail = native.slice(start, end);
    expect(detail).toContain('horizontal');
    expect(detail).toContain('pagingEnabled');
    expect(detail).toContain('onMomentumScrollEnd');
    expect(detail).toContain('onScrollEndDrag');
    expect(detail).toContain('setCurrentPhotoIndex(idx)');
  });

  it('native photo grid supports a horizontal swipe between photos', () => {
    const native = read('screens/renter/RoommatesScreen.tsx');
    expect(native).toContain('native-roommate-photo-grid-hero');
    expect(native).toContain('photoSwipeStep(t.pageX - start.x, t.pageY - start.y)');
  });
});

describe('match percentage on roommate cards and detail', () => {
  it('web roommate card shows the match pill on the front photo', () => {
    const web = read('screens/web/WebRoommatesScreen.tsx');
    expect(web).toContain('match={c.match > 0 && c.matchKnown ? c.match : null}');
    expect(web).toContain("matchLabel={c.match > 0 && !c.matchKnown ? 'New' : undefined}");
    const shared = read('components/deck/UnifiedCards.tsx');
    expect(shared).toContain('<Top match={p.match} matchLabel={p.matchLabel} idChecked={p.idChecked} />');
    expect(shared).toContain("Math.round(Number(match)) + '% match'");
  });

  it('mobile roommate deck can show the match pill on the photo', () => {
    const deck = read('components/web/MobileRoommateDeck.tsx');
    expect(deck).toContain("testID={'mobile-roommate-match-' + card.id}");
    expect(deck).toContain('% Match');
  });

  it('native swipe card shows the match pill on the front of the photo', () => {
    const native = read('screens/renter/RoommatesScreen.tsx');
    expect(native).toContain('<SharedRoommateCard');
    expect(native).toContain('match={known ? score : null}');
    expect(native).toContain('matchConfidence');
  });

  it('roommate detail keeps a visible match badge on web and native', () => {
    const web = read('screens/web/WebRoommateDetailScreen.tsx');
    const native = read('screens/renter/RoommatesScreen.tsx');
    expect(web).toContain('testID="roommate-detail-match"');
    expect(web).toContain('{score}% {matchLabel(score)}');
    expect(native).toContain('testID="native-roommate-detail-match"');
    expect(native).toContain("Math.round(matchScore) + '% match'");
  });
});

describe('roommate swipe deck auto-loop', () => {
  const deck = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }];

  it('loops profiles the renter passed on, in deck order', () => {
    const loop = deckLoopCandidates(deck, {
      passedIds: new Set(['c', 'a']),
      likedIds: new Set(),
      blockedIds: new Set(),
    });
    expect(loop.map((c) => c.id)).toEqual(['a', 'c']);
  });

  it('keeps liked, matched and blocked profiles out of the loop', () => {
    const loop = deckLoopCandidates(deck, {
      passedIds: new Set(['a', 'b', 'c', 'd']),
      likedIds: new Set(['b']),
      matchedIds: new Set(['c']),
      blockedIds: new Set(['d']),
    });
    expect(loop.map((c) => c.id)).toEqual(['a']);
  });

  it('returns nothing when no passed profile is eligible, so the empty state stays', () => {
    expect(deckLoopCandidates(deck, { passedIds: new Set(), likedIds: new Set(['a']) })).toEqual([]);
    expect(deckLoopCandidates([], { passedIds: new Set(['a']) })).toEqual([]);
    expect(deckLoopCandidates(deck, {
      passedIds: new Set(['a', 'b']),
      likedIds: new Set(['a', 'b']),
    })).toEqual([]);
  });

  it('uses the requested loop note and wires it on web and native', () => {
    expect(DECK_LOOP_NOTE).toBe('Back to the start — reviewing profiles you passed on');
    const web = read('screens/web/WebRoommatesScreen.tsx');
    const native = read('screens/renter/RoommatesScreen.tsx');
    expect(web).toContain('deckLoopCandidates');
    expect(web).toContain('notify(DECK_LOOP_NOTE)');
    expect(native).toContain('deckLoopCandidates');
    expect(native).toContain('native-roommate-deck-loop-note');
  });
});

describe('roommate swipe chrome', () => {
  it('uses only the card deck, without list view, sorting or a view toggle, and keeps a Filters button', () => {
    const web = read('screens/web/WebRoommatesScreen.tsx');
    expect(web).toContain('<RoommateSwipeDeck');
    expect(web).not.toContain('roommate-view-toggle');
    expect(web).not.toContain('@rhome/roommate_view');
    expect(web).not.toContain('Sort by:');
    expect(web).not.toContain('Load More Roommates');
    expect(web).toContain('<DesktopDeckToolbar');
    expect(web).toContain('onOpenFilters={() => setShowAdvanced((v) => !v)}');
    expect(read('components/deck/DeckHeader.tsx')).toContain("'Filters (' + activeFilterCount + ')' : 'Filters'");
  });

  it('native roommates strip keeps Filters and drops the neighborhood, budget and move-in chips', () => {
    const native = read('screens/renter/RoommatesScreen.tsx');
    expect(native).not.toContain('<NativeDiscoverFilterStrip');
    expect(native).toContain('<RenterGroupsCompactHeader');
    expect(native).toContain('{renderCompactRoommatesHeader()}');
    expect(native).toContain('setShowFilterSheet(true)');
    expect(native).not.toContain("{ key: 'neighborhood', label: 'Neighborhood', onPress: () => setShowFilterSheet(true) }");
  });
});
