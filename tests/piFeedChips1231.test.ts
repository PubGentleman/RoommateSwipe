import { describe, expect, it } from 'vitest';
import { buildPiFeedChips } from '../utils/piFeedChips';
import { rankPiStarterPrompts } from '../utils/piStarterPrompts';

const defaults = ['Rooms under $1,700 in Brooklyn', 'Near the L or G train', 'How do group applications work?'];
const ranked = rankPiStarterPrompts({ audience: 'room_renter' });

describe('Pi feed prompt chips', () => {
  it('keeps the Designer chips without personalized signals', () => {
    expect(buildPiFeedChips({ defaults, cards: [], ranked, audience: 'room_renter' }).map((c) => c.label)).toEqual(defaults);
  });
  it('turns action cards and ranked prompts into at most three chips', () => {
    const frequency = { lease_terms: 3, move_in_cost: 1 };
    const chips = buildPiFeedChips({
      defaults,
      cards: [{ kind: 'rent_split_proposal', label: '', title: '', sub: '' }],
      ranked: rankPiStarterPrompts({ audience: 'room_renter', frequency }),
      audience: 'room_renter',
      frequency,
    });
    expect(chips.map((c) => c.label)).toEqual(['How should we split the rent?', 'Compare lease terms', 'Break down move-in cost']);
  });
});
