import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'fs';
import { join } from 'path';
import { CITY_MARKETS, cityAreaPath, getCityArea, getCityMarket } from '../constants/cityAreas';
import { cityAreaForSearch, listingInCityArea, matchesNeighborhoodAlias } from '../utils/cityAreaSearch';
import { matchesMarketplaceSearchQuery } from '../utils/nativeMarketplaceLayout';
import { metaForRoute } from '../utils/webSeo';
import { matchWebRoutePath, WEB_ROUTE_PATHS } from '../utils/webRoutePaths';
import { withHomeCityAreas } from '../components/web/homeCityAreas';
import { HOME_REDESIGN_HTML } from '../components/web/homeRedesignMarkup';

const read = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8');
const nyc = getCityMarket('nyc');

describe('city area registry', () => {
  it('has the five NYC boroughs with photos and map spots', () => {
    expect(nyc.areas.map((a) => a.slug).sort()).toEqual(['bronx', 'brooklyn', 'manhattan', 'queens', 'staten-island']);
    const photos = read('components/cityAreas/cityAreaPhotos.ts');
    for (const m of Object.values(CITY_MARKETS)) {
      for (const p of [...m.areas.map((a) => a.photo), ...m.transitGuide.modes.map((x) => x.photo)]) {
        expect(photos, p.asset).toContain(`'${p.asset}':`);
        expect(existsSync(join(__dirname, '..', 'assets/images/editorial', p.asset + '.jpg'))).toBe(true);
        expect(p.alt.length).toBeGreaterThan(10);
      }
      for (const a of m.areas) {
        expect(a.nearbySpots.length).toBeGreaterThan(2);
        expect(a.transitLines.length).toBeGreaterThan(0);
      }
    }
  });

  it('keeps area copy objective', () => {
    const copy = JSON.stringify(nyc);
    expect(copy).not.toMatch(/\b(safe|unsafe|safety|crime|family-friendly|families|young professionals|diverse|ethnic|exclusive|up-and-coming)\b/i);
  });

  it('UI components do not hardcode borough names', () => {
    for (const f of ['components/cityAreas/CityAreaGuide.tsx', 'screens/web/marketing/WebCityAreasScreen.tsx', 'screens/shared/CityAreasScreen.tsx', 'components/web/homeCityAreas.ts']) {
      expect(read(f), f).not.toMatch(/Brooklyn|Manhattan|Queens|Bronx|Staten Island/);
    }
  });
});

describe('city area routes and SEO', () => {
  it('routes match the registry', () => {
    expect(WEB_ROUTE_PATHS.WebCityAreas).toBe(nyc.routeBase);
    expect(WEB_ROUTE_PATHS.WebCityArea).toBe(nyc.routeBase + '/:slug');
    expect(matchWebRoutePath('/boroughs/brooklyn')).toEqual({ screen: 'WebCityArea', params: { slug: 'brooklyn' } });
    expect(cityAreaPath('bronx')).toBe('/boroughs/bronx');
    expect(getCityArea('nope')).toBeNull();
  });
  it('each area page has its own title', () => {
    expect(metaForRoute('WebCityAreas').title).toBe('NYC Boroughs Guide | Rhome');
    expect(metaForRoute('WebCityArea', { slug: 'queens' }).title).toBe('Queens Borough Guide | Rhome');
  });
  it('home strip links to every area below the features', () => {
    const html = withHomeCityAreas(HOME_REDESIGN_HTML, (a) => a + '.jpg');
    expect(html.indexOf('data-city-areas')).toBeGreaterThan(html.indexOf('id="features"'));
    for (const a of nyc.areas) expect(html).toContain(`href="/boroughs/${a.slug}"`);
    expect(html.split('href="/boroughs"').length - 1).toBe(3);
  });
});

describe('area-filtered listing search', () => {
  const inArea = (q: string, l: any) => listingInCityArea(cityAreaForSearch(q)!, l);
  it('matches neighborhoods, stored borough cities, and ZIPs', () => {
    expect(inArea('Brooklyn', { neighborhood: 'Williamsburg', city: 'New York' })).toBe(true);
    expect(inArea('Brooklyn', { neighborhood: 'Astoria', city: 'New York' })).toBe(false);
    expect(inArea('The Bronx', { neighborhood: 'Somewhere', city: 'Bronx' })).toBe(true);
    expect(inArea('Queens', { neighborhood: 'x', address: '1 Main St, NY 11375' })).toBe(true);
    expect(inArea('Staten Island', { neighborhood: 'St. George' })).toBe(true);
    expect(cityAreaForSearch('Williamsburg')).toBeNull();
    expect(cityAreaForSearch('New York')).toBeNull();
  });
  it('native search uses the same area matching', () => {
    expect(matchesMarketplaceSearchQuery({ neighborhood: 'Harlem', city: 'New York' }, 'Manhattan')).toBe(true);
    expect(matchesMarketplaceSearchQuery({ neighborhood: 'Harlem', city: 'New York' }, 'Brooklyn')).toBe(false);
    expect(matchesNeighborhoodAlias('Bed-Stuy', 'Bedford-Stuyvesant')).toBe(true);
  });
});
