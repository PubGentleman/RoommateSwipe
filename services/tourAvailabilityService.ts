/**
 * Host tour availability + confirmed tours (Dec 28 2026). Thin wrappers over Supabase.
 * Every call degrades gracefully when the migration is not applied yet (missing table / function -> available: false),
 * so the existing tour request flow keeps working unchanged.
 */
import { supabase } from '../lib/supabase';
import { mapWindowRow, type AvailabilityWindow, type AvailabilityTourType, type OpenSlot } from '../utils/tourAvailability';
import type { ShareChoice } from '../utils/wholeApartment';
import { interestErrorText } from '../utils/interestLimit';

const isMissing = (e: any) =>
  ['PGRST202', '42883', '42P01', 'PGRST205'].includes(e?.code) ||
  /could not find the (function|table)|does not exist|schema cache/i.test(String(e?.message || ''));

export async function listHostAvailability(listingId: string): Promise<{ available: boolean; rows: AvailabilityWindow[] }> {
  const { data, error } = await supabase.from('host_tour_availability').select('*').eq('listing_id', listingId)
    .order('weekday', { ascending: true }).order('start_minute', { ascending: true });
  if (error) { if (isMissing(error)) return { available: false, rows: [] }; throw new Error(error.message); }
  return { available: true, rows: (data || []).map(mapWindowRow) };
}

export async function addHostAvailability(args: {
  hostId: string; listingId: string; weekday: number | null; specificDate: string | null;
  startMinute: number; endMinute: number; slotMinutes: number; tourType: AvailabilityTourType;
}): Promise<AvailabilityWindow> {
  const { data, error } = await supabase.from('host_tour_availability').insert({
    host_id: args.hostId, listing_id: args.listingId, weekday: args.weekday, specific_date: args.specificDate,
    start_minute: args.startMinute, end_minute: args.endMinute, slot_minutes: args.slotMinutes, tour_type: args.tourType,
  }).select('*').single();
  if (error) throw new Error(isMissing(error) ? 'Tour availability is not switched on yet.' : error.message);
  return mapWindowRow(data);
}

export async function setHostAvailabilityOpen(id: string, isOpen: boolean): Promise<void> {
  const { error } = await supabase.from('host_tour_availability').update({ is_open: isOpen, updated_at: new Date().toISOString() }).eq('id', id);
  if (error) throw new Error(error.message);
}

export async function deleteHostAvailability(id: string): Promise<void> {
  const { error } = await supabase.from('host_tour_availability').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

/** Open slots a renter can pick for a listing. Empty when the host has not published availability. */
export async function listListingTourSlots(listingId: string, days = 14): Promise<{ available: boolean; slots: OpenSlot[] }> {
  const { data, error } = await supabase.rpc('list_listing_tour_slots', { p_listing_id: listingId, p_days: days });
  if (error) { if (isMissing(error)) return { available: false, slots: [] }; throw new Error(error.message); }
  const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' });
  const slots = (Array.isArray(data) ? data : []).map((r: any) => ({
    startIso: new Date(r.slot_start).toISOString(),
    endIso: new Date(r.slot_end).toISOString(),
    tourType: (r.tour_type || 'in_person') as AvailabilityTourType,
    availabilityId: r.availability_id,
    date: fmt.format(new Date(r.slot_start)),
  }));
  return { available: true, slots };
}

/** Renter requests ONE open slot. Still a request: the host accepts it before anything is confirmed. */
export async function bookListingTourSlot(args: {
  listingId: string; slotStartIso: string; tourType?: 'in_person' | 'virtual' | null; note?: string; share: ShareChoice;
}): Promise<{ inquiryId: string; matchId: string; status: string }> {
  const { data, error } = await supabase.rpc('book_listing_tour_slot', {
    p_listing_id: args.listingId,
    p_slot_start: args.slotStartIso,
    p_tour_type: args.tourType || null,
    p_note: args.note && args.note.trim() ? args.note.trim().slice(0, 500) : null,
    p_share: { move_in: !!args.share.move_in, household: !!args.share.household, pets: !!args.share.pets, budget: !!args.share.budget },
  });
  if (error) throw new Error(isMissing(error) ? 'Open tour times are not switched on yet. Pick your own times instead.' : interestErrorText(error, 'Could not send.'));
  const d: any = data || {};
  return { inquiryId: d.inquiry_id, matchId: d.match_id, status: d.status };
}

export interface ConfirmedTour {
  inquiryId: string;
  listingId: string;
  matchId: string | null;
  listingTitle: string | null;
  neighborhood: string | null;
  tourTime: string;
  tourType: string;
  status: string;
  confirmedAt: string | null;
  role: 'host' | 'renter';
  otherName: string;
  calendarStatus: 'added' | 'removed' | 'declined' | null;
  calendarEventId: string | null;
}

export async function listMyConfirmedTours(): Promise<{ available: boolean; rows: ConfirmedTour[] }> {
  const { data, error } = await supabase.rpc('list_my_confirmed_tours');
  if (error) { if (isMissing(error)) return { available: false, rows: [] }; throw new Error(error.message); }
  return {
    available: true,
    rows: (Array.isArray(data) ? data : []).map((r: any) => ({
      inquiryId: r.inquiry_id, listingId: r.listing_id, matchId: r.match_id ?? null, listingTitle: r.listing_title ?? null,
      neighborhood: r.neighborhood ?? null, tourTime: r.tour_time, tourType: r.tour_type || 'in_person', status: r.status,
      confirmedAt: r.confirmed_at ?? null, role: r.role === 'host' ? 'host' : 'renter', otherName: r.other_name || '',
      calendarStatus: r.calendar_status ?? null, calendarEventId: r.calendar_event_id ?? null,
    })),
  };
}

export async function recordTourCalendarSync(
  inquiryId: string, platform: 'ios' | 'android' | 'web', eventId: string | null, status: 'added' | 'removed' | 'declined',
): Promise<void> {
  try {
    await supabase.rpc('record_tour_calendar_sync', { p_inquiry_id: inquiryId, p_platform: platform, p_event_id: eventId, p_status: status });
  } catch { /* best effort; local memory still prevents duplicates */ }
}
