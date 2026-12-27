/**
 * Pi refers to people by per-request reference ids ("[c1]" = the viewer, "[c2]" = the other person) because names are
 * never sent to the model. The model sometimes echoes those ids in its copy ("You and [c2] show strong alignment...").
 * This turns them back into plain words before anything reaches the UI, so a raw "[c1]" / "[c2]" token can never leak.
 * Only the display name the viewer already sees on screen is used; no protected attributes are added.
 */

const REF_TOKEN = /\[\s*c\s*(\d+)\s*\]/gi;
const OTHER_REF_TOKEN = /\[\s*[a-z]{1,4}\s*\d+\s*\]/gi;

/** First word of a display name ("Riley Q." -> "Riley"); '' when unknown. */
export function piRefFirstName(name?: string | null): string {
  const clean = (name ?? '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  const first = clean.split(' ')[0];
  return /^[\[(<{]/.test(first) ? '' : first;
}

export function hasPiRefToken(text?: string | null): boolean {
  if (!text) return false;
  return /\[\s*[a-z]{1,4}\s*\d+\s*\]/i.test(text);
}

/**
 * "[c1]" -> "you", "[c2]" -> the peer's first name (or "them"), any other "[cN]" / "[xN]" ref -> "them".
 */
export function humanizePiRefTokens(text: string | null | undefined, peerName?: string | null): string {
  if (!text) return text ?? '';
  const peer = piRefFirstName(peerName) || 'them';
  let out = String(text).replace(REF_TOKEN, (_m, n: string) => (n === '1' ? 'you' : n === '2' ? peer : 'them'));
  out = out.replace(OTHER_REF_TOKEN, 'them');
  out = out.replace(/(^|[.!?]\s+)(you|them)\b/g, (_m, pre: string, word: string) => pre + word.charAt(0).toUpperCase() + word.slice(1));
  return out.replace(/[ \t]{2,}/g, ' ').replace(/\s+([,.;:!?])/g, '$1').trim();
}

/** Apply humanizePiRefTokens to a Pi insight's summary / highlights / warnings. */
export function humanizePiInsight<T extends { summary?: string | null; highlights?: unknown; warnings?: unknown }>(
  insight: T,
  peerName?: string | null,
): T {
  if (!insight || typeof insight !== 'object') return insight;
  const fixList = (v: unknown) => (Array.isArray(v) ? v.map((x) => (typeof x === 'string' ? humanizePiRefTokens(x, peerName) : x)) : v);
  const next: any = { ...insight };
  if (typeof insight.summary === 'string') next.summary = humanizePiRefTokens(insight.summary, peerName);
  if (Array.isArray(insight.highlights)) next.highlights = fixList(insight.highlights);
  if (Array.isArray(insight.warnings)) next.warnings = fixList(insight.warnings);
  return next as T;
}
