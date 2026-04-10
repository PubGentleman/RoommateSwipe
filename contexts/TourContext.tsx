import React, { createContext, useContext, useState, useEffect, useMemo, useCallback } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

const TOUR_KEY = '@rhome/completed_tours';

interface TourContextType {
  hasSeenTour: (tourId: string) => boolean;
  markTourSeen: (tourId: string) => void;
  resetTours: () => void;
  loaded: boolean;
}

const TourContext = createContext<TourContextType>({
  hasSeenTour: () => true,
  markTourSeen: () => {},
  resetTours: () => {},
  loaded: false,
});

export const TourProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [seenTours, setSeenTours] = useState<Set<string>>(new Set());
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(TOUR_KEY).then(stored => {
      if (stored) setSeenTours(new Set(JSON.parse(stored)));
      setLoaded(true);
    }).catch(() => setLoaded(true));
  }, []);

  const hasSeenTour = useCallback((tourId: string) => !loaded || seenTours.has(tourId), [loaded, seenTours]);

  const markTourSeen = useCallback((tourId: string) => {
    setSeenTours(prev => {
      const next = new Set(prev);
      next.add(tourId);
      AsyncStorage.setItem(TOUR_KEY, JSON.stringify([...next]));
      return next;
    });
  }, []);

  const resetTours = useCallback(() => {
    setSeenTours(new Set());
    AsyncStorage.removeItem(TOUR_KEY);
  }, []);

  const tourValue = useMemo(() => ({ hasSeenTour, markTourSeen, resetTours, loaded }), [hasSeenTour, markTourSeen, resetTours, loaded]);

  return (
    <TourContext.Provider value={tourValue}>
      {children}
    </TourContext.Provider>
  );
};

export const useTour = () => useContext(TourContext);
