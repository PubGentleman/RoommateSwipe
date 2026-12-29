import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { extractLinesFromStopName, getLinesForStop } from '../utils/transitHelpers';

const read = (f: string) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

/**
 * Returns hook calls that sit at the top level of a component body (indent 2) after that
 * component's first top-level early return / `if (...)` guard. Any hit is a Rules-of-Hooks risk.
 */
function topLevelHooksAfterEarlyReturn(src: string): string[] {
  const lines = src.split('\n');
  const hits: string[] = [];
  let inComp = false;
  let guard: number | null = null;
  lines.forEach((line, i) => {
    if (/^(export )?(default )?(function [A-Z]\w*|const [A-Z]\w*\s*[:=])/.test(line)) {
      inComp = true;
      guard = null;
      return;
    }
    if (/^}/.test(line)) {
      inComp = false;
      return;
    }
    if (!inComp) return;
    if (guard == null && /^  (if\b.*|return\b)/.test(line)) guard = i + 1;
    if (
      guard != null &&
      /^  (?:(?:const|let)\s+[\w{}\[\],: ]+\s*=\s*)?(?:use[A-Z]\w*|React\.use[A-Z]\w*)\s*\(/.test(line) &&
      !/useListingView\(\)/.test(line)
    ) {
      hits.push(`${i + 1}: ${line.trim()} (after guard at ${guard})`);
    }
  });
  return hits;
}

