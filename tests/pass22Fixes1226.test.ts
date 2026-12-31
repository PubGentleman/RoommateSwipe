import { readBatch8, batch8Target } from './helpers/batch8Source';
/** Pass 22: full-app QA fixes (Tracks 1-3). */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { smokingAnswered } from '../utils/smokingAnswered';
import { canAccessRoute } from '../utils/roleAccess';

const read = readBatch8;

describe('P2-1 mobile /explore scroll', () => {
  it('Discover scrolls header + listings together on phones (<768)', () => {
    const s = read('screens/web/WebDiscoverScreen.tsx');
    expect(s).toContain('width < 768');
    expect(s).toContain('testID="discover-mobile-scroll"');
    expect(s).toContain('contentFlow');
  });
  it('embedded mobile Explore renders the listing grid as a flowing block, not a squeezed inner scroller', () => {
    const s = read('screens/web/WebExploreScreen.tsx');
    expect(s).toContain('const mobileFlow = embedded && width < 768');
    expect(s).toContain('<ListingScroll mobileFlow={flowLayout}');
    expect(s).toContain('testID="explore-mobile-flow"');
    expect(s).toContain("layoutFlow: { flexGrow: 0, flexShrink: 0");
  });
});

describe('P2-2 roommate detail smoking default', () => {
  it('default false without a dealbreaker is unanswered', () => {
    expect(smokingAnswered(false, null)).toBe(false);
    expect(smokingAnswered(false, [])).toBe(false);
    expect(smokingAnswered('no', ['pets'])).toBe(false);
  });
  it('negative smoking backed by a no-smoking dealbreaker is answered; yes is answered', () => {
    expect(smokingAnswered(false, ['No smoking'])).toBe(true);
    expect(smokingAnswered(true, null)).toBe(true);
    expect(smokingAnswered('yes', null)).toBe(true);
  });
  it('lifestyle row and smoking insight use the answered check', () => {
    const s = read('screens/web/WebRoommateDetailScreen.tsx');
    expect(s).toContain('smokingAnswered(profile.smoking, profile.dealbreakers)');
    expect(s).toContain("c.key !== 'smoking' || smokingComparable");
    expect(s).not.toMatch(/if \(profile\?\.smoking != null\) \{/);
  });
});

describe('P2-3 signed-out listing share link', () => {
  it('getListing uses public columns when there is no session and maybeSingle for missing rows', () => {
    const s = read('services/listingService.ts');
    const i = s.indexOf('export async function getListing(');
    const body = s.slice(i, i + 900);
    expect(body).toContain('hasSignedInSession');
    expect(body).toContain('getListingPublic(id)');
    expect(body).toContain('.maybeSingle()');
    expect(body).not.toContain('.single()');
  });
  it('own-profile RPCs are skipped without a session', () => {
    const s = read('lib/publicColumns.ts');
    expect(s).toMatch(/fetchMyProfileRow[\s\S]{0,200}currentUserId\(\)/);
    expect(s).toMatch(/fetchMyUserRow[\s\S]{0,200}currentUserId\(\)/);
  });
  it('host summary skips the users table when signed out', () => {
    const s = read('services/listingInquiryService.ts');
    const i = s.indexOf('export async function fetchHostSummary');
    expect(s.slice(i, i + 500)).toContain('if (!sess?.session?.user?.id) return null;');
  });
});

describe('P2-4 direct /payment/success', () => {
  it('requires a checkout indicator before confirmation copy', () => {
    const s = read('screens/web/WebPaymentSuccessScreen.tsx');
    expect(s).toContain('const hasCheckout =');
    expect(s).toContain('if (!hasCheckout) {');
    expect(s).toContain('No active checkout session found');
    expect(s).toContain("const title = confirmed ? 'Confirmed and active'");
    expect(s.indexOf('if (!hasCheckout) {')).toBeLessThan(s.indexOf("const title = confirmed ? 'Confirmed and active'"));
  });
});

describe('P2-5 role guards', () => {
  it('agent/company onboarding, team management, company group invite and host group detail are guarded', () => {
    expect(canAccessRoute('renter', 'WebAgentOnboarding')).toBe(false);
    expect(canAccessRoute('host', 'WebAgentOnboarding')).toBe(false);
    expect(canAccessRoute('agent', 'WebAgentOnboarding')).toBe(true);
    expect(canAccessRoute('renter', 'WebCompanyOnboarding')).toBe(false);
    expect(canAccessRoute('host', 'WebCompanyOnboarding')).toBe(false);
    expect(canAccessRoute('company', 'WebCompanyOnboarding')).toBe(true);
    expect(canAccessRoute('renter', 'WebTeamManagement')).toBe(false);
    expect(canAccessRoute('host', 'WebTeamManagement')).toBe(true);
    expect(canAccessRoute('renter', 'WebCompanyGroupInvite')).toBe(false);
    expect(canAccessRoute('host', 'WebCompanyGroupInvite')).toBe(false);
    expect(canAccessRoute('renter', 'WebRenterGroupDetail')).toBe(false);
  });
  it('signed-in navigator wraps those routes with roleScreen', () => {
    const s = read('navigation/RootNavigator.tsx');
    for (const n of ['WebAgentOnboarding', 'WebCompanyOnboarding', 'WebTeamManagement', 'WebCompanyGroupInvite']) {
      expect(s).toContain(`roleScreen('${n}'`);
    }
  });
  it('company group invite never says Company revenue', () => {
    const s = read('screens/shared/AgentToolsComingSoonScreen.tsx');
    expect(s).toContain("route?.name === 'WebCompanyGroupInvite' ? 'Group invites'");
  });
});

describe('P2-6 host group detail', () => {
  it('falls back to the public open-group preview (no member details)', () => {
    for (const f of ['screens/web/WebRenterGroupDetailScreen.tsx', 'screens/web/WebPiGroupDetailScreen.tsx']) {
      const s = read(f);
      expect(s).toContain('getOpenGroupPublic(groupId)');
      expect(s).toContain('ms = [];');
    }
  });
  it('group name is clickable and unlock with allowance but no outreach opens the group', () => {
    const s = read('screens/web/WebGroupMatchesScreen.tsx');
    expect(s).toContain('browse-group-name-');
    expect(s).toContain('if (!canOutreach) { openDetail(); return; }');
  });
});

describe('P2-7 report/block triggers', () => {
  it('roommate detail has Report or block wired to the sheet', () => {
    const s = read('screens/web/WebRoommateDetailScreen.tsx');
    expect(s).toContain('testID="roommate-report-block"');
    expect(s).toContain('<ReportBlockSheet');
  });
  it('group chat header has Report or block wired to a group report', () => {
    const s = read('screens/web/WebMessagesScreen.tsx');
    expect(s).toContain('testID="group-chat-report-block"');
    expect(s).toContain('reportGroup(user.id, activeConv.groupId');
  });
});

describe('P3s', () => {
  it('My Group transfer admin reads camelCase member ids', () => {
    const s = read('screens/web/WebMyGroupScreen.tsx');
    expect(s).toContain('m.userId || m.user_id || m.user?.id');
    expect(s).toContain('x.userId || x.user_id || x.user?.id');
  });
  it('group info reloads on focus after Promote & Leave', () => {
    expect(read('screens/web/WebGroupInfoScreen.tsx')).toContain('useFocusEffect(useCallback(() => { load(); }, [load]));');
  });
  it('renter profile detail shows about_me and hides Add to group for hosts', () => {
    const s = read('screens/web/WebRenterProfileDetailScreen.tsx');
    expect(s).toContain('profile?.bio || profile?.about_me');
    expect(s).toContain("(me as any)?.role === 'host' ? null : (");
  });
  it('legacy promo redemption is retired in favor of offer links', () => {
    const s = read('services/promoCodeService.ts');
    const i = s.indexOf('export async function redeemPromoCode');
    expect(s.slice(i, i + 400)).toContain('Promo codes have been replaced by offer links.');
  });
  it('multi-room total rent shows per-room price on listing detail', () => {
    const s = read('screens/web/WebListingDetailScreen.tsx');
    expect(s).toContain('const splitTotal =');
    expect(s).toContain('/room`');
  });
  it('empty photo uploads are refused and broken photos fall back to No photo', () => {
    expect(read('services/listingService.ts')).toContain('blob.size === 0');
    expect(read('screens/web/WebListingDetailScreen.tsx')).toContain('brokenPhotos[');
  });
  it('BETA_MODE stays true', () => {
    const hits = ['constants', 'config'].flatMap((d) => fs.readdirSync(path.resolve(__dirname, '..', d)).map((f) => path.join(d, f)));
    const beta = hits.filter((f) => /\.tsx?$/.test(f)).map(read).filter((s) => /BETA_MODE\s*=/.test(s));
    expect(beta.length).toBeGreaterThan(0);
    for (const s of beta) expect(s).toMatch(/BETA_MODE\s*=\s*true/);
  });
});
