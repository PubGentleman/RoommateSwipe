// Option H1 hero helpers (Dec 27 2026), shared by web home + native welcome and covered by tests.

const TEST_TITLE = /^\s*(\[test\]|qa\d*)|\btest listing\b|delete me/i;

/** Prefer a real live Williamsburg listing with a photo; otherwise the first real listing; null when none. */
export function pickHeroListing(rows: any[]): any | null {
  const usable = (rows || []).filter((l) => l && l.id && !TEST_TITLE.test(String(l.title || '')) && Array.isArray(l.photos) && l.photos.length > 0 && Number(l.rent ?? l.price) > 0);
  return usable.find((l) => String(l.neighborhood || '').toLowerCase() === 'williamsburg') || usable[0] || null;
}

/** Card width leaves ~96pt of the next card visible (clamped 240–300, peek >= 72). */
export function heroCardWidth(screenWidth: number): number {
  const raw = screenWidth - 20 - 12 - 96;
  return Math.max(240, Math.min(300, raw));
}
