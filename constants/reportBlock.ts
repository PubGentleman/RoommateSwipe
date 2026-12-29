/**
 * One report + block pattern (Designer M5): reasons and copy live here and are shared by the
 * native ReportBlockModal and the web/harness ReportBlockSheet.
 */
export type ReportType = 'user' | 'listing' | 'group';

export interface ReportReason {
  id: string;
  label: string;
  icon: string;
}

export const LISTING_REPORT_REASONS: ReportReason[] = [
  { id: 'fake_listing', label: 'Fake or misleading listing', icon: 'alert-circle' },
  { id: 'scam_fraud', label: 'Scam or fraud attempt', icon: 'alert-triangle' },
  { id: 'fake_photos', label: "Photos don't match reality", icon: 'camera-off' },
  { id: 'stolen_photos', label: 'Stolen photos from another listing', icon: 'copy' },
  { id: 'wrong_info', label: 'Incorrect price, address, or details', icon: 'info' },
  { id: 'already_rented', label: 'Already rented / not available', icon: 'x-circle' },
  { id: 'discriminatory', label: 'Discriminatory content', icon: 'slash' },
  { id: 'host_does_not_live_here', label: "Host doesn't live in this home", icon: 'home' },
  { id: 'inappropriate_photos', label: 'Inappropriate photos', icon: 'eye-off' },
  { id: 'other', label: 'Other', icon: 'more-horizontal' },
];

export const USER_REPORT_REASONS: ReportReason[] = [
  { id: 'fake_profile', label: 'Fake profile', icon: 'user-x' },
  { id: 'harassment', label: 'Harassment or threats', icon: 'alert-triangle' },
  { id: 'scam', label: 'Scam or fraud', icon: 'alert-circle' },
  { id: 'inappropriate', label: 'Inappropriate content', icon: 'flag' },
  { id: 'underage', label: 'May be underage', icon: 'alert-octagon' },
  { id: 'impersonation', label: 'Impersonating someone', icon: 'users' },
  { id: 'spam', label: 'Spam or commercial solicitation', icon: 'mail' },
  { id: 'other', label: 'Other', icon: 'more-horizontal' },
];

export const GROUP_REPORT_REASONS: ReportReason[] = [
  { id: 'inappropriate_name', label: 'Inappropriate group name', icon: 'flag' },
  { id: 'spam_group', label: 'Spam group', icon: 'mail' },
  { id: 'suspicious', label: 'Suspicious activity', icon: 'alert-triangle' },
  { id: 'harassment', label: 'Harassment', icon: 'alert-circle' },
  { id: 'other', label: 'Other', icon: 'more-horizontal' },
];

export function getReasonsForType(type: ReportType): ReportReason[] {
  switch (type) {
    case 'listing': return LISTING_REPORT_REASONS;
    case 'group': return GROUP_REPORT_REASONS;
    default: return USER_REPORT_REASONS;
  }
}

export function getLabelsForType(type: ReportType, name: string) {
  switch (type) {
    case 'listing':
      return {
        title: 'Options',
        subtitle: 'What would you like to do with this listing?',
        reportTitle: 'Report Listing',
        reportLabel: 'Report Listing',
        reportDesc: 'Flag this listing for review',
        reportPrompt: 'Why are you reporting this listing?',
        successMsg: "Thank you for reporting. We'll review this listing.",
        blockLabel: `Block ${name}`,
        blockDesc: 'Hide all listings from this host',
        blockConfirmTitle: `Block ${name}?`,
        blockConfirmMsg: `You won't see any listings from ${name}. They won't be able to contact you.`,
        blockSuccessMsg: `${name} has been blocked. Their listings are now hidden.`,
        showBlock: true,
      };
    case 'group':
      return {
        title: 'Options',
        subtitle: 'What would you like to do with this group?',
        reportTitle: 'Report Group',
        reportLabel: 'Report Group',
        reportDesc: 'Flag this group for review',
        reportPrompt: 'Why are you reporting this group?',
        successMsg: "Thank you for reporting. We'll review this group.",
        blockLabel: '',
        blockDesc: '',
        blockConfirmTitle: '',
        blockConfirmMsg: '',
        blockSuccessMsg: '',
        showBlock: false,
      };
    default:
      return {
        title: 'Options',
        subtitle: `What would you like to do with ${name}'s profile?`,
        reportTitle: 'Report User',
        reportLabel: `Report ${name}`,
        reportDesc: 'Flag this profile for review',
        reportPrompt: `Why are you reporting ${name}?`,
        successMsg: `Thank you for reporting. We'll review ${name}'s profile.`,
        blockLabel: `Block ${name}`,
        blockDesc: 'Prevent all future interactions',
        blockConfirmTitle: `Block ${name}?`,
        blockConfirmMsg: `${name} will no longer be able to see your profile or contact you. You won't see them in your feed.`,
        blockSuccessMsg: `${name} has been blocked.`,
        showBlock: true,
      };
  }
}

