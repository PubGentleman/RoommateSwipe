/** Label pluralized for the count: pluralLabel(1, "Inquiry") -> "Inquiry", pluralLabel(2, "Inquiry") -> "Inquiries". */
export function pluralLabel(count: number, singular: string, plural?: string): string {
  if (count === 1) return singular;
  if (plural) return plural;
  if (/[^aeiou]y$/i.test(singular)) return singular.slice(0, -1) + "ies";
  return singular + "s";
}
