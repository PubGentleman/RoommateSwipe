/**
 * Chat tour card (Dec 28 2026): shown under an apartment-inquiry chat message. Loads the viewer's confirmed tours and
 * shows this thread's confirmed tour with calendar actions. Renders nothing unless the tour is confirmed
 * (status 'tour_scheduled'), so pending requests never offer a calendar write.
 */
import React, { useEffect, useState } from 'react';
import { View, Text } from 'react-native';
import { LIGHT, DARK, Hint, type Palette } from '../wholeApartment/ui';
import { listMyConfirmedTours, type ConfirmedTour } from '../../services/tourAvailabilityService';
import { fmtTourTime, nyLocalToIso } from '../../utils/wholeApartment';
import TourCalendarActions from './TourCalendarActions';

let cache: { at: number; rows: ConfirmedTour[] } | null = null;
async function confirmedTours(): Promise<ConfirmedTour[]> {
  if (cache && Date.now() - cache.at < 15000) return cache.rows;
  try {
    const r = await listMyConfirmedTours();
    cache = { at: Date.now(), rows: r.rows };
    return r.rows;
  } catch { return []; }
}

export default function ChatTourCard({ inquiryId, matchId, dark }: { inquiryId?: string | null; matchId?: string | null; dark?: boolean }) {
  const [tour, setTour] = useState<ConfirmedTour | null>(null);
  const p: Palette = dark ? DARK : LIGHT;
  useEffect(() => {
    let alive = true;
    if (!inquiryId && !matchId) return;
    confirmedTours().then((rows) => {
      if (!alive) return;
      const t = rows.find((x) => (inquiryId ? x.inquiryId === inquiryId : x.matchId === matchId) && x.status === 'tour_scheduled');
      setTour(t || null);
    });
    return () => { alive = false; };
  }, [inquiryId, matchId]);
  if (!tour) return null;
  return (
    <View style={{ marginHorizontal: 16, marginBottom: 8, backgroundColor: p.card, borderRadius: 16, borderWidth: 1, borderColor: p.line, padding: 12, gap: 6 }}
      testID={`chat-tour-card-${tour.inquiryId}`}>
      <Text style={{ color: p.ink, fontWeight: '800' }}>Tour confirmed</Text>
      <Text style={{ color: p.success, fontWeight: '700' }}>{fmtTourTime(tour.tourTime)}</Text>
      <Hint p={p}>{[tour.listingTitle || 'Apartment', tour.neighborhood, tour.tourType === 'virtual' ? 'Virtual tour' : 'In-person tour'].filter(Boolean).join(' · ')}</Hint>
      <TourCalendarActions p={p} role={tour.role} autoSync={tour.role === 'renter'} serverCalendarStatus={tour.calendarStatus}
        tour={{ tourId: tour.inquiryId, status: tour.status, startIso: tour.tourTime, listingTitle: tour.listingTitle, listingId: tour.listingId, neighborhood: tour.neighborhood, tourType: tour.tourType }} />
    </View>
  );
}

/** Chat visit-request card confirmed by the host: calendar actions for that confirmed visit. */
export function ChatVisitCalendarActions({ message, role = 'renter', dark }: { message: any; role?: 'renter' | 'host'; dark?: boolean }) {
  const meta = message?.metadata || {};
  const status = meta.status;
  if (status !== 'confirmed' && status !== 'accepted') return null;
  if (!meta.proposed_date || !meta.proposed_time) return null;
  const p: Palette = dark ? DARK : LIGHT;
  // proposed_date/time are New York wall clock.
  const iso = nyLocalToIso(String(meta.proposed_date), String(meta.proposed_time).slice(0, 5));
  if (!iso) return null;
  return (
    <View style={{ marginHorizontal: 16, marginBottom: 8 }} testID={`chat-visit-calendar-${message.id}`}>
      <TourCalendarActions p={p} role={role} tour={{
        tourId: String(message.id), status: 'confirmed', startIso: iso, listingTitle: meta.listing_title || meta.address || 'Apartment',
        listingId: meta.listing_id || null, location: meta.address || null, notes: meta.note || null,
      }} />
    </View>
  );
}
