
/**
 * Places search phrases (Dec 29 2026, Errol). Shared by mobile web, desktop web, native iOS and native Android.
 * The quick-filter chips under the Places search bar were removed; the same filters can now be typed in the search:
 * "pet friendly under 2k near L train", "private room Bedford L". Filter phrases are pulled out and applied as
 * filters; whatever is left is handed to the existing text / subway / bus / Citi Bike search.
 * Only listing features are parsed (pets, fees, availability, price, unit type). Nothing about people is parsed.
 */

export type PlacesUnitType = 'Private Room' | 'Shared Room' | 'Entire Unit';
export type PlacesScope = 'rooms' | 'whole';

export interface PlacesPhrasePill {
  key: 'petFriendly' | 'noFee' | 'availableNow' | 'maxPrice' | 'unitType' | 'scope';
  label: string;
  /** The phrase as typed, so removing the pill can drop it from the search box. */
  phrase: string;
}

export interface ParsedPlacesSearch {
  petFriendly: boolean;
  noFee: boolean;
  availableNow: boolean;
  /** Upper price bound in dollars ("under 2k" -> 2000). */
  maxPrice: number | null;
  unitType: PlacesUnitType | null;
  scope: PlacesScope | null;
  /** Remaining text / transit query, filler words like "near" removed. */
  rest: string;
  pills: PlacesPhrasePill[];
  hasFilters: boolean;
}

interface Rule {
  key: PlacesPhrasePill['key'];
  re: RegExp;
  apply: (m: RegExpExecArray, out: ParsedPlacesSearch) => string | null;
}

const NUM = String.raw`\$?\s*(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*(k)?`;

function money(num: string, k?: string): number | null {
  const n = Number(num.replace(/,/g, ''));
  if (!Number.isFinite(n) || n <= 0) return null;
  const v = k ? n * 1000 : n;
  // "under 2" without k is not a rent; ignore.
  if (!k && v < 100) return null;
  return Math.round(v);
}

const fmt = (v: number) => 'Up to $' + v.toLocaleString('en-US');

const RULES: Rule[] = [
  {
    key: 'petFriendly',
    re: /\b(?:pets?[\s-]*friendly|pets?[\s-]*(?:ok|okay|allowed|welcome)|(?:dogs?|cats?)[\s-]*friendly|(?:dogs?|cats?)[\s-]*(?:ok|okay|allowed|welcome)|allows?\s+pets)\b/i,
    apply: (_m, out) => { out.petFriendly = true; return 'Pet Friendly'; },
  },
  {
    key: 'noFee',
    re: /\b(?:no[\s-]*(?:broker[\s-]*)?fees?|fee[\s-]*free)\b/i,
    apply: (_m, out) => { out.noFee = true; return 'No Fee'; },
  },
  {
    key: 'availableNow',
    re: /\b(?:available\s+(?:now|immediately|today)|move[\s-]*in\s+(?:now|today|immediately)|immediate(?:ly)?\s+move[\s-]*in)\b/i,
    apply: (_m, out) => { out.availableNow = true; return 'Available Now'; },
  },
  {
    key: 'maxPrice',
    re: new RegExp(String.raw`\b(?:under|below|less\s+than|max(?:imum)?|up\s+to|cheaper\s+than)\s*` + NUM + String.raw`(?![\w])`, 'i'),
    apply: (m, out) => { const v = money(m[1], m[2]); if (v == null) return null; out.maxPrice = v; return fmt(v); },
  },
  {
    key: 'maxPrice',
    re: new RegExp(NUM + String.raw`\s*(?:or\s+less|or\s+under|max|and\s+under)\b`, 'i'),
    apply: (m, out) => { const v = money(m[1], m[2]); if (v == null) return null; out.maxPrice = v; return fmt(v); },
  },
  {
    key: 'unitType',
    re: /\bprivate\s+(?:bed)?rooms?\b/i,
    apply: (_m, out) => { out.unitType = 'Private Room'; return 'Private Room'; },
  },
  {
    key: 'unitType',
    re: /\bshared\s+(?:bed)?rooms?\b/i,
    apply: (_m, out) => { out.unitType = 'Shared Room'; return 'Shared Room'; },
  },
  {
    key: 'unitType',
    re: /\b(?:entire\s+(?:unit|apartment|apt|place|home)|whole\s+(?:unit|apartments?|apts?|place)|full\s+apartment|studios?(?:\s+apartments?)?)\b/i,
    apply: (_m, out) => { out.unitType = 'Entire Unit'; out.scope = 'whole'; return 'Entire Unit'; },
  },
  {
    key: 'scope',
    re: /\brooms?\s+for\s+rent\b|^\s*rooms?\s*$|\brooms\b(?=\s+(?:near|in|under|below|with)\b)/i,
    apply: (_m, out) => { if (out.unitType) return null; out.scope = 'rooms'; return 'Rooms'; },
  },
];

const FILLER_EDGE = /^(?:(?:near|nearby|around|close\s+to|next\s+to|by|in|at|with|and|for|the)\s+)+|(?:\s+(?:near|nearby|around|close\s+to|next\s+to|by|in|at|with|and|for))+$/gi;

function cleanRest(s: string): string {
  let t = s.replace(/[,;]+/g, ' ').replace(/\s+/g, ' ').trim();
  for (let i = 0; i < 3; i++) t = t.replace(FILLER_EDGE, '').trim();
  return t;
}

export function parsePlacesSearchPhrases(raw: string | null | undefined): ParsedPlacesSearch {
  const out: ParsedPlacesSearch = {
    petFriendly: false, noFee: false, availableNow: false, maxPrice: null, unitType: null, scope: null,
    rest: '', pills: [], hasFilters: false,
  };
  let text = String(raw ?? '');
  if (!text.trim()) return out;
  for (const rule of RULES) {
    const m = rule.re.exec(text);
    if (!m) continue;
    const label = rule.apply(m, out);
    if (label == null) continue;
    out.pills.push({ key: rule.key, label, phrase: m[0].trim() });
    text = text.slice(0, m.index) + ' ' + text.slice(m.index + m[0].length);
  }
  out.hasFilters = out.pills.length > 0;
  out.rest = out.hasFilters ? cleanRest(text) : String(raw ?? '').trim();
  return out;
}

/** Remove one parsed phrase from the search text (used when its pill is dismissed). */
export function removePlacesSearchPhrase(raw: string, phrase: string): string {
  const i = raw.toLowerCase().indexOf(phrase.toLowerCase());
  if (i < 0) return raw;
  return (raw.slice(0, i) + ' ' + raw.slice(i + phrase.length)).replace(/\s+/g, ' ').trim();
}

/** Search text the listing matchers should see: the remainder when filter phrases were found. */
export function placesSearchText(raw: string | null | undefined): string {
  const p = parsePlacesSearchPhrases(raw);
  return p.hasFilters ? p.rest : String(raw ?? '');
}

/**
 * A typed price phrase overrides the saved / advanced max price (and the "Under $2k" quick filter) for this search only.
 * The saved values are never changed, so removing the typed price phrase restores them.
 */
export function resolvePlacesMaxPrice(savedMax: number | null | undefined, typedMax: number | null | undefined): number | null {
  if (typedMax != null) return typedMax;
  return savedMax ?? null;
}

/** True while a typed price phrase is overriding the stored price filters. */
export function hasTypedPriceOverride(raw: string | null | undefined): boolean {
  return parsePlacesSearchPhrases(raw).maxPrice != null;
}
