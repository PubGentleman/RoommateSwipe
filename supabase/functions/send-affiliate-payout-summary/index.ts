import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { PDFDocument, StandardFonts, rgb } from 'https://esm.sh/pdf-lib@1.17.1';
import { encodeBase64 } from 'https://deno.land/std@0.224.0/encoding/base64.ts';

const supabase = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
);

const methodLabel = (m: string | null) => {
  if (m === 'paypal') return 'PayPal';
  if (m === 'bank_transfer') return 'Bank Transfer';
  if (m === 'in_app_credit') return 'In-App Credit';
  return '-';
};

const fmtMoney = (n: number) => `$${(Math.round((n || 0) * 100) / 100).toFixed(2)}`;

const escapeHtml = (s: string) =>
  String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

interface PayoutRow {
  id: string;
  amount: number | null;
  method: string | null;
  reference: string | null;
  paid_at: string;
}

async function buildSummaryPdf(params: {
  recipientName: string;
  affiliateCode: string;
  year: number;
  payouts: PayoutRow[];
  totalAmount: number;
  totalReferrals: number;
}): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Rhome ${params.year} Payout Summary`);
  pdf.setAuthor('Always Rhome Inc.');
  pdf.setSubject(`Affiliate payout summary for ${params.year}`);

  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdf.embedFont(StandardFonts.HelveticaBold);

  const page = pdf.addPage([612, 792]); // US Letter
  const { width } = page.size();
  const margin = 50;
  const ink = rgb(0.10, 0.10, 0.18);
  const sub = rgb(0.42, 0.45, 0.52);
  const accent = rgb(0.96, 0.62, 0.04);
  const green = rgb(0.13, 0.64, 0.27);
  const line = rgb(0.90, 0.91, 0.94);

  let y = 752;

  page.drawText('Rhome', { x: margin, y, size: 22, font: fontBold, color: ink });
  page.drawText(`${params.year} Payout Summary`, {
    x: margin,
    y: y - 22,
    size: 13,
    font,
    color: sub,
  });

  const issuedLabel = `Issued ${new Date().toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })}`;
  const issuedWidth = font.widthOfTextAtSize(issuedLabel, 10);
  page.drawText(issuedLabel, {
    x: width - margin - issuedWidth,
    y,
    size: 10,
    font,
    color: sub,
  });

  y -= 60;
  page.drawLine({
    start: { x: margin, y },
    end: { x: width - margin, y },
    thickness: 1,
    color: line,
  });

  y -= 28;
  page.drawText('Affiliate', { x: margin, y, size: 9, font: fontBold, color: sub });
  page.drawText('Tax year', { x: margin + 220, y, size: 9, font: fontBold, color: sub });
  page.drawText('Referral code', { x: margin + 360, y, size: 9, font: fontBold, color: sub });

  y -= 14;
  page.drawText(params.recipientName || 'Affiliate', {
    x: margin,
    y,
    size: 13,
    font: fontBold,
    color: ink,
  });
  page.drawText(String(params.year), {
    x: margin + 220,
    y,
    size: 13,
    font: fontBold,
    color: ink,
  });
  page.drawText(params.affiliateCode || '-', {
    x: margin + 360,
    y,
    size: 13,
    font: fontBold,
    color: ink,
  });

  y -= 36;
  // Total card
  const cardHeight = 78;
  page.drawRectangle({
    x: margin,
    y: y - cardHeight,
    width: width - margin * 2,
    height: cardHeight,
    color: rgb(0.99, 0.97, 0.91),
    borderColor: accent,
    borderWidth: 1,
  });
  page.drawText('TOTAL PAID IN ' + params.year, {
    x: margin + 20,
    y: y - 24,
    size: 10,
    font: fontBold,
    color: sub,
  });
  page.drawText(fmtMoney(params.totalAmount), {
    x: margin + 20,
    y: y - 56,
    size: 28,
    font: fontBold,
    color: green,
  });
  const payoutsLabel = `${params.payouts.length} payout${params.payouts.length === 1 ? '' : 's'} · ${params.totalReferrals} referral${params.totalReferrals === 1 ? '' : 's'}`;
  const labelWidth = font.widthOfTextAtSize(payoutsLabel, 11);
  page.drawText(payoutsLabel, {
    x: width - margin - 20 - labelWidth,
    y: y - 56,
    size: 11,
    font,
    color: sub,
  });

  y -= cardHeight + 32;

  page.drawText('PAYOUTS', { x: margin, y, size: 10, font: fontBold, color: sub });

  y -= 16;
  // Table header
  const colDate = margin;
  const colMethod = margin + 110;
  const colRefs = margin + 230;
  const colRef = margin + 290;
  const colAmount = width - margin;

  page.drawText('Date', { x: colDate, y, size: 9, font: fontBold, color: sub });
  page.drawText('Method', { x: colMethod, y, size: 9, font: fontBold, color: sub });
  page.drawText('# refs', { x: colRefs, y, size: 9, font: fontBold, color: sub });
  page.drawText('Reference', { x: colRef, y, size: 9, font: fontBold, color: sub });
  const amountHeader = 'Amount';
  const amountHeaderWidth = fontBold.widthOfTextAtSize(amountHeader, 9);
  page.drawText(amountHeader, { x: colAmount - amountHeaderWidth, y, size: 9, font: fontBold, color: sub });

  y -= 8;
  page.drawLine({
    start: { x: margin, y },
    end: { x: width - margin, y },
    thickness: 0.5,
    color: line,
  });
  y -= 14;

  if (params.payouts.length === 0) {
    page.drawText(`No payouts were recorded in ${params.year}.`, {
      x: colDate,
      y,
      size: 11,
      font,
      color: sub,
    });
    y -= 18;
  } else {
    for (const p of params.payouts) {
      if (y < 80) {
        // simple overflow: stop adding rows; the totals card already shows the grand total.
        page.drawText('… additional payouts truncated for layout.', {
          x: colDate,
          y,
          size: 9,
          font,
          color: sub,
        });
        break;
      }
      const dateStr = new Date(p.paid_at).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      });
      const refStr = (p.reference || p.id).slice(0, 24);
      const amountStr = fmtMoney(p.amount || 0);
      const amountWidth = fontBold.widthOfTextAtSize(amountStr, 11);

      page.drawText(dateStr, { x: colDate, y, size: 11, font, color: ink });
      page.drawText(methodLabel(p.method), { x: colMethod, y, size: 11, font, color: ink });
      page.drawText(String((p as any).referral_count ?? 0), {
        x: colRefs,
        y,
        size: 11,
        font,
        color: ink,
      });
      page.drawText(refStr, { x: colRef, y, size: 10, font, color: sub });
      page.drawText(amountStr, {
        x: colAmount - amountWidth,
        y,
        size: 11,
        font: fontBold,
        color: green,
      });
      y -= 22;
    }
  }

  // Footer
  page.drawText(
    `This summary covers payouts marked paid between Jan 1 and Dec 31, ${params.year}.`,
    { x: margin, y: 64, size: 9, font, color: sub }
  );
  page.drawText('Always Rhome Inc.  ·  hello@rhomeapp.io', {
    x: margin,
    y: 50,
    size: 9,
    font,
    color: sub,
  });

  return await pdf.save();
}

function buildEmailHtml(params: {
  recipientName: string;
  year: number;
  totalAmount: number;
  payoutCount: number;
  referralCount: number;
}) {
  const greetName = params.recipientName ? params.recipientName.split(/\s+/)[0] : 'there';
  return `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; padding: 32px; color: #1a1a2e;">
      <div style="text-align: center; margin-bottom: 28px;">
        <h1 style="color: #1a1a2e; font-size: 28px; margin: 0;">Rhome</h1>
        <p style="color: #6b7280; font-size: 14px; margin: 4px 0 0;">${escapeHtml(String(params.year))} payout summary</p>
      </div>
      <div style="background: #f9fafb; border-radius: 16px; padding: 28px;">
        <p style="margin: 0 0 8px; font-size: 15px; color: #1a1a2e;">Hi ${escapeHtml(greetName)},</p>
        <p style="margin: 0 0 20px; font-size: 14px; line-height: 1.5; color: #4b5563;">
          Attached is your Rhome affiliate payout summary for tax year <strong>${escapeHtml(String(params.year))}</strong>.
          Keep it for your records — it lists every payout you received that year.
        </p>
        <div style="background: white; border-radius: 12px; padding: 20px; border: 1px solid #fde68a;">
          <div style="font-size: 11px; font-weight: 700; color: #9ca3af; letter-spacing: 1.2px;">TOTAL PAID IN ${escapeHtml(String(params.year))}</div>
          <div style="font-size: 30px; font-weight: 800; color: #16a34a; margin: 4px 0 6px;">${fmtMoney(params.totalAmount)}</div>
          <div style="font-size: 13px; color: #6b7280;">${params.payoutCount} payout${params.payoutCount === 1 ? '' : 's'} · ${params.referralCount} referral${params.referralCount === 1 ? '' : 's'}</div>
        </div>
        <p style="margin: 24px 0 0; font-size: 12px; color: #9ca3af; line-height: 1.5;">
          Need a different year? Pick a year in your affiliate dashboard and tap <em>Email summary</em> again.
        </p>
      </div>
      <p style="color: #9ca3af; font-size: 11px; text-align: center; margin: 24px 0 0;">
        Always Rhome Inc. &middot; hello@rhomeapp.io
      </p>
    </div>
  `;
}

Deno.serve(async (req) => {
  // Affiliate program ON HOLD until counsel clears it (Legal memo row 12). Deployed copy only runs if the env var is set to 'true'.
  if (Deno.env.get('AFFILIATE_PROGRAM_ENABLED') !== 'true') {
    return new Response(JSON.stringify({ error: 'gone', message: 'The affiliate program is on hold.' }), { status: 410, headers: { 'Content-Type': 'application/json' } });
  }
  try {
    const body = await req.json().catch(() => ({}));
    const affiliateId = typeof body.affiliateId === 'string' ? body.affiliateId : '';
    const year = Number(body.year);
    if (!affiliateId) return jsonResponse({ success: false, message: 'Missing affiliateId' }, 400);
    if (!Number.isFinite(year) || year < 2000 || year > 2100) {
      return jsonResponse({ success: false, message: 'Missing or invalid year' }, 400);
    }

    const { data: affiliate, error: affError } = await supabase
      .from('affiliates')
      .select('id, user_id, affiliate_code, paypal_email')
      .eq('id', affiliateId)
      .single();
    if (affError || !affiliate) {
      return jsonResponse({ success: false, message: 'Affiliate not found' }, 404);
    }

    const { data: user } = await supabase
      .from('users')
      .select('email, full_name')
      .eq('id', affiliate.user_id)
      .single();

    const recipient = (user?.email || affiliate.paypal_email || '').trim();
    if (!recipient) {
      return jsonResponse(
        { success: false, message: 'No email on file for this affiliate' },
        400
      );
    }

    const yearStart = new Date(Date.UTC(year, 0, 1)).toISOString();
    const yearEnd = new Date(Date.UTC(year + 1, 0, 1)).toISOString();

    const { data: payouts, error: payoutErr } = await supabase
      .from('affiliate_payouts')
      .select('id, amount, method, reference, paid_at, affiliate_referrals(id)')
      .eq('affiliate_id', affiliateId)
      .gte('paid_at', yearStart)
      .lt('paid_at', yearEnd)
      .order('paid_at', { ascending: true });

    if (payoutErr) {
      return jsonResponse({ success: false, message: payoutErr.message }, 500);
    }

    const enrichedPayouts: PayoutRow[] = (payouts || []).map((p: any) => ({
      id: p.id,
      amount: Math.round(((p.amount as number) || 0) * 100) / 100,
      method: p.method,
      reference: p.reference,
      paid_at: p.paid_at,
      // attach referral_count for the PDF without changing the table type
      referral_count: Array.isArray(p.affiliate_referrals) ? p.affiliate_referrals.length : 0,
    } as PayoutRow));

    const totalAmount = enrichedPayouts.reduce((s, p) => s + (p.amount || 0), 0);
    const totalReferrals = enrichedPayouts.reduce(
      (s, p: any) => s + (p.referral_count || 0),
      0
    );

    const filename = `Rhome ${year} Payout Summary.pdf`;
    const subject = `Your Rhome ${year} payout summary`;

    const pdfBytes = await buildSummaryPdf({
      recipientName: user?.full_name || '',
      affiliateCode: affiliate.affiliate_code || '',
      year,
      payouts: enrichedPayouts,
      totalAmount,
      totalReferrals,
    });

    const html = buildEmailHtml({
      recipientName: user?.full_name || '',
      year,
      totalAmount,
      payoutCount: enrichedPayouts.length,
      referralCount: totalReferrals,
    });

    const apiKey = Deno.env.get('RESEND_API_KEY') || '';
    if (!apiKey) {
      // No email provider — fail loudly so the UI can show a meaningful message.
      return jsonResponse(
        {
          success: false,
          sent: false,
          message:
            'Email provider is not configured yet. Please try again later or contact support.',
        },
        503
      );
    }

    const resendRes = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        from: 'Rhome <noreply@rhomeapp.io>',
        to: recipient,
        subject,
        html,
        attachments: [
          {
            filename,
            content: encodeBase64(pdfBytes),
            content_type: 'application/pdf',
          },
        ],
      }),
    });

    if (!resendRes.ok) {
      const errText = await resendRes.text();
      return jsonResponse(
        {
          success: false,
          sent: false,
          message: `Email provider rejected the message: ${errText.slice(0, 300)}`,
        },
        502
      );
    }

    // Record the successful send so the dashboard can display "Last emailed: <date>"
    // and admins can audit the history. Failures here are non-fatal: the email
    // already went out, so we just log and move on.
    const sentAt = new Date().toISOString();
    const { error: logError } = await supabase
      .from('affiliate_payout_summary_emails')
      .insert({
        affiliate_id: affiliateId,
        year,
        recipient_email: recipient,
        sent_at: sentAt,
      });
    if (logError) {
      console.error(
        'send-affiliate-payout-summary: failed to log summary email',
        logError.message
      );
    }

    return jsonResponse({
      success: true,
      sent: true,
      recipient,
      year,
      sent_at: sentAt,
      message: `Summary emailed to ${recipient}`,
    });
  } catch (err: any) {
    console.error('send-affiliate-payout-summary error:', err);
    return jsonResponse(
      { success: false, message: err?.message || 'Internal error' },
      500
    );
  }
});
