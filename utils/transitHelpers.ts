const ALL_LINES = [
  'A','C','E','B','D','F','M','G','J','Z','L',
  'N','Q','R','W','S','1','2','3','4','5','6','7'
];

export function extractLinesFromStopName(name: string | null | undefined): string[] {
  const found: string[] = [];
  if (typeof name !== 'string' || !name) return found;

  const parenMatch = name.match(/\(([^)]+)\)/);
  if (parenMatch) {
    const tokens = parenMatch[1].split(/[\/,\s]+/);
    for (const token of tokens) {
      const upper = token.trim().toUpperCase();
      if (ALL_LINES.includes(upper) && !found.includes(upper)) {
        found.push(upper);
      }
    }
    if (found.length > 0) return found;
  }

  const lineMatch = name.match(/\b([A-Z0-9])\s*line\b/i);
  if (lineMatch && ALL_LINES.includes(lineMatch[1].toUpperCase())) {
    found.push(lineMatch[1].toUpperCase());
  }

  const tokens = name.split(/[\s\-\/,·]+/);
  for (const token of tokens) {
    const upper = token.toUpperCase().trim();
    if (token.length === 1 && ALL_LINES.includes(upper) && !found.includes(upper)) {
      found.push(upper);
    }
  }

  return found;
}

export type TransitStopLike = { name?: string | null; lines?: unknown } | string | null | undefined;

/**
 * Lines serving a stop. Accepts a stop object, a bare stop-name string, or null/undefined,
 * and never throws (host listing detail used to crash on `undefined.match`).
 */
export function getLinesForStop(stop: TransitStopLike): string[] {
  if (stop == null) return [];
  if (typeof stop === 'string') return extractLinesFromStopName(stop);
  if (typeof stop !== 'object') return [];
  const lines = Array.isArray(stop.lines)
    ? stop.lines.filter((l): l is string => typeof l === 'string' && l.trim().length > 0)
    : [];
  if (lines.length > 0) return lines;
  return extractLinesFromStopName(typeof stop.name === 'string' ? stop.name : '');
}
