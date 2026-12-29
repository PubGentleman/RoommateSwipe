/**
 * Exact approved copy and client-side validation for Rhome Super messages.
 * Incorporates all 15 Legal wording fixes (Dec 29, 2026) and single-period [Name] rule.
 */
import {
  SUPER_MESSAGE_MAX_NOTE_LENGTH,
  SUPER_MESSAGE_DAILY_LIMIT,
  SUPER_MESSAGE_PACKS,
  RENTER_SUPER_MESSAGE_PLANS,
  HOST_SUPER_MESSAGE_PLANS,
  type SuperMessagePack,
  type SuperMessagePackId,
  type SuperMessagePlanRow,
} from '../supabase/functions/_shared/superMessageCatalog.ts';

export {
  SUPER_MESSAGE_MAX_NOTE_LENGTH,
  SUPER_MESSAGE_DAILY_LIMIT,
  SUPER_MESSAGE_PACKS,
  RENTER_SUPER_MESSAGE_PLANS,
  HOST_SUPER_MESSAGE_PLANS,
  type SuperMessagePack,
  type SuperMessagePackId,
  type SuperMessagePlanRow,
};

/** Avoids double periods when [Name] ends in "." (e.g. "Sam K."). */
export function nameWithPeriod(name: string): string {
  const trimmed = (name || 'this member').trim();
  return trimmed.endsWith('.') ? trimmed : `${trimmed}.`;
}

export const SUPER_MESSAGE_COPY = {
  // Core composer
  composerTitle: 'Send a Super message',
  composerHelpText: (name: string) =>
    `Stand out to ${(name || 'this member').trim()} before you match, with or without a short note. Keep it about the room or living together. They don't have to reply, and they can ignore, block or report it.`,
  notePlaceholder: 'Add a note (optional)',
  rulesUnderBox:
    "No contact details, links or payment requests. Messages that exclude people because of race, religion, national origin, gender, age, disability, family status, source of income or another protected trait aren't allowed.",
  hostComposerNote:
    "Your message will include your listing. You can't choose who to message based on protected traits.",
  sendButton: 'Send Super message',
  betaLabel: "Free during beta. You won't be charged.",
  comingSoonLabel: 'Free during beta · Coming soon',
  betaAllowance: 'During beta, every renter and host can send up to 5 Super messages a day (2 a day in the first 24 hours of a new account). Resets at midnight ET.',
  noGuaranteeLine: "A Super message doesn't guarantee a reply.",
  returnLine: (name: string) =>
    `If ${(name || 'this member').trim()} can't receive it, your credit is returned.`,
  balanceLine: (total: number, weekly: number, pack: number) =>
    `${total} Super messages left · ${weekly} this week · ${pack} from packs`,
  dailyLeftLine: (remaining: number, limit = SUPER_MESSAGE_DAILY_LIMIT) =>
    `${remaining} of ${limit} left today`,
  sentToast: (remaining: number, limit = SUPER_MESSAGE_DAILY_LIMIT) =>
    `Super message sent · ${remaining} of ${limit} left today`,
  superSentLabel: 'Super sent',
  waitingForReply: 'Waiting for a reply',
  undeliveredReturned: 'Not delivered · 1 Super message returned to your balance',

  // Daily limit state (no pack upsell)
  dailyLimitTitle: (limit = SUPER_MESSAGE_DAILY_LIMIT) => `0 of ${limit} left today`,
  dailyLimitReset: 'Resets at midnight ET',
  dailyLimitBody: 'You can still Like, and renters can always message hosts about a listing.',
  dailyLimitClose: 'Got it',

  // Out of credits state
  outOfCreditsBody:
    "You're out of Super messages. Weekly messages reset Monday at midnight ET. You can still Like, and renters can always message hosts about a listing.",

  // Recipient inbox
  recipientLabel: (name: string) =>
    `Super message from ${nameWithPeriod(name)} You can reply, ignore, block or report.`,
  sentWithoutNote: 'Sent without a note',
  requestsTab: 'Requests',
  superMessagePill: 'Super message',

  // Privacy opt-out
  optOutLabel: "Don't accept Super messages",
  optOutDescription:
    'Turn this on to stop receiving new Super messages. Existing chats and regular listing inquiries stay open.',

  // Pack purchase sheet
  packSheetTitle: 'Buy Super messages',
  packSheetSubtitle: 'Choose a pack',
  packSheetLegal:
    "One-time purchase, not a subscription. Pack messages don't expire. One is used only when a Super message is delivered. Unused messages can't be refunded or transferred, except where the law or the app store's refund policy requires.",
  stripeProcessedLine: 'Payments processed by Stripe',

  // Purchase outcomes
  purchaseSuccess: (added: number, newBalance: number) =>
    `${added} Super messages added. Your balance is now ${newBalance}.`,
  purchaseSuccessCta: 'Back to message',
  purchaseFailedConfirmedNoCharge: "Purchase didn't go through. You weren't charged.",
  purchaseFailedUnconfirmed:
    "We couldn't confirm your purchase, and no Super messages were added yet. If you were charged, they'll be added once the payment is confirmed.",

  // Plan chart
  planChartSubtitle: 'Stand out before you match, with an optional note',
  recommendedLabel: 'Recommended',
  planPaidDisclosure: (price: string, cancelLocation: 'Settings › Plan' | 'Apple Subscriptions' | 'Google Play') =>
    `Billed monthly. Renews automatically at ${price}/month until you cancel. Cancel anytime in ${cancelLocation}.`,
  planConfirmDisclosure: (planName: string, price: string, weeklyAllowance: number) =>
    `Rhome ${planName} costs ${price} per month and renews automatically every month until you cancel. Includes ${weeklyAllowance} Super messages a week; they reset Monday at midnight ET and don't roll over.`,

  // Delete account & Terms
  deleteAccountNotice: 'Unused Super messages end when you delete your account.',
  termsCreditsHeading: 'Super message credits',
  termsCreditsParagraphs: [
    'Super message credits let you send a Super message before matching, with or without an optional note. Credits come from your weekly plan allowance or one-time credit packs.',
    'One credit is used only when a Super message is delivered. If the message is not delivered, your credit is returned to the same balance it came from.',
    'Weekly plan credits reset Monday at midnight ET and do not roll over. Pack credits do not expire.',
    "Credits can't be refunded or transferred except as required by law or the app store's refund policy. Unused credits end when an account is deleted or permanently banned.",
    "A Super message doesn't guarantee a reply.",
  ],

  // Host eligibility tags
  hostTagInterested: 'Interested in your listing',
  hostTagOpenToHost: 'Open to host messages',
} as const;

