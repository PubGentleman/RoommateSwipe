/**
 * Pass 19 (CTO-136): Pi shortcuts are PREFILL-ONLY. "Draft intro note" (Discover right rail) and
 * "ASK PI ABOUT THIS ROOM/APARTMENT" (listing detail) open /ai-assistant with the prompt sitting in the
 * composer. Nothing is sent until the renter presses Send.
 */

import { PI_DRAFT_COPY } from '../constants/piDraftCopy';

export const PI_DRAFT_INTRO_PROMPT = 'Help me write a short, friendly intro message I can send.';
export const PI_WRITE_INTRO_PROMPT = 'Help me write an intro';

/** Discover shortcuts. Prompts are chosen by stable id, never by the displayed label. */
export const DISCOVER_PI_SHORTCUTS = [
  { id: 'compare_top_2', label: 'Compare top 2' },
  { id: 'rent_split', label: 'Estimate rent split' },
  { id: 'write_intro', label: PI_DRAFT_COPY.discoverIntro },
] as const;

export type DiscoverPiShortcutId = typeof DISCOVER_PI_SHORTCUTS[number]['id'];

export function discoverPiShortcutPrompt(id: DiscoverPiShortcutId): string {
  if (id === 'write_intro') return PI_DRAFT_INTRO_PROMPT;
  return DISCOVER_PI_SHORTCUTS.find((s) => s.id === id)?.label ?? '';
}

/** Prompt for a listing's "Ask Pi about this room/apartment" shortcut. */
export function piAskListingPrompt(listing: { title?: string | null; neighborhood?: string | null; whole?: boolean } | null | undefined): string {
  const noun = listing?.whole ? 'apartment' : 'room';
  const title = typeof listing?.title === 'string' ? listing.title.trim() : '';
  const hood = typeof listing?.neighborhood === 'string' ? listing.neighborhood.trim() : '';
  const where = title ? `"${title}"${hood ? ` in ${hood}` : ''}` : hood ? `this ${noun} in ${hood}` : `this ${noun}`;
  return `Tell me about ${where}: move-in cost, commute and lease terms.`;
}

/** Navigation params for opening the Pi Daily Feed with a prefilled (never auto-sent) composer. */
export function piPrefillParams(prompt: string): { initialPrompt: string } {
  return { initialPrompt: prompt };
}

/** Reads a prefill prompt from route params, falling back to the browser query string on web. */
export function readPiPrefill(params: Record<string, unknown> | null | undefined, search?: string | null): string | null {
  for (const key of ['initialPrompt', 'prefill', 'prompt']) {
    const v = params?.[key];
    if (typeof v === 'string' && v.trim()) return v.trim().slice(0, 500);
  }
  if (typeof search === 'string' && search) {
    try {
      const sp = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
      for (const key of ['initialPrompt', 'prefill', 'prompt']) {
        const v = sp.get(key);
        if (v && v.trim()) return v.trim().slice(0, 500);
      }
    } catch { /* ignore */ }
  }
  return null;
}
