import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { getPiColors, PI_FONT_MIN, PI_INPUT_SIZE } from '../theme/piTokens';
import { rhomeTokens } from '../theme/rhomeTokens';
import { RENTER_WEB_NAV } from '../utils/roleAccess';
import { WHOLE_RENTER_WEB_NAV } from '../utils/wholeApartment';

const root = path.resolve(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');

describe('Pi Daily Feed Phase 2 visual identity', () => {
  it('maps Pi colors from central Direction A tokens and keeps light mode active', () => {
    const light = getPiColors('light');
    const dark = getPiColors('dark');
    expect(rhomeTokens.activeMode).toBe('light');
    expect(light.amber).toBe(rhomeTokens.colors.light.amber);
    expect(light.action).toBe(rhomeTokens.colors.light.coral);
    expect(light.badgeBorder).toBe(rhomeTokens.colors.light.ink);
    expect(dark.badgeBorder).toBe(rhomeTokens.colors.dark.amber);
    expect(PI_FONT_MIN).toBe(14);
    expect(PI_INPUT_SIZE).toBe(16);
  });

  it('places Pi Daily Feed second under Discover with the amber Pi badge', () => {
    expect(RENTER_WEB_NAV[0].key).toBe('WebDiscover');
    expect(RENTER_WEB_NAV[1]).toEqual({ key: 'WebAIAssistant', label: 'Pi Daily Feed' });
    expect(WHOLE_RENTER_WEB_NAV[1]).toEqual({ key: 'WebAIAssistant', label: 'Pi Daily Feed' });
    expect(read('components/web/SidebarPanel.tsx')).toContain('piBadge={it.key === \'WebAIAssistant\'}');
    expect(read('components/web/SidebarPanel.tsx')).toContain('pi-badge-light-128.png');
    expect(read('components/web/SidebarPanel.tsx')).toContain('width: 28, height: 28');
  });

  it('keeps Pi surfaces on the 14px floor, 16px composer input, and Lucide action icons', () => {
    const view = read('components/pi/PiDailyFeedView.tsx');
    const sizes = [...view.matchAll(/fontSize: (\d+)/g)].map((m) => Number(m[1]));
    expect(sizes.filter((n) => n < 14)).toEqual([]);
    expect(view).toMatch(/input: \{[^}]*fontSize: 16/);
    expect(view).toContain('Ask Pi about a listing');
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
      expect(css).toContain('--pi-amber: var(--rhome-amber)');
      expect(css).toContain('--pi-action: var(--rhome-coral)');
      expect(css).toContain('--pi-font-min: 14px');
    }
  });
});
