
import fs from 'fs';
import { describe, expect, it } from 'vitest';
import { parsePlacesSearchPhrases, removePlacesSearchPhrase, resolvePlacesMaxPrice } from '../utils/placesSearchPhrases';
import { effectiveExploreMaxPrice, formatExplorePriceChip } from '../utils/explorePriceFilter';

const read = (f: string) => fs.readFileSync(f, 'utf8');

describe('typed price phrase overrides saved max price', () => {
  it.each([
    ['pet friendly under 2k', 2000],
    ['under 3000', 3000],
    ['max 1800', 1800],
  ])('%s uses %i instead of the saved budget', (q, expected) => {
    const saved = effectiveExploreMaxPrice(2300, []);
    expect(resolvePlacesMaxPrice(saved, parsePlacesSearchPhrases(q).maxPrice)).toBe(expected);
  });

  it('shows one typed price pill and restores the saved budget when it is removed', () => {
    const q = 'pet friendly under 2k';
    const parsed = parsePlacesSearchPhrases(q);
    expect(parsed.pills.filter((p) => p.key === 'maxPrice').map((p) => p.label)).toEqual(['Up to $2,000']);
    const price = parsed.pills.find((p) => p.key === 'maxPrice')!;
    const next = removePlacesSearchPhrase(q, price.phrase);
    expect(next).toBe('pet friendly');
    const after = parsePlacesSearchPhrases(next);
    expect(after.maxPrice).toBeNull();
    expect(resolvePlacesMaxPrice(effectiveExploreMaxPrice(2300, []), after.maxPrice)).toBe(2300);
    expect(formatExplorePriceChip(null, 2300, [])).toBe('Up to $2,300');
    expect(resolvePlacesMaxPrice(null, null)).toBeNull();
  });

  it('web uses the typed price and hides the saved price pill', () => {
    const w = read('screens/web/WebExploreScreen.tsx');
    // 08-filters (Dec 29): the typed price phrase caps the feed; panel price comes from the shared model.
    expect(w).toContain('if (phraseFilters.maxPrice != null) {');
    expect(w).toContain('const cap = phraseFilters.maxPrice;');
    expect(w).toContain('const priceLabel = phraseFilters.maxPrice != null ? null : formatExplorePriceChip(advanced.minPrice, advanced.maxPrice, activeQuick);');
    expect(w).toContain("if (f === UNDER_2K_LABEL && (phraseFilters.maxPrice != null || chips.some((c) => c.key === 'price'))) return;");
    expect(w).not.toContain('Math.min(effectiveMax, phraseFilters.maxPrice)');
  });

  it('native uses the typed price and hides saved price and Under $2k pills', () => {
    const n = read('screens/renter/ExploreScreen.tsx');
    expect(n).toContain('if (filters.maxPrice !== undefined && phraseFilters.maxPrice == null) {');
    expect(n).toContain("if (activeQuickFilters.has('under2k') && phraseFilters.maxPrice == null) {");
    expect(n).toContain('if (filters.maxPrice && parsePlacesSearchPhrases(searchQuery).maxPrice == null) chips.push(');
    expect(n).toContain("!(k === 'under2k' && nativePhrasePills.some((pill) => pill.key === 'maxPrice'))");
    expect(n).toContain('}, [filters, searchQuery]);');
  });
});
