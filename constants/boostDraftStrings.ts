/**
 * CTO-66 renter profile boosts: "Draft copy for Editor/Legal" (BOOST-SPEC.md section 14) plus Legal's rulings
 * of Dec 29, 2026. Every boost / invite string lives here so Editor or Legal can swap wording in one place.
 * Do not hard-code boost copy in screens or components.
 */

/** Legal ruling 1: the logic has NO monthly referral-boost cap, so the no-cap line is used (same on Invite and landing). */
export const REFERRAL_MONTHLY_CAP: number | null = null;
export const REFERRAL_TERMS_LINE =
  'Boost added when your friend finishes signing up. Boosts have no cash value and can\'t be transferred.';

/** Legal ruling 3: the single definition of "finishes signing up", used everywhere. */
export const FINISH_SIGNUP_DEFINITION = 'Your friend signs up with your code and finishes setting up their account.';

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export const BOOST_COPY = {
  // Profile Boost card
  cardTitle: 'Boost your profile',
  cardFreeLine: '1 free boost this week',
  cardActivate: 'Activate boost',
  cardActiveTitle: 'Boost active',
  cardActiveLine: (clock: string, ends: string) => `${clock} left · ends ${ends}`,
  cardSeeStats: 'See boost stats',
  cardEarnedLine: (n: number) => `${plural(n, 'earned boost', 'earned boosts')} ready · next free boost Monday`,
  cardUsedLine: 'Next free boost Monday',
  cardNoneLine: 'No boosts left · next free boost Monday',

  // Confirm sheet
  confirmTitle: 'Boost your profile?',
  confirmBody:
    'For the next 24 hours, more people see your profile. It shows earlier in the roommate decks, and in hosts\' decks, with a "Boosted" label.',
  confirmFree: 'This uses your 1 free boost this week. A boost can\'t be paused once it starts.',
  confirmEarned: 'This uses 1 of your earned boosts.',
  confirmStart: 'Start 24-hour boost',
  confirmCancel: 'Not now',
  alreadyRunning: 'A boost is already running.',

  // Boost screen
  screenTitle: 'Boost',
  kicker: 'Profile boost',
  heroFreeTitle: '1 free boost this week',
  heroFreeSub: 'A boost puts your profile in front of more people for 24 hours.',
  heroActivate: 'Activate boost',
  heroActiveLabel: 'Boost active',
  heroUnderHour: ' · under 1 hour',
  heroEnds: (ends: string) => `Ends ${ends}`,
  heroActiveNote: 'More people are seeing your profile. Only one boost runs at a time.',
  heroActiveSaved: (n: number) =>
    `${plural(n, 'earned boost', 'earned boosts')} saved. You can use the next one when this boost ends.`,
  heroUsedTitle: 'Free boost used this week',
  heroUsedSub: (reset: string) => `Your next free boost arrives ${reset}.`,
  heroUsedBtn: 'Next free boost Monday',
  heroEarnedTitle: (n: number) => `${plural(n, 'earned boost', 'earned boosts')} ready`,
  heroEarnedSub: 'Your free boost this week is used. Use an earned boost any time.',
  heroEarnedBtn: 'Use an earned boost',
  heroNoneTitle: 'No boosts left right now',
  heroNoneSub: (reset: string) => `Your next free boost arrives ${reset}. Earn more below.`,
  heroNoneBtn: 'No boosts available',
  heroEndedTitle: 'Your boost ended',
  heroEndedSub: (resetDay: string) => `Here's how it went. Your next free boost arrives ${resetDay}.`,
  heroUnavailable: 'Boosts are not available right now.',

  earnedTitle: 'Your earned boosts',
  earnedCount: (n: number) => `${n} ready`,
  earnedReady: 'Ready',
  earnedDate: (d: string) => `Earned ${d} · 24 hours`,
  sourceProfile: 'Profile 100% complete',
  sourceId: 'ID and selfie check',
  sourceFriend: (name: string | null) => (name ? `Friend joined: ${name}` : 'Friend joined'),
  sourceWelcome: 'Joined with a friend\'s invite',

  // Stats
  statsTitle: 'Boost stats',
  statsInProgress: 'So far, compared with the same number of hours before your boost started.',
  statsInProgressNote: 'Final numbers appear when the boost ends.',
  statsFinished: 'During your 24-hour boost, compared with the 24 hours before it.',
  statsDuringOnly: 'During your 24-hour boost.',
  statsViews: 'Profile views',
  statsLikes: 'Likes',
  statsBefore: 'Before',
  statsDuring: 'During',
  statsVsBefore: (d: number, b: number) => `vs before · ${d} vs ${b}`,
  statsVsBeforeProgress: (b: number) => `vs ${b} before`,
  statsBeforeZeroCount: (b: number) => `${b} before`,
  statsNoMultiplier: 'No earlier activity to compare with, so no multiplier is shown.',
  statsCaveat: 'Other things can affect these numbers too.',
  statsEmptyTitle: 'Not enough data yet',
  statsEmptyBody: 'Stats show up after your first boost, once there is earlier activity to compare with.',

  // Earn more
  earnTitle: 'Earn more boosts',
  earnProfileTitle: 'Complete your profile to 100%',
  earnProfileLine: (pct: number) => `${pct}% complete · +1 boost`,
  earnProfileDone: 'Done · +1 boost earned',
  earnFinish: 'Finish',
  earnEarned: 'Earned',
  earnIdTitle: 'ID and selfie check',
  earnIdLine: '+1 boost, once',
  earnStart: 'Start',
  earnInviteTitle: 'Invite friends',
  earnInviteLine: (n: number) => `+1 boost for each friend who finishes signing up · ${n} earned so far`,
  earnInvite: 'Invite',

  // Late entry row
  lateRowTitle: 'Have a friend\'s invite code?',
  lateRowSub: 'Add it within 48 hours of signing up',

  // Paid
  paidTitle: 'Longer boosts',
  paidDurations: ['24 hours', '3 days', '7 days'],
  paidTag: 'Coming soon',
  paidNote: 'Coming soon. Not available to buy yet.',
  /** Designer-approved placement (Legal update): last line of "Earn more boosts". Replaces "Free during beta. You won't be charged." */
  freeEarnedNeverCost: 'Your free and earned boosts never cost anything.',

  // Badge
  badge: 'Boosted',
  badgeA11y: 'Boosted profile',
} as const;

