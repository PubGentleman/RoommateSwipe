/**
 * "Invite to apply" client. All calls go through the draft 89 SECURITY DEFINER RPCs; the tables have no client grants.
 * Before draft 89 is applied the RPCs are missing: reads return { available: false } and writes throw INVITE_NOT_LIVE_TEXT,
 * so the preview shows a clear "not switched on yet" message instead of a broken screen.
 */
import { supabase } from '../lib/supabase';
import { INVITE_NOT_LIVE_TEXT } from '../utils/inviteToApply';

export type InviteListing = { id: string; title: string | null; neighborhood: string | null; rent: number | null };

export type InviteQuota = {
  available: boolean;
  paid: boolean;
  monthlyLimit: number;
  used: number;
  remaining: number;
  listings: InviteListing[];
};

export type InviteRow = {
  id: string;
  direction: 'received' | 'sent';
  status: 'pending' | 'sent' | 'accepted' | 'declined' | 'expired';
  note: string | null;
  createdAt: string;
  expiresAt: string;
  listingId: string;
  listingTitle: string | null;
  neighborhood: string | null;
  rent: number | null;
  listingPhoto: string | null;
  otherUserId: string;
  otherName: string;
  matchId: string | null;
};

export function isMissingRpc(error: any): boolean {
  const code = String(error?.code ?? '');
  const msg = String(error?.message ?? '');
  return code === 'PGRST202' || code === '42883' || /could not find the function/i.test(msg);
}

export async function getMyInviteQuota(): Promise<InviteQuota> {
  const { data, error } = await supabase.rpc('get_my_invite_quota');
  if (error) {
    if (isMissingRpc(error)) return { available: false, paid: false, monthlyLimit: 0, used: 0, remaining: 0, listings: [] };
    throw error;
  }
  const d: any = data || {};
  return {
    available: true,
    paid: !!d.paid,
    monthlyLimit: Number(d.monthly_limit ?? 0),
    used: Number(d.used ?? 0),
    remaining: Number(d.remaining ?? 0),
    listings: Array.isArray(d.listings) ? d.listings : [],
  };
}

export async function sendInvite(renterId: string, listingId: string, note?: string): Promise<{ remaining: number; monthlyLimit: number }> {
  const { data, error } = await supabase.rpc('send_invite', {
    p_renter_id: renterId,
    p_listing_id: listingId,
    p_note: note && note.trim() ? note.trim() : null,
  });
  if (error) {
    if (isMissingRpc(error)) throw new Error(INVITE_NOT_LIVE_TEXT);
    throw new Error(error.message || 'Could not send the invite.');
  }
  const d: any = data || {};
  return { remaining: Number(d.remaining ?? 0), monthlyLimit: Number(d.monthly_limit ?? 0) };
}

export async function respondToInvite(inviteId: string, accept: boolean): Promise<{ status: string; matchId: string | null }> {
  const { data, error } = await supabase.rpc('respond_to_host_invite', { p_invite_id: inviteId, p_accept: accept });
  if (error) {
    if (isMissingRpc(error)) throw new Error(INVITE_NOT_LIVE_TEXT);
    throw new Error(error.message || 'Could not answer the invite.');
  }
  const d: any = data || {};
  return { status: String(d.status ?? ''), matchId: d.match_id ?? null };
}

export async function listMyInvites(): Promise<{ available: boolean; rows: InviteRow[] }> {
  const { data, error } = await supabase.rpc('list_my_invites');
  if (error) {
    if (isMissingRpc(error)) return { available: false, rows: [] };
    throw error;
  }
  const rows: InviteRow[] = (Array.isArray(data) ? data : []).map((r: any) => ({
    id: r.id,
    direction: r.direction,
    status: r.status,
    note: r.note ?? null,
    createdAt: r.created_at,
    expiresAt: r.expires_at,
    listingId: r.listing_id,
    listingTitle: r.listing_title ?? null,
    neighborhood: r.neighborhood ?? null,
    rent: r.rent ?? null,
    listingPhoto: r.listing_photo ?? null,
    otherUserId: r.other_user_id,
    otherName: r.other_name ?? '',
    matchId: r.match_id ?? null,
  }));
  return { available: true, rows };
}

export async function getMyInvitePreference(): Promise<{ available: boolean; allow: boolean }> {
  const { data, error } = await supabase.rpc('get_my_invite_preference');
  if (error) {
    if (isMissingRpc(error)) return { available: false, allow: true };
    throw error;
  }
  return { available: true, allow: data !== false };
}

export async function setMyInvitePreference(allow: boolean): Promise<boolean> {
  const { data, error } = await supabase.rpc('set_my_invite_preference', { p_allow: allow });
  if (error) {
    if (isMissingRpc(error)) throw new Error(INVITE_NOT_LIVE_TEXT);
    throw new Error(error.message || 'Could not save this setting.');
  }
  return data !== false;
}
