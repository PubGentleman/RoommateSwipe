/** Designer: first nudge after card 8 (4 columns) or card 6, or after the last card of a shorter list; a second after card 24. */
export function discoverSignupNudgeAfter(count: number, columns: number): number[] {
  if (count <= 0) return [];
  const first = Math.min(columns >= 4 ? 8 : 6, count);
  return count >= 24 && first !== 24 ? [first, 24] : [first];
}
