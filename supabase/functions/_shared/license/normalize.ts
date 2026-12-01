const ENTITY_SUFFIXES = /\b(LLC|L L C|INC|INCORPORATED|CORP|CORPORATION|CO|COMPANY|LTD|LP|LLP|PLLC|PC|REALTY|REAL ESTATE|GROUP|THE)\b/g;

export function normLicenseNumber(n: string): string {
  return String(n ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^0+(?=\d)/, '');
}

export function nameTokens(name: string): string[] {
  return String(name ?? '')
    .toUpperCase()
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Z\s'-]/g, ' ')
    .replace(/['-]/g, '')
    .split(/\s+/)
    .filter((t) => t.length > 0 && !['JR', 'SR', 'II', 'III', 'IV'].includes(t));
}

/**
 * Person-name match tolerant of state formats ("LAST FIRST M", "Last, First"): every token of
 * at least 2 letters that the user typed for first and last name must appear in the record.
 * Single-letter middle initials are ignored.
 */
export function personNameMatches(claimed: string, record: string): boolean {
  const want = nameTokens(claimed).filter((t) => t.length > 1);
  const have = new Set(nameTokens(record));
  if (want.length < 2) return false; // need at least first + last
  return want.every((t) => have.has(t));
}

export function entityKey(name: string): string {
  return String(name ?? '').toUpperCase().replace(/&/g, ' AND ').replace(/[^A-Z0-9\s]/g, ' ').replace(ENTITY_SUFFIXES, ' ').replace(/\s+/g, ' ').trim();
}

export function entityNameMatches(claimed: string, record: string): boolean {
  const a = entityKey(claimed), b = entityKey(record);
  return a.length > 0 && a === b;
}

export function isoDate(v: string | null | undefined): string | null {
  if (!v) return null;
  const m = String(v).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  const us = String(v).match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (us) return `${us[3]}-${us[1]}-${us[2]}`;
  return null;
}

/** Today's date in New York (licenses expire by calendar date). */
export function todayET(now: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}
