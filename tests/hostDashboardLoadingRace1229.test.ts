import d3Fs from 'fs';
import d3Path from 'path';
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const read = (p: string) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');

describe('Host Dashboard initial-load race (native + web)', () => {
  it("native HostDashboardScreen starts loading and only shows the empty state after fetching", () => {
    const file = (f: string) => d3Fs.readFileSync(d3Path.join(__dirname, '..', f), 'utf8');
    expect(file('screens/host/HostDashboardScreen.tsx')).toContain('<HostDashboardD3 useWebRoutes={false} />');
    const src = file('components/host/HostDashboardD3.tsx');
    expect(src).toContain('const [loading, setLoading] = useState(true);');
    const gate = src.indexOf('if (loading) {');
    expect(gate).toBeGreaterThan(-1);
    const render = src.indexOf('<ScrollView', gate);
    expect(render).toBeGreaterThan(gate);
    expect(src.slice(gate, render)).toContain('<ActivityIndicator');
    expect(src.indexOf('getMyListings(user.id)')).toBeLessThan(gate);
    expect(src).toContain('setLoading(false);');
    expect(src).toContain('{dashListings.length === 0 ? (');
  });

  it("web WebHostDashboardScreen guards KPIs and empty state with loading state", () => {
    const file = (f: string) => d3Fs.readFileSync(d3Path.join(__dirname, '..', f), 'utf8');
    expect(file('screens/web/WebHostDashboardScreen.tsx')).toContain('<HostDashboardD3 useWebRoutes={true} />');
    const src = file('components/host/HostDashboardD3.tsx');
    expect(src).toContain('const [loading, setLoading] = useState(true);');
    const gate = src.indexOf('if (loading) {');
    expect(gate).toBeGreaterThan(-1);
    expect(src.indexOf('<View style={{ flex: 1.15, minWidth: 0 }}>{listingsCard}</View>', gate)).toBeGreaterThan(gate);
    expect(src.indexOf('{inquiriesCard}', gate)).toBeGreaterThan(gate);
    expect(src.slice(gate)).toContain('<ActivityIndicator size="large"');
  });
});
