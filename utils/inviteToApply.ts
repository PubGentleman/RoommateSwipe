/**
 * "Invite to apply" (Errol approved, Dec 7 2026). One catalog for the monthly invite caps per host plan.
 * The database enforces the same numbers (draft 89: private.host_invite_quota). -1 = unlimited, 0 = not available (upsell).
 * Counted per calendar month, America/New_York.
 */
export const INVITE_MONTHLY_CAPS = {
  individual: { none: 0, starter: 10, pro: 30, business: -1 },
  agent: { pay_per_use: 0, starter: 10, pro: 30, business: -1 },
  company: { none: 0, starter: 10, pro: 30, business: -1 },
} as const;

export const INVITE_NOTE_MAX = 300;
export const INVITE_EXPIRY_DAYS = 7;

export const INVITE_UPSELL_TITLE = 'Invite renters to apply';
export const INVITE_UPSELL_BODY =
  'Invite to apply is part of the paid host plans. Starter: 10 invites a month, Pro: 30, Business: unlimited.';
export const INVITE_NOT_LIVE_TEXT = 'Invite to apply is not switched on yet. Please check back soon.';

export function inviteCapLabel(cap: number): string {
  if (cap < 0) return 'Unlimited invites';
  if (cap === 0) return 'Not included';
  return `${cap} invites a month`;
}

export function remainingLabel(remaining: number, cap: number): string {
  if (cap < 0 || remaining < 0) return 'Unlimited invites this month';
  return `${remaining} of ${cap} invites left this month`;
}

/** Same contact-info scrubbing as draft 89 (private.scrub_invite_note), so the host sees what will be sent. */
export function scrubInviteNote(raw: string | null | undefined): string {
  let v = String(raw ?? '');
  v = v.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '');
  v = v.replace(/(https?:\/\/|www\.)\S+/gi, '');
  v = v.replace(/\b(instagram|insta|ig|whatsapp|telegram|snapchat|snap|tiktok|facebook|fb)\b\s*[:@-]?\s*@?[A-Za-z0-9._]{2,}/gi, '');
  v = v.replace(/(^|\s)@[A-Za-z0-9._]{2,}/g, ' ');
  v = v.replace(/\+?\(?\d[\d\s().-]{6,}\d/g, '');
  return v.replace(/\s{2,}/g, ' ').trim().slice(0, INVITE_NOTE_MAX);
}

export function inviteNotificationText(neighborhood?: string | null, rent?: number | null): string {
  const hood = (neighborhood || '').trim() || 'New York';
  const r = rent != null ? `, $${Number(rent).toLocaleString('en-US')}` : '';
  return `A host invited you to apply to their room in ${hood}${r}`;
}

export function daysLeft(expiresAt: string, now: number = Date.now()): number {
  const ms = new Date(expiresAt).getTime() - now;
  return Math.max(0, Math.ceil(ms / 86_400_000));
}
