/** Public marketing-email opt-out page, built to Designer's OPTOUT-SPEC.md. */
import React, { useEffect, useRef, useState } from 'react';
import * as SplashScreen from 'expo-splash-screen';
import { INVITE_OPTOUT_COPY as C } from '../../constants/boostDraftStrings';
import { isValidOptoutEmail, submitInviteOptout } from '../../services/inviteOptoutService';

const CSS = [
  ".rhome-optout,.rhome-optout *{box-sizing:border-box}",
  ".rhome-optout{position:relative;min-height:100vh;background:#F2F3F5;color:#111111;font-family:Inter,system-ui,sans-serif;-webkit-font-smoothing:antialiased;padding:calc(32px + env(safe-area-inset-top,0px)) calc(16px + env(safe-area-inset-right,0px)) calc(32px + env(safe-area-inset-bottom,0px)) calc(16px + env(safe-area-inset-left,0px));display:flex;flex-direction:column;align-items:center;overflow-y:auto}",
  ".rhome-optout .wrap{width:100%;max-width:480px}",
  ".rhome-optout .brand{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:24px;min-height:44px}",
  ".rhome-optout .brand img{display:block;height:32px;width:auto}",
  ".rhome-optout .panel{background:#fff;border:1px solid rgba(17,17,17,.08);border-radius:16px;padding:32px}",
  ".rhome-optout h1{font:800 30px/36px 'Plus Jakarta Sans',Inter,sans-serif;letter-spacing:-.4px;margin:0 0 12px;color:#111111}",
  ".rhome-optout p{font:400 16px/24px Inter,sans-serif;color:#3C4043;margin:0}",
  ".rhome-optout form{margin-top:28px}",
  ".rhome-optout label{display:block;font:600 15px/22px Inter,sans-serif;margin-bottom:8px;color:#111111}",
  ".rhome-optout input{display:block;width:100%;min-height:52px;border:1px solid #777B80;border-radius:12px;background:#fff;color:#111111;padding:12px 14px;font:400 16px/24px Inter,sans-serif}",
  ".rhome-optout input::placeholder{color:#5F6368;opacity:1}",
  ".rhome-optout input[readonly]{background:#F2F3F5}",
  ".rhome-optout input[aria-invalid=true]{border:2px solid #C62F28;padding:11px 13px}",
  ".rhome-optout input:focus-visible,.rhome-optout button:focus-visible,.rhome-optout a:focus-visible,.rhome-optout h1:focus-visible{outline:3px solid #111111;outline-offset:2px}",
  ".rhome-optout .error{display:flex;align-items:flex-start;gap:8px;margin-top:8px;color:#B42318;font:500 14px/20px Inter,sans-serif}",
  ".rhome-optout .server{margin-top:20px}",
  ".rhome-optout .server strong{display:block;font:700 15px/22px Inter,sans-serif;color:#B42318;margin-bottom:4px}",
  ".rhome-optout .server p{font-size:14px;line-height:20px}",
  ".rhome-optout button{width:100%;min-height:52px;margin-top:20px;border:1px solid #FF5A4A;border-radius:999px;background:#FF5A4A;color:#111111;padding:12px 16px;display:flex;align-items:center;justify-content:center;gap:10px;font:700 16px/22px Inter,sans-serif;cursor:pointer;transition:transform 80ms ease}",
  ".rhome-optout button:active{transform:scale(.98)}",
  ".rhome-optout button[aria-disabled=true]{cursor:default}",
  ".rhome-optout svg{flex:none}",
  ".rhome-optout .spin{width:20px;height:20px;border:2px solid rgba(17,17,17,.25);border-top-color:#111111;border-radius:50%;animation:rhome-optout-spin 800ms linear infinite}",
  ".rhome-optout .done{width:48px;height:48px;border-radius:50%;background:#F2F3F5;display:flex;align-items:center;justify-content:center;margin-bottom:20px}",
  ".rhome-optout .detail{margin-top:12px}",
  "@keyframes rhome-optout-spin{to{transform:rotate(360deg)}}",
  "@media(min-width:768px){.rhome-optout{padding-top:calc(112px + env(safe-area-inset-top,0px))}.rhome-optout .brand{margin-bottom:28px}.rhome-optout .brand img{height:36px}}",
  "@media(max-width:359px){.rhome-optout{padding:calc(20px + env(safe-area-inset-top,0px)) calc(12px + env(safe-area-inset-right,0px)) calc(24px + env(safe-area-inset-bottom,0px)) calc(12px + env(safe-area-inset-left,0px))}.rhome-optout .brand{margin-bottom:20px}.rhome-optout .brand img{height:28px}.rhome-optout .panel{padding:24px 18px}.rhome-optout h1{font-size:28px;line-height:34px}}",
  "@media(prefers-reduced-motion:reduce){.rhome-optout,.rhome-optout *{animation:none!important;transition:none!important}.rhome-optout button:active{transform:none}}",
].join('\n');