/** Corporate address approved by Errol on Dec 31, 2026. Footers prefix the company name. */
export const POSTAL_ADDRESS = '101 Bedford Ave, Suite B402, Brooklyn, NY 11211';
export const INVITE_POSTAL_ADDRESS = POSTAL_ADDRESS;

export const INVITE_COPY = {
  screenTitle: 'Invite friends',
  headline: 'You both get +1 boost',
  codeLabel: 'Your invite code',
  copyCode: 'Copy code',
  shareLink: 'Share link',
  linkLabel: 'Your share link',
  terms: REFERRAL_TERMS_LINE,
  codeCopied: 'Code copied',
  linkCopied: 'Link copied',
  shareText: (code: string) =>
    'Join me on Rhome to find roommates in NYC: https://rhomeapp.io/invite/' + encodeURIComponent(code)
    + ' Finish signing up and we both get a 24-hour profile boost. 18+.',
  progressTitle: 'Invite progress',
  invited: 'Invited',
  joined: 'Joined',
  boostEarned: 'Boost earned',
  pillBoost: '+1 boost',
  friendFinished: 'Finished signing up',
  friendJoined: 'Joined, still signing up',
  howTitle: 'How it works',
  how: ['1. Share your link or code.', `2. ${FINISH_SIGNUP_DEFINITION}`, '3. You both get +1 boost.'],
  entryTitle: 'Invite friends',
  entryLine: 'Invite friends. You both get +1 boost.',
  // Draft, pending Editor/Legal: invite text/email redesign.
  kicker: 'Earn profile boosts',
  body: 'When a friend joins with your link and finishes signing up, you each get 1 boost.',
  textFriend: 'Text a friend',
  emailFriend: 'Email a friend',
  moreWays: 'More ways to share',
  backupTitle: 'Or share your code',
  copyLink: 'Copy link',
  copied: 'Copied',
  smsBody: (code: string) =>
    'Join me on Rhome to find roommates in NYC: https://rhomeapp.io/invite/' + encodeURIComponent(code)
    + ' Finish signing up and we both get a 24-hour profile boost. 18+.',
  emailSubject: 'Join me on Rhome to find roommates in NYC',
  // Legal final wording.
  emailFooter: (postalAddress: string = INVITE_POSTAL_ADDRESS) =>
    'This is an invitation to join Rhome, sent by a friend. Always Rhome Inc., ' + postalAddress
    + '. To stop marketing email from Rhome, visit https://rhomeapp.io/invite-optout',
  emailBody: (code: string) =>
    'Hi,\n\nJoin me on Rhome to find roommates in NYC. Sign up with my invite link:\n'
    + 'https://rhomeapp.io/invite/' + encodeURIComponent(code)
    + "\n\nWhen you finish signing up, we both get a 24-hour profile boost. If the link doesn't work, use my invite code: "
    + code + '\n\nRhome is for New York City and for people 18 or older.\n\n'
    + INVITE_COPY.emailFooter(),
  shareSheetText: 'Join me on Rhome to find roommates in NYC. Finish signing up and we both get a profile boost. 18+.',
  qrTitle: 'Invite a friend in person',
  qrBody: 'Your friend can scan this code with their phone camera to open your invite link.',
  qrLoading: 'Your QR code will appear when your invite link loads.',
  qrError: 'QR code unavailable. Copy your invite link instead.',
  loadingLink: 'Loading your invite link…',
  loadingProgress: 'Loading your invite progress…',
  errorTitle: "We couldn't load your invite link",
  errorBody: 'Check your connection and try again.',
  retry: 'Try again',
  unavailableTitle: 'Invite sharing is not available right now.',
  unavailableBody: 'Come back later to share your invite link.',
  codeUnavailable: 'Invite code unavailable',
  linkUnavailable: 'Invite link unavailable',
  progressUnavailable: 'Your invite progress is unavailable right now.',
  audience: 'Rhome is for New York City and for people 18 or older.',
  close: 'Close',
  mailFallbackTitle: "Mail app didn't open?",
  mailFallbackBody: 'If no mail app opened, copy the email and paste it into your mail service.',
  subjectLabel: 'Subject',
  copyEmail: 'Copy email',
  emailCopied: 'Email copied',
  retryMail: 'Try mail app again',
  smsFallbackTitle: "Couldn't open Messages",
  smsFallbackBody: 'Copy the invite message and paste it into a text, or share it another way.',
  copyMessage: 'Copy invite message',
  messageCopied: 'Invite message copied',
  shareUnavailableCopied: 'Sharing menu unavailable. Link copied.',
  shareFailedTitle: "Couldn't open sharing",
  shareFailedBody: 'Copy your invite link or invite message instead.',
  copyFailedTitle: "Couldn't copy automatically",
  copyFailedBody: 'Select and copy the text below.',
  retryCopy: 'Try copying again',
  a11yBack: 'Back',
  a11yTextHint: 'Opens Messages with your invite prefilled.',
  a11yEmailHint: 'Opens your mail app with your invite prefilled.',
  a11yShareHint: 'Opens sharing options, or copies your invite link if sharing is unavailable.',
  a11yCopyCode: 'Copy invite code',
  a11yCopyLink: 'Copy invite link',
  a11yCopiedCode: 'Copied invite code',
  a11yCopiedLink: 'Copied invite link',
  a11yCode: (code: string) => 'Invite code ' + code.split('').join(' '),
  a11yLink: 'Invite link',
  a11yMessage: 'Invite message',
  a11yQr: 'QR code for your invite link',
  a11yOpenMenu: 'Open menu',
  a11yPi: 'Pi',
  // Additional strings for the invite screen.
  friendFallback: 'Friend',
  a11yEmail: 'Invite email',
  loadedAnnouncement: 'Your invite link is ready.',
  monthlyCap: (n: number) => 'Up to ' + n + ' invite boosts a month.',
} as const;

