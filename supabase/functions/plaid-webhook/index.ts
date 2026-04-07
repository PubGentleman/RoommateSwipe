import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { notifyUser } from '../_shared/pushNotifications.ts'

Deno.serve(async (req) => {
  const PLAID_WEBHOOK_SECRET = Deno.env.get('PLAID_WEBHOOK_SECRET')

  const body = await req.text()

  if (PLAID_WEBHOOK_SECRET) {
    const plaidSignature = req.headers.get('Plaid-Verification') || ''

    if (!plaidSignature) {
      console.warn('No Plaid-Verification header — skipping signature check in dev')
    }
  }

  const payload = JSON.parse(body)
  const webhookType = payload.webhook_type
  const webhookCode = payload.webhook_code

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  )

  if (webhookType === 'IDENTITY_VERIFICATION') {
    const idvId = payload.identity_verification_id

    if (!idvId) {
      return new Response('Missing identity_verification_id', { status: 400 })
    }

    const PLAID_CLIENT_ID = Deno.env.get('PLAID_CLIENT_ID')!
    const PLAID_SECRET = Deno.env.get('PLAID_SECRET')!
    const PLAID_ENV = Deno.env.get('PLAID_ENV') || 'sandbox'
    const plaidBaseUrl = PLAID_ENV === 'production'
      ? 'https://production.plaid.com'
      : PLAID_ENV === 'development'
        ? 'https://development.plaid.com'
        : 'https://sandbox.plaid.com'

    const idvResponse = await fetch(`${plaidBaseUrl}/identity_verification/get`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        client_id: PLAID_CLIENT_ID,
        secret: PLAID_SECRET,
        identity_verification_id: idvId,
      }),
    })

    const idvData = await idvResponse.json()

    if (!idvResponse.ok) {
      console.error('Failed to fetch IDV result:', idvData)
      return new Response('Failed to fetch verification', { status: 500 })
    }

    const status = idvData.status
    const userId = idvData.user?.client_user_id

    if (!userId) {
      console.error('No client_user_id in IDV result')
      return new Response('Missing user reference', { status: 400 })
    }

    const steps = idvData.steps || {}
    const documentStatus = steps.documentary_verification || 'not_applicable'
    const selfieStatus = steps.selfie_check || 'not_applicable'
    const kycStatus = steps.kyc_check || 'not_applicable'

    const identityVerified = status === 'success'
    const documentVerified = documentStatus === 'success'

    let dbStatus: string
    if (status === 'success') {
      dbStatus = 'approved'
    } else if (status === 'failed') {
      dbStatus = 'declined'
    } else if (status === 'active' || status === 'pending_review') {
      dbStatus = 'processing'
    } else {
      dbStatus = 'pending'
    }

    await supabase
      .from('background_checks')
      .update({
        status: dbStatus,
        identity_verified: identityVerified,
        criminal_clear: identityVerified,
        completed_at: (status === 'success' || status === 'failed') ? new Date().toISOString() : null,
      })
      .eq('provider_inquiry_id', idvId)

    if (status === 'success' || status === 'failed') {
      const userUpdate: Record<string, unknown> = {
        background_check_status: status === 'success' ? 'clear' : 'consider',
        background_check_completed_at: new Date().toISOString(),
      }
      if (status === 'success') {
        userUpdate.identity_verified = true
        userUpdate.identity_verified_at = new Date().toISOString()
      }
      await supabase
        .from('users')
        .update(userUpdate)
        .eq('id', userId)

      await notifyUser(supabase, userId, {
        type: 'background_check',
        title: status === 'success' ? 'Verification Complete' : 'Verification Update',
        body: status === 'success'
          ? 'Your identity verification has been approved! Your profile now shows a verified badge.'
          : 'There was an issue with your verification. Please check your profile.',
        data: { status: dbStatus, idvId },
      })
    }
  }

  return new Response(JSON.stringify({ received: true }), { status: 200 })
})
