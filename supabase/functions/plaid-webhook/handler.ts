/**
 * Plaid Identity Verification webhook, as a dependency-injected handler so the fail-closed and
 * identity-only rules are unit-tested with stubs (no live Plaid, no DB). index.ts wires real deps.
 */
import {
  resolvePlaidEnv, plaidBaseUrl, webhookVerificationRequired, identityOnlyCheckUpdate,
} from '../_shared/plaid.ts';

export interface PlaidWebhookDeps {
  env: (name: string) => string | undefined;
  /** Verifies the Plaid-Verification JWT (signature + claims) for this body. */
  verifyJwt: (token: string, body: string, base: string, clientId: string, secret: string) => Promise<boolean>;
  fetch: (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<{ ok: boolean; status: number; json(): Promise<any> }>;
  db: { from(table: string): { update(values: Record<string, unknown>): { eq(col: string, val: unknown): Promise<unknown> } } };
  notify: (userId: string, n: { type: string; title: string; body: string; data: Record<string, unknown> }) => Promise<void>;
  now?: () => Date;
}

const text = (body: string, status: number) => new Response(body, { status });

export async function handlePlaidWebhook(req: Request, d: PlaidWebhookDeps): Promise<Response> {
  const env = resolvePlaidEnv(d.env('PLAID_ENV'));
  if (!env) {
    console.error('PLAID_ENV missing or invalid — refusing webhook (fail closed)');
    return text('Server misconfigured', 503);
  }
  // Acceptance A5: a production app build must never trust sandbox results (sandbox auto-passes).
  const appEnv = (d.env('APP_ENV') ?? '').trim().toLowerCase();
  if (env === 'sandbox' && appEnv === 'production') {
    console.error('PLAID_ENV=sandbox in a production app — refusing webhook (fail closed)');
    return text('Server misconfigured', 503);
  }
  const clientId = d.env('PLAID_CLIENT_ID') ?? '';
  const secret = d.env('PLAID_SECRET') ?? '';
  const base = plaidBaseUrl(env);
  const body = await req.text();

  const mustVerify = webhookVerificationRequired(env, {
    secretSet: !!d.env('PLAID_WEBHOOK_SECRET'),
    forceFlag: d.env('PLAID_REQUIRE_WEBHOOK_VERIFICATION'),
  });
  if (mustVerify) {
    const token = (req.headers.get('Plaid-Verification') || '').trim();
    if (!token || !(await d.verifyJwt(token, body, base, clientId, secret))) return text('Invalid signature', 401);
  }

  let payload: any;
  try { payload = JSON.parse(body); } catch { return text('Bad JSON', 400); }

  if (payload.webhook_type === 'IDENTITY_VERIFICATION') {
    const idvId = payload.identity_verification_id;
    if (!idvId) return text('Missing identity_verification_id', 400);
    const res = await d.fetch(`${base}/identity_verification/get`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ client_id: clientId, secret, identity_verification_id: idvId }),
    });
    const idv = await res.json();
    if (!res.ok) {
      console.error('Failed to fetch IDV result:', idv?.error_code ?? res.status);
      return text('Failed to fetch verification', 500);
    }
    const status = idv.status;
    const userId = idv.user?.client_user_id;
    if (!userId) return text('Missing user reference', 400);
    const nowIso = (d.now ? d.now() : new Date()).toISOString();
    // Legal A3: identity only. No criminal_clear, no credit range, no background "clear".
    await d.db.from('background_checks').update(identityOnlyCheckUpdate(status, nowIso)).eq('provider_inquiry_id', idvId);
    if (status === 'success') {
      await d.db.from('users').update({ identity_verified: true, identity_verified_at: nowIso }).eq('id', userId);
    }
    if (status === 'success' || status === 'failed') {
      await d.notify(userId, {
        type: 'background_check',
        title: status === 'success' ? 'ID verified' : 'Verification update',
        body: status === 'success'
          ? 'Your ID is verified. Your profile now shows "ID verified (identity only)".'
          : 'There was an issue with your ID verification. Please check your profile.',
        data: { status: status === 'success' ? 'approved' : 'declined' },
      });
    }
  }
  return new Response(JSON.stringify({ received: true }), { status: 200 });
}
