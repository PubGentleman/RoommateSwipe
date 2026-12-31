/**
 * Redesign Batch 3 borough pages: display lists and photos from Designer's batch-3 mocks.
 * Keyed by constants/cityAreas.ts slugs so the UI never hardcodes borough names.
 */
export const BOROUGH_INDEX_NEIGHBORHOODS: Record<string, string[]> = {
  brooklyn: ['Williamsburg', 'Bushwick', 'Bed-Stuy', 'Crown Heights', 'Park Slope'],
  manhattan: ['East Village', 'Harlem', 'Upper West Side', 'Lower East Side', 'Chelsea'],
  queens: ['Astoria', 'Long Island City', 'Sunnyside', 'Jackson Heights', 'Forest Hills'],
  bronx: ['Mott Haven', 'Riverdale', 'Pelham Bay', 'Concourse', 'Fordham'],
  'staten-island': ['St. George', 'Stapleton', 'New Dorp', 'Great Kills'],
};

/** Detail page chips. Only Brooklyn is listed in the mock; other boroughs use their full constants list. */
export const BOROUGH_DETAIL_NEIGHBORHOODS: Record<string, string[]> = {
  brooklyn: ['Williamsburg', 'Bushwick', 'Bed-Stuy', 'Crown Heights', 'Park Slope', 'Greenpoint', 'Fort Greene', 'Prospect Heights', 'DUMBO', 'Carroll Gardens', 'Flatbush', 'Bay Ridge'],
};

export const BOROUGH_CARD_PHOTOS: Record<string, { src: any; alt: string }> = {
  brooklyn: { src: require('../assets/offer/nyc-brownstone-street.jpg'), alt: 'Brooklyn, NYC' },
  manhattan: { src: require('../assets/images/editorial/nyc-brownstone-interior.jpg'), alt: 'Manhattan, NYC' },
  queens: { src: require('../assets/images/editorial/nyc-borough-queens.jpg'), alt: 'Queens, NYC' },
  bronx: { src: require('../assets/images/editorial/nyc-borough-bronx.jpg'), alt: 'The Bronx, NYC' },
  'staten-island': { src: require('../assets/images/editorial/nyc-borough-staten-island.jpg'), alt: 'Staten Island, NYC' },
};
