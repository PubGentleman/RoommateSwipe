/**
 * Per-state host listing terms (draft 197, NOT APPLIED until approved).
 * Reads the signed-in host's own acceptances and records a new one through record_state_terms_acceptance().
 * Until draft 197 is applied the table/RPC do not exist, so checks fail open (no pop-up, publishing unchanged),
 * the same way utils/legalConsent.ts waits for draft 181. Once they exist, enforcement is strict.
 */
import { supabase as defaultClient } from '../lib/supabase';
import {
  getStateListingTerms,
  hasAcceptedStateTerms,
  normalizeStateCode,
  type StateListingTerms,
  type StateTermsAcceptance,
} from '../constants/stateTerms';

type Client = { from: (t: string) => any; rpc: (fn: string, args?: any) => any };

/** undefined = not loaded yet / draft 197 not applied (fail open). */
let cache: StateTermsAcceptance[] | undefined;

export function __resetStateTermsCache() { cache = undefined; }
export function getCachedStateTermsAcceptances() { return cache; }

export function isStateTermsNotAppliedError(error: any): boolean {
  if (!error) return false;
  const code = String(error.code ?? '');
  const msg = String(error.message ?? '') + ' ' + String(error.details ?? '');
  if (['42P01', 'PGRST205', 'PGRST202', '42883'].includes(code)) return true;
  return /user_state_terms_acceptances|record_state_terms_acceptance/i.test(msg) && /(does not exist|could not find|schema cache)/i.test(msg);
}

export function isStateTermsRequiredError(error: any): boolean {
  if (!error) return false;
  return String(error.code ?? '') === 'P1970' || /state_terms_required/.test(String(error.message ?? ''));
}

export async function fetchMyStateTermsAcceptances(client: Client = defaultClient as any): Promise<StateTermsAcceptance[] | undefined> {
  try {
    const { data, error } = await client
      .from('user_state_terms_acceptances')
      .select('state_code, terms_version, accepted_at');
    if (error) {
      if (isStateTermsNotAppliedError(error)) { cache = undefined; return undefined; }
      // Other read errors: keep the last known list; the server trigger still enforces.
      return cache;
    }
    cache = Array.isArray(data) ? data : [];
    return cache;
  } catch {
    return cache;
  }
}

export async function acceptStateListingTerms(client: Client, stateCode: string, version: string): Promise<string> {
  const code = normalizeStateCode(stateCode);
  if (!code) throw new Error('Unknown state.');
  const { data, error } = await client.rpc('record_state_terms_acceptance', { p_state_code: code, p_version: version });
  if (error) throw new Error(error.message || 'Could not save your agreement. Please try again.');
  const at = typeof data === 'string' ? data : new Date().toISOString();
  const rest = (cache ?? []).filter((a) => normalizeStateCode(a.state_code) !== code);
  cache = [...rest, { state_code: code, terms_version: version, accepted_at: at }];
  return at;
}

export interface StateTermsCheckInput {
  /** The listing's state (listings.state). Never a device location. */
  listingState: string | null | undefined;
  /** True when this save makes the listing live (publish, publish draft, restore, mark available). */
  publishing: boolean;
  /** For edits: was the listing already published (is_active) before this save? */
  wasPublished?: boolean;
  /** For edits: the listing's state before this save. */
  previousState?: string | null;
  role?: string | null;
}

/**
 * The state terms the host must agree to before this save, or null when no pop-up is needed.
 * Draft saves are never gated. Editing a listing that is already published is gated only if its state changed.
 */
export async function stateTermsNeededForSave(
  input: StateTermsCheckInput,
  client: Client = defaultClient as any,
): Promise<StateListingTerms | null> {
  if (!input.publishing) return null;
  if (input.role === 'admin' || input.role === 'support') return null;
  const terms = getStateListingTerms(input.listingState);
  if (!terms) return null;
  if (input.wasPublished && normalizeStateCode(input.previousState) === terms.stateCode) return null;
  const acceptances = await fetchMyStateTermsAcceptances(client);
  if (acceptances === undefined) return null; // draft 197 not applied yet
  return hasAcceptedStateTerms(acceptances, terms.stateCode) ? null : terms;
}

/**
 * True when a listing row or mapped card is published (is_active) right now.
 * Mapped cards (mapListingToProperty) drop is_active, so drafts, rented and archived flags are used too.
 * Paused listings stay published (pausing keeps is_active true).
 */
export function listingWasPublished(p: any): boolean {
  if (!p) return false;
  if (p.isDraft === true) return false;
  if (p.is_archived === true || p.isArchived === true) return false;
  if (p.is_rented === true || p.isRented === true || (p.rentedDate && p.is_active === undefined)) return false;
  if (p.is_active === false) return false;
  return true;
}
