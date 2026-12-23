/**
 * Phone check Dec 7 2026: the phone's "I'm interested" sheet on a listing (ExploreScreen) wrote an interest_cards row
 * with columns that don't exist (renter_id / host_id / property_id / is_super_interest), swallowed the error and kept the
 * card only in the phone's local storage, so the host never received it. This sends it to the server in the shape the
 * host Inquiries screens read (sender_id = renter, recipient_id = host, listing_id), and reports a real error otherwise.
 * Super Interests go through send_super_interest (draft 75), which charges the weekly free one or a paid credit.
 */
import { supabase } from '../lib/supabase';
import { sendSuperInterestServer } from './superInterestCreditsService';
import { interestErrorText } from '../utils/interestLimit';
import { recordLiveInSignal } from './liveInScoreService';

export type ListingInterestInput = {
  renterId: string;
  hostId: string;
  listingId: string;
  listingTitle?: string | null;
  note?: string | null;
  compatibilityScore?: number | null;
  budgetRange?: string | null;
  moveInDate?: string | null;
  lifestyleTags?: string[] | null;
  superInterest?: boolean;
};

export type ListingInterestResult =
  | { ok: true; cardId: string; alreadySent?: boolean }
  | { ok: false; message: string; outOfCredits?: boolean };

export function buildListingInterestRow(i: ListingInterestInput): Record<string, any> {
  const score = Number(i.compatibilityScore);
  return {
    sender_id: i.renterId,
    recipient_id: i.hostId,
    action: 'like',
    status: 'pending',
    listing_id: i.listingId,
    listing_title: (i.listingTitle || '').slice(0, 200) || null,
    personal_note: (i.note || '').trim().slice(0, 500) || null,
    compatibility_score: Number.isFinite(score) ? Math.round(score) : null,
    budget_range: i.budgetRange || null,
    move_in_date: i.moveInDate || null,
    lifestyle_tags: i.lifestyleTags && i.lifestyleTags.length ? i.lifestyleTags : null,
  };
}

export async function sendListingInterest(i: ListingInterestInput): Promise<ListingInterestResult> {
  if (!i.renterId) return { ok: false, message: 'Please sign in again.' };
  if (!i.hostId || !i.listingId) return { ok: false, message: 'This listing is missing its host. Please try again later.' };
  if (i.hostId === i.renterId) return { ok: false, message: 'You cannot send interest to your own listing.' };

  if (i.superInterest) {
    const r = await sendSuperInterestServer(i.hostId);
    if (!r.ok) return { ok: false, message: r.message, outOfCredits: r.outOfCredits };
    if (r.spentFrom !== 'already_sent') recordLiveInSignal({ event: 'renter_interest', listingId: i.listingId }).catch(() => undefined);
    return { ok: true, cardId: r.cardId, alreadySent: r.spentFrom === 'already_sent' };
  }

  // One card per renter -> host. Look first so changing a room choice updates the note instead of
  // inserting and hitting the unique index (HTTP 409).
  const { data: prior } = await supabase
    .from('interest_cards')
    .select('id')
    .eq('sender_id', i.renterId)
    .eq('recipient_id', i.hostId)
    .maybeSingle();
  if ((prior as any)?.id) {
    const note = (i.note || '').trim().slice(0, 500);
    if (note) {
      await supabase.from('interest_cards').update({ personal_note: note, listing_id: i.listingId }).eq('id', (prior as any).id);
    }
    return { ok: true, cardId: String((prior as any).id), alreadySent: true };
  }

  const { data, error } = await supabase
    .from('interest_cards')
    .insert(buildListingInterestRow(i))
    .select('id')
    .single();
  if (!error && (data as any)?.id) {
    // Live-in listing whose host score was shown: a lifestyle signal only if the renter opened the breakdown (server decides).
    recordLiveInSignal({ event: 'renter_interest', listingId: i.listingId }).catch(() => undefined);
    return { ok: true, cardId: String((data as any).id) };
  }

  if ((error as any)?.code === '23505') {
    // One card per renter -> host pair: you already sent this host an interest.
    const { data: existing } = await supabase
      .from('interest_cards')
      .select('id')
      .eq('sender_id', i.renterId)
      .eq('recipient_id', i.hostId)
      .maybeSingle();
    if ((existing as any)?.id) return { ok: true, cardId: String((existing as any).id), alreadySent: true };
  }
  return { ok: false, message: interestErrorText(error, 'Could not send your interest. Please try again.') };
}
