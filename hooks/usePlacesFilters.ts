/**
 * usePlacesFilters: shared filter state hook for the Places Filters panel on all four surfaces.
 *
 * - Holds committed filters (applied to results) and draft filters (edited inside the open panel).
 * - activeCount: badge value for the committed filters (draftActiveCount for the panel).
 * - reset(): clears the draft; resetAll(): clears draft + committed.
 * - Live "Show N places": counts the DRAFT filters, debounced (default 300 ms), ignoring stale responses.
 * - Web: committed filters sync to URL query params (replaceState) so reloads and shared links keep them.
 * - Native: committed filters persist in AsyncStorage.
 * No visual decisions here; Designer owns the panel UI.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  countActivePlacesFilters,
  placesFiltersKey,
  resetPlacesFilters,
  sanitizePlacesFilters,
  setAmenityImportance,
  updatePlacesFilters,
  type AmenityImportance,
  type PlacesFilterState,
} from '../utils/placesFilters/model';
import {
  hasPlacesFilterParams,
  parsePlacesFiltersFromSearch,
  writePlacesFiltersToSearch,
} from '../utils/placesFilters/url';
import { countPlaces, showPlacesLabel } from '../services/placesFilterService';

export const PLACES_FILTERS_STORAGE_KEY = 'rhome.placesFilters.v1';
export const PLACES_COUNT_DEBOUNCE_MS = 250;

export interface UsePlacesFiltersOptions {
  excludeHostId?: string | null;
  debounceMs?: number;
  /** Set false to skip URL / storage persistence (e.g. embedded previews). */
  persist?: boolean;
  initial?: Partial<PlacesFilterState> | null;
}

function isWeb(): boolean {
  return Platform.OS === 'web' && typeof window !== 'undefined' && !!window.location;
}

function readWebUrlFilters(): PlacesFilterState | null {
  if (!isWeb()) return null;
  try {
    return hasPlacesFilterParams(window.location.search) ? parsePlacesFiltersFromSearch(window.location.search) : null;
  } catch {
    return null;
  }
}

function writeWebUrlFilters(f: PlacesFilterState) {
  if (!isWeb()) return;
  try {
    const next = writePlacesFiltersToSearch(window.location.search, f);
    window.history.replaceState(window.history.state, '', window.location.pathname + next + window.location.hash);
  } catch { /* no-op */ }
}

export function usePlacesFilters(opts: UsePlacesFiltersOptions = {}) {
  const persist = opts.persist !== false;
  const debounceMs = opts.debounceMs ?? PLACES_COUNT_DEBOUNCE_MS;
  const [committed, setCommitted] = useState<PlacesFilterState>(() =>
    sanitizePlacesFilters((persist ? readWebUrlFilters() : null) ?? opts.initial ?? {}),
  );
  const [draft, setDraft] = useState<PlacesFilterState>(committed);
  const [hydrated, setHydrated] = useState<boolean>(() => Platform.OS === 'web' || !persist);

  // Native: restore saved filters unless initial filters were passed.
  useEffect(() => {
    if (Platform.OS === 'web' || !persist) return;
    let alive = true;
    (async () => {
      try {
        if (!opts.initial) {
          const raw = await AsyncStorage.getItem(PLACES_FILTERS_STORAGE_KEY);
          if (alive && raw) {
            const f = sanitizePlacesFilters(JSON.parse(raw));
            setCommitted(f);
            setDraft(f);
          }
        }
      } catch { /* ignore corrupt storage */ }
      if (alive) setHydrated(true);
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Web: back/forward navigation restores filters from the URL.
  useEffect(() => {
    if (!isWeb() || !persist) return;
    const onPop = () => {
      const f = readWebUrlFilters() ?? resetPlacesFilters();
      setCommitted(f);
      setDraft(f);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [persist]);

  const persistCommitted = useCallback((f: PlacesFilterState) => {
    if (!persist) return;
    if (Platform.OS === 'web') writeWebUrlFilters(f);
    else AsyncStorage.setItem(PLACES_FILTERS_STORAGE_KEY, JSON.stringify(f)).catch(() => undefined);
  }, [persist]);

  const commit = useCallback((next: PlacesFilterState) => {
    const f = sanitizePlacesFilters(next);
    setCommitted(f);
    setDraft(f);
    persistCommitted(f);
  }, [persistCommitted]);

  const apply = useCallback(() => commit(draft), [commit, draft]);
  const setApplied = useCallback((next: Partial<PlacesFilterState> | PlacesFilterState) => commit(sanitizePlacesFilters({ ...committed, ...next })), [commit, committed]);

  const updateDraft = useCallback((patch: Partial<PlacesFilterState>) => setDraft((d) => updatePlacesFilters(d, patch)), []);
  const setDraftAmenity = useCallback((id: string, importance: AmenityImportance | null) => setDraft((d) => setAmenityImportance(d, id, importance)), []);
  const reset = useCallback(() => setDraft(resetPlacesFilters()), []);
  const resetAll = useCallback(() => commit(resetPlacesFilters()), [commit]);
  const openPanel = useCallback(() => setDraft(committed), [committed]);
  const cancelPanel = useCallback(() => setDraft(committed), [committed]);

  // Live debounced count for the draft filters.
  const [previewCount, setPreviewCount] = useState<number | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const seq = useRef(0);
  const draftKey = placesFiltersKey(draft);
  useEffect(() => {
    const my = ++seq.current;
    setPreviewLoading(true);
    const t = setTimeout(async () => {
      try {
        const res = await countPlaces(draft, { excludeHostId: opts.excludeHostId ?? null });
        if (seq.current !== my) return;
        setPreviewCount(res.count);
        setPreviewError(null);
      } catch (e: any) {
        if (seq.current !== my) return;
        setPreviewError(String(e?.message ?? e));
      } finally {
        if (seq.current === my) setPreviewLoading(false);
      }
    }, debounceMs);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftKey, debounceMs, opts.excludeHostId]);

  const activeCount = useMemo(() => countActivePlacesFilters(committed), [committed]);
  const draftActiveCount = useMemo(() => countActivePlacesFilters(draft), [draft]);

  return {
    /** Filters currently applied to the Places results. */
    filters: committed,
    /** Filters being edited in the panel (not applied until apply()). */
    draft,
    hydrated,
    activeCount,
    draftActiveCount,
    updateDraft,
    setDraftAmenity,
    apply,
    setApplied,
    reset,
    resetAll,
    openPanel,
    cancelPanel,
    previewCount,
    previewLoading,
    previewError,
    showPlacesLabel: showPlacesLabel(previewCount),
    committedKey: placesFiltersKey(committed),
  };
}
