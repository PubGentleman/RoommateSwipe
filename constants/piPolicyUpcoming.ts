/**
 * Upcoming Pi profiles policy text (Legal EDITED.md sections 2 and 3, Dec 29 2026), verbatim.
 * Shown as an upcoming update effective January 13, 2027; the current policy stays in force until then.
 */
export const PI_POLICY_EFFECTIVE_LABEL = 'Effective January 13, 2027';
export const PI_POLICY_UPCOMING_HEADING = 'Upcoming update';
export const PI_POLICY_PRIVACY_UPCOMING_NOTE =
  'The Privacy Policy above stays in force until January 13, 2027. Starting January 13, 2027, this section is added to the Privacy Policy.';
export const PI_POLICY_TERMS_UPCOMING_NOTE =
  'The Terms of Service above stay in force until January 13, 2027. Starting January 13, 2027, this clause is added to the Terms of Service.';

export type PiPolicyBlock =
  | { t: 'h'; text: string }
  | { t: 'sub'; text: string }
  | { t: 'p'; text: string }
  | { t: 'ul'; items: readonly string[] };

export const PI_POLICY_PRIVACY_BLOCKS: readonly PiPolicyBlock[] = [
  { t: "h", text: "Pi profiles" },
  { t: "p", text: "To personalize your matches, Pi keeps a private profile of your housing preferences based on your activity in Rhome." },
  { t: "sub", text: "What Pi uses" },
  { t: 'ul', items: [
    "Your profile and Matchmaker answers",
    "Searches and areas you browse",
    "Listings you view and save",
    "Likes and passes",
    "Groups you join",
    "Super messages you send (not the optional note you attach)",
    "Your chats with Pi, if you allow it",
  ] },
  { t: "sub", text: "What Pi doesn't use" },
  { t: "p", text: "We don't use messages between you and other users. We leave out gender, age and other protected characteristics, and we don't infer them from the people you view or like." },
  { t: "sub", text: "AI processing" },
  { t: "p", text: "If you allow it, our AI provider, xAI, processes this information to write a short summary, under terms that prohibit training on it and require deletion after each response." },
  { t: "sub", text: "Who can see it" },
  { t: "p", text: "Hosts never see your Pi profile, and we don't use it to rank you for hosts or to hide listings. Authorized Rhome administrators can view and download Pi profiles only for support, safety, security and legal purposes, and every view or download is logged." },
  { t: "sub", text: "How long we keep it" },
  { t: 'ul', items: [
    "Pending activity: deleted within 14 days.",
    "Pi profile: deleted after 180 days without activity.",
    "Copies downloaded by administrators: deleted within 30 days.",
    "Backups: We don't currently make backups that include Pi profiles. If we add them, they'll expire within 7 days, and we'll update this policy.",
  ] },
  { t: "sub", text: "Your choices" },
  { t: "p", text: "You can stop Pi learning at any time in Settings › Privacy. We then delete your Pi profile and stop collecting activity for it. Deleting your account also deletes your Pi profile. To ask for a copy of your Pi profile or to correct it, contact us at hello@rhomeapp.io." },
];

export const PI_POLICY_TERMS_LABEL = "Pi and personalized matching.";
export const PI_POLICY_TERMS_BODY =
  "Rhome personalizes your experience based on your activity in the app. Our assistant, Pi, keeps a private profile of your housing preferences, as described in our Privacy Policy. With your permission, Pi uses our AI provider, xAI, to help summarize that profile. Pi profiles are used inside Rhome to improve your matches and to support you. They are not shown to other users or hosts, and Pi does not make housing decisions for you or anyone else. You can stop Pi learning at any time in Settings › Privacy.";
