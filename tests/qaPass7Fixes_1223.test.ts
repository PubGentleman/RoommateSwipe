import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { mapNotificationToFeedEvent } from '../services/activityFeedService';

const read = (p: string) => fs.readFileSync(path.resolve(__dirname, '..', p), 'utf8');

describe('Pass 7 QA Fixes (Dec 23, 2026)', () => {
  it('1. delete-account trigger migration fixes new.user_id -> new.id', () => {
    const sql = read('supabase/migrations/20261223152912_fix_glm_trg_users_id.sql');
    expect(sql).toContain('gm.user_id = new.id');
    expect(sql).toContain('li.host_id = new.id');
    expect(sql).not.toMatch(/gm\.user_id = new\.user_id|li\.host_id = new\.user_id/);
  });

  it('2. profiles.instagram_verified migration grants SELECT only (not UPDATE)', () => {
    const sql = read('supabase/migrations/20261223152913_grant_select_profiles_instagram_verified.sql');
    expect(sql).toMatch(/GRANT SELECT \(instagram_verified\) ON public\.profiles TO authenticated/i);
    expect(sql).not.toMatch(/GRANT UPDATE|GRANT ALL/i);
  });

  it('3. preformed group preview RPC exposes no invite_code or group_lead_id and revokes anon/public', () => {
    const sql = read('supabase/migrations/20261223152915_preformed_group_preview_rpc.sql').replace(/--.*$/gm, '');
    expect(sql).toContain('get_preformed_group_preview');
    expect(sql).toContain('open_to_requests, false) = true');
    expect(sql).not.toMatch(/\binvite_code\b|\bgroup_lead_id\b/);
    expect(sql).toMatch(/REVOKE ALL .* FROM public, anon/i);
    expect(read('services/preformedGroupService.ts')).toContain("rpc('get_preformed_group_preview'");
  });

  it('4. PrivateImage skips createSignedUrls while profile-photos is public', () => {
    const src = read('components/PrivateImage.tsx');
    expect(src).toContain('if (!PROFILE_PHOTOS_PRIVATE) { setSigned(null); return; }');
  });

  it('5. WebMyListingsScreen uses setListings (no undefined setItems or settleItems)', () => {
    const src = read('screens/web/WebMyListingsScreen.tsx');
    expect(src).not.toMatch(/\bsetItems\b|\bsettleItems\b/);
    expect(src).toContain('setListings((prev)');
  });

  it('6. WebApartmentGroupScreen imports getMyGroups (not nonexistent getUserGroups)', () => {
    const src = read('screens/web/WebApartmentGroupScreen.tsx');
    expect(src).not.toContain('getUserGroups');
    expect(src).toContain("import { getMyGroups } from '../../services/groupService'");
  });

  it('7. reviewService selects display_name only (no users.name or last-name full_name leak)', () => {
    const src = read('services/reviewService.ts');
    expect(src).not.toMatch(/\.select\('id, name'\)/);
    expect(src).toContain(".select('id, display_name')");
    expect(src).not.toMatch(/full_name/);
    expect(src).not.toMatch(/\[\w+\.id, \w+\.name\]/);
  });

  it('8. WebHostInquiriesScreen elevates toolbar stacking context above inquiry cards', () => {
    const src = read('screens/web/WebHostInquiriesScreen.tsx');
    expect(src).toContain('<Modal visible={showListingPicker} transparent');
    expect(src).toContain('<Modal visible={filtersOpen} transparent');
  });

  it('9. Free tier normalization in AuthContext, WebSettingsScreen, and WebManageSubscriptionScreen', () => {
    expect(read('contexts/AuthContext.tsx')).toContain("!(subscription.plan === 'basic' && !subscription?.stripe_subscription_id)");
    expect(read('screens/web/WebSettingsScreen.tsx')).toContain("!(pl === 'basic' && !sub?.stripeSubscriptionId && !sub?.stripe_subscription_id)");
    const ms = read('screens/web/WebManageSubscriptionScreen.tsx');
    expect(ms).toContain("const isFreePlan = !sub?.stripe_subscription_id && (!rawPlan || rawPlan === 'free' || rawPlan === 'basic');");
    expect(ms).toContain("const plan = isFreePlan ? 'Free' : String(rawPlan);");
    expect(ms).toContain('{!isFreePlan ? (');
  });

  it('10. WebWhoLikedMe / sidebarService excludes already-matched senders from likedYou', () => {
    const src = read('services/sidebarService.ts');
    expect(src).toContain("eq('status', 'matched')");
    expect(src).toContain('const unmatched =');
    expect(src).toContain('return countLikedYou(unmatched);');
  });

  it('11. activityFeedService maps notifications into FeedEvent items for fallback', () => {
    const matchEv = mapNotificationToFeedEvent({
      id: 'n1', user_id: 'u1', type: 'match', title: 'New Match!', body: 'Hi', data: { matchId: 'm1' }, read: false, created_at: '2026-12-23T00:00:00Z',
    });
    expect(matchEv.id).toBe('notif:n1');
    expect(matchEv.eventType).toBe('new_match');
    expect(matchEv.actionUrl).toBe('/match/m1');

    const groupEv = mapNotificationToFeedEvent({
      id: 'n2', user_id: 'u1', type: 'group_invite', title: 'Group invite', body: 'Join', data: { groupId: 'g1' }, read: true, created_at: '2026-12-23T00:00:00Z',
    });
    expect(groupEv.eventType).toBe('group_invite');
    expect(groupEv.actionUrl).toBe('/group/g1/info');
  });

  it('12. WebAcceptGroupInviteScreen surfaces inline already-member error + WebGroupsScreen checks declined invite', () => {
    const accept = read('screens/web/WebAcceptGroupInviteScreen.tsx');
    expect(accept).toContain("already in this group");
    expect(accept).toContain("Open my groups");
    expect(accept).toContain('accessibilityRole="alert"');
    const groups = read('screens/web/WebGroupsScreen.tsx');
    expect(groups).toContain('declinedGroupIds.has(g.id)');
    expect(groups).toContain('Join anyway?');
  });

  it('13. Outgoing GroupInviteCard replaces "Invited you to join" for sender', () => {
    const src = read('screens/web/_groupInvite.tsx');
    expect(src).toContain('You sent an invite to join');
    expect(src).toContain('!isInvitee && isInviter');
  });

  it('14. Route aliases cover /forgot-password, /WebExplore, and bare /JoinTeam', () => {
    const app = read('App.tsx');
    expect(app).toContain("'/forgot-password': '/WebForgotPassword'");
    expect(app).toContain("'/webexplore': '/explore'");
    expect(app).toContain("'/jointeam': '/team/join/invalid'");
  });

  it('15. WebBackgroundCheckScreen removes stale Plaid copy and shows friendly unavailable error', () => {
    const screen = read('screens/web/WebBackgroundCheckScreen.tsx');
    expect(screen).not.toMatch(/Powered by Plaid|with Plaid/i);
    expect(screen).toContain('startError');
    const svc = read('services/backgroundCheckService.ts');
    expect(svc).toContain('ID verification is temporarily unavailable.');
  });

  it('16. WebPrivacySecurityScreen shows persistent inline error on delete failure', () => {
    const src = read('screens/web/WebPrivacySecurityScreen.tsx');
    expect(src).toContain('setActionError(msg)');
    expect(src).toContain('accessibilityRole="alert"');
  });

  it('17. WebSignUpScreen shows inline form error banner instead of window.alert fallback', () => {
    const src = read('screens/web/WebSignUpScreen.tsx');
    expect(src).toContain('setFormError(problem)');
    expect(src).toContain("setFormError(formatAuthErrorMessage(e, SIGNUP_BUSY_MESSAGE))");
    expect(src).toContain('accessibilityRole="alert"');
  });

  it('18. WebExploreScreen syncs Pet Friendly and No Fee quick chips on Filters apply', () => {
    const src = read('screens/web/WebExploreScreen.tsx');
    // 08-filters (Dec 29): quick chips removed; No fee dropped by Errol. Pets is the Pets OK control.
    expect(src).toContain('<PlacesFiltersPanel');
    expect(src).toContain('setFiltersOpen(false);');
  });

  it('19. HostRenterSearchPrompt persists web dismissal in sessionStorage', () => {
    const src = read('components/HostRenterSearchPrompt.tsx');
    expect(src).toContain('rhome.host_renter_search_dismissed.');
    expect(src).toContain('sessionStorage.setItem');
  });

  it('20. WebGroupOutreachScreen omits "? members · ? BR" placeholders', () => {
    const src = read('screens/web/WebGroupOutreachScreen.tsx');
    expect(src).not.toContain("memberCount || '?'} members");
    expect(src).not.toContain("g.bedrooms ?? '?'} BR");
  });
});
