// phone-verify-check (verify_jwt = true). LOCAL DRAFT, not deployed. Needs secrets (set by Errol, never in chat or git):
// PHONE_VERIFICATION_ENABLED=true, PHONE_HASH_PEPPER (32+ random chars), TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_VERIFY_SERVICE_SID. Optional PHONE_VERIFICATION_DAILY_CAP.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { createTwilioVerify } from '../_shared/twilioVerify.ts';
import { handlePhoneRequest } from '../_shared/phoneVerifyHttp.ts';

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

Deno.serve((req) => handlePhoneRequest(req, 'check', {
  env: (n) => Deno.env.get(n),
  rpc: (fn, args) => admin.rpc(fn, args) as any,
  twilio: createTwilioVerify(
    { accountSid: Deno.env.get('TWILIO_ACCOUNT_SID') ?? '', authToken: Deno.env.get('TWILIO_AUTH_TOKEN') ?? '', serviceSid: Deno.env.get('TWILIO_VERIFY_SERVICE_SID') ?? '' },
    (url, init) => fetch(url, init) as any,
  ),
  getUserId: async (token) => {
    const { data, error } = await admin.auth.getUser(token);
    return error || !data?.user ? null : data.user.id;
  },
}));
