import { supabase } from '../lib/supabase';

/**
 * CTO-242 fix 1: renter message preferences for the host Roommates deck.
 *
 * Reads through the narrow RPC public.get_host_deck_message_prefs (hosts only, bounded id list,
 * deck-visible renters only, blocked users excluded). The old direct read of
 * users.open_to_host_messages / accept_super_messages failed with 403 and was silently ignored.
 *
 * Fail safe: any error (including the RPC not being deployed yet, PGRST202) is logged and returns
 * known=false, so the deck shows no Super button and no "open to host messages" label.
 * A renter missing from a successful response (blocked, hidden, deleted) is also unknown.
 */
export interface HostDeckMessagePrefs {
  /** True only when the RPC answered successfully. */
  known: boolean;
  openToHostIds: Set<string>;
  optedOutIds: Set<string>;
  /** Renter ids the server returned a row for. */
  knownIds: Set<string>;
}

export const HOST_DECK_PREFS_MAX_IDS = 100;

export function emptyHostDeckMessagePrefs(known = false): HostDeckMessagePrefs {
  return { known, openToHostIds: new Set(), optedOutIds: new Set(), knownIds: new Set() };
}

/** Whether the deck may offer Super to this renter. Unknown status never qualifies. */
export function canOfferSuperToRenter(
  prefs: HostDeckMessagePrefs,
  renterId: string,
  renterShowedInterest: boolean,
): boolean {
  if (!prefs.known || !prefs.knownIds.has(renterId)) return false;
  if (prefs.optedOutIds.has(renterId)) return false;
  return renterShowedInterest || prefs.openToHostIds.has(renterId);
}

export type SuperOfferState = 'hidden' | 'opted_out' | 'unavailable' | 'available';

/** Unknown preferences never show Super. Only a successfully returned renter can be offered Super. */
export function getSuperOfferState(
  prefs: HostDeckMessagePrefs,
  renterId: string,
  renterShowedInterest: boolean,
): SuperOfferState {
  if (!prefs.known || !prefs.knownIds.has(renterId)) return 'hidden';
  if (prefs.optedOutIds.has(renterId)) return 'opted_out';
  return renterShowedInterest || prefs.openToHostIds.has(renterId) ? 'available' : 'unavailable';
}

/** Whether the deck may show the "open to host messages" label. */
export function showsOpenToHostLabel(prefs: HostDeckMessagePrefs, renterId: string): boolean {
  return prefs.known && prefs.knownIds.has(renterId) && prefs.openToHostIds.has(renterId);
}

export async function fetchHostDeckMessagePrefs(ids: string[]): Promise<HostDeckMessagePrefs> {
  const unique = Array.from(new Set((ids || []).filter((x) => typeof x === 'string' && x.length > 0)));
  if (unique.length === 0) return emptyHostDeckMessagePrefs(true);
  const merged = emptyHostDeckMessagePrefs(true);
  try {
    for (let i = 0; i < unique.length; i += HOST_DECK_PREFS_MAX_IDS) {
      const chunk = unique.slice(i, i + HOST_DECK_PREFS_MAX_IDS);
      const { data, error } = await (supabase as any).rpc('get_host_deck_message_prefs', { p_renter_ids: chunk });
      if (error) {
        console.warn('[HostDeckPrefs] get_host_deck_message_prefs failed; Super and host-message labels stay hidden', {
          code: error.code ?? null,
          message: error.message ?? String(error),
        });
        return emptyHostDeckMessagePrefs(false);
      }
      if (!Array.isArray(data)) {
        console.warn('[HostDeckPrefs] get_host_deck_message_prefs returned an unexpected response; failing safe');
        return emptyHostDeckMessagePrefs(false);
      }
      for (const row of data as any[]) {
        if (!row || typeof row.renter_id !== 'string') continue;
        merged.knownIds.add(row.renter_id);
        if (row.open_to_host_messages === true) merged.openToHostIds.add(row.renter_id);
        // Anything other than an explicit true counts as opted out (fail safe).
        if (row.accept_super_messages !== true) merged.optedOutIds.add(row.renter_id);
      }
    }
    return merged;
  } catch (e: any) {
    console.warn('[HostDeckPrefs] get_host_deck_message_prefs threw; Super and host-message labels stay hidden', e?.message || e);
    return emptyHostDeckMessagePrefs(false);
  }
}