export const INVITE_EMAIL_SUBJECT_PREFIX = 'Subject: '; // Draft, pending Editor/Legal

export const LANDING_COPY = {
  tag: 'NYC roommates, matched by lifestyle',
  photoAlt: 'Roommates relaxing in a sunny NYC living room',
  codeChip: 'Invite code',
  heading: 'Your friend invited you to Rhome.',
  headingNamed: (name: string) => `${name} invited you to Rhome.`,
  lead: 'Find roommates and places in NYC. Finish signing up and you both get +1 profile boost.',
  perkBoth: '+1 boost for you, +1 for your friend',
  perkWhen: 'Added when you finish signing up',
  signup: 'Sign up with this invite',
  getApp: 'Get the app',
  login: 'Log in',
  terms: REFERRAL_TERMS_LINE,
  age: 'You must be 18 or older to use Rhome.',
  invalidTitle: 'This invite link isn\'t valid.',
  invalidBody: 'Check the link your friend sent, or sign up without an invite code.',
  invalidCta: 'Sign up',
  signedInCta: 'Continue to Rhome',
} as const;

export const CODE_COPY = {
  signupLabel: 'Invite code (optional)',
  signupPlaceholder: 'Invite code',
  signupValid: 'Invite code added. You both get +1 boost when you finish signing up.',
  signupInvalid: 'We couldn\'t find that invite code. Check it and try again, or leave it blank.',
  own: 'That\'s your own invite code. Enter a friend\'s code instead.',
  lateTitle: 'Add invite code',
  lateLabel: 'Friend\'s invite code',
  lateValid: 'Code found. You both get +1 boost when you finish signing up.',
  lateInvalid: 'We couldn\'t find that invite code. Check it and try again.',
  lateAlready: 'An invite code is already linked to your account.',
  lateEnded: 'The 48-hour window to add an invite code has ended.',
  lateDeadline: (when: string) => `You can add a friend's code until ${when} (48 hours after you signed up).`,
  lateButton: 'Add invite code',
  lateEndedButton: 'Window ended',
  lateNote: 'After 48 hours this field is hidden. Codes from an invite link opened before sign-up are added automatically.',
  lateLinked: 'Invite code added. You both get +1 boost when you finish signing up.',
} as const;

