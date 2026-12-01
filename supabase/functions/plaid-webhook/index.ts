import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { decodeProtectedHeader, importJWK, jwtVerify } from 'https://esm.sh/jose@5.9.6'
import { notifyUser } from '../_shared/pushNotifications.ts'
import { plaidClaimsValid } from '../_shared/plaid.ts'
import { handlePlaidWebhook } from './handler.ts'

/**
 * Plaid Identity Verification webhook.
 * Fail closed (QA High): explicit PLAID_ENV, Plaid-Verification JWT checked per
 * Plaid's documented flow (ES256 key from /webhook_verification_key/get, iat ≤ 5 min,
 * request_body_sha256 matches). Legal A3: writes identity fields ONLY.
 */
async function verifyPlaidJwt(token: string, body: string, base: string, clientId: string, secret: string): Promise<boolean> {
  try {
    const header = decodeProtectedHeader(token)
    if (header.alg !== 'ES256' || !header.kid) return false
    const keyRes = await fetch(`${base}/webhook_verification_key/get`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ client_id: clientId, secret, key_id: header.kid }),
    })
    if (!keyRes.ok) return false
    const { key } = await keyRes.json()
    if (!key || key.expired_at) return false
    const pub = await importJWK(key, 'ES256')
    const { payload } = await jwtVerify(token, pub, { algorithms: ['ES256'] })
    return await plaidClaimsValid(payload as any, body, Math.floor(Date.now() / 1000))
  } catch {
    return false
  }
}

Deno.serve((req) => {
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
  return handlePlaidWebhook(req, {
    env: (n) => Deno.env.get(n),
    verifyJwt: verifyPlaidJwt,
    fetch: (url, init) => fetch(url, init),
    db: supabase as any,
    notify: (userId, n) => notifyUser(supabase, userId, n),
  })
})
