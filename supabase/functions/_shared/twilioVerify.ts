/**
 * Minimal Twilio Verify (SMS) client. Plain fetch, injected so tests never touch the network.
 * No Twilio SDK, nothing is logged, and a phone number or code is never placed in an error message.
 * Twilio Verify generates, sends, expires and checks the code and applies its own Fraud Guard; we only relay.
 */
export type TwilioVerifyConfig = { accountSid: string; authToken: string; serviceSid: string };
export type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<{ ok: boolean; status: number; json: () => Promise<any> }>;

export type StartResult = { ok: true } | { ok: false; reason: 'rate_limited' | 'invalid_number' | 'provider_error' };
export type CheckResult = { ok: true; approved: boolean } | { ok: false; reason: 'rate_limited' | 'provider_error' };

const form = (o: Record<string, string>) => Object.entries(o).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
const b64 = (s: string) => (typeof btoa === 'function' ? btoa(s) : Buffer.from(s).toString('base64'));

export function createTwilioVerify(cfg: TwilioVerifyConfig, fetchFn: FetchLike) {
  const base = `https://verify.twilio.com/v2/Services/${encodeURIComponent(cfg.serviceSid)}`;
  const headers = { Authorization: `Basic ${b64(`${cfg.accountSid}:${cfg.authToken}`)}`, 'Content-Type': 'application/x-www-form-urlencoded' };
  return {
    async start(e164: string): Promise<StartResult> {
      try {
        const res = await fetchFn(`${base}/Verifications`, { method: 'POST', headers, body: form({ To: e164, Channel: 'sms' }) });
        if (res.ok) return { ok: true };
        const body = await res.json().catch(() => ({}));
        if (res.status === 429 || body?.code === 60203 || body?.code === 60212) return { ok: false, reason: 'rate_limited' };
        if (body?.code === 60200 || body?.code === 21211 || body?.code === 60205) return { ok: false, reason: 'invalid_number' };
        return { ok: false, reason: 'provider_error' };
      } catch {
        return { ok: false, reason: 'provider_error' };
      }
    },
    async check(e164: string, code: string): Promise<CheckResult> {
      try {
        const res = await fetchFn(`${base}/VerificationCheck`, { method: 'POST', headers, body: form({ To: e164, Code: code }) });
        if (res.status === 404) return { ok: true, approved: false }; // no pending verification (expired or never sent)
        if (res.status === 429) return { ok: false, reason: 'rate_limited' };
        if (!res.ok) return { ok: false, reason: 'provider_error' };
        const body = await res.json();
        return { ok: true, approved: body?.status === 'approved' && body?.valid !== false };
      } catch {
        return { ok: false, reason: 'provider_error' };
      }
    },
  };
}
