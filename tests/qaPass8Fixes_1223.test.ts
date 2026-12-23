import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { topUpsEnabled, TOP_UP_FLAGS } from '../supabase/functions/_shared/topUps';

const read = (p: string) => fs.readFileSync(path.resolve(__dirname, '..', p), 'utf8');

describe('Pass 8 QA Fixes (Dec 23, 2026)', () => {
  it('1. topUpsEnabled fails closed unless env is strictly "true"', () => {
    expect(TOP_UP_FLAGS.enabled).toBe(false);
    expect(topUpsEnabled(undefined)).toBe(false);
    expect(topUpsEnabled(null)).toBe(false);
    expect(topUpsEnabled('')).toBe(false);
    expect(topUpsEnabled('false')).toBe(false);
    expect(topUpsEnabled('FALSE')).toBe(false);
    expect(topUpsEnabled('1')).toBe(false);
    expect(topUpsEnabled('true')).toBe(true);
    expect(topUpsEnabled(' TRUE ')).toBe(true);
  });

  it('2. HostRenterSearchPrompt re-reads sessionStorage when user.id hydrates', () => {
    const src = read('components/HostRenterSearchPrompt.tsx');
    expect(src).toContain('readDismissed');
    expect(src).toContain('setDismissState({ key: dismissKey, dismissed: readDismissed(dismissKey) })');
    expect(src).toContain('const dismissChecked = !!dismissKey && dismissState.key === dismissKey;');
    expect(src).toContain('const shouldOpen = candidate && dismissChecked &&');
  });

  it('3. WebMessagesScreen filters blocked 1:1 DMs and WebChatScreen blocks composer when blocked', () => {
    const wm = read('screens/web/WebMessagesScreen.tsx');
    expect(wm).toContain('getBlockedUserIds(user.id)');
    expect(wm).toContain('const direct = directAll.filter((c) => c.isGroup || !c.participant?.id || !blockedSet.has(String(c.participant.id)));');

    const wc = read('screens/web/WebChatScreen.tsx');
    expect(wc).toContain('isUserBlocked(user.id, foundConv.participant.id)');
    expect(wc).toContain('if (!user?.id || !matchId || sending || isBlocked) return;');
    expect(wc).toContain('testID="chat-blocked-banner"');
    expect(wc).toContain('You blocked this user. Unblock them in Settings → Blocked users to send messages.');
  });

  it('4. WebGroupsScreen prompts on declined invite and WebGroupInfoScreen/WebGroupInvitesAdmin deduplicates active members', () => {
    const svc = read('services/groupInviteService.ts');
    expect(svc).toContain('export async function listMyDeclinedInviteGroupIds');
    expect(svc).toContain(".eq('status', 'declined')");

    const wg = read('screens/web/WebGroupsScreen.tsx');
    expect(wg).toContain('listMyDeclinedInviteGroupIds(user.id)');
    expect(wg).toContain('if (declinedGroupIds.has(g.id))');
    expect(wg).toContain('confirmAction(');

    const gi = read('screens/web/_groupInvite.tsx');
    expect(gi).toContain('activeMemberIds = []');
    expect(gi).toContain('const visibleInvites = invites.filter((iv) => !memberSet.has(iv.invitee_id));');

    const info = read('screens/web/WebGroupInfoScreen.tsx');
    expect(info).toContain('activeMemberIds={(details.members || []).map((m: any) => m.id).filter(Boolean)}');
  });

  it('5. WebChatScreen renders rich WebGroupInviteCard for group_invite messages', () => {
    const wc = read('screens/web/WebChatScreen.tsx');
    expect(wc).toContain("import { WebGroupInviteCard } from './_groupInvite';");
    expect(wc).toContain("m.message_type === 'group_invite' && m.metadata?.inviteId && !chatGroupId");
    expect(wc).toContain('<WebGroupInviteCard');
    expect(wc).toContain('getInviteStatuses(ids)');
    expect(wc).toContain('supersededInviteCardIds');
  });

  it('6. WebBillingHistoryScreen renders a persistent inline alert banner on portal errors', () => {
    const bill = read('screens/web/WebBillingHistoryScreen.tsx');
    expect(bill).toContain('const [portalError, setPortalError] = useState<string | null>(null);');
    expect(bill).toContain('accessibilityRole="alert"');
    expect(bill).toContain('testID="billing-portal-error"');
    expect(bill).toContain('setPortalError(msg);');
  });

  it('7. WebRequestJoinGroupScreen shows honest copy instead of "Group not found" when closed/non-preformed', () => {
    const req = read('screens/web/WebRequestJoinGroupScreen.tsx');
    expect(req).toContain("This group isn't open to join requests — ask a member for an invite code or link.");
    expect(req).toContain('Back to Groups');
    expect(req).not.toContain("'Group not found'");
  });

  it('8. WebMessagesScreen uses responsive single-pane mode below 768px with overflow protection', () => {
    const wm = read('screens/web/WebMessagesScreen.tsx');
    expect(wm).toContain('useWindowDimensions');
    expect(wm).toContain('const isNarrow = width < 768;');
    expect(wm).toContain('mobileShowChat');
    expect(wm).toContain("overflow: 'hidden'");
    expect(wm).toContain('listNarrow');
    expect(wm).toContain('chatNarrow');
  });

  it('9. activityFeedService keeps interest_received/super_interest_received out of matches tab', () => {
    const af = read('services/activityFeedService.ts');
    const matchesLine = af.split('\n').find((l) => l.includes('matches: [')) || '';
    expect(matchesLine).toContain("'new_match'");
    expect(matchesLine).not.toContain('interest_received');
    expect(matchesLine).not.toContain('super_interest_received');
    expect(af).toContain("'group_declined'");
  });

  it('10. Polish checks: WhoLikedMe photo, Verification IG clear, Roommates Like minWidth, GroupMatches title', () => {
    expect(read('screens/web/WebWhoLikedMeScreen.tsx')).toContain('<PrivateImage');
    expect(read('screens/web/WebVerificationScreen.tsx')).toContain('instagram_handle: null, instagram_verified: false');
    expect(read('screens/web/WebRoommatesScreen.tsx')).toContain('flex: 1, minWidth: 0');
    expect(read('screens/web/WebGroupMatchesScreen.tsx')).toContain('title: g.name ||');
  });
});
