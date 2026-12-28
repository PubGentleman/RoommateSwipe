/**
 * Calendar actions for a CONFIRMED tour (Dec 28 2026). Web + native, one component for all four surfaces.
 *
 * Locked rule (Errol, Dec 28 2026): nothing is written to a calendar until the host has accepted the tour.
 *  - Renter, native: auto-syncs to the phone calendar once when the confirmed tour is shown (opening it or receiving
 *    the confirmation). Permission is asked at that moment.
 *  - Renter, web: shows "Download .ics" and "Add to Google Calendar".
 *  - Host: sees the confirmed tour on the in-app tour calendar; a manual "Add to calendar" is offered, never automatic.
 *  - Anyone: manual "Add to Phone Calendar" / "Add to calendar" if the first prompt was missed or declined.
 */
import React, { useEffect, useRef, useState } from 'react';
import { View, Text, Platform, Linking } from 'react-native';
import { Btn, Hint, type Palette } from '../wholeApartment/ui';
import {
  addTourToCalendar, downloadTourIcs, googleCalendarUrl, isConfirmedTourStatus, getStoredEventId, currentPlatform,
  type TourCalendarInput,
} from '../../services/calendarSyncService';
import { recordTourCalendarSync } from '../../services/tourAvailabilityService';

export function tourCalendarInputFromInquiry(r: {
  id: string; status: string; tourTime: string | null; listingTitle?: string | null; listingId?: string | null;
  neighborhood?: string | null; hostNote?: string | null;
}, tourType?: string | null): TourCalendarInput {
  return {
    tourId: r.id,
    status: r.status,
    startIso: r.tourTime || '',
    listingTitle: r.listingTitle,
    listingId: r.listingId,
    neighborhood: r.neighborhood,
    tourType: tourType || 'in_person',
    notes: r.hostNote || null,
  };
}

export default function TourCalendarActions({
  tour, p, role, userId, autoSync = true, serverCalendarStatus, compact = false,
}: {
  tour: TourCalendarInput;
  p: Palette;
  role: 'renter' | 'host';
  userId?: string | null;
  autoSync?: boolean;
  serverCalendarStatus?: string | null;
  compact?: boolean;
}) {
  const confirmed = isConfirmedTourStatus(tour.status) && !!tour.startIso;
  const [added, setAdded] = useState(serverCalendarStatus === 'added');
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const tried = useRef(false);
  const isWeb = Platform.OS === 'web';

  useEffect(() => {
    let alive = true;
    if (!confirmed) return;
    getStoredEventId(userId, tour.tourId).then((id) => { if (alive && id) setAdded(true); });
    return () => { alive = false; };
  }, [confirmed, tour.tourId, userId]);

  const run = async (manual: boolean) => {
    setBusy(true); setMsg(null);
    const res = await addTourToCalendar(tour, userId);
    setBusy(false);
    if (res.ok) {
      setAdded(true);
      setMsg(res.platform === 'web' ? 'Calendar file downloaded.' : res.action === 'updated' ? 'Calendar updated.' : 'Added to your phone calendar.');
      recordTourCalendarSync(tour.tourId, currentPlatform(), res.platform === 'web' ? null : res.eventId, 'added');
    } else {
      setMsg(res.message);
      if (res.reason === 'permission_denied' && !manual) recordTourCalendarSync(tour.tourId, currentPlatform(), null, 'declined');
    }
  };

  // Auto-sync: renter only, native only, confirmed tours only, once per mount.
  useEffect(() => {
    if (!confirmed || !autoSync || role !== 'renter' || isWeb || tried.current) return;
    if (serverCalendarStatus === 'added') return;
    tried.current = true;
    getStoredEventId(userId, tour.tourId).then((id) => { if (!id) run(false); else setAdded(true); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [confirmed, autoSync, role, isWeb, tour.tourId]);

  if (!confirmed) return null;

  const gcal = googleCalendarUrl(tour);
  const downloadIcs = () => {
    const ok = downloadTourIcs(tour);
    setMsg(ok ? 'Calendar file downloaded.' : 'Could not download the calendar file.');
    if (ok) { setAdded(true); recordTourCalendarSync(tour.tourId, 'web', null, 'added'); }
  };
  const openGoogle = () => {
    if (!gcal) return;
    if (isWeb && typeof window !== 'undefined') window.open(gcal, '_blank', 'noopener,noreferrer');
    else Linking.openURL(gcal).catch(() => {});
    setAdded(true);
    recordTourCalendarSync(tour.tourId, currentPlatform(), null, 'added');
  };

  return (
    <View style={{ gap: 6 }} testID={`tour-calendar-${tour.tourId}`}>
      {added ? (
        <Text style={{ color: p.success, fontWeight: '700', fontSize: 13 }} testID={`tour-calendar-added-${tour.tourId}`}>✓ Added to Calendar</Text>
      ) : !compact ? (
        <Hint p={p}>{role === 'host' ? 'Confirmed. This tour is on your tour calendar.' : 'Tour confirmed.'}</Hint>
      ) : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {isWeb ? (
          <>
            <Btn p={p} small kind={added ? 'outline' : 'primary'} label="Download .ics" onPress={downloadIcs} testID={`tour-ics-${tour.tourId}`} />
            <Btn p={p} small kind="outline" label="Add to Google Calendar" onPress={openGoogle} testID={`tour-gcal-${tour.tourId}`} />
          </>
        ) : (
          <Btn p={p} small kind={added ? 'outline' : 'primary'} label={added ? 'Update Phone Calendar' : 'Add to Phone Calendar'}
            onPress={() => run(true)} busy={busy} testID={`tour-phone-cal-${tour.tourId}`} />
        )}
      </View>
      {msg ? <Hint p={p}>{msg}</Hint> : null}
    </View>
  );
}
