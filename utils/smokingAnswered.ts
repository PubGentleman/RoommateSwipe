/**
 * Pass 22: profiles.smoking is BOOLEAN DEFAULT FALSE, so false / 'no' is also what a skipped question stores.
 * A negative smoking value counts as answered only when a no-smoking dealbreaker backs it (same rule as Pass 21 Pi).
 */
export function smokingAnswered(smoking: unknown, dealbreakers: unknown): boolean {
  if (smoking === true) return true;
  if (typeof smoking === 'string' && /^(yes|true|occasionally|sometimes|social|outside|only_outside|outside_only)$/i.test(smoking.trim())) return true;
  const negative = smoking === false || (typeof smoking === 'string' && /^(false|no|none|0|non[_ -]?smoker|never)$/i.test(smoking.trim()));
  if (!negative) return false;
  return Array.isArray(dealbreakers) && dealbreakers.some((d) => typeof d === 'string' && /(no[_ -]?smok|smok\w*[_ -]?inside|non[_ -]?smok|smoke[_ -]?free)/i.test(d));
}

