/** Public, functional page. Designer will style it. */
import React, { useEffect, useRef, useState } from 'react';
import * as SplashScreen from 'expo-splash-screen';
import { INVITE_OPTOUT_COPY as C } from '../../constants/boostDraftStrings';
import { submitInviteOptout, type InviteOptoutResult } from '../../services/inviteOptoutService';

export default function WebInviteOptoutScreen() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<InviteOptoutResult | null>(null);
  const lock = useRef(false);

  useEffect(() => {
    void SplashScreen.hideAsync().catch(() => {});
    document.title = C.title;
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setResult(null);
    const r = await submitInviteOptout(email);
    setResult(r);
    setBusy(false);
    lock.current = false;
  };

  return (
    <main style={{ maxWidth: 480, margin: '0 auto', padding: 24, fontFamily: 'system-ui, sans-serif', color: '#111', background: '#fff', minHeight: '100vh', boxSizing: 'border-box' }}>
      <h1>{C.title}</h1>
      <p>{C.body}</p>
      {result === 'received' ? <p role="status">{C.success}</p> : (
        <form onSubmit={submit}>
          <label htmlFor="invite-optout-email" style={{ display: 'block', marginBottom: 8 }}>{C.label}</label>
          <input
            id="invite-optout-email" name="email" type="email" autoComplete="email" required maxLength={254}
            value={email} onChange={(e) => setEmail(e.target.value)} disabled={busy}
            style={{ display: 'block', width: '100%', boxSizing: 'border-box', fontSize: 16, padding: 8, marginBottom: 12 }}
          />
          <button type="submit" disabled={busy}>{busy ? C.submitting : C.submit}</button>
          {result ? <p role="alert">{result === 'invalid_email' ? C.invalid : result === 'rate_limited' ? C.limited : C.error}</p> : null}
        </form>
      )}
    </main>
  );
}
