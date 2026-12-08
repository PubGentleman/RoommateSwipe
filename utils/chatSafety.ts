/**
 * Report / Block from a chat thread (web chat had neither: G1.10).
 * A chat report is stored as a normal user report (reports.reported_type = 'user', the only person-level type the table
 * accepts) and the details start with the conversation id, so moderators can open the exact thread.
 */
export const REPORT_DETAILS_MAX = 2000;

export function chatReportDetails(matchId: string, details?: string): string {
  const prefix = `[Reported from chat ${matchId}]`;
  const body = (details ?? '').trim();
  const text = body ? `${prefix} ${body}` : prefix;
  return text.slice(0, REPORT_DETAILS_MAX);
}

/** blocked_users is unique per (blocker, blocked): blocking someone you already blocked is not a failure. */
export function isAlreadyBlockedError(err: any): boolean {
  return String(err?.code ?? '') === '23505';
}
