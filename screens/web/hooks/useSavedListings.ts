import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../../../contexts/AuthContext';
import {
  getSavedListingIds,
  saveListing,
  unsaveListing,
} from '../../../services/savedListingService';
import { readStoredJson, writeStoredJson, STORAGE_KEYS, notify } from '../_actions';

type SavedSync = {
  saved: string[];
  isSaved: (id: string) => boolean;
  toggle: (id: string) => Promise<void>;
  reload: () => Promise<void>;
};

const GUEST_KEY = STORAGE_KEYS.exploreSavedListings;
const userKey = (uid: string) => `${GUEST_KEY}.${uid}`;

export function useSavedListings(): SavedSync {
  const { user } = useAuth();
  const userId = user?.id;
  const cacheKey = useMemo(() => (userId ? userKey(userId) : GUEST_KEY), [userId]);
  const [saved, setSaved] = useState<string[]>(() => readStoredJson<string[]>(cacheKey, []));
  const inFlight = useRef<Set<string>>(new Set());

  useEffect(() => {
    setSaved(readStoredJson<string[]>(cacheKey, []));
  }, [cacheKey]);

  useEffect(() => { writeStoredJson(cacheKey, saved); }, [cacheKey, saved]);

  const reload = useCallback(async () => {
    if (!userId) {
      setSaved(readStoredJson<string[]>(GUEST_KEY, []));
      return;
    }
    try {
      const ids = await getSavedListingIds(userId);
      setSaved(ids);
    } catch (e: any) {
      console.warn('[useSavedListings] reload failed', e?.message || e);
    }
  }, [userId]);

  useEffect(() => { reload(); }, [reload]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onStorage = (e: StorageEvent) => {
      if (e.key && e.key.endsWith(cacheKey)) {
        setSaved(readStoredJson<string[]>(cacheKey, []));
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [cacheKey]);

  const isSaved = useCallback((id: string) => saved.includes(id), [saved]);

  const toggle = useCallback(async (id: string) => {
    if (inFlight.current.has(id)) return;
    inFlight.current.add(id);
    const wasSaved = saved.includes(id);
    setSaved((arr) => (wasSaved ? arr.filter((x) => x !== id) : [...arr, id]));
    try {
      if (!userId) {
        // Option H1 browse-before-signup: guests are prompted to create an account instead of saving locally.
        setSaved((arr) => (wasSaved ? [...arr, id] : arr.filter((x) => x !== id)));
        notify('Sign up to save rooms and unlock roommate swiping.');
        return;
      }
      if (wasSaved) await unsaveListing(userId, id);
      else await saveListing(userId, id);
    } catch (e: any) {
      setSaved((arr) => (wasSaved ? [...arr, id] : arr.filter((x) => x !== id)));
      console.warn('[useSavedListings] toggle failed', e?.message || e);
      notify(wasSaved ? `Could not unsave: ${e?.message || 'unknown error'}` : `Could not save: ${e?.message || 'unknown error'}`);
    } finally {
      inFlight.current.delete(id);
    }
  }, [saved, userId]);

  return { saved, isSaved, toggle, reload };
}
