import { supabase } from '../lib/supabase';

export interface MarketingSmsRequest {
  id: string;
  phone: string;
  user_agent: string | null;
  sms_sent: boolean;
  sms_error: string | null;
  twilio_message_sid: string | null;
  created_at: string;
}

export interface MarketingSmsStats {
  last24h: { total: number; sent: number; failed: number; rate: number };
  last7d: { total: number; sent: number; failed: number; rate: number };
}

export async function getMarketingSmsRequests(
  filter: 'all' | 'failed' = 'all',
  limit = 100
): Promise<MarketingSmsRequest[]> {
  let q = supabase
    .from('marketing_sms_requests')
    .select('id, phone, user_agent, sms_sent, sms_error, twilio_message_sid, created_at')
    .order('created_at', { ascending: false })
    .limit(limit);
  if (filter === 'failed') q = q.eq('sms_sent', false);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return (data || []) as MarketingSmsRequest[];
}

export async function getMarketingSmsStats(): Promise<MarketingSmsStats> {
  const now = Date.now();
  const day = new Date(now - 24 * 60 * 60 * 1000).toISOString();
  const week = new Date(now - 7 * 24 * 60 * 60 * 1000).toISOString();

  const tally = async (since: string) => {
    const [totalRes, sentRes] = await Promise.all([
      supabase.from('marketing_sms_requests').select('id', { count: 'exact', head: true }).gte('created_at', since),
      supabase.from('marketing_sms_requests').select('id', { count: 'exact', head: true }).gte('created_at', since).eq('sms_sent', true),
    ]);
    const total = totalRes.count || 0;
    const sent = sentRes.count || 0;
    const failed = Math.max(0, total - sent);
    const rate = total > 0 ? Math.round((sent / total) * 100) : 0;
    return { total, sent, failed, rate };
  };

  const [last24h, last7d] = await Promise.all([tally(day), tally(week)]);
  return { last24h, last7d };
}

export async function resendMarketingSmsRequest(phone: string): Promise<{
  success: boolean;
  message?: string;
}> {
  if (!phone) throw new Error('Phone number required');
  const { data, error } = await supabase.functions.invoke('send-app-download-link', {
    body: { phone, admin: true },
  });
  if (error) {
    const ctx = (error as any)?.context;
    let msg = error.message || 'Could not re-send SMS';
    if (ctx && typeof ctx.json === 'function') {
      try {
        const body = await ctx.json();
        if (body?.message) msg = body.message;
      } catch {}
    }
    throw new Error(msg);
  }
  return {
    success: !!(data as any)?.success,
    message: (data as any)?.message,
  };
}
