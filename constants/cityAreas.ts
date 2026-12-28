/**
 * City area registry (Dec 27 2026).
 *
 * To launch a new city (e.g., Los Angeles or Miami), add one `CityMarketConfig` entry here — do not hardcode NYC boroughs in UI components.
 *
 * The area hub (/boroughs), every area page (/boroughs/<slug>), the marketing nav and footer links, the Home area
 * strip, the sitemap and the area-aware listing search all read from this file. See docs/MULTI_CITY_EXPANSION.md.
 *
 * Fair Housing: describe only objective facts (transit, architecture and housing styles, parks, dining, commute
 * options). Never describe residents, demographics, or whether an area is "safe".
 *
 * This file stays free of React and image requires so tests and the sitemap build can read it. Photos are referenced
 * by an asset key resolved in components/cityAreas/cityAreaPhotos.ts.
 */

export type LatLng = { lat: number; lng: number };

export type CityAreaPhoto = {
  /** Key in components/cityAreas/cityAreaPhotos.ts (file name without extension). */
  asset: string;
  alt: string;
};

export type CityTransitLine = {
  /** Short badge text, e.g. "A" or "SIR". */
  code: string;
  bg: string;
  fg: string;
  /** Optional accessible name, e.g. "Staten Island Railway". */
  name?: string;
};

export type CityAreaSpotKind = 'park' | 'dining' | 'transit' | 'landmark';

export type CityAreaSpot = {
  id: string;
  name: string;
  kind: CityAreaSpotKind;
  neighborhood: string;
  lat: number;
  lng: number;
};

export type CityAreaConfig = {
  slug: string;
  name: string;
  /** One-line blurb used on cards and the Home strip. */
  tagline: string;
  summary: string;
  photo: CityAreaPhoto;
  center: LatLng;
  zoom: number;
  transitLines: CityTransitLine[];
  /** Other ways to get around, e.g. "Express Bus" or "Staten Island Ferry". */
  transitExtras: string[];
  transitSummary: string;
  neighborhoods: string[];
  /** Extra neighborhood names used only to match listings to this area. */
  matchNeighborhoods?: string[];
  /** Other spellings for a neighborhood chip, so its search also finds those listings. */
  neighborhoodAliases?: Record<string, string[]>;
  /** Other spellings of the area name stored on listings. */
  aliases?: string[];
  /** Inclusive ZIP ranges for this area. */
  zipRanges?: Array<[number, number]>;
  housingStyles: string[];
  nearbySpots: CityAreaSpot[];
  seoTitle: string;
  seoDescription: string;
};

export type CityTransitMode = {
  id: string;
  title: string;
  body: string;
  photo: CityAreaPhoto;
};

export type CityMarketConfig = {
  citySlug: string;
  /** Listing city name used by constants/launchCities.ts, e.g. "New York". */
  listingCity: string;
  cityName: string;
  /** Short label for headings, e.g. "NYC". */
  cityShortName: string;
  active: boolean;
  areaTerm: string;
  areaTermPlural: string;
  /** Public URL segment for the hub, e.g. "boroughs". */
  routeBase: string;
  transitSystemLabel: string;
  defaultCenter: LatLng;
  hubTitle: string;
  hubLead: string;
  seoTitle: string;
  seoDescription: string;
  areas: CityAreaConfig[];
  transitGuide: { title: string; lead: string; modes: CityTransitMode[] };
};

const red = (code: string): CityTransitLine => ({ code, bg: '#EE352E', fg: '#FFFFFF' });
const green = (code: string): CityTransitLine => ({ code, bg: '#00933C', fg: '#FFFFFF' });
const purple = (code: string): CityTransitLine => ({ code, bg: '#B933AD', fg: '#FFFFFF' });
const blue = (code: string): CityTransitLine => ({ code, bg: '#0039A6', fg: '#FFFFFF' });
const orange = (code: string): CityTransitLine => ({ code, bg: '#FF6319', fg: '#111111' });
const lime = (code: string): CityTransitLine => ({ code, bg: '#6CBE45', fg: '#111111' });
const brown = (code: string): CityTransitLine => ({ code, bg: '#996633', fg: '#FFFFFF' });
const gray = (code: string): CityTransitLine => ({ code, bg: '#A7A9AC', fg: '#111111' });
const yellow = (code: string): CityTransitLine => ({ code, bg: '#FCCC0A', fg: '#111111' });

