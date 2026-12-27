import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { setupChecklist, hasUsablePhoto, renterProfileFieldsComplete } from '../utils/sidebarSetup';
import {
  thisWeekStats, activeListingsValue, countNewApplications, viewsFromAnalytics, sumUnread,
  hostPlanBadge, showHostUpgrade, shortEmail,
} from '../utils/sidebarStats';

const read = (p: string) => fs.readFileSync(path.resolve(__dirname, '..', p), 'utf8');

describe('sidebar setup checklist', () => {
  it('treats file:// avatars as missing and http(s) as present', () => {
    expect(hasUsablePhoto({ profilePicture: 'file:///var/mobile/photo.jpg' })).toBe(false);
    expect(hasUsablePhoto({ profilePicture: 'file:///x.jpg', photos: ['file:///y.jpg'] })).toBe(false);
    expect(hasUsablePhoto({ profilePicture: 'file:///x.jpg', photos: ['https://cdn/p.jpg'] })).toBe(true);
    expect(hasUsablePhoto({ avatarUrl: 'https://cdn/a.jpg' })).toBe(true);
    expect(hasUsablePhoto({})).toBe(false);
  });

  it('host gets email, photo and first listing', () => {
    const s = setupChecklist({ role: 'host', emailVerified: false, profilePicture: 'file:///a.jpg', listingCount: 0 });
    expect(s.items.map((i) => i.id)).toEqual(['email', 'photo', 'listing']);
    expect(s.doneCount).toBe(0);
    expect(s.allComplete).toBe(false);
    expect(s.items.find((i) => i.id === 'email')!.action).toBe('email');
  });

  it('host with a listing, photo and verified email is complete (checklist hides)', () => {
    const s = setupChecklist({ role: 'host', emailVerified: true, photos: ['https://cdn/p.jpg'], listingCount: 2 });
    expect(s.allComplete).toBe(true);
    expect(s.doneCount).toBe(3);
  });

  it('host: unreadable listing count drops that item instead of guessing', () => {
    const s = setupChecklist({ role: 'host', emailVerified: true, photos: ['https://cdn/p.jpg'], listingCount: null });
    expect(s.items.map((i) => i.id)).toEqual(['email', 'photo']);
    expect(s.allComplete).toBe(true);
  });

  it('unknown email status does not show the email item as missing', () => {
    expect(setupChecklist({ role: 'renter', emailVerified: null }).items[0].done).toBe(true);
    expect(setupChecklist({ role: 'renter', emailVerified: false }).items[0].done).toBe(false);
  });

  it('renter gets email, photo and complete profile', () => {
    const s = setupChecklist({ role: 'renter', emailVerified: true, profilePicture: 'https://cdn/a.jpg', profileComplete: false });
    expect(s.items.map((i) => i.id)).toEqual(['email', 'photo', 'profile']);
    expect(s.doneCount).toBe(2);
    expect(s.allComplete).toBe(false);
  });

  it('renter profile fields follow the existing completion rules', () => {
    const full = { profileData: { bio: 'I am a tidy and friendly roommate looking.', occupation: 'Nurse', preferences: { sleepSchedule: 'early', cleanliness: 'tidy' }, budget: 1500, interests: ['a', 'b', 'c'], city: 'Brooklyn' } };
    expect(renterProfileFieldsComplete(full)).toBe(true);
    expect(renterProfileFieldsComplete({ ...full, profileData: { ...full.profileData, bio: 'short' } })).toBe(false);
    expect(renterProfileFieldsComplete({ profileData: { apartment_search_type: 'entire_apartment', bio: 'Looking for a quiet place in Queens.' }, birthday: '1990-01-01' })).toBe(true);
    expect(renterProfileFieldsComplete({ profileData: { apartment_search_type: 'entire_apartment', bio: 'Looking for a quiet place in Queens.' } })).toBe(false);
  });
});

