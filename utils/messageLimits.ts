/**
 * Chat message limits. The database enforces the same numbers (draft 81_message_limits):
 *   - CHECK messages_content_length: char_length(content) <= MESSAGE_MAX_LENGTH
 *   - CHECK messages_text_not_blank: a text message cannot be empty or only spaces
 *   - trigger messages_rate_limit: at most MESSAGE_RATE_PER_MINUTE messages a minute and MESSAGE_RATE_PER_HOUR an hour per sender
 * The app checks first so people see a clear message instead of a database error.
 */
export const MESSAGE_MAX_LENGTH = 2000;
export const MESSAGE_RATE_PER_MINUTE = 20;
export const MESSAGE_RATE_PER_HOUR = 200;
/** Show the "characters left" counter once the draft gets this close to the limit. */
export const MESSAGE_COUNTER_FROM = MESSAGE_MAX_LENGTH - 200;

export const MESSAGE_TOO_LONG_TEXT = `Messages can be up to ${MESSAGE_MAX_LENGTH.toLocaleString('en-US')} characters.`;
export const MESSAGE_EMPTY_TEXT = 'Type a message first.';
export const MESSAGE_TOO_FAST_TEXT = 'You are sending messages too fast. Please wait a minute and try again.';

export type MessageCheck = { ok: true; text: string } | { ok: false; error: string };

/** Trim and check a message before sending. */
export function checkMessageText(raw: string | null | undefined): MessageCheck {
  const text = (raw ?? '').trim();
  if (!text) return { ok: false, error: MESSAGE_EMPTY_TEXT };
  if (text.length > MESSAGE_MAX_LENGTH) return { ok: false, error: MESSAGE_TOO_LONG_TEXT };
  return { ok: true, text };
}

/** Characters left, or null while the counter should stay hidden. */
export function charactersLeft(draft: string): number | null {
  const n = (draft ?? '').length;
  return n >= MESSAGE_COUNTER_FROM ? MESSAGE_MAX_LENGTH - n : null;
}

/** Turn a database error from a message insert into words a person can act on. */
/** CTO-60: server rule (draft 181) - a host with 0 live listings cannot send a cold first message. */
export const HOST_NO_LISTING_TEXT = 'Post a listing to message renters first. You can still reply to renters who message you.';

export function friendlyMessageError(err: any): string {
  const code = String(err?.code ?? '');
  const msg = String(err?.message ?? '');
  if (msg.includes('Post a listing to message renters') || String(err?.hint ?? '') === 'host_no_listing') return HOST_NO_LISTING_TEXT;
  if (String(err?.hint ?? '') === 'agent_cold_outbound' || msg.includes('You can reply once they message you')) return 'You can reply once they message you. Upgrade your plan to start new conversations.';
  if (msg.includes('messages_content_length')) return MESSAGE_TOO_LONG_TEXT;
  if (msg.includes('messages_text_not_blank')) return MESSAGE_EMPTY_TEXT;
  if (msg.toLowerCase().includes('too fast')) return MESSAGE_TOO_FAST_TEXT;
  if (code === '23514') return MESSAGE_TOO_LONG_TEXT;
  return msg || 'Could not send message';
}
