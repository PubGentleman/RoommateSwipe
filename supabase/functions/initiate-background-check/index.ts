import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

  try {
    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    )

    const authHeader = req.headers.get('Authorization')
    let userId: string
    let email: string

    if (authHeader) {
      const supabaseAuth = createClient(
        Deno.env.get('SUPABASE_URL')!,
        Deno.env.get('SUPABASE_ANON_KEY')!,
        { global: { headers: { Authorization: authHeader } } }
      )
      const { data: { user }, error } = await supabaseAuth.auth.getUser()
      if (error || !user) {
        const body = await req.json()
        userId = body.userId
        email = body.email
      } else {
        userId = user.id
        email = user.email!
      }
    } else {
      const body = await req.json()
      userId = body.userId
      email = body.email
    }

    if (!userId || !email) {
      return new Response(
        JSON.stringify({ error: 'User ID and email are required' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const PLAID_IDV_TEMPLATE_ID = Deno.env.get('PLAID_IDV_TEMPLATE_ID')
    const PLAID_ENV = Deno.env.get('PLAID_ENV') || 'sandbox'
    const isSandboxSimulation = !PLAID_IDV_TEMPLATE_ID || PLAID_ENV === 'sandbox'

    if (isSandboxSimulation) {
      const sandboxIdvId = `idv_sandbox_${crypto.randomUUID()}`

      await supabaseAdmin
        .from('users')
        .update({
          background_check_status: 'clear',
          plaid_idv_id: sandboxIdvId,
          background_check_initiated_at: new Date().toISOString(),
          background_check_completed_at: new Date().toISOString(),
        })
        .eq('id', userId)

      return new Response(
        JSON.stringify({
          status: 'clear',
          shareableUrl: null,
          idvId: sandboxIdvId,
          sandbox: true,
          message: 'Sandbox mode: Verification auto-approved for testing.',
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const PLAID_CLIENT_ID = Deno.env.get('PLAID_CLIENT_ID')!
    const PLAID_SECRET = Deno.env.get('PLAID_SECRET')!
    const plaidBaseUrl = PLAID_ENV === 'production'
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
          client_user_id: userId,
          email_address: email,
        },
      }),
    })

    const idvData = await idvResponse.json()

    if (!idvResponse.ok) {
      throw new Error(idvData.error_message || 'Failed to create Plaid identity verification')
    }

    await supabaseAdmin
      .from('users')
      .update({
        background_check_status: 'pending',
        plaid_idv_id: idvData.id,
        background_check_initiated_at: new Date().toISOString(),
      })
      .eq('id', userId)

    return new Response(
      JSON.stringify({
        status: 'pending',
        shareableUrl: idvData.shareable_url,
        idvId: idvData.id,
        message: 'Identity verification initiated. Complete the verification to continue.',
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  } catch (error: any) {
    return new Response(
      JSON.stringify({ error: error.message }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }
})
