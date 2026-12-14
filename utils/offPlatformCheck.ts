/**
 * CTO-63 (Wave 1): on-device scam / off-platform check for chat. Replaces the Anthropic call (analyze-chat-intent), so no chat text
 * is sent anywhere for this. Simple keyword and pattern rules; a hit only shows a gentle safety note in the thread. It never blocks
 * a message and never reports anyone.
 */
const PAYMENT_WORDS = /\b(venmo|zelle|cash\s?app|cashapp|paypal|wire\s+(the\s+)?(money|transfer)|western\s+union|moneygram|gift\s?cards?|bitcoin|crypto|usdt)\b/i;
const DEPOSIT_PRESSURE = /\b(send|pay|transfer)\b[^.?!]{0,40}\b(deposit|first\s+month|holding\s+fee|application\s+fee)\b|\b(deposit|holding\s+fee)\b[^.?!]{0,40}\b(before|without)\b[^.?!]{0,30}\b(see|seeing|viewing|tour)/i;
const OFF_APP = /\b(whats\s?app|telegram|signal\s+app|text\s+me\s+at|email\s+me\s+at|dm\s+me\s+on|kik|wechat)\b/i;
const OUT_OF_TOWN = /\b(i'?m|i\s+am)\s+(out\s+of\s+(the\s+)?(country|town)|overseas|abroad|on\s+a\s+mission)\b/i;
const PHONE = /(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}/;
const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;

export type OffPlatformReason = 'payment_app' | 'deposit_pressure' | 'off_app' | 'out_of_town' | 'contact_info';

export function offPlatformReasons(text: string): OffPlatformReason[] {
  const t = String(text || '');
  const out: OffPlatformReason[] = [];
  if (PAYMENT_WORDS.test(t)) out.push('payment_app');
  if (DEPOSIT_PRESSURE.test(t)) out.push('deposit_pressure');
  if (OFF_APP.test(t)) out.push('off_app');
  if (OUT_OF_TOWN.test(t)) out.push('out_of_town');
  if (PHONE.test(t) || EMAIL.test(t)) out.push('contact_info');
  return out;
}

/** Looks at recent messages (newest last). Risky when any message hits a rule. */
export function detectOffPlatformRisk(texts: string[]): { risky: boolean; reasons: OffPlatformReason[] } {
  const reasons = new Set<OffPlatformReason>();
  for (const t of texts.slice(-15)) for (const r of offPlatformReasons(t)) reasons.add(r);
  return { risky: reasons.size > 0, reasons: [...reasons] };
}
