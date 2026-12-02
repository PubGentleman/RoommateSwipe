/**
 * Account-deletion wording shown in Settings (confirm dialogs / modal) and in the Privacy Policy "Your choices" paragraph. Text only; the delete flow itself is unchanged
 * (supabase/functions/delete-account: soft delete, profile hidden, sign in within 30 days restores it, nothing is purged yet).
 * [FOR COUNSEL] Wording follows Legal's Dec 2 2026 reply (AI research, not attorney-reviewed) and is NOT final until Legal approves it. Do not add a retention period, a purge date
 * or a response-time promise: none exists.
 */

/**
 * Where the "ask us to delete / send me my data" sentence points. null = OFF (the sentence is not shown). Turn it on only when the inbox or form behind the URL is monitored,
 * has a named owner and a request log (see fixes/note-deletion-request-process.md). It must be a real URL, e.g. the contact form page.
 */
export const DELETION_REQUEST_URL: string | null = null;

/**
 * True only in a build that contains the "Delete my account" button on the paused screen (app commit 58f17f29, Friday OTA). The Thursday web build does not have it.
 */
export const PAUSED_SCREEN_DELETE_AVAILABLE = false;

const KEPT = 'We may keep some information afterward for safety, fraud-prevention, legal and record-keeping reasons.';

export const DELETION_COPY = {
  // Native alert / web confirm before deleting.
  confirmMessage: `Delete your account? We will deactivate it and hide it from other users right away. If you sign in within 30 days, your account is restored. ${KEPT}`,
  // Native "Deactivate Account" modal body.
  modalBody: `Your account will be deactivated and hidden from other users. If you sign in within 30 days, your account is restored. ${KEPT}`,
  // Web toasts after the request succeeds.
  doneMessage: 'Your account is deactivated and hidden from other users. Sign in within 30 days to restore it.',
  settingsDoneMessage: 'Your account is deactivated and hidden from other users. You can restore it by signing in within 30 days.',
} as const;

const NO_DATE_CLAUSE = " Until our scheduled removal process is running, we haven't set a date when it will be permanently removed.";

/** Privacy Policy "Your choices" deletion paragraph (Legal's wording). Defaults come from the two constants above. */
export function deletionPolicyParagraph(url: string | null = DELETION_REQUEST_URL, pausedScreen: boolean = PAUSED_SCREEN_DELETE_AVAILABLE): string {
  const first = pausedScreen
    ? 'You can delete your account in the app under Settings or, if your account is paused, from the paused screen.'
    : 'You can delete your account in the app under Settings.';
  const ask = url
    ? pausedScreen
      ? ` If your account is paused or restricted, you can ask us to send you a copy of your data using our contact form at ${url}. A person on our team handles these requests.`
      : ` If your account is paused or restricted and you can't reach Settings, you can ask us to delete your account or send you a copy of your data using our contact form at ${url}. A person on our team handles these requests.`
    : '';
  return `${first}${ask} When you delete your account we deactivate it and hide it from other users. If you sign in within 30 days, we restore it. ${KEPT}${NO_DATE_CLAUSE}`;
}
