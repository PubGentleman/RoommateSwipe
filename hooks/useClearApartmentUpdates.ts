import { useCallback } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { useAuth } from '../contexts/AuthContext';
import { clearApartmentUpdates } from '../services/apartmentUpdatesService';

/** Clear the renter's unread apartment status changes whenever My apartments is opened. */
export function useClearApartmentUpdates() {
  const auth: any = useAuth();
  const userId: string | undefined = auth?.user?.id;
  useFocusEffect(useCallback(() => {
    if (userId) clearApartmentUpdates(userId).catch(() => {});
  }, [userId]));
}
