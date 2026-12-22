import React, { createContext, useContext, useState, useEffect, useCallback, useRef, useMemo } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAuth } from './AuthContext';
import { createErrorHandler } from '../utils/errorLogger';
import {
  detectBrowsingCityOnce,
  getGeoCityState,
  subscribeGeoCity,
  getManualBrowseCity,
  setManualBrowseCity,
} from '../utils/geoCity';
import { DEFAULT_FALLBACK_CITY, normalizeCityName } from '../constants/launchCities';

const SELECTED_CITY_KEY = 'rhome_selected_city';
const SELECTED_SUB_AREA_KEY = 'rhome_selected_sub_area';
const RECENT_CITIES_KEY = 'rhome_recent_cities';
const MAX_RECENT_CITIES = 3;

interface CityContextType {
  activeCity: string | null;
  activeSubArea: string | null;
  recentCities: string[];
  initialized: boolean;
  setActiveCity: (city: string | null) => void;
  setActiveSubArea: (subArea: string | null) => void;
  addRecentCity: (city: string) => void;
}

const CityContext = createContext<CityContextType>({
  activeCity: null,
  activeSubArea: null,
  recentCities: [],
  initialized: false,
  setActiveCity: () => {},
  setActiveSubArea: () => {},
  addRecentCity: () => {},
});

export const useCityContext = () => useContext(CityContext);

export const CityProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const [activeCity, setActiveCityState] = useState<string | null>(null);
  const [activeSubArea, setActiveSubAreaState] = useState<string | null>(null);
  const [recentCities, setRecentCitiesState] = useState<string[]>([]);
  const [initialized, setInitialized] = useState(false);
  // geo-city-browsing-1222: a saved city from an earlier visit, or a choice made this session, is a manual choice.
  const hasUserSetCity = useRef(false);
  const [geoCity, setGeoCity] = useState<string>(getGeoCityState().browseCity);

  useEffect(() => {
    const loadSavedCity = async () => {
      try {
        const [savedCity, savedSubArea, savedRecent] = await Promise.all([
          AsyncStorage.getItem(SELECTED_CITY_KEY),
          AsyncStorage.getItem(SELECTED_SUB_AREA_KEY),
          AsyncStorage.getItem(RECENT_CITIES_KEY),
        ]);
        // A manual choice made earlier in this session (web navigation remounts) wins too.
        const sessionManual = getManualBrowseCity();
        if (sessionManual !== undefined) {
          setActiveCityState(sessionManual);
          hasUserSetCity.current = true;
        } else if (savedCity) {
          const savedNorm = normalizeCityName(savedCity) || savedCity;
          setActiveCityState(savedNorm);
          hasUserSetCity.current = true;
          setManualBrowseCity(savedNorm);
        } else {
          // Default: geolocation city when it is an active launch city, else New York (never blocks on location).
          setActiveCityState(getGeoCityState().browseCity || DEFAULT_FALLBACK_CITY);
        }
        if (savedSubArea) {
          setActiveSubAreaState(savedSubArea);
        }
        if (savedRecent) {
          setRecentCitiesState(JSON.parse(savedRecent));
        }
      } catch (e) {
      }
      setInitialized(true);
      detectBrowsingCityOnce().catch(() => {});
    };
    loadSavedCity();
  }, []);

  // Apply the geolocation result when it lands, unless the renter chose a city (then it is never overwritten).
  useEffect(() => {
    const unsub = subscribeGeoCity((s) => {
      setGeoCity(s.browseCity);
      if (!hasUserSetCity.current && getManualBrowseCity() === undefined) {
        setActiveCityState(s.browseCity || DEFAULT_FALLBACK_CITY);
      }
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!initialized || hasUserSetCity.current || getManualBrowseCity() !== undefined) return;
    const next = geoCity || DEFAULT_FALLBACK_CITY;
    if (activeCity !== next && !activeCity) setActiveCityState(next);
  }, [user?.profileData?.city, user?.city, initialized, activeCity, geoCity]);

  const addRecentCity = useCallback((city: string) => {
    setRecentCitiesState(prev => {
      const updated = [city, ...prev.filter(c => c !== city)].slice(0, MAX_RECENT_CITIES);
      AsyncStorage.setItem(RECENT_CITIES_KEY, JSON.stringify(updated)).catch(createErrorHandler('CityContext', 'setItem'));
      return updated;
    });
  }, []);

  const setActiveSubArea = useCallback((subArea: string | null) => {
    setActiveSubAreaState(subArea);
    if (subArea) {
      AsyncStorage.setItem(SELECTED_SUB_AREA_KEY, subArea).catch(createErrorHandler('CityContext', 'setItem'));
    } else {
      AsyncStorage.removeItem(SELECTED_SUB_AREA_KEY).catch(createErrorHandler('CityContext', 'removeItem'));
    }
  }, []);

  const setActiveCity = useCallback((city: string | null) => {
    // Choosing a borough ("Brooklyn") browses all of New York, because listings store borough names in city.
    const next = city ? (normalizeCityName(city) || city) : city;
    setActiveCityState(next);
    setActiveSubArea(null);
    hasUserSetCity.current = true;
    setManualBrowseCity(next);
    if (city) {
      AsyncStorage.setItem(SELECTED_CITY_KEY, next as string).catch(createErrorHandler('CityContext', 'setItem'));
      addRecentCity(next as string);
    } else {
      AsyncStorage.removeItem(SELECTED_CITY_KEY).catch(createErrorHandler('CityContext', 'removeItem'));
    }
  }, [addRecentCity, setActiveSubArea]);

  return (
    <CityContext.Provider value={useMemo(() => ({ activeCity, activeSubArea, recentCities, initialized, setActiveCity, setActiveSubArea, addRecentCity }), [activeCity, activeSubArea, recentCities, initialized, setActiveCity, setActiveSubArea, addRecentCity])}>
      {children}
    </CityContext.Provider>
  );
};
