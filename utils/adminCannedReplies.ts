/** Saved reply templates for lightweight support tickets in /admin. */
export interface CannedReply {
  id: string;
  label: string;
  category: 'bug' | 'account' | 'safety' | 'billing' | 'general';
  body: string;
}

export const ADMIN_CANNED_REPLIES: readonly CannedReply[] = [
  {
    id: 'received',
    label: 'Got it (24h)',
    category: 'general',
    body: "Thanks for reaching out to Rhome! We've received your message and our team is looking into it. We usually reply within 24 hours.",
  },
  {
    id: 'bug_thanks',
    label: 'Bug logged',
    category: 'bug',
    body: "Thanks for flagging this bug—we've logged it for our engineering team to reproduce and fix. Could you share which device/browser and page you were on if you haven't already?",
  },
  {
    id: 'signin_help',
    label: 'Sign-in / reset help',
    category: 'account',
    body: "Sorry you hit trouble signing in. Please try requesting a fresh reset link at rhomeapp.io/login using the same email you signed up with, and let us know if the link still doesn't arrive (check spam/junk too).",
  },
  {
    id: 'safety_received',
    label: 'Safety priority',
    category: 'safety',
    body: "Thank you for reporting this. Your safety is our priority—our moderation team has escalated your report for immediate review. If you are in immediate danger, please contact local emergency services.",
  },
  {
    id: 'beta_free',
    label: 'Beta is free',
    category: 'billing',
    body: "Good news: Rhome is free during our NYC beta, so you won't be charged for browsing, matching, or messaging right now. Let us know if you saw an unexpected payment prompt and we'll investigate.",
  },
  {
    id: 'resolved_close',
    label: 'Resolved',
    category: 'general',
    body: "We've taken care of this on our end and are marking this ticket resolved. Just reply anytime if anything else comes up!",
  },
];
