import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { resolvePlaidEnv } from '../_shared/plaid.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

  try {
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    )

    const authHeader = req.headers.get('Authorization')!
    const { data: { user } } = await supabase.auth.getUser(authHeader.replace('Bearer ', ''))
    if (!user) return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })

    // Legal A3: "Enhanced"/premium is disabled. It ran the SAME Plaid IDV template and only
    // stored check_type='premium' (no address-history or extra checks existed). Identity only.
    await req.json().catch(() => ({}))
    const checkType = 'standard'

    const PLAID_IDV_TEMPLATE_ID = Deno.env.get('PLAID_IDV_TEMPLATE_ID')
    // QA High: explicit env, fail closed. No silent sandbox default.
    const PLAID_ENV = resolvePlaidEnv(Deno.env.get('PLAID_ENV'))
    if (!PLAID_ENV) {
      return new Response(JSON.stringify({ error: 'Verification is not configured' }), { status: 503, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
    }
    if (PLAID_ENV === 'production' && !PLAID_IDV_TEMPLATE_ID) {
      // Never fall into the sandbox simulation in production (A3: sandbox can't award badges).
      return new Response(JSON.stringify({ error: 'Verification is not configured' }), { status: 503, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
    }
    const isSandboxSimulation = PLAID_ENV === 'sandbox'

    if (isSandboxSimulation) {
      const sandboxIdvId = `idv_sandbox_${crypto.randomUUID()}`

      const { data: check, error } = await supabase
        .from('background_checks')
        .insert({
          user_id: user.id,
          provider: 'plaid',
          provider_inquiry_id: sandboxIdvId,
          status: 'pending',
          check_type: checkType,
        })
        .select()
        .single()

      if (error) throw error

      return new Response(
        JSON.stringify({
          checkId: check.id,
          linkToken: null,
          shareableUrl: null,
          idvId: sandboxIdvId,
          sandbox: true,
          message: 'Sandbox mode: Use the confirm endpoint to simulate verification completion.',
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const PLAID_CLIENT_ID = Deno.env.get('PLAID_CLIENT_ID')!
    const PLAID_SECRET = Deno.env.get('PLAID_SECRET')!
    const plaidBaseUrl: string = PLAID_ENV === 'production'
      ? 'https://production.plaid.com'
      : PLAID_ENV === 'development'
        ? 'https://development.plaid.com'
        : 'https://sandbox.plaid.com'

    const idvResponse = await fetch(`${plaidBaseUrl}/identity_verification/create`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        client_id: PLAID_CLIENT_ID,
        secret: PLAID_SECRET,
        is_shareable: true,
        template_id: PLAID_IDV_TEMPLATE_ID,
        gave_consent: true,
        user: {
          client_user_id: user.id,
          email_address: user.email,
        },
      }),
    })

    const idvData = await idvResponse.json()

    if (!idvResponse.ok) {
      throw new Error(idvData.error_message || 'Failed to create Plaid identity verification')
    }

    const idvId = idvData.id
    const shareableUrl = idvData.shareable_url

    const linkTokenResponse = await fetch(`${plaidBaseUrl}/link/token/create`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        client_id: PLAID_CLIENT_ID,
        secret: PLAID_SECRET,
        client_name: 'Rhome',
        products: ['identity_verification'],
        identity_verification: { template_id: PLAID_IDV_TEMPLATE_ID },
        user: { client_user_id: user.id },
        country_codes: ['US'],
        language: 'en',
      }),
    })

    const linkData = await linkTokenResponse.json()

    if (!linkTokenResponse.ok) {
      throw new Error(linkData.error_message || 'Failed to create Plaid link token')
    }

    const { data: check, error } = await supabase
      .from('background_checks')
      .insert({
        user_id: user.id,
        provider: 'plaid',
        provider_inquiry_id: idvId,
        status: 'pending',
        check_type: checkType,
      })
      .select()
      .single()

    if (error) throw error

    return new Response(
      JSON.stringify({
        checkId: check.id,
        linkToken: linkData.link_token,
        shareableUrl,
        idvId,
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  } catch (err: any) {
    return new Response(JSON.stringify({ error: err.message }), { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
  }
})
