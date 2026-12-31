import type { PiActionCard } from '../services/piDailyFeedModel';
import { scorePiStarterPrompt, type PiBrowseContext, type PiIntentFrequency, type PiStarterAudience, type PiStarterPrompt } from './piStarterPrompts';

export const PI_FEED_CHIP_LIMIT = 3;
export type PiFeedChip = { label: string; question: string; intro?: boolean; compareSaved?: boolean; refineFilters?: boolean };

const ACTION_CHIPS: Record<PiActionCard['kind'], PiFeedChip> = {
  rent_split_proposal: { label: 'How should we split the rent?', question: 'How should we split the rent with my roommates?' },
  swipe_filter_nudge: { label: 'Filters from my saved places', question: 'Which filters would help me find more places like the ones I saved?' },
  shared_habit_icebreaker: { label: 'Help me write an intro', question: 'Help me write an intro', intro: true },
  nyc_beta_empty_rescue: { label: 'Find more places that fit', question: 'How can I widen my search to find more places that fit?' },
};

/** Old action cards and ranked prompts share one set of at most three prompt chips. */
export function buildPiFeedChips(input: {
  defaults: string[];
  cards: PiActionCard[];
  ranked: PiStarterPrompt[];
  audience: PiStarterAudience;
  frequency?: PiIntentFrequency | null;
  browse?: PiBrowseContext | null;
}): PiFeedChip[] {
  const personalized: PiFeedChip[] = [];
  const action = input.cards.find((c) => c.kind !== 'nyc_beta_empty_rescue');
  const ranked = input.ranked.filter((p) => scorePiStarterPrompt(p, { audience: input.audience, frequency: input.frequency, browse: input.browse }) > 0);

  // Preserve the Designer defaults until there is a personalized action or ranking signal.
  if (action) personalized.push(ACTION_CHIPS[action.kind]);
  for (const p of ranked) {
    if (personalized.length >= PI_FEED_CHIP_LIMIT) break;
    personalized.push({
      label: p.label,
      question: p.question,
      intro: p.chip === 'write_intro',
      compareSaved: p.chip === 'compare_saved',
      refineFilters: p.chip === 'refine_filters',
    });
  }
  const out: PiFeedChip[] = [];
  for (const c of [...personalized, ...input.defaults.map((d) => ({ label: d, question: d }))]) {
    if (!out.some((x) => x.label.toLowerCase() === c.label.toLowerCase())) out.push(c);
    if (out.length === PI_FEED_CHIP_LIMIT) break;
  }
  return out;
}
