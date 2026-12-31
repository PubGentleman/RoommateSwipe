import { useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';

/**
 * In-app toast instead of window.alert (Designer S6). A <WebToastHost/> (mounted by WebPage)
 * subscribes; if none is mounted, falls back to window.alert so nothing is silently lost.
 */
import { palette } from '../../constants/tokens';
export type ToastItem = { id: number; message: string; action?: { label: string; onPress: () => void } };
type ToastListener = (t: ToastItem) => void;
const toastListeners = new Set<ToastListener>();
let toastSeq = 0;
export function subscribeToasts(fn: ToastListener): () => void {
  toastListeners.add(fn);
  return () => { toastListeners.delete(fn); };
}
export function notify(message: string, action?: ToastItem['action']) {
  if (toastListeners.size > 0) {
    const t: ToastItem = action ? { id: ++toastSeq, message, action } : { id: ++toastSeq, message };
    toastListeners.forEach((fn) => fn(t));
    return;
  }
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    window.alert(message);
  }
}

export type ConfirmModalVariant = 'danger' | 'warning' | 'info' | 'success';
export type ConfirmModalOptions = {
  title?: string;
  confirmText?: string;
  cancelText?: string;
  variant?: ConfirmModalVariant;
};
export type ConfirmModalRequest = ConfirmModalOptions & {
  id: number;
  message: string;
  resolve: (ok: boolean) => void;
};
export type PromptModalOptions = {
  title?: string;
  confirmText?: string;
  cancelText?: string;
  placeholder?: string;
};
export type PromptModalRequest = PromptModalOptions & {
  id: number;
  message: string;
  defaultValue?: string;
  resolve: (value: string | null) => void;
};

type ConfirmListener = (req: ConfirmModalRequest) => void;
type PromptListener = (req: PromptModalRequest) => void;
const confirmListeners = new Set<ConfirmListener>();
const promptListeners = new Set<PromptListener>();
let modalSeq = 0;

export function subscribeConfirms(fn: ConfirmListener): () => void {
  confirmListeners.add(fn);
  return () => { confirmListeners.delete(fn); };
}

export function subscribePrompts(fn: PromptListener): () => void {
  promptListeners.add(fn);
  return () => { promptListeners.delete(fn); };
}

export function inferConfirmVariant(message: string): ConfirmModalVariant {
  if (/\b(delete|permanently|remove|revoke|unblock|cancel|leave|decline|release|log out|sign out)\b/i.test(message)) {
    return /\b(delete|permanently|remove|revoke)\b/i.test(message) ? 'danger' : 'warning';
  }
  return 'info';
}

/**
 * In-app confirmation modal on web (via <WebConfirmHost/>), replacing browser window.confirm().
 * Falls back to window.confirm only when no host is mounted (e.g., isolated tests).
 */
export function confirmAction(message: string, opts?: ConfirmModalOptions): Promise<boolean> {
  if (confirmListeners.size > 0) {
    return new Promise<boolean>((resolve) => {
      const req: ConfirmModalRequest = {
        id: ++modalSeq,
        message,
        variant: opts?.variant ?? inferConfirmVariant(message),
        title: opts?.title,
        confirmText: opts?.confirmText,
        cancelText: opts?.cancelText,
        resolve,
      };
      confirmListeners.forEach((fn) => fn(req));
    });
  }
  if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.confirm === 'function') {
    return Promise.resolve(window.confirm(message));
  }
  return Promise.resolve(false);
}

/**
 * In-app text prompt modal on web (via <WebConfirmHost/>), replacing browser window.prompt().
 * Falls back to window.prompt only when no host is mounted (e.g., isolated tests).
 */
export function promptAction(message: string, defaultValue = '', opts?: PromptModalOptions): Promise<string | null> {
  if (promptListeners.size > 0) {
    return new Promise<string | null>((resolve) => {
      const req: PromptModalRequest = {
        id: ++modalSeq,
        message,
        defaultValue,
        title: opts?.title,
        confirmText: opts?.confirmText,
        cancelText: opts?.cancelText,
        placeholder: opts?.placeholder,
        resolve,
      };
      promptListeners.forEach((fn) => fn(req));
    });
  }
  if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.prompt === 'function') {
    return Promise.resolve(window.prompt(message, defaultValue));
  }
  return Promise.resolve(null);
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

export function useSyncedStoredJson<T>(
  key: string,
  fallback: T,
): [T, React.Dispatch<React.SetStateAction<T>>] {
  const [value, setValue] = useState<T>(() => readStoredJson<T>(key, fallback));

  // Track the latest serialized value we wrote so we can ignore the storage
  // event our own tab might (in some browsers) still receive.
  const lastWrittenRef = useRef<string | null>(null);

  useEffect(() => {
    try {
      lastWrittenRef.current = JSON.stringify(value);
    } catch {
      lastWrittenRef.current = null;
    }
    writeStoredJson(key, value);
  }, [key, value]);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const fullKey = STORAGE_PREFIX + key;
    const onStorage = (e: StorageEvent) => {
      if (e.storageArea && e.storageArea !== window.localStorage) return;
      if (e.key !== fullKey) return;
      const raw = e.newValue;
      if (raw === lastWrittenRef.current) return;
      if (raw == null) {
        setValue(fallback);
        return;
      }
      try {
        const parsed = JSON.parse(raw);
        setValue(parsed == null ? fallback : (parsed as T));
      } catch {
        /* ignore malformed payloads from other tabs */
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
    // `fallback` intentionally excluded — treated as a stable initial value.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return [value, setValue];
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

export type RenterGroup = {
  id: string;
  name: string;
  gradient: [string, string];
};

// Mock source of the current renter's groups, kept in sync with the group
// conversations rendered by WebMessagesScreen (matching ids so messages posted
// to a group land in the right thread) and WebGroupsScreen.
export const RENTER_GROUPS: RenterGroup[] = [
  { id: '3', name: 'Team Brooklyn 🏠', gradient: [palette.coral, '#FFA500'] },
];

export function getRenterGroups(): RenterGroup[] {
  return RENTER_GROUPS;
}

export type ExploreAdvancedFilters = {
  minPrice: number | null;
  maxPrice: number | null;
  beds: 'any' | 'studio' | '1' | '2' | '3+';
  amenities: string[];
  /** Lease lengths wanted (listings_lease_term_check values). Empty/absent = any. */
  lease?: string[];
};

export const DEFAULT_ADVANCED_FILTERS: ExploreAdvancedFilters = {
  minPrice: null,
  maxPrice: null,
  beds: 'any',
  amenities: [],
};

export function withTimeout<T>(p: Promise<T>, ms = 10000, label = 'request'): Promise<T> {
  return Promise.race([
    p,
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(new Error(`${label} timed out`)), ms)
    ),
  ]);
}


