import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { useAuth } from './AuthContext';
import { getUpcomingEventBadgeCount } from '../services/eventService';
import { createErrorHandler } from '../utils/errorLogger';

interface EventsBadgeContextType {
  upcomingEventCount: number;
  refreshEventBadge: () => void;
}

const EventsBadgeContext = createContext<EventsBadgeContextType>({
  upcomingEventCount: 0,
  refreshEventBadge: () => {},
});

export const useEventsBadge = () => useContext(EventsBadgeContext);

const REFRESH_INTERVAL_MS = 5 * 60 * 1000;

export const EventsBadgeProvider = ({ children }: { children: React.ReactNode }) => {
  const { user } = useAuth();
  const [upcomingEventCount, setUpcomingEventCount] = useState(0);

  const refreshEventBadge = useCallback(() => {
    if (!user?.id) {
      setUpcomingEventCount(0);
      return;
    }
    getUpcomingEventBadgeCount(user.id)
      .then(setUpcomingEventCount)
      .catch(createErrorHandler('EventsBadgeContext', 'getUpcomingEventBadgeCount'));
  }, [user?.id]);

  useEffect(() => {
    if (!user?.id) {
      setUpcomingEventCount(0);
      return;
    }
    refreshEventBadge();
    const interval = setInterval(refreshEventBadge, REFRESH_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [user?.id, refreshEventBadge]);

  const value = useMemo(
    () => ({ upcomingEventCount, refreshEventBadge }),
    [upcomingEventCount, refreshEventBadge]
  );

  return (
    <EventsBadgeContext.Provider value={value}>
      {children}
    </EventsBadgeContext.Provider>
  );
};
