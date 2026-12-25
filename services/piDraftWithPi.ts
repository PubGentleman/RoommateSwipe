/**
 * "Draft with Pi" for brand-new empty chat threads (CTO-61, Dec 25 2026).
 *
 * Asks the live Pi Q&A (pi-live-qa, chip write_intro) for a short opener. When live Pi is paused (AI_PI_CHAT_ENABLED off,
 * daily cap, kill switch) or fails, builds an instant non-AI draft from allow-listed logistics / household-habit prefs.
 * The result is ONLY ever put into the composer for the user to edit or send. Nothing here sends a message.
 */
import { askPiLive, PI_PAUSED_MESSAGE, type PiLiveResponse } from './piLiveAiService';
import { piSafeText, buildIcebreaker } from './piDailyFeedModel';
import { formatPiBudget } from '../utils/piCopy';

export type DraftThreadKind = 'roommate' | 'host';

export interface DraftWithPiInput {
  kind: DraftThreadKind;
  /** The signed-in user's OWN profile row. */
  myProfile?: any;
  /** The other person's public profile row (roommate threads). Only allow-listed habit fields are read. */
  otherProfile?: any;
  otherFirstName?: string | null;
  listing?: { title?: string | null; neighborhood?: string | null; rent?: number | null } | null;
}

export interface DraftWithPiResult {
  text: string;
  source: 'ai' | 'fallback';
  /** Always false: drafts prefill the composer and are never auto-sent. */
  autoSend: false;
  note: string | null;
}

const shortDate = (iso: string) => {
  const d = new Date(iso.slice(0, 10) + 'T12:00:00Z');
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
};

/** Instant, deterministic draft from allow-listed logistics / lifestyle prefs. */
export function buildInstantDraft(input: DraftWithPiInput): string {
  const me = input.myProfile ?? {};
  const name = piSafeText(String(input.otherFirstName ?? '').trim().split(/\s+/)[0] ?? '');
  const hi = name ? `Hi ${name}!` : 'Hi!';
  const moveIn = typeof me.move_in_date === 'string' && /^\d{4}-\d{2}-\d{2}/.test(me.move_in_date) ? shortDate(me.move_in_date) : null;
  const areas = Array.isArray(me.preferred_neighborhoods) ? me.preferred_neighborhoods.filter((a: any) => typeof a === 'string' && piSafeText(a)).slice(0, 2) : [];
  const budget = formatPiBudget(me.budget_max ?? null, me.budget_no_limit ?? null);

  if (input.kind === 'host') {
    const l = input.listing ?? {};
    const what = piSafeText(l.title) ?? (piSafeText(l.neighborhood) ? `your place in ${l.neighborhood}` : 'your listing');
    const bits = [
      moveIn ? `I'm hoping to move in around ${moveIn}.` : null,
      'Is it still available, and when could I see it?',
    ].filter(Boolean);
    return `${hi} I'm interested in ${what}. ${bits.join(' ')}`;
  }

  const ice = buildIcebreaker(me, input.otherProfile, input.otherFirstName);
  if (ice) return ice.starter;
  const bits = [
    moveIn ? `I'm looking to move around ${moveIn}` : null,
    areas.length ? `around ${areas.join(' or ')}` : null,
    budget ? `with a budget of ${budget === 'No limit' ? 'no limit' : budget + '/mo'}` : null,
  ].filter(Boolean);
  const detail = bits.length ? ` ${bits.join(', ')}.` : '';
  return `${hi} I came across your profile on Rhome and think we could be a good roommate fit.${detail} Want to chat about what you're looking for?`;
}

type Ask = (input: { question?: string; chip?: 'write_intro' }) => Promise<PiLiveResponse>;

/** Returns a draft for the composer. Never sends. */
export async function draftWithPi(input: DraftWithPiInput, ask: Ask = (i) => askPiLive(i)): Promise<DraftWithPiResult> {
  const fallback = buildInstantDraft(input);
  try {
    const note = input.kind === 'host'
      ? 'Draft a short first message to the host of a listing I am interested in. Ask if it is still available. Do not say "in one of those neighborhoods" or mention unspecified neighborhoods.'
      : 'Draft a short, friendly first message to a potential roommate.';
    const res = await ask({ chip: 'write_intro', question: note });
    const ai = res && res.live && res.source !== 'fallback' ? piSafeText(res.answer) : null;
    if (ai) return { text: ai.replace(/^["“]|["”]$/g, ''), source: 'ai', autoSend: false, note: null };
    return { text: fallback, source: 'fallback', autoSend: false, note: res?.message ?? PI_PAUSED_MESSAGE };
  } catch {
    return { text: fallback, source: 'fallback', autoSend: false, note: PI_PAUSED_MESSAGE };
  }
}

/**
 * Composer-only prefill. Sets the composer text and does nothing else: it never calls a send function.
 */
export function prefillComposerOnly(setComposerText: (text: string) => void, draft: string): void {
  if (typeof draft === 'string' && draft.trim()) setComposerText(draft);
}
