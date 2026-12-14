/**
 * Whole-apartment tour requests and inquiries (draft 161). Thin wrappers over the server functions; the server checks
 * everything (whole unit, not your own listing, blocks, 1-3 times within 60 days, one open inquiry per listing, and a
 * hidden anti-spam limit, draft 182). No charge of any kind, no screening, no score attached.
 */
import { supabase } from '../lib/supabase';
import type { InquiryStatus, ShareChoice } from '../utils/wholeApartment';
import { interestErrorText } from '../utils/interestLimit';

export const INQUIRIES_NOT_LIVE_TEXT = 'Tour requests are not switched on yet. Please message the host for now.';

export interface ApartmentInquiry {
  id: string;
  listingId: string;
  matchId: string | null;
  kind: 'message' | 'tour';
  status: InquiryStatus;
  shared: Record<string, any>;
  note: string | null;
  proposedTimes: string[];
  hostProposedTime: string | null;
  tourTime: string | null;
  hostNote: string | null;
  createdAt: string;
  updatedAt: string;
  viewedAt: string | null;
  repliedAt: string | null;
  closedByMe: boolean;
  listingTitle: string | null;
  neighborhood: string | null;
  rent: number | null;
  bedrooms: number | null;
  bathrooms: number | null;
  listingPhoto: string | null;
  listingActive: boolean;
  /** The other person: the host (renter view) or the renter (host view). */
  otherId: string;
  otherName: string;
}

const isMissingRpc = (e: any) => e?.code === 'PGRST202' || e?.code === '42883' || /could not find the function/i.test(String(e?.message || ''));

export function mapInquiry(r: any): ApartmentInquiry {
  return {
    id: r.id, listingId: r.listing_id, matchId: r.match_id ?? null, kind: r.kind, status: r.status,
    shared: r.shared && typeof r.shared === 'object' ? r.shared : {}, note: r.note ?? null,
    proposedTimes: Array.isArray(r.proposed_times) ? r.proposed_times : [], hostProposedTime: r.host_proposed_time ?? null,
    tourTime: r.tour_time ?? null, hostNote: r.host_note ?? null, createdAt: r.created_at, updatedAt: r.updated_at,
    viewedAt: r.viewed_at ?? null, repliedAt: r.replied_at ?? null, closedByMe: !!r.closed_by_me,
    listingTitle: r.listing_title ?? null, neighborhood: r.neighborhood ?? null, rent: r.rent ?? null, bedrooms: r.bedrooms ?? null,
    bathrooms: r.bathrooms ?? null, listingPhoto: r.listing_photo ?? null, listingActive: !!r.listing_active,
    otherId: r.other_id, otherName: r.other_name || '',
  };
}

export async function sendApartmentInquiry(args: {
  listingId: string; kind: 'message' | 'tour'; times?: string[]; note?: string; share: ShareChoice;
}): Promise<{ inquiryId: string; matchId: string; status: InquiryStatus; upgraded: boolean; isNew: boolean }> {
  const { data, error } = await supabase.rpc('send_apartment_inquiry', {
    p_listing_id: args.listingId,
    p_kind: args.kind,
    p_times: args.kind === 'tour' ? (args.times || []) : null,
    p_note: args.note && args.note.trim() ? args.note.trim().slice(0, 500) : null,
    p_share: { move_in: !!args.share.move_in, household: !!args.share.household, pets: !!args.share.pets, budget: !!args.share.budget },
  });
  if (error) { if (isMissingRpc(error)) throw new Error(INQUIRIES_NOT_LIVE_TEXT); throw new Error(interestErrorText(error, 'Could not send.')); }
  const d: any = data || {};
  return { inquiryId: d.inquiry_id, matchId: d.match_id, status: d.status, upgraded: !!d.upgraded, isNew: !!d.new };
}

export async function listMyApartmentInquiries(): Promise<{ available: boolean; rows: ApartmentInquiry[] }> {
  const { data, error } = await supabase.rpc('list_my_apartment_inquiries');
  if (error) { if (isMissingRpc(error)) return { available: false, rows: [] }; throw new Error(error.message); }
  return { available: true, rows: (Array.isArray(data) ? data : []).map(mapInquiry) };
}

export async function listHostApartmentInquiries(): Promise<{ available: boolean; rows: ApartmentInquiry[] }> {
  const { data, error } = await supabase.rpc('list_host_apartment_inquiries');
  if (error) { if (isMissingRpc(error)) return { available: false, rows: [] }; throw new Error(error.message); }
  return { available: true, rows: (Array.isArray(data) ? data : []).map(mapInquiry) };
}

/** Host opened the list: everything still "sent" becomes "viewed". */
export async function markApartmentInquiriesViewed(ids: string[]): Promise<number> {
  if (!ids.length) return 0;
  const { data, error } = await supabase.rpc('mark_apartment_inquiries_viewed', { p_ids: ids });
  if (error) { if (isMissingRpc(error)) return 0; throw new Error(error.message); }
  return Number(data) || 0;
}

export type HostAction = 'confirm' | 'propose' | 'decline' | 'close';
export async function hostRespondApartmentInquiry(id: string, action: HostAction, timeIso?: string | null, note?: string | null): Promise<ApartmentInquiry> {
  const { data, error } = await supabase.rpc('host_respond_apartment_inquiry', {
    p_id: id, p_action: action, p_time: timeIso || null, p_note: note && note.trim() ? note.trim().slice(0, 300) : null,
  });
  if (error) throw new Error(error.message || 'Could not update.');
  return mapInquiry(data);
}

export async function renterUpdateApartmentInquiry(id: string, action: 'accept' | 'withdraw'): Promise<ApartmentInquiry> {
  const { data, error } = await supabase.rpc('renter_update_apartment_inquiry', { p_id: id, p_action: action });
  if (error) throw new Error(error.message || 'Could not update.');
  return mapInquiry(data);
}