describe('Crash 1: native Places/Discover hooks order', () => {
  const file = 'screens/renter/ExploreScreen.tsx';

  it('detector flags the pre-fix layout (hooks after loading/error returns)', () => {
    const broken = [
      'const ExploreScreen = () => {',
      '  const [isLoading, setIsLoading] = useState(true);',
      '  if (isLoading) {',
      '    return null;',
      '  }',
      '  const renderGridProperty = useCallback(() => null, []);',
      '  return null;',
      '};',
    ].join('\n');
    expect(topLevelHooksAfterEarlyReturn(broken)).toHaveLength(1);
  });

  it('ExploreScreen declares every hook before the error/loading early returns', () => {
    const src = read(file);
    expect(topLevelHooksAfterEarlyReturn(src)).toEqual([]);
    const grid = src.indexOf('const renderGridProperty = useCallback');
    const mode = src.indexOf('const handleSelectMarketplaceMode = useCallback');
    const errReturn = src.indexOf('  if (error) {');
    const loadReturn = src.indexOf('  if (isLoading) {');
    expect(grid).toBeGreaterThan(0);
    expect(mode).toBeGreaterThan(grid);
    expect(mode).toBeLessThan(errReturn);
    expect(errReturn).toBeLessThan(loadReturn);
  });

  it('web delegation happens in a hook-free wrapper; native body always runs the same hooks', () => {
    const src = read(file);
    expect(src).toContain("if (Platform.OS === 'web') return <WebExploreScreen />;");
    expect(src).toContain('return <NativeExploreScreen />;');
    expect(src).toContain('const NativeExploreScreen = () => {');
    const wrapper = src.slice(src.indexOf('export const ExploreScreen'), src.indexOf('const NativeExploreScreen'));
    expect(wrapper).not.toMatch(/\buse[A-Z]\w*\(/);
  });

  it('DiscoverScreen and its native chrome keep hooks unconditional', () => {
    for (const f of ['screens/renter/DiscoverScreen.tsx', 'components/NativeDiscoverChrome.tsx', 'screens/web/WebExploreScreen.tsx', 'screens/web/WebDiscoverScreen.tsx']) {
      expect(topLevelHooksAfterEarlyReturn(read(f)), f).toEqual([]);
    }
  });
});

describe('Crash 2: getLinesForStop never throws on host listing detail', () => {
  it('handles undefined, null and non-string input', () => {
    expect(getLinesForStop(undefined)).toEqual([]);
    expect(getLinesForStop(null)).toEqual([]);
    expect(getLinesForStop({} as any)).toEqual([]);
    expect(getLinesForStop({ name: undefined } as any)).toEqual([]);
    expect(getLinesForStop({ name: null, lines: null } as any)).toEqual([]);
    expect(getLinesForStop(42 as any)).toEqual([]);
    expect(extractLinesFromStopName(undefined)).toEqual([]);
  });

  it('handles empty stop names', () => {
    expect(getLinesForStop('')).toEqual([]);
    expect(getLinesForStop({ name: '' })).toEqual([]);
  });

  it('handles valid stop names, as bare strings and as stop objects', () => {
    expect(getLinesForStop('Bedford Av (L)')).toEqual(['L']);
    expect(getLinesForStop('14 St-Union Sq (L, N, Q, R, W, 4, 5, 6)')).toEqual(['L', 'N', 'Q', 'R', 'W', '4', '5', '6']);
    expect(getLinesForStop({ name: 'Bedford Av (L)' })).toEqual(['L']);
    expect(getLinesForStop({ name: 'Bedford Av', lines: ['L'] })).toEqual(['L']);
    expect(getLinesForStop({ name: 'Nassau Av (G)', lines: [] })).toEqual(['G']);
  });

  it('reproduces the host /listing/:id data shape without crashing', () => {
    // Web host detail passed `n.name || ''` (a string) into getLinesForStop, so stop.name was undefined.
    const stops: any[] = [
      { name: 'Bedford Av', lines: ['L'], walkMinutes: 4 },
      { name: 'Nassau Av (G)', walkMinutes: 9 },
      { name: 'Metropolitan Av' },
      { walkMinutes: 3 },
      'Graham Av (L)',
      null,
    ];
    const out = stops.map((n) => (n && Array.isArray(n.lines) && n.lines.length ? n.lines : getLinesForStop(n)));
    expect(out).toEqual([['L'], ['G'], [], [], ['L'], []]);
  });

  it('web host listing detail passes the stop object, not the bare name', () => {
    const src = read('screens/web/WebHostListingDetailScreen.tsx');
    expect(src).not.toContain("getLinesForStop(n.name || '')");
    expect(src).toContain('getLinesForStop(n)');
  });

  it('native host listing detail tolerates stops without a string name', () => {
    const src = read('screens/host/HostListingDetailScreen.tsx');
    expect(src).not.toMatch(/const cleanName = stop\.name\s*\n/);
    expect(src).toContain("typeof stop?.name === 'string'");
  });
});

describe('Blocking overlay: host dashboard "Create Your First Listing" coach mark', () => {
  it('never auto-starts the first-listing tour over a host who already has a listing', () => {
    const src = read('screens/host/HostDashboardScreen.tsx');
    expect(src).not.toMatch(/listings\.length > 0 && dashboardTour\.shouldShowTour/);
    expect(src).not.toContain('dashboardTour.startTour()');
  });

  it('D3 dashboard replaces the blocking coach mark with the setup checklist', () => {
    for (const f of ['screens/host/HostDashboardScreen.tsx', 'components/host/HostDashboardD3.tsx']) {
      expect(read(f), f).not.toMatch(/useTourSetup|CoachMark|dashboardTour/);
    }
    expect(read('components/host/HostDashboardD3.tsx')).toContain('Setup · {setupChecklist.completedCount} of {setupChecklist.totalSteps} complete');
  });

  it('web host dashboard has no coach-mark tour, and native web entry delegates to it', () => {
    expect(read('screens/web/WebHostDashboardScreen.tsx')).not.toMatch(/useTourSetup|CoachMark/);
    expect(read('screens/host/HostDashboardScreen.tsx')).toContain('<HostDashboardD3 useWebRoutes={false} />');
    expect(read('screens/web/WebHostDashboardScreen.tsx')).toContain('<HostDashboardD3 useWebRoutes={true} />');
    expect(read('components/host/HostDashboardD3.tsx')).not.toMatch(/useTourSetup|CoachMark/);
  });
});
