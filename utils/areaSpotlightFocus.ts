/**
 * Tiny bridge so the Location mini map can open the existing Area Spotlight card on the same detail page.
 * AreaSpotlightCard registers itself while mounted (and not hidden by the host); the mini map only shows
 * "Open Area Spotlight" / makes the map tappable when a card is registered, so there are no dead buttons.
 */
export interface SpotlightTarget { open: () => void }

const targets = new Set<SpotlightTarget>();
const listeners = new Set<() => void>();

export function registerAreaSpotlightTarget(t: SpotlightTarget): () => void {
  targets.add(t);
  listeners.forEach((l) => l());
  return () => { targets.delete(t); listeners.forEach((l) => l()); };
}

export function hasAreaSpotlightTarget(): boolean {
  return targets.size > 0;
}

export function openAreaSpotlight(): boolean {
  if (!targets.size) return false;
  targets.forEach((t) => t.open());
  return true;
}

export function subscribeAreaSpotlightTargets(l: () => void): () => void {
  listeners.add(l);
  return () => { listeners.delete(l); };
}
