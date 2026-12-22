import { useEffect, useState } from 'react';
import {
  detectBrowsingCityOnce,
  getGeoCityState,
  subscribeGeoCity,
  getManualBrowseCity,
  subscribeManualBrowseCity,
  setManualBrowseCity,
} from '../utils/geoCity';

/**
 * geo-city-browsing-1222: browsing city for web Explore / Roommates.
 * Manual choice this session (typing a city in search) wins; otherwise the geolocation default
 * (own city if it is an active launch city, else New York). null = show all cities.
 */
export function useBrowseCity(): { browseCity: string | null; manual: boolean; detectedCity: string | null } {
  const [, force] = useState(0);
  useEffect(() => {
    const bump = () => force((n) => n + 1);
    const a = subscribeGeoCity(bump);
    const b = subscribeManualBrowseCity(bump);
    detectBrowsingCityOnce().catch(() => {});
    return () => { a(); b(); };
  }, []);
  const manual = getManualBrowseCity();
  const geo = getGeoCityState();
  return {
    browseCity: manual !== undefined ? manual : geo.browseCity,
    manual: manual !== undefined,
    detectedCity: geo.detectedCity,
  };
}

export { setManualBrowseCity };