export function cancelLocationForPlatform(platform: string): 'Settings › Plan' | 'Apple Subscriptions' | 'Google Play' {
  if (platform === 'ios') return 'Apple Subscriptions';
  if (platform === 'android') return 'Google Play';
  return 'Settings › Plan';
}

const URL_RE = /(https?:\/\/|www\.|[a-z0-9-]+\.(com|net|org|io|co|me|app|gg|ly|link|info|biz)(\/|\b))/i;
const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
const PHONE_RE = /(\+?1[\s.-]?)?(\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}|\d{3}[\s.-]\d{4})/;
const PAYMENT_RE = /\b(venmo|cash\s*app|cashapp|zelle|paypal|wire\s+transfer|crypto|bitcoin|send\s+deposit|pay\s+me\s+directly)\b/i;

/** Client-side note validation (mirrors server-side _validate_super_message_note). */
export function validateSuperMessageNote(note: string): string | null {
  const v = note ?? '';
  if (v.length > SUPER_MESSAGE_MAX_NOTE_LENGTH) {
    return 'Keep your note to 300 characters or fewer.';
  }
  if (v.trim() === '') return null;
  if (URL_RE.test(v)) return 'Remove links from your message before sending.';
  if (EMAIL_RE.test(v)) return 'Remove email addresses from your message before sending.';
  if (PHONE_RE.test(v)) return 'Remove phone numbers from your message before sending.';
  if (PAYMENT_RE.test(v)) return 'Payment requests are not allowed in Super messages.';
  return null;
}
