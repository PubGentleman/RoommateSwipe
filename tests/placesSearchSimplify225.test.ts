import { describe, expect, it } from 'vitest';
import { parsePlacesSearchPhrases, removePlacesSearchPhrase, placesSearchText } from '../utils/placesSearchPhrases';
import { parseTransitSearchQuery } from '../utils/transitSearch';
import { clusterPinsByScreen, clusterBubbleHtml } from '../components/web/WebGoogleMap';

describe('Places search phrases', () => {
  it.each([
    ['pet friendly', 'petFriendly'],
    ['pets ok', 'petFriendly'],
    ['dog friendly', 'petFriendly'],
    ['no fee', 'noFee'],
    ['available now', 'availableNow'],
    ['move in now', 'moveInNow'],
  ])('%s', (q, key) => {
    const p = parsePlacesSearchPhrases(q);
    expect(p.hasFilters).toBe(true);
    expect(p.rest).toBe('');
    if (key === 'petFriendly') expect(p.petFriendly).toBe(true);
    if (key === 'noFee') expect(p.noFee).toBe(true);
    if (key === 'availableNow' || key === 'moveInNow') expect(p.availableNow).toBe(true);
  });

  it.each([
    ['under 2k', 2000],
    ['under $2,000', 2000],
    ['below 2500', 2500],
    ['max 1800', 1800],
  ])('%s -> %i', (q, max) => {
    expect(parsePlacesSearchPhrases(q).maxPrice).toBe(max);
  });

  it.each([
    ['private room', 'Private Room'],
    ['shared room', 'Shared Room'],
    ['entire unit', 'Entire Unit'],
    ['whole apartment', 'Entire Unit'],
    ['whole apt', 'Entire Unit'],
    ['studio', 'Entire Unit'],
  ])('%s', (q, type) => {
    expect(parsePlacesSearchPhrases(q).unitType).toBe(type);
  });

  it('rooms means rooms scope', () => {
    expect(parsePlacesSearchPhrases('rooms').scope).toBe('rooms');
  });

  it('combines filters and leaves the transit query', () => {
    const p = parsePlacesSearchPhrases('pet friendly under 2k near L train');
    expect(p.petFriendly).toBe(true);
    expect(p.maxPrice).toBe(2000);
    expect(p.rest).toBe('L train');
    expect(parseTransitSearchQuery(p.rest)?.kind).toBe('line');
  });

  it('private room Bedford L keeps the station query', () => {
    const p = parsePlacesSearchPhrases('private room Bedford L');
    expect(p.unitType).toBe('Private Room');
    expect(p.rest).toBe('Bedford L');
    expect(parseTransitSearchQuery(p.rest)?.kind).toBe('station');
  });

  it('leaves ordinary searches alone', () => {
    for (const q of ['L train', 'Bedford L', 'Williamsburg', 'Bedford', 'B62']) {
      const p = parsePlacesSearchPhrases(q);
      expect(p.hasFilters).toBe(false);
      expect(placesSearchText(q)).toBe(q);
    }
  });

  it('does not treat bedroom counts as prices', () => {
    expect(parsePlacesSearchPhrases('under 2 bedrooms').maxPrice).toBeNull();
  });

  it('removing a pill drops its phrase', () => {
    const p = parsePlacesSearchPhrases('pet friendly under 2k');
    const pet = p.pills.find((x) => x.key === 'petFriendly')!;
    expect(removePlacesSearchPhrase('pet friendly under 2k', pet.phrase)).toBe('under 2k');
  });

  it('never parses protected-class words as filters', () => {
    for (const q of ['black', 'white roommate', 'christian', 'female', 'gay friendly', 'muslim']) {
      expect(parsePlacesSearchPhrases(q).hasFilters).toBe(false);
    }
  });
});

describe('map pin clustering', () => {
  it('groups overlapping pins and keeps distant ones apart', () => {
    const pins = [
      { id: 'a', lat: 0, lng: 0 },
      { id: 'b', lat: 0, lng: 0 },
      { id: 'c', lat: 1, lng: 1 },
    ];
    const groups = clusterPinsByScreen(pins, (p) => ({ x: p.lng * 100, y: p.lat * 100 }), 44);
    expect(groups.map((g) => g.length).sort()).toEqual([1, 2]);
  });

  it('draws a coral numbered bubble', () => {
    const html = clusterBubbleHtml(4, '#FF5A4A');
    expect(html).toContain('>4<');
    expect(html).toContain('#FF5A4A');
    expect(html).toContain('border-radius:50%');
  });
});