export const CELEBRATE_COPY = {
  inviterTitle: (name: string | null) => (name ? `${name} finished signing up!` : 'Your friend finished signing up!'),
  inviterBody: 'You both got +1 boost. Your earned boost is saved until you use it.',
  inviterToast: (name: string | null) => `${name || 'Your friend'} finished signing up. You both got +1 boost.`,
  friendTitle: 'You got +1 boost!',
  friendBody: 'You finished signing up with your friend\'s invite, so you both got +1 boost.',
  seeBoosts: 'See my boosts',
  close: 'Close',
} as const;

/** Legal ruling 6: added to the Terms page. */
export const TERMS_REFERRAL_BOOSTS =
  'Referral boosts are for real friends. We may remove boosts earned through fake, duplicate or self-referred accounts.';

// Draft, pending Editor/Legal: every string in this object.
export const INVITE_OPTOUT_COPY = {
  pageTitle: "Email opt-out | Rhome",
  heading: "Stop marketing email from Rhome",
  body: "Enter your email address and we'll stop sending marketing email to it. Invites a friend sends from their own email account come from them, not Rhome, so we can't block those.",
  emailLabel: "Email address",
  placeholder: "name@example.com",
  submit: "Opt out",
  invalid: "Enter a valid email address, like name@example.com.",
  submitting: "Submitting…",
  confirmHeading: "You're opted out",
  confirmBody: "We won't send marketing email to this address. Your request takes effect within 10 business days.",
  confirmDetail: "If you have a Rhome account, we'll still send account and security email, like receipts and sign-in codes. You can close this page.",
  errorHeading: "We couldn't save your request",
  errorBody: "Check your connection and try again.",
  retry: "Try again",
} as const;
