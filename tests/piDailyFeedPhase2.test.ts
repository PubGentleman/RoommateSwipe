import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { getPiColors, PI_FONT_MIN, PI_INPUT_SIZE } from '../theme/piTokens';
import { rhomeTokens } from '../theme/rhomeTokens';
import { RENTER_WEB_NAV } from '../utils/roleAccess';
import { buildFilterNudge, buildActionCards } from '../services/piDailyFeedModel';
import { WHOLE_RENTER_WEB_NAV } from '../utils/wholeApartment';

const root = path.resolve(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');

describe('Pi Daily Feed Phase 2 visual identity', () => {
  it('maps Pi colors to central Rhome coral tokens and keeps light mode active', () => {
    const light = getPiColors('light');
    const dark = getPiColors('dark');
    expect(rhomeTokens.activeMode).toBe('light');
    expect(light.amber).toBe('#FF5A4A');
    expect(light.onAmber).toBe('#111111');
    expect(light.action).toBe(rhomeTokens.colors.light.coral);
    expect(light.badgeBorder).toBe(rhomeTokens.colors.light.coral);
    expect(dark.badgeBorder).toBe(rhomeTokens.colors.light.coral);
    expect(PI_FONT_MIN).toBe(14);
    expect(PI_INPUT_SIZE).toBe(16);
  });

  it('places Pi Daily Feed second under Discover with the amber Pi badge', () => {
    // CTO-168: nav leads with Rooms; Pi is a one-tap top-bar button instead of a nav entry.
    expect(RENTER_WEB_NAV[0]).toEqual({ key: 'WebExplore', label: 'Places' });
    expect(RENTER_WEB_NAV.some((i: { key: string }) => i.key === 'WebAIAssistant')).toBe(false);
    expect(read('components/web/SidebarPanel.tsx')).toContain("go('WebAIAssistant')");
    expect(read('components/web/SidebarPanel.tsx')).toContain('piBadge={it.key === \'WebAIAssistant\'}');
    expect(read('components/web/SidebarPanel.tsx')).toContain('pi-badge-light-128.png');
    expect(read('components/web/SidebarPanel.tsx')).toContain('width: 28, height: 28');
  });

  it('keeps Pi surfaces on the 14px floor, 16px composer input, and Lucide action icons', () => {
    const view = read('components/pi/PiDailyFeedView.tsx');
    const sizes = [...view.matchAll(/fontSize: (\d+)/g)].map((m) => Number(m[1]));
    expect(sizes.filter((n) => n < 14)).toEqual([]);
    expect(view).toMatch(/input: \{[^}]*fontSize: 16/);
    expect(view).toContain('Ask Pi about NYC listings');
    expect(view).toContain('PI_POWERED_LABEL');
    for (const icon of ['SplitIcon', 'SlidersHorizontalIcon', 'PencilIcon', 'SendIcon', 'ArrowUpIcon', 'BellIcon', 'TrainFrontIcon', 'LoaderCircleIcon']) {
      expect(view, icon).toContain(icon);
    }
    expect(view).toContain('Pi learning is off by default');
    expect(view).toContain('Prefill only');
    expect(view).not.toMatch(/sendMessage\(|sendGroupMessage\(/);
    const badge = read('components/ui/PiBadge.tsx');
    const badgeSizes = [...badge.matchAll(/fontSize: (\d+)/g)].map((m) => Number(m[1]));
    expect(badgeSizes.filter((n) => n < 14)).toEqual([]);
  });

  it('wires Pi CSS aliases to central rhome tokens', () => {
    for (const f of ['public/tokens.css', 'web/tokens.css']) {
      const css = read(f);
      expect(css).toContain('--pi-amber: #FFE9E6');
      expect(css).toContain('--pi-action: var(--rhome-coral)');
      expect(css).toContain('--pi-font-min: 14px');
    }
  });

  it('keeps the swipe-learning filter nudge strictly gated on pi_chat_learning_opt_in === true', () => {
    const saved = [
      { id: 'a', rent: 1500, neighborhood: 'Bushwick' },
      { id: 'b', rent: 1600, neighborhood: 'Bushwick' },
      { id: 'c', rent: 1550, neighborhood: 'Bushwick' },
    ];
    expect(buildFilterNudge(saved, false)).toBeNull();
    expect(buildFilterNudge(saved, undefined)).toBeNull();
    const n = buildFilterNudge(saved, true);
    const base = { picks: [], activeListingCount: 20, nudge: n ?? ({ pattern: 'x' } as any) };
    expect(buildActionCards({ ...base, learningOptIn: false }).some((c) => c.kind === 'swipe_filter_nudge')).toBe(false);
    expect(read('services/piDailyFeedService.ts')).toContain('if (learningOptIn && savedIds.length > savedListings.length)');
  });

  it('shows one live top pick inside the Batch 4 navigation shell', () => {
    const view = read('components/pi/PiDailyFeedView.tsx');
    expect(view).not.toContain('Send opener');
    expect(view.match(/testID="pi-top-pick"/g) ?? []).toHaveLength(1);
    expect(view).toContain('const topPick = areaListing;');
    expect(view.match(/testID="pi-tabs"/g) ?? []).toHaveLength(0);
    expect(read('screens/renter/AIAssistantScreen.tsx')).toContain('<Batch4Shell');
    expect(read('screens/web/WebAIAssistantScreen.tsx')).toContain('<Batch4Shell');
    expect(read('components/navigation/Batch4Shell.tsx')).toContain('testID="batch4-bottom-tabs"');
  });
});
