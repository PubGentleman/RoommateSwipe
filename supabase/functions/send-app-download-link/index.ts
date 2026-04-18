import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const supabase = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
);

const DOWNLOAD_LINK = Deno.env.get('APP_DOWNLOAD_LINK') || 'https://rhomeapp.io/download';

const HONEYPOT_FIELD = 'company_website';

async function verifyTurnstile(token: string | null, remoteIp: string | null): Promise<{ ok: boolean; error?: string }> {
  const secret = Deno.env.get('TURNSTILE_SECRET_KEY');
  if (!secret) return { ok: true };
  if (!token) return { ok: false, error: 'Missing verification token.' };
  try {
    const params = new URLSearchParams();
    params.append('secret', secret);
    params.append('response', token);
    if (remoteIp) params.append('remoteip', remoteIp);
    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: params.toString(),
    });
    const data = await res.json().catch(() => ({}));
    if (data?.success) return { ok: true };
    return { ok: false, error: 'Verification failed. Please try again.' };
  } catch (err) {
    console.error('turnstile verify error:', err);
    return { ok: false, error: 'Could not verify request. Please try again.' };
  }
}

function normalizePhone(raw: string): string | null {
  const cleaned = raw.replace(/[^\d+]/g, '');
  if (!cleaned) return null;
  if (cleaned.startsWith('+')) {
    const digits = cleaned.slice(1);
    if (digits.length < 8 || digits.length > 15) return null;
    return cleaned;
  }
  const digits = cleaned.replace(/\D/g, '');
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith('1')) return `+${digits}`;
  return null;
}

async function isAdmin(req: Request): Promise<boolean> {
  const authHeader = req.headers.get('authorization') || req.headers.get('Authorization') || '';
  const token = authHeader.replace(/^Bearer\s+/i, '').trim();
  if (!token) return false;
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
  if (serviceKey && token === serviceKey) return true;
  try {
    const { data: userResp, error } = await supabase.auth.getUser(token);
    if (error || !userResp?.user) return false;
    const { data: profile } = await supabase
      .from('users')
      .select('role')
      .eq('id', userResp.user.id)
      .single();
    return profile?.role === 'admin';
  } catch {
    return false;
  }
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const body = await req.json().catch(() => null);
    if (!body) {
      return json({ success: false, message: 'Invalid request body' }, 400);
    }

    const adminMode = body.admin === true;
    const isAdminCaller = adminMode ? await isAdmin(req) : false;
    if (adminMode && !isAdminCaller) {
      return json({ success: false, message: 'Unauthorized' }, 401);
    }

    if (!isAdminCaller) {
      // Honeypot: silently accept without recording or texting.
      const honeypotValue = String(body[HONEYPOT_FIELD] || '').trim();
      if (honeypotValue) {
        console.warn('send-app-download-link honeypot triggered');
        return json({ success: true, message: 'A download link is on its way.' });
      }

      const captchaToken = body.captchaToken ? String(body.captchaToken) : null;
      const remoteIp =
        req.headers.get('cf-connecting-ip') ||
        req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
        null;
      const captcha = await verifyTurnstile(captchaToken, remoteIp);
      if (!captcha.ok) {
        return json({ success: false, message: captcha.error || 'Verification failed.' }, 400);
      }
    }

    const rawPhone = String(body.phone || '').trim().slice(0, 32);
    if (!rawPhone) {
      return json({ success: false, message: 'Please enter a phone number.' }, 400);
    }

    const phone = normalizePhone(rawPhone);
    if (!phone) {
      return json({ success: false, message: 'Please enter a valid US or international phone number.' }, 400);
    }

    const userAgent = req.headers.get('user-agent') || null;

    if (!isAdminCaller) {
      // Basic rate limit: at most 3 requests per phone in the last hour.
      const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
      const { count } = await supabase
        .from('marketing_sms_requests')
        .select('id', { count: 'exact', head: true })
        .eq('phone', phone)
        .gte('created_at', oneHourAgo);

      if ((count ?? 0) >= 3) {
        return json({
          success: false,
          message: 'You have requested too many download links recently. Please try again later.',
        }, 429);
      }
    }

    const { data: inserted, error: insertError } = await supabase
      .from('marketing_sms_requests')
      .insert({ phone, user_agent: userAgent })
      .select('id')
      .single();

    if (insertError || !inserted) {
      console.error('send-app-download-link insert error:', insertError);
      return json({ success: false, message: 'We could not record your request. Please try again.' }, 500);
    }

    const requestId = inserted.id as string;

    const accountSid = Deno.env.get('TWILIO_ACCOUNT_SID');
    const authToken = Deno.env.get('TWILIO_AUTH_TOKEN');
    const fromNumber = Deno.env.get('TWILIO_FROM_NUMBER');
    const messagingServiceSid = Deno.env.get('TWILIO_MESSAGING_SERVICE_SID');

    if (!accountSid || !authToken || (!fromNumber && !messagingServiceSid)) {
      const err = 'Twilio credentials are not configured';
      await supabase
        .from('marketing_sms_requests')
        .update({ sms_sent: false, sms_error: err })
        .eq('id', requestId);
      console.error('send-app-download-link:', err);
      return json({
        success: false,
        message: 'SMS delivery is temporarily unavailable. Please use the App Store or Google Play buttons above.',
      }, 503);
    }

    const messageBody = `Get the Rhome app: ${DOWNLOAD_LINK}\nReply STOP to opt out.`;

    const params = new URLSearchParams();
    params.append('To', phone);
    params.append('Body', messageBody);
    if (messagingServiceSid) {
      params.append('MessagingServiceSid', messagingServiceSid);
    } else if (fromNumber) {
      params.append('From', fromNumber);
    }

    const twilioUrl = `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`;
    const twilioAuth = btoa(`${accountSid}:${authToken}`);

    let smsSent = false;
    let smsError: string | null = null;
    let twilioSid: string | null = null;

    try {
      const res = await fetch(twilioUrl, {
        method: 'POST',
        headers: {
          'Authorization': `Basic ${twilioAuth}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: params.toString(),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        smsSent = true;
        twilioSid = data?.sid || null;
      } else {
        smsError = data?.message || `Twilio responded with status ${res.status}`;
      }
    } catch (err) {
      smsError = err instanceof Error ? err.message : String(err);
    }

    await supabase
      .from('marketing_sms_requests')
      .update({ sms_sent: smsSent, sms_error: smsError, twilio_message_sid: twilioSid })
      .eq('id', requestId);

    if (!smsSent) {
      console.error('send-app-download-link sms error:', smsError);
      return json({
        success: false,
        message: 'We could not send the text message. Please try again or use the store buttons above.',
      }, 502);
    }

    return json({
      success: true,
      message: `A download link is on its way to ${phone}.`,
    });
  } catch (err) {
    console.error('send-app-download-link error:', err);
    return json({ success: false, message: 'Something went wrong. Please try again.' }, 500);
  }
});

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}
