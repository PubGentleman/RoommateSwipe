import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

vi.mock('@expo/vector-icons', () => ({ Feather: () => null }));
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
vi.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: () => undefined }) }));
vi.mock('../components/RhomeLogo', () => ({ RhomeLogo: () => null }));
vi.mock('../hooks/useTheme', () => ({ useTheme: () => ({ isDark: false, theme: { text: '#111111' } }) }));

import { NativeDiscoverFilterStrip } from '../components/NativeDiscoverChrome';

const read = (p: string) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
const chips = [
  { key: 'scope-all', label: 'All', plain: true, onPress: () => undefined },
  { key: 'scope-rooms', label: 'Rooms', plain: true, onPress: () => undefined },
  { key: 'scope-whole', label: 'Whole Apts', plain: true, onPress: () => undefined },
];

describe('Native filter strip with pinned Map button', () => {
  it('renders Filters and Map or List separately from all scrolling chips', () => {
    for (const label of ['Map', 'List']) {
      const html = renderToStaticMarkup(createElement(NativeDiscoverFilterStrip, {
        count: 0,
        onOpenFilters: () => undefined,
        chips,
        pinned: { key: 'map', label, icon: 'map', onPress: () => undefined },
      }));
      const controls = html.indexOf('native-discover-filter-controls');
      const filters = html.indexOf('native-discover-filters-button');
      const map = html.indexOf('native-discover-chip-map');
      const rooms = html.indexOf('native-discover-chip-scope-rooms');
      expect(controls).toBeGreaterThanOrEqual(0);
      expect(filters).toBeGreaterThan(controls);
      expect(map).toBeGreaterThan(filters);
      expect(rooms).toBeGreaterThan(map);
      for (const c of chips) expect(html).toContain('native-discover-chip-' + c.key);
      expect(html.match(/native-discover-filters-button/g)?.length).toBe(1);
    }
  });

  it('keeps the single scrolling row when there is no pinned control', () => {
    const html = renderToStaticMarkup(createElement(NativeDiscoverFilterStrip, {
      count: 0, onOpenFilters: () => undefined, chips,
    }));
    expect(html).not.toContain('native-discover-filter-controls');
    expect(html).toContain('native-discover-filters-button');
    expect(html).toContain('native-discover-chip-scope-rooms');
  });

  it('stacks the control row and chip row vertically', () => {
    const src = read('components/NativeDiscoverChrome.tsx');
    expect(src).toContain("stripStacked: { flexDirection: 'column', gap: 8 }");
  });
});
