/**
 * One-time confirm step for turning a roommate gender preference on (Legal, Dec 2 2026).
 * The first time a person moves from "any" (or nothing) to a real preference we show GENDER_PREFERENCE_CONFIRM
 * (Confirm / Cancel). The preference is NOT saved until they confirm. After a confirm we remember it per person, so
 * later changes do not ask again. Pure logic: the question and the memory are passed in, so it works on web and native.
 */
export interface GenderPreferenceConfirmStore {
  isConfirmed(userId: string): Promise<boolean>;
  markConfirmed(userId: string): Promise<void>;
}

const NO_PREFERENCE = new Set(['', 'any', 'null', 'undefined']);

/** True for "no preference" (null, undefined, empty, any). */
export function isNoGenderPreference(value: string | null | undefined): boolean {
  return NO_PREFERENCE.has(String(value ?? '').trim().toLowerCase());
}

/** True when this change turns a preference ON (from no preference to a real one). */
export function isTurningGenderPreferenceOn(prev: string | null | undefined, next: string | null | undefined): boolean {
  return isNoGenderPreference(prev) && !isNoGenderPreference(next);
}

/**
 * Returns true when the change may be saved. Asks (via `ask`) only the first time a person turns a preference on.
 * `ask` resolves true for Confirm, false for Cancel. Without a userId we ask every time (nothing to remember it by).
 */
export async function gateGenderPreferenceChange(args: {
  prev: string | null | undefined;
  next: string | null | undefined;
  userId?: string | null;
  store: GenderPreferenceConfirmStore;
  ask: () => Promise<boolean>;
}): Promise<boolean> {
  const { prev, next, userId, store, ask } = args;
  if (!isTurningGenderPreferenceOn(prev, next)) return true;
  if (userId && (await store.isConfirmed(userId))) return true;
  const ok = await ask();
  if (ok && userId) await store.markConfirmed(userId);
  return ok;
}
