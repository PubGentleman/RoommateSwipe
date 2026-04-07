import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { notifyUser } from '../_shared/pushNotifications.ts'

Deno.serve(async (_req) => {
  return new Response(
    JSON.stringify({ message: 'Persona webhook deprecated. Use plaid-webhook instead.' }),
    { status: 200, headers: { 'Content-Type': 'application/json' } }
  )
})