export default function WebInviteOptoutScreen() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<'idle' | 'invalid' | 'error' | 'received'>('idle');
  const lock = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const confirmation = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    void SplashScreen.hideAsync().catch(() => {});
    document.title = C.pageTitle;
    let meta = document.querySelector<HTMLMetaElement>('meta[name="referrer"]');
    const created = !meta;
    const previous = meta?.getAttribute('content') ?? null;
    if (!meta) {
      meta = document.createElement('meta');
      meta.name = 'referrer';
      document.head.appendChild(meta);
    }
    meta.content = 'no-referrer';
    const root = document.documentElement;
    const previousOverflow = root.style.overflowY;
    root.style.overflowY = 'auto';
    document.body.style.overflowY = 'auto';
    return () => {
      if (created) meta?.remove();
      else if (meta && previous !== null) meta.setAttribute('content', previous);
      root.style.overflowY = previousOverflow;
    };
  }, []);

  useEffect(() => {
    if (result === 'received') confirmation.current?.focus();
    else if (result === 'invalid') input.current?.focus();
    else if (result === 'error') button.current?.focus();
  }, [result]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (lock.current) return;
    if (!isValidOptoutEmail(email)) {
      setResult('invalid');
      input.current?.focus();
      return;
    }
    lock.current = true;
    setBusy(true);
    setResult('idle');
    const r = await submitInviteOptout(email);
    lock.current = false;
    setBusy(false);
    setResult(r === 'received' ? 'received' : r === 'invalid_email' ? 'invalid' : 'error');
  };

  const describedBy = result === 'invalid' ? 'invite-optout-email-error' : result === 'error' ? 'invite-optout-server-error' : undefined;

  return (
    <div className="rhome-optout">
      <style>{CSS}</style>
      <div className="wrap">
        <header className="brand"><img src="/rhome-logo-onlight.png" alt="Rhome" /></header>
        <main className="panel">
          {result === 'received' ? (
            <div role="status" aria-live="polite">
              <div className="done">
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#111111" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
              </div>
              <h1 ref={confirmation} tabIndex={-1}>{C.confirmHeading}</h1>
              <p>{C.confirmBody}</p>
              <p className="detail">{C.confirmDetail}</p>
            </div>
          ) : (
            <>
              <h1>{C.heading}</h1>
              <p id="invite-optout-description">{C.body}</p>
              <form method="post" onSubmit={submit} noValidate aria-busy={busy} aria-describedby="invite-optout-description">
                <label htmlFor="invite-optout-email">{C.emailLabel}</label>
                <input
                  ref={input}
                  placeholder={C.placeholder}
                  id="invite-optout-email"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  autoCapitalize="none"
                  spellCheck={false}
                  enterKeyHint="send"
                  required
                  maxLength={254}
                  value={email}
                  readOnly={busy}
                  onChange={(e) => {
                    if (lock.current) return;
                    setEmail(e.target.value);
                    if (result === 'invalid') setResult('idle');
                  }}
                  aria-invalid={result === 'invalid' ? true : undefined}
                  aria-describedby={describedBy}
                />
                {result === 'invalid' ? (
                  <div className="error" id="invite-optout-email-error" role="alert">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v6M12 17h.01" /></svg>
                    <span>{C.invalid}</span>
                  </div>
                ) : null}
                {result === 'error' ? (
                  <div className="server" id="invite-optout-server-error" role="alert">
                    <strong>{C.errorHeading}</strong>
                    <p>{C.errorBody}</p>
                  </div>
                ) : null}
                <button ref={button} type="submit" aria-disabled={busy}>
                  {busy ? <><span className="spin" aria-hidden="true" />{C.submitting}</> : result === 'error' ? C.retry : C.submit}
                </button>
              </form>
            </>
          )}
          <span className="live" role="status" aria-live="polite" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0,0,0,0)' }}>
            {busy ? C.submitting : ''}
          </span>
        </main>
      </div>
    </div>
  );
}
