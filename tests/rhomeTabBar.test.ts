import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  glassBadgeShift,
  glassBadgeText,
  glassLabeledBarWidth,
  glassLabeledTabLayout,
  glassScrollPadding,
} from '../components/navigation/glassTabBarLayout';

const read = (p: string) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
const renter4 = ['Places', 'Roommates', 'Groups', 'Messages'] as const;
const host4 = ['Dashboard', 'Roommates', 'Groups', 'Messages'] as const;

describe('CTO-233 labeled glass tab bar layout', () => {
  it('matches the spec widths: 366 at 390, 308 at 320, max 426', () => {
    expect(glassLabeledBarWidth(390, renter4)).toBe(366);
    expect(glassLabeledBarWidth(320, renter4)).toBe(308);
    expect(glassLabeledBarWidth(430, renter4)).toBe(406);
    expect(glassLabeledBarWidth(767, renter4)).toBe(426);
  });

  it('sizes 2 and 3 tab bars from the labeled rule', () => {
    const three = ['Places', 'Groups', 'Messages'] as const;
    const two = ['Places', 'Messages'] as const;
    expect(glassLabeledBarWidth(390, three)).toBe(Math.min(366, Math.max(3 * 88 + 8, 48 + 52 + 72 + 3 * 16 + 8)));
    expect(glassLabeledBarWidth(390, two)).toBe(Math.min(366, Math.max(2 * 88 + 8, 48 + 72 + 2 * 16 + 8)));
  });

  it('keeps every tab at least 44 wide and labels inside their tabs at 320 for renter and host', () => {
    for (const names of [renter4, host4]) {
      const l = glassLabeledTabLayout(320, names);
      expect(l.widths.reduce((a, b) => a + b, 0) + l.pad * 2).toBeCloseTo(l.barWidth, 5);
      l.widths.forEach((w) => expect(w).toBeGreaterThanOrEqual(44));
    }
  });

  it('uses scroll padding 98 at inset 0 and 120 at inset 34', () => {
    expect(glassScrollPadding(0)).toBe(98);
    expect(glassScrollPadding(34)).toBe(120);
  });

  it('formats badges and shifts the icon left only', () => {
    expect(glassBadgeText(0)).toBeNull();
    expect(glassBadgeText(3)).toBe('3');
    expect(glassBadgeText(12)).toBe('12');
    expect(glassBadgeText(120)).toBe('99+');
    expect(glassBadgeShift('3')).toBe(-6);
    expect(glassBadgeShift('12')).toBe(-9);
    expect(glassBadgeShift('99+')).toBe(-14);
  });
});

describe('CTO-233 mobile web wiring', () => {
  const sidebar = read('components/web/SidebarPanel.tsx');
  const bar = read('components/navigation/RhomeTabBar.tsx');

  it('renders the shared glass bar for renter and host mobile web with the existing test IDs', () => {
    expect(sidebar).toContain('<GlassMobileBottomBar');
    expect(sidebar).toContain("<RhomeTabBar");
    expect(sidebar).toContain("testID={isRenter ? 'marketplace-bottombar' : 'host-web-bottombar'}");
    expect(sidebar).toContain("'marketplace-bottomtab-'");
    expect(sidebar).toContain("'host-web-tab-'");
    expect(sidebar).not.toContain('style={ss.bottomBar}');
    expect(sidebar).not.toContain('style={ss.hostBottomBar}');
  });

  it('keeps renter tab filters and host tab routes', () => {
    expect(sidebar).toContain("tab.key !== 'WebGroups' || canSeeGroups");
    expect(sidebar).toContain("tab.key !== 'WebRoommates' || canSeeRoommates");
    for (const k of ['WebHostDashboard', 'WebHostBrowseRenters', 'WebHostInviteGroups']) expect(sidebar).toContain(k);
  });

  it('follows the phone color scheme through the saved preference, not the pinned web theme', () => {
    const web = read('components/navigation/glassTabBarWeb.ts');
    expect(web).toContain('resolveTheme(themePreference, systemColorScheme)');
    expect(web).not.toContain('isDark');
  });

  it('uses backdrop-filter with the webkit prefix, solid fallbacks, and reduced motion', () => {
    expect(bar).toContain('-webkit-backdrop-filter:blur(20px) saturate(140%)');
    expect(bar).toContain('backdrop-filter:blur(20px) saturate(140%)');
    expect(bar).toContain('prefers-reduced-transparency:reduce');
    expect(bar).toContain('prefers-contrast:more');
    expect(bar).toContain('prefers-reduced-motion:reduce');
    expect(bar).toContain('@supports ((backdrop-filter:blur(1px)) or (-webkit-backdrop-filter:blur(1px)))');
  });

  it('removes the mobile web shell reservations so content scrolls behind the bar', () => {
    expect(read('screens/web/_shell.tsx')).not.toContain('paddingBottom: signedIn && insets.paddingLeft === 0 ? 64 : 0, backgroundColor: bg || C.bg2 }}>\n      {showOwnSidebar');
    expect(read('screens/web/host/_shell.tsx')).not.toContain('paddingBottom: showSidebar && winW < 768 && !fullChat ? 68 : 0');
  });

  it('hides the bar while a detail dock is mounted and moves the dock to the bottom', () => {
    for (const f of ['screens/web/WebListingDetailScreen.tsx', 'screens/web/WebRoommateDetailScreen.tsx']) {
      const s = read(f);
      expect(s).toContain('useGlassTabBarDockReplacement(dockReplacesTabBar)');
      expect(s).toContain('dockReplacesTabBar && { bottom: 0 }');
    }
    expect(sidebar).toContain('!replacedByDock ? (');
  });

  it('does not change native navigators', () => {
    expect(read('navigation/RenterTabNavigator.tsx')).not.toContain('RhomeTabBar');
    expect(read('navigation/HostTabNavigator.tsx')).not.toContain('RhomeTabBar');
  });
});
