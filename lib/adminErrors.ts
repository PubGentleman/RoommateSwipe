// Maps the error text raised by the admin_* database functions to a small set of codes the UI can act on.
// The functions raise short, stable messages (see supabase/migrations/20261202030000/030100 and 20261224220000).
export type AdminErrorCode =
  | 'reauth_required'
  | 'mfa_required'
  | 'read_only_admin'
  | 'insufficient_role'
  | 'last_super_admin'
  | 'cannot_self_demote'
  | 'query_too_short'
  | 'forbidden'
  | 'reason_required'
  | 'cannot_target_admin'
  | 'not_found'
  | 'bad_input'
  | 'unknown';

export class AdminError extends Error {
  code: AdminErrorCode;
  constructor(code: AdminErrorCode, message?: string) {
    super(message || code);
    this.name = 'AdminError';
    this.code = code;
  }
}

export function classifyAdminError(err: unknown): AdminErrorCode {
  const msg = String((err as any)?.message ?? err ?? '').toLowerCase();
  const code = String((err as any)?.code ?? '');
  if (msg.includes('reauth_required')) return 'reauth_required';
  if (msg.includes('mfa_required')) return 'mfa_required';
  if (msg.includes('last_super_admin')) return 'last_super_admin';
  if (msg.includes('cannot_self_demote')) return 'cannot_self_demote';
  if (msg.includes('insufficient_role')) return 'insufficient_role';
  if (msg.includes('read_only_admin')) return 'read_only_admin';
  if (msg.includes('query_too_short')) return 'query_too_short';
  if (msg.includes('cannot_target_admin')) return 'cannot_target_admin';
  if (msg.includes('reason_required')) return 'reason_required';
  if (msg.includes('not_found') || code === 'P0002') return 'not_found';
  if (msg.includes('forbidden') || msg.includes('permission denied') || code === '42501') return 'forbidden';
  if (msg.includes('bad_kind') || msg.includes('bad_filter') || msg.includes('bad_value') || msg.includes('bad_status') || code === '22023') return 'bad_input';
  return 'unknown';
}

const FRIENDLY: Record<AdminErrorCode, string> = {
  reauth_required: 'For safety, sign in again to make changes.',
  mfa_required: 'This account has two-step sign-in turned on. Sign out and sign back in with your second step.',
  read_only_admin: 'Your admin account is read-only.',
  insufficient_role: 'Your staff role does not have permission for that action.',
  last_super_admin: 'You cannot remove or demote the last remaining Master Admin.',
  cannot_self_demote: 'You cannot remove or demote your own Master Admin access.',
  query_too_short: 'Enter at least 4 digits when searching by phone number.',
  forbidden: 'You do not have access.',
  reason_required: 'Please enter a reason (at least 3 characters).',
  cannot_target_admin: 'Admin accounts cannot be changed from here.',
  not_found: 'That record no longer exists.',
  bad_input: 'That request was not valid.',
  unknown: 'Something went wrong. Please try again.',
};

export function adminErrorMessage(code: AdminErrorCode): string {
  return FRIENDLY[code];
}

/** Escape-free helper for UI tests: is this admin role allowed to write? */
export function canAdminWrite(role: string | null | undefined): boolean {
  return role === 'admin' || role === 'super_admin' || role === 'moderator' || role === 'support';
}

export function csvFileName(kind: 'contact' | 'waitlist', at: Date = new Date()): string {
  return `rhome-${kind}-${at.toISOString().slice(0, 10)}.csv`;
}
