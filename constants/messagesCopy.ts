/** CTO-63 Phase B. Legal-approved Messages copy (Dec 29 2026) plus spec strings approved as written. */
export const MSG_TIP = "Stay safe: never send money before you've seen a place in person.";
export const MSG_REPLY_AGENT = 'You can reply once they message you.';
export const MSG_REPLY_HOST = 'Add an active listing to start new chats.';
export const MSG_ADD_LISTING = 'Add listing';
export const MSG_REPLY_EMPTY_TITLE = 'No messages yet';
export const msgReplyEmptyBody = (name: string) => `You can reply here once ${name} messages you.`;
export const MSG_LEAVE_INQUIRY_TITLE = 'Leave Inquiry';
export const MSG_LEAVE_INQUIRY_BODY = "You'll stop getting messages here. Past messages stay visible to others in this inquiry. If all renters leave, the inquiry is archived.";
export const MSG_LEAVING = 'Leaving…';
export const MSG_LEFT_ROW = 'You left this inquiry.';
export const MSG_LEFT_COMPOSER = "You left this inquiry, so you can't send messages here.";
export const MSG_LEAVE_FAILED = "Couldn't leave. Try again.";
export const MSG_LEAVE_CONVERSATION = 'Leave conversation';
export const MSG_LEAVE_INQUIRY = 'Leave inquiry';
export const MSG_LEAVE_GROUP = 'Leave group';
export const MSG_OPTIONS = 'Options';
export const MSG_MEDIA = 'Media';
export const MSG_REPORT = 'Report';
export const MSG_BLOCK = 'Block';
export const MSG_CANCEL = 'Cancel';
export const MSG_LEAVE = 'Leave';
export const MSG_BLOCKED_COMPOSER = 'You blocked this user. Unblock them in Settings → Blocked users to send messages.';
export const MSG_SHARED_MEDIA = 'Shared Media';
export const MSG_NO_MEDIA = 'No shared media yet';
export const MSG_NO_MEDIA_SUB = 'Photos shared in this conversation will appear here';
export const MSG_EMPTY_TITLE = 'No messages yet';
export const MSG_EMPTY_SUB = 'Start a conversation with a roommate match or NYC host.';
export const MSG_BROWSE = 'Browse roommates';
export const msgNoResults = (q: string) => `No results for “${q}”`;
export const MSG_NO_RESULTS_SUB = 'Try a name, a listing or a word from a message.';
export const MSG_CLEAR_SEARCH = 'Clear search';
export const MSG_SELECT = 'Select a conversation';
export const MSG_SUPER = 'Super message';
export const MSG_SUPER_NO_NOTE = 'Sent without a note';
export const msgSuperLabel = (name: string) => `Super message from ${name}${/[.!?]$/.test(name) ? '' : '.'} You can reply, ignore, block or report.`;
export const MSG_SUPER_RETURNED = 'Not delivered · 1 Super message returned to your balance';
export const MSG_SUPER_UNDELIVERED = "This Super message wasn't delivered.";
export const MSG_VERIFIED_WORD = 'ID verified';
export const MSG_VERIFIED_WORD_A11Y = 'ID verified, identity only';
export const MSG_VERIFIED_A11Y = 'Verified';
export const MSG_PI_A11Y = 'Open Pi for this conversation';
export const MSG_MORE_A11Y = 'More options';

/** Legal-approved 1:1 leave body. leave_conversation only hides the thread for the caller; the other person can still message, so the block sentence is appended. */
export const msgLeaveConversationBody = (name: string) => {
  const n = (name || '').trim() || 'They';
  return 'This conversation will be hidden for you, and you\'ll stop getting messages here. Nothing is deleted, and ' + n + ' can still see your past messages. To stop ' + n + ' from contacting you, block them instead.';
};

export const MSG_SEARCH_PLACEHOLDER = 'Search names, listings, or messages';
export const MSG_BROWSE_LISTINGS = 'Browse listings';
