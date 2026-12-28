/**
 * Human-friendly roommate card labels (Dec 28 2026, Errol): raw numeric lifestyle readouts such as
 * "Cleanliness: 4" / "Noise: 2" read as plain words on the roommate cards (web + native iOS/Android).
 * Live columns: cleanliness / noise_tolerance are INTEGER 1..5 (see utils/quickMatchQuestions.ts).
 */

function toNumber(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))) return Number(v);
  return null;
}

/** Cleanliness → "Very tidy" | "Tidy" | "Moderate" | "Relaxed". Returns null when empty. */
export function cleanlinessWord(v: unknown): string | null {
  if (v === null || v === undefined || v === '') return null;
  const n = toNumber(v);
  if (n !== null) {
    // Some older rows use a 1..10 scale.
    const x = n > 5 ? n / 2 : n;
    if (x >= 4.5) return 'Very tidy';
    if (x >= 3.5) return 'Tidy';
    if (x >= 2.5) return 'Moderate';
    return 'Relaxed';
  }
  const s = String(v).toLowerCase().replace(/[_-]+/g, ' ').trim();
  if (!s) return null;
  if (/very|spotless|extremely/.test(s)) return 'Very tidy';
  if (/moderate/.test(s)) return 'Moderate';
  if (/relax|laid|messy|casual/.test(s)) return 'Relaxed';
  if (/tidy|clean|neat/.test(s)) return 'Tidy';
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Noise tolerance → "Quiet" | "Moderate" | "Lively". Low tolerance = prefers a quiet home. */
export function noiseWord(v: unknown): string | null {
  if (v === null || v === undefined || v === '') return null;
  const n = toNumber(v);
  if (n !== null) {
    const x = n > 5 ? n / 2 : n;
    if (x <= 2) return 'Quiet';
    if (x <= 3.5) return 'Moderate';
    return 'Lively';
  }
  const s = String(v).toLowerCase().replace(/[_-]+/g, ' ').trim();
  if (!s) return null;
  if (/quiet|low|strict|silent/.test(s)) return 'Quiet';
  if (/livel|loud|high|none|party|social/.test(s)) return 'Lively';
  if (/moderate|medium|flex|average/.test(s)) return 'Moderate';
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** True when a "Looking for" value only repeats the ROOMMATE badge already shown on the photo. */
export function isRedundantLookingFor(v: unknown): boolean {
  const s = String(v ?? '').toLowerCase().replace(/[^a-z]+/g, ' ').trim();
  return /^(a |an )?(new )?(room ?mates?|room ?mate)$/.test(s) || s === 'roommates' || s === 'roommate';
}
