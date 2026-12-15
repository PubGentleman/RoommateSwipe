/** Pure state machine + messages for the phone check screen (no React, no network): unit-tested. */
export type PhoneStep = 'consent' | 'enter' | 'code' | 'verified';
export type PhoneState = { step: PhoneStep; phone: string; code: string; busy: boolean; message: string | null; last4: string | null };
export type PhoneAction =
  | { type: 'loaded'; verified: boolean; last4?: string | null; consented: boolean }
  | { type: 'setPhone'; value: string } | { type: 'setCode'; value: string }
  | { type: 'consentOk' } | { type: 'busy' }
  | { type: 'sendOk' } | { type: 'sendFail'; reason: string }
  | { type: 'checkOk'; last4: string } | { type: 'checkFail'; reason: string }
  | { type: 'removed' } | { type: 'editNumber' };

export const initialPhoneState: PhoneState = { step: 'consent', phone: '', code: '', busy: false, message: null, last4: null };

/** Coarse reasons from the server (phoneVerify.ts) -> plain words. Never says whether a number is already registered. */
export function phoneMessage(reason: string): string {
  switch (reason) {
    case 'cannot_use_number': return 'We cannot verify that number. Check it, or try a different US mobile number.';
    case 'try_later': return 'Too many tries. Please wait a while and try again.';
    case 'incorrect': return 'That code did not work. Check it and try again.';
    case 'consent_required': return 'Please agree to the text message first.';
    case 'already_verified': return 'This number is already verified on your account.';
    case 'not_available': return 'Phone verification is not available yet.';
    default: return 'Something went wrong. Please try again.';
  }
}

export function phoneFlowReducer(s: PhoneState, a: PhoneAction): PhoneState {
  switch (a.type) {
    case 'loaded': return a.verified ? { ...s, step: 'verified', last4: a.last4 ?? null, busy: false, message: null } : { ...s, step: a.consented ? 'enter' : 'consent', busy: false };
    case 'setPhone': return { ...s, phone: a.value.slice(0, 20), message: null };
    case 'setCode': return { ...s, code: a.value.replace(/\D/g, '').slice(0, 8), message: null };
    case 'consentOk': return { ...s, step: 'enter', busy: false, message: null };
    case 'busy': return { ...s, busy: true, message: null };
    case 'sendOk': return { ...s, step: 'code', busy: false, code: '', message: 'We sent a code to your phone.' };
    case 'sendFail': return { ...s, busy: false, message: phoneMessage(a.reason), step: a.reason === 'consent_required' ? 'consent' : s.step };
    case 'checkOk': return { ...s, step: 'verified', last4: a.last4, busy: false, code: '', phone: '', message: null };
    case 'checkFail': return { ...s, busy: false, code: '', message: phoneMessage(a.reason) };
    case 'removed': return { ...initialPhoneState, step: 'enter' };
    case 'editNumber': return { ...s, step: 'enter', code: '', message: null };
  }
}

export type IdentityCheckStatus = 'none' | 'created' | 'processing' | 'verified' | 'requires_input' | 'canceled';
export function identityStatusText(status: IdentityCheckStatus | undefined): string {
  switch (status) {
    case 'verified': return 'Verified';
    case 'processing': return 'Checking. This usually takes a few minutes.';
    case 'requires_input': return 'We could not verify this time. You can try again.';
    case 'created': return 'Started. Finish the check to get the badge.';
    default: return 'Not verified';
  }
}
