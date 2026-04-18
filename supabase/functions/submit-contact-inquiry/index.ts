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

const ALLOWED_SUBJECTS = new Set([
  'General Inquiry',
  'Support Request',
  'Partnerships',
  'Press Inquiry',
  'Jobs & Careers',
  'Feedback',
  'Report a Bug',
]);

const SUBJECT_TO_INBOX: Record<string, string> = {
  'General Inquiry': 'hello@rhomeapp.io',
  'Support Request': 'support@rhomeapp.io',
  'Partnerships': 'partnerships@rhomeapp.io',
  'Press Inquiry': 'press@rhomeapp.io',
  'Jobs & Careers': 'jobs@rhomeapp.io',
  'Feedback': 'hello@rhomeapp.io',
  'Report a Bug': 'support@rhomeapp.io',
};

function isValidEmail(s: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
}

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

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const body = await req.json().catch(() => null);
    if (!body) {
      return json({ success: false, message: 'Invalid request body' }, 400);
    }

    // Honeypot: silently accept without saving or emailing.
    const honeypotValue = String(body[HONEYPOT_FIELD] || '').trim();
    if (honeypotValue) {
      console.warn('submit-contact-inquiry honeypot triggered');
      return json({ success: true, message: 'Thanks! We received your message.' });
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

    const name = String(body.name || '').trim().slice(0, 200);
    const email = String(body.email || '').trim().slice(0, 320);
    const subject = String(body.subject || '').trim();
    const message = String(body.message || '').trim().slice(0, 5000);

    if (!name || !email || !subject || !message) {
      return json({ success: false, message: 'Please fill out every field.' }, 400);
    }
    if (!isValidEmail(email)) {
      return json({ success: false, message: 'Please enter a valid email address.' }, 400);
    }
    if (!ALLOWED_SUBJECTS.has(subject)) {
      return json({ success: false, message: 'Please choose a valid subject.' }, 400);
    }

    const userAgent = req.headers.get('user-agent') || null;

    const { data: inserted, error: insertError } = await supabase
      .from('marketing_contact_inquiries')
      .insert({ name, email, subject, message, user_agent: userAgent })
      .select('id')
      .single();

    if (insertError || !inserted) {
      console.error('submit-contact-inquiry insert error:', insertError);
      return json({ success: false, message: 'We could not save your message. Please try again.' }, 500);
    }

    const inquiryId = inserted.id as string;
    const inbox = SUBJECT_TO_INBOX[subject] || 'hello@rhomeapp.io';

    const resendKey = Deno.env.get('RESEND_API_KEY');
    let emailSent = false;
    let emailError: string | null = null;

    if (resendKey) {
      const safeName = escapeHtml(name);
      const safeEmail = escapeHtml(email);
      const safeSubject = escapeHtml(subject);
      const safeMessage = escapeHtml(message).replace(/\n/g, '<br>');

      const html = `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px;">
          <h2 style="color: #1a1a2e; font-size: 20px; margin: 0 0 16px;">New contact inquiry</h2>
          <p style="margin: 0 0 8px;"><strong>Subject:</strong> ${safeSubject}</p>
          <p style="margin: 0 0 8px;"><strong>From:</strong> ${safeName} &lt;${safeEmail}&gt;</p>
          <p style="margin: 16px 0 8px;"><strong>Message:</strong></p>
          <div style="background: #f9fafb; border-radius: 12px; padding: 16px; color: #1f2937; line-height: 1.5;">
            ${safeMessage}
          </div>
          <p style="color: #9ca3af; font-size: 11px; margin: 24px 0 0;">Inquiry ID: ${inquiryId}</p>
        </div>
      `;

      try {
        const resendRes = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${resendKey}`,
          },
          body: JSON.stringify({
            from: 'Rhome Contact <noreply@rhomeapp.io>',
            to: inbox,
            reply_to: email,
            subject: `[${subject}] ${name}`,
            html,
          }),
        });

        if (!resendRes.ok) {
          emailError = await resendRes.text();
          console.error('submit-contact-inquiry email error:', emailError);
        } else {
          emailSent = true;
        }
      } catch (err) {
        emailError = err instanceof Error ? err.message : String(err);
        console.error('submit-contact-inquiry email exception:', emailError);
      }
    } else {
      emailError = 'RESEND_API_KEY not configured';
    }

    await supabase
      .from('marketing_contact_inquiries')
      .update({ email_sent: emailSent, email_error: emailError })
      .eq('id', inquiryId);

    return json({
      success: true,
      message: `Thanks ${name}! We received your message and will be in touch soon.`,
      inquiryId,
    });
  } catch (err) {
    console.error('submit-contact-inquiry error:', err);
    return json({ success: false, message: 'Something went wrong. Please try again.' }, 500);
  }
});

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function escapeHtml(s: string) {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
