import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { groupMemberCount } from '../utils/groupCounts';
import { renterTabsFor } from '../utils/roleAccess';

const read = (f: string) => readFileSync(join(__dirname, '..', f), 'utf8');

describe('Groups Wave 1 (CTO-67)', () => {
  const g = read('screens/renter/GroupsScreen.tsx');
  const c = read('screens/shared/CreateGroupScreen.tsx');
  const info = read('screens/shared/GroupInfoScreen.tsx');
  it('member counts use the server count first (item 1)', () => {
    expect(groupMemberCount({ memberCount: 3, members: [] })).toBe(3);
    expect(groupMemberCount({ member_count: 2 })).toBe(2);
    expect(groupMemberCount({ members: [1, 2] })).toBe(2);
    expect(groupMemberCount(null)).toBe(0);
    expect(g).not.toContain('currentGroup.maxMembers - currentGroup.members.length');
    expect(g).toContain('fitByGroup[currentGroup.id]?.overall != null'); // group-invites-1215: discover cards (no member ids) show the score from get_group_card
  });
  it('create saves city/budget, links the listing, no client upgrade gate, no fake local group (items 2-3)', () => {
    expect(c).toContain('await linkListingToGroup(group.id, selectedListingId)');
    expect(c).toContain('city: (user as any)?.city || user?.profileData?.city || undefined');
    expect(c).not.toContain("confirmText: 'Upgrade'");
    expect(c).not.toContain("title: 'Group Created!'");
    expect(c).not.toContain('group_' + '$' + '{Date.now()}');
    expect(c).toContain('could not be invited'); // group-invites-1215: the match gets an in-app invite instead of being added directly
    expect(c).toContain('inviteToGroup(group.id, matchedUserId)');
  });
  it('free undo, no Discover Message button, no calendar in the header (items 4, 5, 10)', () => {
    expect(g).not.toContain('setShowUndoUpgradeModal(true)');
    expect(g).not.toContain("handleMessageGroup(currentGroup)");
    expect(g).not.toContain("navigate('Events', { screen: 'EventsMain' })");
    expect(g).not.toContain('AdBanner');
  });
  it('Groups hidden for whole-apartment renters (item 8)', () => {
    expect(renterTabsFor('entire_apartment')).not.toContain('Groups');
    expect(renterTabsFor('with_roommates')).toContain('Groups');
  });
  it('GroupInfo: no renter locks, no made-up invite code (item 7, part)', () => {
    expect(info).toContain('const canSeeAI = true;');
    expect(info).toContain('hasCompatibilityBreakdown: true, hasConflictDetection: true, hasAIApartmentSuggestions: true');
    expect(info).not.toContain('Math.random().toString(36)');
  });
});