describe('sidebar This week stats mapping', () => {
  it('shows active listings against the plan limit, or just the count when unlimited', () => {
    expect(activeListingsValue(1, 1)).toBe('1 of 1');
    expect(activeListingsValue(3, 5)).toBe('3 of 5');
    expect(activeListingsValue(7, -1)).toBe('7');
    expect(activeListingsValue(null, 1)).toBe('\u2013');
  });

  it('counts new applications the same way the Applications page does', () => {
    expect(countNewApplications([
      { action: 'like' },
      { action: 'super_interest', responded_at: '2026-12-01' },
      { action: 'like', status: 'accepted' },
      { action: 'declined' },
      { action: 'like' },
    ])).toBe(2);
    expect(countNewApplications(null)).toBe(0);
  });

  it('reads listing views from get_host_analytics', () => {
    expect(viewsFromAnalytics({ listings: [{ views: 4 }, { views: 6 }] } as any)).toBe(10);
    expect(viewsFromAnalytics({ pro: { totals: { views: 42 } }, listings: [{ views: 1 }] } as any)).toBe(42);
    expect(viewsFromAnalytics({ listings: [] } as any)).toBe(0);
    expect(viewsFromAnalytics(null)).toBeNull();
  });

  it('sums unread across host inquiry threads and renter conversations', () => {
    expect(sumUnread([{ unread: 2 }, { unread: 0 }, { unreadCount: 3 }])).toBe(5);
  });

  it('maps four stats to their pages, with dashes for failed sources', () => {
    const s = thisWeekStats({ activeListings: 1, listingLimit: 1, newApplications: null, unreadMessages: 0, listingViews: 12, viewsDays: 7 });
    expect(s.map((x) => x.key)).toEqual(['listings', 'applications', 'messages', 'views']);
    expect(s.map((x) => x.value)).toEqual(['1 of 1', '\u2013', '0', '12']);
    expect(s.map((x) => x.route)).toEqual(['WebMyListings', 'WebHostInquiries', 'WebMessages', 'WebHostAnalytics']);
    expect(s[1].label).toBe('New inquiries');
    expect(s[3].label).toBe('Listing views (7 days)');
  });

  it('plan badge, upgrade visibility and email truncation', () => {
    expect(hostPlanBadge(undefined)).toBe('Free');
    expect(hostPlanBadge('host_pro')).toBe('Pro');
    expect(showHostUpgrade('free')).toBe(true);
    expect(showHostUpgrade('pro')).toBe(false);
    expect(showHostUpgrade('business')).toBe(false);
    expect(shortEmail('short@example.com')).toBe('short@example.com');
    const long = shortEmail('verylongemailaddress.person@example.com', 24);
    expect(long.length).toBeLessThanOrEqual(24);
    expect(long.endsWith('@example.com')).toBe(true);
  });
});

describe('sidebar wiring', () => {
  it('host shell keeps the wizard hideSidebarBelow behaviour and uses the new panel', () => {
    const shell = read('screens/web/host/_shell.tsx');
    expect(shell).toMatch(/hideSidebarBelow\?: number/);
    expect(shell).toMatch(/winW < hideSidebarBelow/);
    expect(shell).toMatch(/SidebarFrame/);
  });
  it('does not touch the create-listing wizard screen beyond its existing prop', () => {
    expect(read('screens/web/WebCreateListingScreen.tsx')).toMatch(/hideSidebarBelow=\{NARROW_SIDEBAR_BREAKPOINT\}/);
  });
  it('renters never see the upgrade box in the sidebar', () => {
    const panel = read('components/web/SidebarPanel.tsx');
    // Dec 25 2026 (Pass 14 polish): also hidden while the paywall is off for beta.
    expect(panel).toMatch(/const showUpgrade = isHost && monetization\.paywallLive && showHostUpgrade\(hostPlan\)/);
    expect(panel).not.toMatch(/const showUpgrade = isHost && showHostUpgrade\(hostPlan\)/);
  });
});

describe('sidebar follow-ups (Dec 14)', () => {
  it('upgrade box shows for Free and Starter hosts only (old host sidebar rule), not Pro or Business', () => {
    for (const p of [undefined, null, 'none', 'free', 'host_free', 'starter', 'host_starter']) expect(showHostUpgrade(p as any)).toBe(true);
    for (const p of ['pro', 'host_pro', 'business', 'host_business']) expect(showHostUpgrade(p)).toBe(false);
  });

  it('tab navigators mark their scenes as inside the tab sidebar on desktop web, so pages do not draw a second sidebar', () => {
    const renter = read('navigation/RenterTabNavigator.tsx');
    expect(renter).toMatch(/<TabSidebarProvider active=\{isDesktop\}>/);
    expect(renter).toMatch(/<\/TabSidebarProvider>/);
    const host = read('navigation/HostTabNavigator.tsx');
    expect((host.match(/<TabSidebarProvider active=\{isDesktop\}>/g) || []).length).toBe(3);
    expect((host.match(/<\/TabSidebarProvider>/g) || []).length).toBe(3);
    const ctx = read('components/web/sidebarHost.tsx');
    expect(ctx).toMatch(/createContext\(false\)/);
  });

  it('SidebarFrame renders nothing (no sidebar, no narrow top bar) inside a tab sidebar, while WebPage keeps its offset', () => {
    const panel = read('components/web/SidebarPanel.tsx');
    expect(panel).toMatch(/if \(mode === 'hidden' \|\| !user \|\| insideTabSidebar\) return null;/);
    const shell = read('screens/web/_shell.tsx');
    expect(shell).toMatch(/signedIn \? insets\.paddingLeft : 0/);
    expect(shell).toMatch(/<ContextualSidebar \/>/);
  });

  it('account card is pinned outside the scrolling area so it is fully visible in the 420px drawer', () => {
    const panel = read('components/web/SidebarPanel.tsx');
    const scrollEnd = panel.indexOf('</ScrollView>');
    const account = panel.indexOf('testID="sidebar-account"');
    expect(scrollEnd).toBeGreaterThan(0);
    expect(account).toBeGreaterThan(scrollEnd);
    expect(panel).toMatch(/<ScrollView style=\{\{ flex: 1 \}\}/);
    expect(panel).toMatch(/accountPinned/);
  });
});
