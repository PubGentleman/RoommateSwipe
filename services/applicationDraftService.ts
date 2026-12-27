/**
 * Listing Intro Helper (CTO-145): loads the renter's own profile (never occupation, income or credit) and sends the reviewed intro through the
 * existing listing inquiry path (same as "Message host" / the note on "I'm Interested"):
 *   1. startListingInquiry  -> finds or creates the renter <-> listing host conversation (matches)
 *   2. sendMessage          -> posts the exact preview text into that conversation (messages)
 *   3. sendListingInterest  -> best effort, records the interest card the host's Inquiries screen reads
 * No new tables, columns, RPCs or edge functions.
 */
import { fetchMyUserRow, fetchMyProfileRow } from '../lib/publicColumns';
import { startListingInquiry } from './listingInquiryService';
import { sendMessage } from './messageService';
import { sendListingInterest } from './listingInterestService';
import { buildApplicationDraft, canSubmitDraft, draftRecipientId, type ApplicationDraft } from '../utils/applicationDraft';

export async function loadApplicationDraft(): Promise<ApplicationDraft> {
  const [u, p] = await Promise.all([
    fetchMyUserRow().catch(() => ({ data: null })),
    fetchMyProfileRow().catch(() => ({ data: null })),
  ]);
  return buildApplicationDraft((u as any)?.data ?? null, (p as any)?.data ?? null);
}

export type DraftSendResult =
  | { ok: true; matchId: string; interestRecorded: boolean }
  | { ok: false; message: string };

export async function sendApplicationDraft(input: {
  renterId: string;
  listing: { id: string; hostId?: string | null; title?: string | null };
  text: string;
}): Promise<DraftSendResult> {
  const check = canSubmitDraft(input.text);
  if (!check.ok) return { ok: false, message: check.reason || 'Your message is empty.' };
  if (!input.renterId) return { ok: false, message: 'Please sign in again.' };
  const hostId = draftRecipientId(input.listing);
  if (!hostId || !input.listing.id) return { ok: false, message: 'This listing is missing its host. Please try again later.' };
  if (hostId === input.renterId) return { ok: false, message: 'You cannot send an intro on your own listing.' };
  const text = input.text.trim();

  let matchId: string;
  try {
    matchId = await startListingInquiry(input.renterId, hostId, input.listing.id);
  } catch (e: any) {
    return { ok: false, message: e?.message || 'Could not open the conversation with the host. Please try again.' };
  }
  try {
    await sendMessage(input.renterId, matchId, text);
  } catch (e: any) {
    return { ok: false, message: e?.message || 'Could not send your intro. Please try again.' };
  }
  let interestRecorded = false;
  try {
    const r = await sendListingInterest({
      renterId: input.renterId,
      hostId,
      listingId: input.listing.id,
      listingTitle: input.listing.title ?? null,
      note: text.slice(0, 500),
    });
    interestRecorded = !!r.ok;
  } catch {
    interestRecorded = false;
  }
  return { ok: true, matchId, interestRecorded };
}
