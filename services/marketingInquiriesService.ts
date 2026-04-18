import { supabase } from '../lib/supabase';

export type InquiryStatus = 'new' | 'in_progress' | 'resolved' | 'spam';

export type MarketingContactInquiry = {
  id: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  user_agent: string | null;
  status: InquiryStatus;
  email_sent: boolean;
  email_error: string | null;
  admin_notes: string | null;
  created_at: string;
  reviewed_at: string | null;
  reviewed_by: string | null;
};

export async function listMarketingInquiries(
  status: InquiryStatus | 'all' = 'all'
): Promise<MarketingContactInquiry[]> {
  let query = supabase
    .from('marketing_contact_inquiries')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(200);

  if (status !== 'all') {
    query = query.eq('status', status);
  }

  const { data, error } = await query;
  if (error) throw error;
  return (data || []) as MarketingContactInquiry[];
}

export async function updateMarketingInquiry(
  id: string,
  updates: { status?: InquiryStatus; admin_notes?: string | null },
  reviewerId?: string
): Promise<void> {
  const payload: Record<string, any> = { ...updates };
  if (updates.status && updates.status !== 'new') {
    payload.reviewed_at = new Date().toISOString();
    if (reviewerId) payload.reviewed_by = reviewerId;
  }
  const { error } = await supabase
    .from('marketing_contact_inquiries')
    .update(payload)
    .eq('id', id);
  if (error) throw error;
}
