/**
 * Wizard drafts (onboard-fix-1215): keep a half-finished wizard (roommate / place preferences, listing wizard) across a
 * reload. Stored per user in AsyncStorage, which is localStorage on the website and device storage on the phone.
 * Pure helpers (key, serialize, parse) are separate from storage so they can be unit tested.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

/** Drafts older than this are ignored (and removed) on load. */
export const WIZARD_DRAFT_TTL_MS = 14 * 24 * 60 * 60 * 1000;

export type WizardDraft<T> = { step: number; data: T; savedAt: number };

/** One key per wizard per user, so a shared computer never shows one person's draft to another. */
export function wizardDraftKey(name: string, userId: string): string {
  return '@rhome/wizard-draft:' + name + ':' + userId;
}

export function serializeWizardDraft<T>(step: number, data: T, version: number, now: number = Date.now()): string {
  return JSON.stringify({ v: version, step, data, savedAt: now });
}

/**
 * Parse a stored draft. Returns null for anything missing, malformed, from another version or older than the TTL.
 * The step is clamped to 0..maxStep.
 */
export function parseWizardDraft<T>(
  raw: string | null | undefined,
  opts: { version: number; maxStep: number; now?: number; ttlMs?: number },
): WizardDraft<T> | null {
  if (!raw) return null;
  let o: any;
  try { o = JSON.parse(raw); } catch { return null; }
  if (!o || typeof o !== 'object' || o.v !== opts.version) return null;
  if (!o.data || typeof o.data !== 'object') return null;
  const savedAt = Number(o.savedAt);
  const now = opts.now ?? Date.now();
  if (!Number.isFinite(savedAt) || now - savedAt > (opts.ttlMs ?? WIZARD_DRAFT_TTL_MS)) return null;
  const s = Number(o.step);
  const step = Number.isFinite(s) ? Math.max(0, Math.min(opts.maxStep, Math.floor(s))) : 0;
  return { step, data: o.data as T, savedAt };
}

export async function loadWizardDraft<T>(name: string, userId: string, opts: { version: number; maxStep: number }): Promise<WizardDraft<T> | null> {
  if (!userId) return null;
  try {
    const key = wizardDraftKey(name, userId);
    const raw = await AsyncStorage.getItem(key);
    const d = parseWizardDraft<T>(raw, opts);
    if (raw && !d) await AsyncStorage.removeItem(key);
    return d;
  } catch {
    return null;
  }
}

export async function saveWizardDraft<T>(name: string, userId: string, step: number, data: T, version: number): Promise<void> {
  if (!userId) return;
  try { await AsyncStorage.setItem(wizardDraftKey(name, userId), serializeWizardDraft(step, data, version)); } catch { /* storage full or blocked: draft is best effort */ }
}

export async function clearWizardDraft(name: string, userId: string): Promise<void> {
  if (!userId) return;
  try { await AsyncStorage.removeItem(wizardDraftKey(name, userId)); } catch { /* ignore */ }
}
