import { useCallback, useEffect, useReducer, useState } from 'react';
import { initialPhoneState, phoneFlowReducer } from '../utils/verificationFlow';
import { confirmPhoneCode, getMyPhoneCheck, recordConsent, removeMyPhoneCheck, startPhoneCheck } from '../services/verificationService';

/** Phone check state for a screen. `enabled=false` makes it inert (no network). The phone number is held in component state only, never persisted or logged. */
export function usePhoneVerification(enabled: boolean) {
  const [state, dispatch] = useReducer(phoneFlowReducer, initialPhoneState);
  const [accepted, setAccepted] = useState(false);
  const [consented, setConsented] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    let live = true;
    getMyPhoneCheck().then((r) => { if (live) dispatch({ type: 'loaded', verified: r.verified, last4: r.last4, consented }); }).catch(() => undefined);
    return () => { live = false; };
  }, [enabled]);

  const agree = useCallback(async () => {
    dispatch({ type: 'busy' });
    if (await recordConsent('phone_sms')) { setConsented(true); dispatch({ type: 'consentOk' }); }
    else dispatch({ type: 'sendFail', reason: 'server_error' });
  }, []);
  const send = useCallback(async () => {
    dispatch({ type: 'busy' });
    const r = await startPhoneCheck(state.phone);
    dispatch(r.ok ? { type: 'sendOk' } : { type: 'sendFail', reason: r.reason ?? 'server_error' });
  }, [state.phone]);
  const check = useCallback(async () => {
    dispatch({ type: 'busy' });
    const r = await confirmPhoneCode(state.phone, state.code);
    if (r.ok) { const mine = await getMyPhoneCheck(); dispatch({ type: 'checkOk', last4: mine.last4 ?? '' }); }
    else dispatch({ type: 'checkFail', reason: r.reason ?? 'server_error' });
  }, [state.phone, state.code]);
  const remove = useCallback(async () => { if (await removeMyPhoneCheck()) { dispatch({ type: 'removed' }); } }, []);

  return {
    state, accepted, toggleAccepted: () => setAccepted((a) => !a), agree, send, check, remove,
    setPhone: (v: string) => dispatch({ type: 'setPhone', value: v }), setCode: (v: string) => dispatch({ type: 'setCode', value: v }),
    editNumber: () => dispatch({ type: 'editNumber' }),
  };
}
