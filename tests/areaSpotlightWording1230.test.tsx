import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

vi.mock('react-native-svg', () => import('./mocks/svg'));
vi.mock('@expo/vector-icons', () => import('./mocks/vectorIcons'));
vi.mock('../services/areaSpotlightService', () => ({ fetchPublicSpotlight: vi.fn(), fetchSpotlightPlaces: vi.fn() }));
vi.mock('../services/citiBikeService', () => ({ fetchLiveCitiBike: vi.fn() }));

import { AreaSpotlightView } from '../components/listingDetail/AreaSpotlightCard';
import { buildAreaSpotlight, cleanSpotlightText, parseStoredSpotlight, type SpotlightPoi } from '../utils/areaSpotlight';

const listing: any = { id: 'l1', neighborhood: 'Williamsburg', city: 'Brooklyn', coordinates: { lat: 40.7172, lng: -73.9576 },
  transitInfo: { stops: [{ name: 'Bedford Ave', lines: ['L'], walkMinutes: 4, type: 'subway' }] } };
const places: SpotlightPoi[] = [
  { category: 'parks', name: 'McCarren Park', street: null, walkMin: 7 },
  { category: 'groceries', name: 'Key Food', street: null, walkMin: 5 },
];
const stored = (writeup: string | null, host_note: string | null = null) =>
  parseStoredSpotlight({ status: 'published', writeup, host_note, host_edited_at: '2026-12-30T12:00:00Z', pois: places });

describe('Area Spotlight attribution', () => {
  const generated = buildAreaSpotlight(listing, places).writeup;
  const cases: Array<[string, ReturnType<typeof stored>, boolean]> = [
    ['no saved text', null, false],
    ['nothing saved for the description', stored(null), false],
    ['saved unchanged copy', stored(generated), false],
    ['saved unchanged copy with extra whitespace', stored('  ' + generated.replace(/ /g, '  ') + '\n'), false],
    ['only the host note changed', stored(generated, 'Love the farmers market on Saturdays.'), false],
    ['edited description', stored('There are shops and a park near this listing.'), true],
  ];
  for (const [name, row, edited] of cases) {
    it(name, () => {
      const actual = row ? buildAreaSpotlight(listing, [], row) : buildAreaSpotlight(listing, places, null);
      expect(actual.editedByHost).toBe(edited);
      const html = renderToStaticMarkup(<AreaSpotlightView spotlight={actual} expanded={false} onExpandedChange={() => {}} />);
      expect(html).toContain(edited ? 'Overview edited by the host' : 'Overview based on nearby places and transit');
      expect(html).not.toContain(edited ? 'Overview based on nearby places and transit' : 'Overview edited by the host');
      expect(html).not.toContain('π');
      expect(html).toContain('Area Spotlight');
    });
  }
  it('compares normalized saved text with normalized generated text', () => {
    expect(buildAreaSpotlight(listing, places, stored(cleanSpotlightText(generated))).editedByHost).toBe(false);
  });
});
