import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const read = (p: string) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');

describe('Host Dashboard initial-load race (native + web)', () => {
  it('native HostDashboardScreen starts in listingsLoading=true and only shows empty state after fetch resolves with 0 listings', () => {
    const src = read('screens/host/HostDashboardScreen.tsx');
    expect(src).toContain('const [listingsLoading, setListingsLoading] = useState(true);');
    expect(src).toContain('setListingsLoading(false);');
    expect(src).toContain('host-dashboard-listings-loading');
    expect(src).toContain(') : listings.length === 0 ? (');
    expect(src).not.toMatch(/\{listings\.length === 0 \? \(\s*<View/);
    expect(src).toContain("{listingsLoading ? '—' : listings.length}");
  });

  it('web WebHostDashboardScreen guards KPIs and empty state with loading state', () => {
    const src = read('screens/web/WebHostDashboardScreen.tsx');
    expect(src).toContain('const [loading, setLoading] = useState(true);');
    expect(src).toContain("loading ? '—' : String(activeCount)");
    expect(src).toMatch(/\{loading \? \(\s*<ActivityIndicator[\s\S]*?\) : listings\.length === 0 \? \(/);
  });
});
