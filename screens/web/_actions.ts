import { Platform } from 'react-native';

export function notify(message: string) {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    window.alert(message);
  }
}

export function confirmAction(message: string): boolean {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    return window.confirm(message);
  }
  return false;
}

export function promptAction(message: string, defaultValue = ''): string | null {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    return window.prompt(message, defaultValue);
  }
  return null;
}

export async function copyToClipboard(text: string): Promise<boolean> {
  if (Platform.OS !== 'web' || typeof navigator === 'undefined') return false;
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function openUrl(url: string) {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    window.open(url, '_blank');
  }
}

const STORAGE_PREFIX = 'rhome.web.';

export function readStoredJson<T>(key: string, fallback: T): T {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(STORAGE_PREFIX + key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed == null ? fallback : (parsed as T);
  } catch {
    return fallback;
  }
}

export function writeStoredJson<T>(key: string, value: T): void {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(value));
  } catch {
    /* ignore quota / serialization errors */
  }
}

export type StoredMessage = {
  id: string;
  from: 'me' | 'them';
  text: string;
  when: string;
};

export function loadThread(conversationId: string): StoredMessage[] {
  const parsed = readStoredJson<unknown>(`chat.thread.${conversationId}`, []);
  if (!Array.isArray(parsed)) return [];
  return parsed.filter(
    (m: any) =>
      m &&
      typeof m.id === 'string' &&
      (m.from === 'me' || m.from === 'them') &&
      typeof m.text === 'string' &&
      typeof m.when === 'string',
  ) as StoredMessage[];
}

export function saveThread(conversationId: string, messages: StoredMessage[]): void {
  writeStoredJson(`chat.thread.${conversationId}`, messages);
}

export function formatNowTime(): string {
  const d = new Date();
  let h = d.getHours();
  const m = d.getMinutes().toString().padStart(2, '0');
  const ampm = h >= 12 ? 'PM' : 'AM';
  h = h % 12;
  if (h === 0) h = 12;
  return `${h}:${m} ${ampm}`;
}

export const STORAGE_KEYS = {
  exploreSavedListings: 'explore.savedListings',
  exploreQuickFilters: 'explore.quickFilters',
  exploreTypeFilter: 'explore.typeFilter',
  exploreAdvancedFilters: 'explore.advancedFilters',
} as const;

export type ExploreAdvancedFilters = {
  minPrice: number | null;
  maxPrice: number | null;
  beds: 'any' | 'studio' | '1' | '2' | '3+';
  amenities: string[];
};

export const DEFAULT_ADVANCED_FILTERS: ExploreAdvancedFilters = {
  minPrice: null,
  maxPrice: null,
  beds: 'any',
  amenities: [],
};
