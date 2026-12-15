/** Shared HTTP wrapper for the two phone-verify Edge Functions (verify_jwt = true; the user id comes ONLY from the JWT). */
import { checkPhoneVerification, startPhoneVerification, type PhoneDeps, type PhoneResult } from './phoneVerify.ts';

export const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (r: PhoneResult) => new Response(JSON.stringify(r.body), { status: r.status, headers: { ...cors, 'Content-Type': 'application/json' } });

export async function handlePhoneRequest(
  req: Request,
  mode: 'start' | 'check',
  deps: PhoneDeps & { getUserId: (token: string) => Promise<string | null> },
): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ status: 405, body: { ok: false, reason: 'method_not_allowed' } });
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) return json({ status: 401, body: { ok: false, reason: 'unauthorized' } });
  const userId = await deps.getUserId(token);
  if (!userId) return json({ status: 401, body: { ok: false, reason: 'unauthorized' } });
  let body: any = {};
  try { body = await req.json(); } catch { /* empty */ }
  const r = mode === 'start'
    ? await startPhoneVerification(deps, { userId, phone: body?.phone })
    : await checkPhoneVerification(deps, { userId, phone: body?.phone, code: body?.code });
  return json(r);
}
