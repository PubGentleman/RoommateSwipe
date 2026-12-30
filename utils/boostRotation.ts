const ROTATION_WINDOW_MS = 30 * 60 * 1000;

function hashString(str: string): number {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = Math.imul(31, hash) + str.charCodeAt(i) | 0;
  }
  return hash >>> 0;
}

function currentSlot(): number {
  return Math.floor(Date.now() / ROTATION_WINDOW_MS);
}

function seededShuffle<T>(arr: T[], seed: number): T[] {
  const a = [...arr];
  let s = seed;
  for (let i = a.length - 1; i > 0; i--) {
    s = (Math.imul(1664525, s) + 1013904223) | 0;
    const j = (s >>> 0) % (i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function applyBoostRotation<T>(
  boosted: T[],
  normal: T[],
  viewerId: string
): T[] {
  if (boosted.length <= 1) return [...boosted, ...normal];
  const seed = currentSlot() ^ hashString(viewerId);
  const rotated = seededShuffle(boosted, seed);
  return [...rotated, ...normal];
}

export function getBoostRotationIndex(
  itemId: string,
  allBoostedIds: string[],
  viewerId: string
): number {
  const seed = currentSlot() ^ hashString(viewerId);
  const shuffled = seededShuffle(allBoostedIds, seed);
  return shuffled.indexOf(itemId);
}

// ── CTO-66: fair boost placement ─────────────────────────────────────────────
// Boosted profiles get extra exposure, capped at about 1 in 3 deck slots: a boosted profile may take
// slots 0, 3, 6, ... (every third slot). Everything else keeps the order it already had, so the Pi rerank,
// filters, city and dealbreakers are respected: this only reorders people already in the deck and never
// adds, removes or rescores anyone. Boosted profiles rotate among themselves per viewer every 30 minutes.
export const BOOST_SLOT_EVERY = 3;

export function placeBoostedFairly<T>(
  deck: T[],
  isBoosted: (item: T) => boolean,
  viewerId: string,
  slot = currentSlot(),
): T[] {
  const boosted = deck.filter(isBoosted);
  if (boosted.length === 0 || boosted.length === deck.length) return [...deck];
  const normal = deck.filter((p) => !isBoosted(p));
  const rotated = boosted.length > 1 ? seededShuffle(boosted, slot ^ hashString(viewerId || '')) : boosted;
  const out: T[] = [];
  let b = 0;
  let n = 0;
  for (let i = 0; i < deck.length; i++) {
    const boostSlot = i % BOOST_SLOT_EVERY === 0;
    if (boostSlot && b < rotated.length) out.push(rotated[b++]);
    else if (n < normal.length) out.push(normal[n++]);
    else out.push(rotated[b++]);
  }
  return out;
}

/** Count of boosted items in the first k slots. */
export function boostedInTop<T>(deck: T[], isBoosted: (item: T) => boolean, k: number): number {
  return deck.slice(0, k).filter(isBoosted).length;
}