const NYC: CityMarketConfig = {
  citySlug: 'nyc',
  listingCity: 'New York',
  cityName: 'New York City',
  cityShortName: 'NYC',
  active: true,
  areaTerm: 'Borough',
  areaTermPlural: 'Boroughs',
  routeBase: 'boroughs',
  transitSystemLabel: 'MTA',
  defaultCenter: { lat: 40.7128, lng: -74.006 },
  hubTitle: 'Explore the five boroughs',
  hubLead: 'Compare transit, housing styles, parks, and neighborhoods across New York City before you start your search.',
  seoTitle: 'NYC Boroughs Guide',
  seoDescription: 'A guide to the five New York City boroughs: subway lines, neighborhoods, housing styles, parks, and dining.',
  areas: [
    {
      slug: 'manhattan',
      name: 'Manhattan',
      tagline: 'The subway hub, Central Park, and pre-war towers.',
      summary: 'Manhattan sits between the Hudson and East Rivers and holds the center of the subway network. Housing ranges from walk-up tenements and pre-war elevator buildings to modern high-rises.',
      photo: { asset: 'nyc-skyline-golden', alt: 'Golden-hour Manhattan skyline over the East River' },
      center: { lat: 40.7831, lng: -73.9712 },
      zoom: 12,
      transitLines: [red('1'), red('2'), red('3'), green('4'), green('5'), green('6'), purple('7'), blue('A'), blue('C'), blue('E'), orange('B'), orange('D'), orange('F'), orange('M'), brown('J'), brown('Z'), gray('L'), yellow('N'), yellow('Q'), yellow('R'), yellow('W')],
      transitExtras: ['Express Bus', 'NYC Ferry', 'Staten Island Ferry'],
      transitSummary: 'Nearly every subway line runs through Manhattan, with crosstown buses and ferry landings along both rivers.',
      neighborhoods: ['Upper West Side', 'Upper East Side', 'Harlem', 'Washington Heights', 'Chelsea', 'East Village', 'West Village', 'Lower East Side'],
      matchNeighborhoods: ['Midtown', 'SoHo', 'Tribeca', 'Murray Hill', "Hell's Kitchen", 'Hells Kitchen', 'Financial District', 'FiDi', 'Inwood', 'East Harlem', 'Morningside Heights', 'Gramercy', 'Flatiron', 'NoHo', 'Nolita', 'Chinatown', 'Kips Bay', 'Yorkville', 'Hudson Yards', 'Battery Park City', 'Greenwich Village', 'Union Square', 'Lenox Hill', 'Hamilton Heights', 'Two Bridges', 'Stuyvesant Town'],
      zipRanges: [[10001, 10299]],
      housingStyles: ['Pre-war elevator buildings', 'Walk-ups', 'High-rises', 'Brownstones'],
      nearbySpots: [
        { id: 'central-park', name: 'Central Park', kind: 'park', neighborhood: 'Upper West Side', lat: 40.7812, lng: -73.9665 },
        { id: 'riverside-park', name: 'Riverside Park', kind: 'park', neighborhood: 'Upper West Side', lat: 40.8006, lng: -73.9706 },
        { id: 'chelsea-market', name: 'Chelsea Market', kind: 'dining', neighborhood: 'Chelsea', lat: 40.7424, lng: -74.0061 },
        { id: 'essex-market', name: 'Essex Market', kind: 'dining', neighborhood: 'Lower East Side', lat: 40.7182, lng: -73.9878 },
        { id: 'grand-central', name: 'Grand Central Terminal', kind: 'transit', neighborhood: 'Midtown', lat: 40.7527, lng: -73.9772 },
        { id: 'penn-station', name: 'Penn Station', kind: 'transit', neighborhood: 'Midtown', lat: 40.7506, lng: -73.9935 },
      ],
      seoTitle: 'Manhattan Borough Guide',
      seoDescription: 'Manhattan neighborhoods, subway lines, housing styles, parks, and dining, with links to Manhattan listings on Rhome.',
    },
    {
      slug: 'brooklyn',
      name: 'Brooklyn',
      tagline: 'Brownstone blocks, Prospect Park, and waterfront paths.',
      summary: 'Brooklyn stretches from the East River waterfront to the Atlantic. Tree-lined rows of brownstones sit alongside converted lofts, walk-ups, and newer apartment towers near Downtown Brooklyn.',
      photo: { asset: 'brooklyn-stoops-golden', alt: 'Tree-lined Brooklyn brownstone stoops at golden hour' },
      center: { lat: 40.6782, lng: -73.9442 },
      zoom: 12,
      transitLines: [red('2'), red('3'), green('4'), green('5'), blue('A'), blue('C'), orange('B'), orange('D'), orange('F'), orange('M'), lime('G'), brown('J'), brown('Z'), gray('L'), yellow('N'), yellow('Q'), yellow('R')],
      transitExtras: ['Express Bus', 'NYC Ferry', 'LIRR'],
      transitSummary: 'Most lines connect to Manhattan, the G links Brooklyn and Queens, and ferries run along the East River.',
      neighborhoods: ['Williamsburg', 'Greenpoint', 'Bushwick', 'Bed-Stuy', 'Park Slope', 'Crown Heights', 'Downtown Brooklyn', 'Flatbush'],
      neighborhoodAliases: { 'Bed-Stuy': ['Bedford-Stuyvesant', 'Bedford Stuyvesant'] },
      matchNeighborhoods: ['Bedford-Stuyvesant', 'Bedford Stuyvesant', 'Prospect Heights', 'Sunset Park', 'DUMBO', 'Fort Greene', 'Clinton Hill', 'Brooklyn Heights', 'Cobble Hill', 'Carroll Gardens', 'Boerum Hill', 'Gowanus', 'Red Hook', 'Bay Ridge', 'Bensonhurst', 'Sheepshead Bay', 'Brighton Beach', 'Coney Island', 'Canarsie', 'East New York', 'Brownsville', 'Kensington', 'Windsor Terrace', 'Ditmas Park', 'Prospect Lefferts Gardens', 'East Williamsburg', 'Borough Park', 'Midwood', 'Gravesend', 'Marine Park', 'East Flatbush', 'Cypress Hills', 'Vinegar Hill'],
      zipRanges: [[11201, 11256]],
      housingStyles: ['Brownstones', 'Pre-war elevator buildings', 'Walk-ups', 'Waterfront apartments'],
      nearbySpots: [
        { id: 'prospect-park', name: 'Prospect Park', kind: 'park', neighborhood: 'Park Slope', lat: 40.6602, lng: -73.969 },
        { id: 'brooklyn-bridge-park', name: 'Brooklyn Bridge Park', kind: 'park', neighborhood: 'Brooklyn Heights', lat: 40.7003, lng: -73.9967 },
        { id: 'mccarren-park', name: 'McCarren Park', kind: 'park', neighborhood: 'Williamsburg', lat: 40.7206, lng: -73.9517 },
        { id: 'dekalk-market', name: 'DeKalb Market Hall', kind: 'dining', neighborhood: 'Downtown Brooklyn', lat: 40.6905, lng: -73.9826 },
        { id: 'time-out-market', name: 'Time Out Market New York', kind: 'dining', neighborhood: 'DUMBO', lat: 40.7033, lng: -73.9918 },
        { id: 'atlantic-terminal', name: 'Atlantic Terminal', kind: 'transit', neighborhood: 'Downtown Brooklyn', lat: 40.6844, lng: -73.9777 },
      ],
      seoTitle: 'Brooklyn Borough Guide',
      seoDescription: 'Brooklyn neighborhoods, subway lines, housing styles, parks, and dining, with links to Brooklyn listings on Rhome.',
    },
    {
      slug: 'queens',
      name: 'Queens',
      tagline: 'Waterfront towers, garden apartments, and food halls.',
      summary: 'Queens is the largest borough by area. Long Island City and Astoria face the East River, while neighborhoods farther east mix pre-war buildings, garden apartments, and detached houses.',
      photo: { asset: 'nyc-borough-queens', alt: 'Queens waterfront promenade at sunset facing the Manhattan skyline' },
      center: { lat: 40.7282, lng: -73.8748 },
      zoom: 11,
      transitLines: [purple('7'), blue('A'), blue('E'), orange('F'), orange('M'), lime('G'), brown('J'), brown('Z'), yellow('N'), yellow('R'), yellow('W')],
      transitExtras: ['Express Bus', 'LIRR', 'NYC Ferry'],
      transitSummary: 'The 7 and the Queens Boulevard lines run to Midtown, and LIRR stations serve several neighborhoods.',
      neighborhoods: ['Astoria', 'Long Island City', 'Sunnyside', 'Jackson Heights', 'Forest Hills', 'Ridgewood', 'Flushing', 'Jamaica'],
      neighborhoodAliases: { 'Long Island City': ['LIC'] },
      matchNeighborhoods: ['LIC', 'Woodside', 'Elmhurst', 'Corona', 'Rego Park', 'Kew Gardens', 'Maspeth', 'Middle Village', 'Glendale', 'Bayside', 'Whitestone', 'College Point', 'Fresh Meadows', 'Ozone Park', 'Woodhaven', 'Richmond Hill', 'Howard Beach', 'Rockaway', 'Far Rockaway', 'Rockaway Beach', 'Hunters Point', 'Ditmars', 'Queens Village', 'Hollis', 'Briarwood', 'Jamaica Hills'],
      zipRanges: [[11004, 11005], [11101, 11120], [11351, 11499], [11690, 11697]],
      housingStyles: ['Waterfront apartments', 'Pre-war elevator buildings', 'Garden apartments', 'Detached houses'],
      nearbySpots: [
        { id: 'gantry-plaza', name: 'Gantry Plaza State Park', kind: 'park', neighborhood: 'Long Island City', lat: 40.7454, lng: -73.9585 },
        { id: 'flushing-meadows', name: 'Flushing Meadows Corona Park', kind: 'park', neighborhood: 'Flushing', lat: 40.7466, lng: -73.8448 },
        { id: 'astoria-park', name: 'Astoria Park', kind: 'park', neighborhood: 'Astoria', lat: 40.7794, lng: -73.9227 },
        { id: 'new-world-mall', name: 'New World Mall food court', kind: 'dining', neighborhood: 'Flushing', lat: 40.7583, lng: -73.8302 },
        { id: 'vernon-blvd', name: 'Vernon Boulevard dining', kind: 'dining', neighborhood: 'Long Island City', lat: 40.7438, lng: -73.9537 },
        { id: 'jamaica-station', name: 'Jamaica Station', kind: 'transit', neighborhood: 'Jamaica', lat: 40.6996, lng: -73.8084 },
      ],
      seoTitle: 'Queens Borough Guide',
      seoDescription: 'Queens neighborhoods, subway lines, housing styles, parks, and dining, with links to Queens listings on Rhome.',
    },
    {
      slug: 'bronx',
      name: 'The Bronx',
      tagline: 'Art Deco buildings and the city’s largest parks.',
      summary: 'The Bronx is the northernmost borough. Pre-war and Art Deco apartment buildings line avenues like the Grand Concourse, with large parks and a botanical garden nearby.',
      photo: { asset: 'nyc-borough-bronx', alt: 'Pre-war brick apartment buildings along a tree-lined Bronx avenue' },
      center: { lat: 40.8448, lng: -73.8648 },
      zoom: 12,
      transitLines: [red('1'), red('2'), green('4'), green('5'), green('6'), orange('B'), orange('D')],
      transitExtras: ['Express Bus', 'Metro-North', 'NYC Ferry'],
      transitSummary: 'North–south subway lines and Metro-North stations connect to Manhattan, with buses crossing the borough.',
      neighborhoods: ['Mott Haven', 'Concourse', 'Fordham', 'Belmont', 'Kingsbridge', 'Riverdale', 'Pelham Bay', 'Morris Park'],
      matchNeighborhoods: ['South Bronx', 'Grand Concourse', 'Highbridge', 'Melrose', 'Port Morris', 'Morrisania', 'Hunts Point', 'Longwood', 'Tremont', 'East Tremont', 'West Farms', 'University Heights', 'Morris Heights', 'Bedford Park', 'Norwood', 'Woodlawn', 'Wakefield', 'Williamsbridge', 'Allerton', 'Parkchester', 'Soundview', 'Castle Hill', 'Throgs Neck', 'Country Club', 'City Island', 'Co-op City', 'Spuyten Duyvil', 'Fieldston', 'Kingsbridge Heights', 'Van Nest', 'Pelham Parkway', 'Westchester Square'],
      aliases: ['Bronx'],
      zipRanges: [[10451, 10475]],
      housingStyles: ['Pre-war elevator buildings', 'Art Deco apartment houses', 'Walk-ups', 'Detached houses'],
      nearbySpots: [
        { id: 'nybg', name: 'New York Botanical Garden', kind: 'park', neighborhood: 'Bedford Park', lat: 40.8623, lng: -73.8775 },
        { id: 'van-cortlandt', name: 'Van Cortlandt Park', kind: 'park', neighborhood: 'Kingsbridge', lat: 40.8978, lng: -73.886 },
        { id: 'pelham-bay-park', name: 'Pelham Bay Park', kind: 'park', neighborhood: 'Pelham Bay', lat: 40.8656, lng: -73.808 },
        { id: 'arthur-ave', name: 'Arthur Avenue Retail Market', kind: 'dining', neighborhood: 'Belmont', lat: 40.8546, lng: -73.888 },
        { id: 'bronx-terminal-market', name: 'Bronx Terminal Market', kind: 'dining', neighborhood: 'Concourse', lat: 40.8216, lng: -73.9302 },
        { id: 'fordham-station', name: 'Fordham Station', kind: 'transit', neighborhood: 'Fordham', lat: 40.8615, lng: -73.8905 },
      ],
      seoTitle: 'The Bronx Borough Guide',
      seoDescription: 'Bronx neighborhoods, subway lines, housing styles, parks, and dining, with links to Bronx listings on Rhome.',
    },
    {
      slug: 'staten-island',
      name: 'Staten Island',
      tagline: 'Harbor views, the free ferry, and the Greenbelt.',
      summary: 'Staten Island lies across New York Harbor. Housing is mostly detached and semi-attached houses, with apartment buildings concentrated near the North Shore and the ferry terminal.',
      photo: { asset: 'nyc-borough-staten-island', alt: 'Orange Staten Island Ferry crossing the harbor past hillside homes' },
      center: { lat: 40.5795, lng: -74.1502 },
      zoom: 11,
      transitLines: [{ code: 'SIR', bg: '#0039A6', fg: '#FFFFFF', name: 'Staten Island Railway' }],
      transitExtras: ['Staten Island Ferry', 'Express Bus', 'NYC Ferry'],
      transitSummary: 'The Staten Island Railway runs to the St. George ferry terminal, and express buses cross into Brooklyn and Manhattan.',
      neighborhoods: ['St. George', 'Stapleton', 'Tompkinsville', 'New Dorp', 'Great Kills', 'Tottenville', 'West Brighton', 'Port Richmond'],
      neighborhoodAliases: { 'St. George': ['Saint George', 'St George'] },
      matchNeighborhoods: ['Saint George', 'Clifton', 'Rosebank', 'Dongan Hills', 'South Beach', 'Midland Beach', 'Eltingville', 'Annadale', 'Huguenot', "Prince's Bay", 'Princes Bay', 'Mariners Harbor', 'Westerleigh', 'Castleton Corners', 'Todt Hill', 'Grymes Hill', 'Silver Lake', 'Oakwood', 'Bay Terrace', 'Arden Heights', 'Bulls Head', 'New Springville'],
      zipRanges: [[10301, 10314]],
      housingStyles: ['Detached houses', 'Semi-attached houses', 'Townhouses', 'Waterfront apartments'],
      nearbySpots: [
        { id: 'st-george-ferry', name: 'St. George Ferry Terminal', kind: 'transit', neighborhood: 'St. George', lat: 40.6437, lng: -74.0736 },
        { id: 'snug-harbor', name: 'Snug Harbor Cultural Center', kind: 'landmark', neighborhood: 'Livingston', lat: 40.6436, lng: -74.1027 },
        { id: 'greenbelt', name: 'Staten Island Greenbelt', kind: 'park', neighborhood: 'Todt Hill', lat: 40.5886, lng: -74.1396 },
        { id: 'silver-lake-park', name: 'Silver Lake Park', kind: 'park', neighborhood: 'Silver Lake', lat: 40.6271, lng: -74.0963 },
        { id: 'empire-outlets', name: 'Empire Outlets', kind: 'dining', neighborhood: 'St. George', lat: 40.6453, lng: -74.0761 },
        { id: 'great-kills-park', name: 'Great Kills Park', kind: 'park', neighborhood: 'Great Kills', lat: 40.5443, lng: -74.1257 },
      ],
      seoTitle: 'Staten Island Borough Guide',
      seoDescription: 'Staten Island neighborhoods, railway and ferry connections, housing styles, parks, and dining, with links to Staten Island listings on Rhome.',
    },
  ],
  transitGuide: {
    title: 'Getting Around NYC',
    lead: 'Subways, buses, ferries, and cabs connect the five boroughs. Check the nearest lines for any listing before you tour.',
    modes: [
      { id: 'subway', title: 'Subway', body: 'The MTA subway runs 24 hours a day across Manhattan, Brooklyn, Queens, and the Bronx. The Staten Island Railway serves Staten Island.', photo: { asset: 'nyc-subway-platform', alt: 'Commuters waiting on an NYC subway platform as a train arrives' } },
      { id: 'bus', title: 'Bus & Ferry', body: 'Local and express buses fill in between subway lines. The Staten Island Ferry is free, and NYC Ferry routes link waterfront neighborhoods.', photo: { asset: 'nyc-bus-brownstones', alt: 'Blue-and-white NYC bus passing brownstones and sidewalk cafes' } },
      { id: 'cab', title: 'Cabs', body: 'Yellow cabs can be hailed on the street across the city, and green cabs serve the outer boroughs and upper Manhattan.', photo: { asset: 'nyc-avenue-cabs', alt: 'Yellow cabs driving down a New York City avenue' } },
    ],
  },
};

/** Every market Rhome has a guide for. Add new cities here. */
export const CITY_MARKETS: Record<string, CityMarketConfig> = {
  nyc: NYC,
};

export const DEFAULT_CITY_SLUG = 'nyc';

export function getCityMarket(citySlug: string = DEFAULT_CITY_SLUG): CityMarketConfig {
  return CITY_MARKETS[citySlug] || CITY_MARKETS[DEFAULT_CITY_SLUG];
}

export function getCityArea(slug: string | null | undefined, citySlug: string = DEFAULT_CITY_SLUG): CityAreaConfig | null {
  const s = String(slug ?? '').trim().toLowerCase();
  if (!s) return null;
  return getCityMarket(citySlug).areas.find((a) => a.slug === s) || null;
}

export function cityAreaPath(slug?: string | null, citySlug: string = DEFAULT_CITY_SLUG): string {
  const base = '/' + getCityMarket(citySlug).routeBase;
  return slug ? `${base}/${slug}` : base;
}

/** Search text that scopes the listing feed to this area. */
export function cityAreaSearchTerm(area: CityAreaConfig): string {
  return area.name;
}
