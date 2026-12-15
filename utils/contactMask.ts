/**
 * Phone / email detection and masking (ported from the contact-share gate, branch contact-sharing-free 6cd49299).
 * Used only while the renter paywall applies: a free renter viewing an existing roommate chat sees other people's phone
 * numbers and emails masked, with the upgrade bar in place of the composer. Display-only; the server blocks free senders.
 */
export type ContactType = 'phone' | 'email';
export interface ContactMatch { type: ContactType; start: number; end: number; text: string }
export const CONTACT_MASK = '\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022';

const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g;
const EMAIL_OBFUSCATED_RE = /[A-Za-z0-9._%+-]+\s*[[(]\s*at\s*[\])]\s*[A-Za-z0-9-]+\s*[[(]?\s*dot\s*[\])]?\s*[A-Za-z]{2,}/gi;
const PHONE_RE = /(^|[^\d])((?:\+\d{1,3}[\s.-]?)?(?:\(\d{3}\)\s?|\d{3}[\s.-]?)\d{3}[\s.-]?\d{4}|\+\d[\d\s.()-]{7,14}\d)(?!\d)/g;

export function findContactInfo(text: string): ContactMatch[] {
  if (!text) return [];
  const found: ContactMatch[] = [];
  for (const re of [EMAIL_RE, EMAIL_OBFUSCATED_RE]) {
    re.lastIndex = 0;
    for (const m of text.matchAll(re)) found.push({ type: 'email', start: m.index!, end: m.index! + m[0].length, text: m[0] });
  }
  PHONE_RE.lastIndex = 0;
  for (const m of text.matchAll(PHONE_RE)) {
    const start = m.index! + m[1].length;
    found.push({ type: 'phone', start, end: start + m[2].length, text: m[2] });
  }
  found.sort((a, b) => a.start - b.start || b.end - a.end);
  const out: ContactMatch[] = [];
  for (const f of found) {
    const last = out[out.length - 1];
    if (last && f.start < last.end) continue;
    out.push(f);
  }
  return out;
}

export function maskContactInfo(text: string, mask: string = CONTACT_MASK): { text: string; masked: boolean } {
  const f = findContactInfo(text ?? '');
  if (f.length === 0) return { text, masked: false };
  let out = '';
  let i = 0;
  for (const m of f) { out += text.slice(i, m.start) + mask; i = m.end; }
  return { text: out + text.slice(i), masked: true };
}
