/** Bundled photos referenced by constants/cityAreas.ts. Metro needs static require paths. */
export const CITY_AREA_PHOTOS: Record<string, any> = {
  'nyc-skyline-golden': require('../../assets/images/editorial/nyc-skyline-golden.jpg'),
  'brooklyn-stoops-golden': require('../../assets/images/editorial/brooklyn-stoops-golden.jpg'),
  'nyc-borough-queens': require('../../assets/images/editorial/nyc-borough-queens.jpg'),
  'nyc-borough-bronx': require('../../assets/images/editorial/nyc-borough-bronx.jpg'),
  'nyc-borough-staten-island': require('../../assets/images/editorial/nyc-borough-staten-island.jpg'),
  'nyc-subway-platform': require('../../assets/images/editorial/nyc-subway-platform.jpg'),
  'nyc-bus-brownstones': require('../../assets/images/editorial/nyc-bus-brownstones.jpg'),
  'nyc-avenue-cabs': require('../../assets/images/editorial/nyc-avenue-cabs.jpg'),
};

export function cityAreaPhotoSource(asset: string): any {
  return CITY_AREA_PHOTOS[asset];
}
