/**
 * Verbatim Legal copy for Rhome Pi profiles (EDITED.md, Dec 29, 2026).
 * Kept in sync with /home/box/shared/roommateswipe/cto-ui-review-1229/07-pi-profiles/legal-strings.json.
 */
export const PI_PROFILE_EFFECTIVE_DATE = '2027-01-13T05:00:00Z';
export const PI_PROFILE_EFFECTIVE_DATE_NY = '2027-01-13';
export const PI_PROFILE_EFFECTIVE_DATE_LABEL = 'January 13, 2027';
export const PI_PROFILE_PRIVACY_CONTACT = 'hello@rhomeapp.io';
export const PI_PROFILE_COPY_VERSION = 'pi-xai-prompt-2026-12-29';
export const PI_PROFILE_NOTICE_DISMISS_DAYS = 7;

export const PI_PROFILE_LEGAL_STRINGS = {
  prompt_title: 'Let Pi use AI to summarize your preferences?',
  prompt_body_1:
    "Pi learns your housing preferences from your activity in Rhome. If you allow it, we'll send that activity and your chats with Pi to our AI provider, xAI (Grok), to write a short summary that helps improve your matches and lets our team support you.",
  prompt_body_2:
    "We leave out gender, age and other protected characteristics. xAI doesn't train on this information or keep it after responding. You can change this anytime in Settings › Privacy.",
  allow: 'Allow',
  dont: "Don't allow",
  notice_text:
    "We're updating our Terms and Privacy Policy on January 13, 2027. Starting then, Pi will learn your housing preferences from your activity in Rhome to improve your matches. You can turn this off anytime in Settings › Privacy.",
  notice_link: 'Review changes',
  privacy_choices:
    'You can stop Pi learning at any time in Settings › Privacy. We then delete your Pi profile and stop collecting activity for it. Deleting your account also deletes your Pi profile. To ask for a copy of your Pi profile or to correct it, contact us at hello@rhomeapp.io.',
  uses: [
    'Your profile and Matchmaker answers',
    'Searches and areas you browse',
    'Listings you view and save',
    'Likes and passes',
    'Groups you join',
    'Super messages you send (not the optional note you attach)',
    'Your chats with Pi, if you allow it',
  ] as const,
  no_choice_error: "Choose Allow or Don't allow to continue.",
  settings_pi_learning_label: 'Pi learning',
  settings_pi_learning_helper:
    'Pi learns your housing preferences from your activity in Rhome to improve your matches. Hosts never see it. Turning this off deletes your Pi profile.',
  settings_ai_summary_label: 'AI summary (xAI)',
  settings_ai_summary_helper:
    "Lets Pi send your activity and your chats with Pi to our AI provider, xAI (Grok), to write a short summary. We leave out gender, age and other protected characteristics. xAI doesn't train on it or keep it after responding. Turning this off deletes your AI summary.",
  settings_ai_summary_unavailable: 'Turn on Pi learning to use the AI summary.',
  confirm_turn_off_title: 'Turn off Pi learning?',
  confirm_turn_off_body:
    "We'll delete your Pi profile and stop collecting activity for it. Your matches may be less personalized. You can turn it back on later, and Pi will start fresh.",
  confirm_cancel_button: 'Keep it on',
  confirm_delete_button: 'Turn off and delete',
  toast_turned_off: 'Pi learning is off. Your Pi profile was deleted.',
  admin_no_ai_summary_not_allowed: "No AI summary. This user hasn't allowed AI summaries.",
  admin_no_ai_summary_pending: 'No AI summary yet.',
  admin_download_retention_line: 'Copies downloaded by administrators: deleted within 30 days.',
} as const;

export function isPiProfileCollectionActive(now: Date | number = Date.now()): boolean {
  const ts = typeof now === 'number' ? now : now.getTime();
  return ts >= Date.parse(PI_PROFILE_EFFECTIVE_DATE);
}
