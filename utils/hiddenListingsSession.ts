/**
 * Session-only "Hide listing" store shared by the apartment cards (Discover / Explore) and the
 * Apartment Detail tap-through, across mobile web, desktop web, native iOS and native Android.
 * Hiding a listing from its detail screen hides it from the feed for the rest of the session,
 * exactly like hiding it from the card. Nothing is written to the database.
 */
type Listener = () => void;

const hidden = new Set<string>();
const listeners = new Set<Listener>();

function emit() {
  listeners.forEach((l) => {
    try { l(); } catch { /* listener errors never block hiding */ }
  });
}

export function hideListingForSession(id: string | null | undefined): void {
  const key = String(id || '').trim();
  if (!key || hidden.has(key)) return;
  hidden.add(key);
  emit();
}

export function unhideListingForSession(id: string | null | undefined): void {
  const key = String(id || '').trim();
  if (!key || !hidden.delete(key)) return;
  emit();
}

export function isListingHiddenForSession(id: string | null | undefined): boolean {
  return hidden.has(String(id || '').trim());
}

export function getSessionHiddenListingIds(): string[] {
  return Array.from(hidden);
}

export function subscribeSessionHiddenListings(listener: Listener): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
