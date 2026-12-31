import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { formatFriendlyMoveInDate } from '../utils/dateUtils';
import { formatMoveInMonth, formatMoveInDisplay } from '../utils/groupInvite';
import { RECEIVED_INTEREST_ACTIONS, countLikedYou } from '../utils/sidebarStats';
import { roomsTotalText, roomsRangeText, roomListingChipLabel, type ListingRoom } from '../utils/roomsForRent';
import { reviewRentNote } from '../utils/roomFlow';
import { formatProfileLocation } from '../utils/displayName';

const ROOT = join(__dirname, '..');
const src = (rel: string) => readFileSync(join(ROOT, rel), 'utf8');

const mkRoom = (over: Partial<ListingRoom>): ListingRoom => ({
  id: 'r1',
  listing_id: 'l1',
  position: 1,
  label: 'Room A',
  rent: 1450,
  size_sqft: null,
  notes: null,
  private_bath: false,
  available_date: '2027-03-01',
  photo_urls: [],
  status: 'open',
  ...over,
});

describe('QA Polish Batch (Dec 23, 2026)', () => {
  it('1. WebNotificationsScreen uses theme colors instead of hardcoded #fff on empty state and icon circle', () => {
    const code = src('screens/web/WebNotificationsScreen.tsx');
    expect(code).not.toContain("backgroundColor: '#fff'");
    expect(code).toContain("backgroundColor: '#FFFFFF'");
    expect(code).toContain("backgroundColor: unread ? '#FFE9E6' : '#F2F3F5'");
  });

  it('2. THIS WEEK likedYou and /WebWhoLikedMe share RECEIVED_INTEREST_ACTIONS and harden error handling', () => {
    expect([...RECEIVED_INTEREST_ACTIONS]).toEqual(['like', 'super_interest']);
    expect(countLikedYou([
      { action: 'like' },
      { action: 'super_interest' },
      { action: 'pass' },
    ])).toBe(2);

    const discover = src('services/discoverService.ts');
    const sidebar = src('services/sidebarService.ts');
    const whoLiked = src('screens/web/WebWhoLikedMeScreen.tsx');
    expect(discover).toContain('RECEIVED_INTEREST_ACTIONS');
    expect(discover).toContain('fallback');
    expect(sidebar).toContain('RECEIVED_INTEREST_ACTIONS');
    expect(whoLiked).toContain('setLoadError');
    expect(whoLiked).toContain('rememberRenterWeek');
  });

  it('3. Date formatting: parseLocalDate friendly dates avoid UTC-5 shift and show day on invite cards', () => {
    expect(formatFriendlyMoveInDate('2027-03-01')).toBe('Mar 1, 2027');
    expect(formatFriendlyMoveInDate('2027-03-01', { includeYear: false })).toBe('Mar 1');
    expect(formatFriendlyMoveInDate('2027-03')).toBe('Mar 2027');
    expect(formatFriendlyMoveInDate('flexible')).toBe('Flexible');
    expect(formatFriendlyMoveInDate('asap')).toBe('ASAP');
    expect(formatFriendlyMoveInDate('')).toBeNull();

    // Keep formatMoveInMonth unchanged for existing contract
    expect(formatMoveInMonth('2027-03-01')).toBe('Mar 2027');
    // Invite card display includes the day when full ISO date is present
    expect(formatMoveInDisplay('2027-03-01')).toBe('Mar 1, 2027');
    expect(formatMoveInDisplay('2027-03')).toBe('Mar 2027');

    expect(src('screens/web/WebRoommateDetailScreen.tsx')).toContain('formatFriendlyMoveInDate');
    expect(src('screens/web/WebGroupSetupScreen.tsx')).toContain('formatFriendlyMoveInDate');
    expect(src('screens/web/_groupInvite.tsx')).toContain('formatMoveInDisplay');
    expect(src('components/GroupInviteNative.tsx')).toContain('formatMoveInDisplay');
  });

  it('4a. Multi-room total and unequal room rent range avoid misleading averages', () => {
    const rooms = [
      mkRoom({ id: 'r1', position: 1, label: 'Room A', rent: 1450 }),
      mkRoom({ id: 'r2', position: 2, label: 'Room B', rent: 1650 }),
    ];
    expect(roomsTotalText(rooms)).toBe('$3,100/mo total');
    expect(roomsTotalText([rooms[0]])).toBeNull();
    expect(roomsTotalText([
      mkRoom({ id: 'r1', rent: 1450, status: 'rented' }),
      mkRoom({ id: 'r2', rent: 1650, status: 'open' }),
    ])).toBeNull(); // only 1 open room left

    expect(roomsRangeText([1450, 1650])).toBe('$1,450–$1,650/mo');
    expect(roomsRangeText([1500, 1500])).toBe('$1,500/mo');

    const unequalNote = reviewRentNote(
      { bedrooms: 2, hostLivesIn: false, existingRoommates: 0 },
      3100,
      { roomRents: [1450, 1650] },
    );
    expect(unequalNote).toBe('$1,450–$1,650/mo · $3,100 total for 2 open rooms');
    expect(unequalNote).not.toContain('≈');

    const equalNote = reviewRentNote(
      { bedrooms: 2, hostLivesIn: false, existingRoommates: 0 },
      3000,
      { roomRents: [1500, 1500] },
    );
    expect(equalNote).toBe('$1,500/mo each · $3,000 total for 2 open rooms');

    expect(src('screens/web/WebListingDetailScreen.tsx')).toContain('roomsTotalText');
    expect(src('screens/web/WebCreateListingScreen.tsx')).toContain('roomsRangeText');
  });

  it('4b. Rented room badges include room label and avoid vague "Room"', () => {
    const allRented = roomListingChipLabel({
      roomType: 'room',
      rooms: [mkRoom({ status: 'rented' }), mkRoom({ id: 'r2', status: 'rented' })],
    });
    expect(allRented.label).toBe('All rented');

    const oneOpenOfTwo = roomListingChipLabel({
      roomType: 'room',
      rooms: [
        mkRoom({ id: 'r1', label: 'Room A', status: 'rented' }),
        mkRoom({ id: 'r2', label: 'Room B', status: 'open' }),
      ],
    });
    expect(oneOpenOfTwo.label).toBe('Room B open');

    const twoOpen = roomListingChipLabel({ roomType: 'room', openRoomsCount: 2 });
    expect(twoOpen.label).toBe('2 rooms');

    expect(src('components/rooms/RoomsList.tsx')).toContain('· Rented');
    expect(src('components/rooms/RoomsManager.tsx')).toContain('>Rented<');
    expect(src('screens/web/host/_listingCard.tsx')).toContain('roomListingChipLabel');
  });

  it('4c. Host listing detail renders WebWalkScoreRow & SubwayLineBadge instead of bare transit emoji', () => {
    const code = src('screens/web/WebHostListingDetailScreen.tsx');
    expect(code).toContain('WebWalkScoreRow');
    expect(code).toContain('SubwayLineBadge');
    expect(code).not.toContain('🚇');
  });

  it('4d. Profile location helper strips redundant trailing city', () => {
    expect(formatProfileLocation(['New York'], undefined, 'New York')).toBe('New York');
    expect(formatProfileLocation(['Williamsburg', 'New York'], undefined, 'New York')).toBe('Williamsburg, New York');
    expect(formatProfileLocation(['Williamsburg, New York'], undefined, 'New York')).toBe('Williamsburg, New York');
    expect(formatProfileLocation([], '', 'New York')).toBe('New York');
    expect(formatProfileLocation(['Astoria'], undefined, 'New York')).toBe('Astoria, New York');
    expect(src('components/profile/D3ProfileAndSettingsView.tsx')).toContain('formatProfileLocation');
  });

  it('5. Sidebar refresh, Explore a11y/modal, WebChat placeholder/beforeunload, Dashboard label, MyGroup invites, InviteRoommates avatar', () => {
    const webInq = src('screens/web/WebHostInquiriesScreen.tsx');
    const nativeInq = src('screens/host/HostInquiriesScreen.tsx');
    expect((webInq.match(/notifySidebarRefresh\(\)/g) || []).length).toBeGreaterThanOrEqual(2);
    expect((nativeInq.match(/notifySidebarRefresh\(\)/g) || []).length).toBeGreaterThanOrEqual(2);

    const explore = src('screens/web/WebExploreScreen.tsx');
    expect(explore).toContain("'aria-pressed': !!active");
    expect(explore).toContain('accessibilityState={active !== undefined ? { selected: !!active } : undefined}');
    expect(explore).toContain('animationType="none"');

    const chat = src('screens/web/WebChatScreen.tsx');
    expect(chat).toContain('const nameReady = !loading || !!conv?.participant;');
    expect(chat).toContain('beforeunload');

    expect(src('screens/web/WebHostDashboardScreen.tsx')).toContain('<HostDashboardD3');
    const dash = src('components/host/HostDashboardD3.tsx');
    expect(dash).toContain('Setup · {setupChecklist.completedCount} of {setupChecklist.totalSteps} complete');
    expect(dash).toContain('computeHostSetupChecklist(user, listings.map((l) => l.raw))');
    expect(dash).not.toContain('Listing setup & tips');
    expect(dash).not.toContain('Setup progress ·');

    const myGroup = src('screens/web/WebMyGroupScreen.tsx');
    expect(myGroup).toContain('listGroupInvites');
    expect(myGroup).toContain('my-group-pending-invites');

    const inviteRm = src('screens/web/WebInviteRoommatesScreen.tsx');
    expect(inviteRm).toContain('safeInitials(m.name)');
    expect(inviteRm).toContain('<Avatar initials={safeInitials(m.name)}');

    const sidebarPanel = src('components/web/SidebarPanel.tsx');
    expect(sidebarPanel).toContain('peekHostWeekCache(user.id)');
    expect(sidebarPanel).toContain('if (existingRenter)');
  });
});
