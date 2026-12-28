/**
 * Host: weekly / one-date tour availability per listing (New York time), plus the host's in-app tour calendar of
 * CONFIRMED tours. Shared by native iOS, native Android, mobile web and desktop web through HostApartmentInquiries.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, Pressable, ScrollView, ActivityIndicator } from 'react-native';
import { Btn, Chip, Hint, Label, type Palette } from '../wholeApartment/ui';
import { supabase } from '../../lib/supabase';
import { getMyListings } from '../../services/listingService';
import { listHostApartmentInquiries } from '../../services/apartmentInquiryService';
import {
  listHostAvailability, addHostAvailability, setHostAvailabilityOpen, deleteHostAvailability, listMyConfirmedTours,
  type ConfirmedTour,
} from '../../services/tourAvailabilityService';
import {
  WEEKDAY_LABELS, minuteLabel, validateWindow, generateOpenSlots, type AvailabilityWindow, type AvailabilityTourType,
} from '../../utils/tourAvailability';
import { fmtTourTime, nyDayLabel, nextNyDates } from '../../utils/wholeApartment';
import TourCalendarActions from './TourCalendarActions';

const START_CHOICES = [9 * 60, 10 * 60, 11 * 60, 12 * 60, 13 * 60, 14 * 60, 15 * 60, 16 * 60, 17 * 60, 18 * 60, 19 * 60];

export function HostTourAvailabilityEditor({ p }: { p: Palette }) {
  const [open, setOpen] = useState(false);
  const [listings, setListings] = useState<{ id: string; title: string }[]>([]);
  const [listingId, setListingId] = useState<string | null>(null);
  const [rows, setRows] = useState<AvailabilityWindow[]>([]);
  const [available, setAvailable] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<'weekly' | 'date'>('weekly');
  const [weekday, setWeekday] = useState<number>(2);
  const [date, setDate] = useState<string | null>(null);
  const [start, setStart] = useState(17 * 60);
  const [end, setEnd] = useState(19 * 60);
  const [slot, setSlot] = useState(30);
  const [tourType, setTourType] = useState<AvailabilityTourType>('in_person');
  const [busy, setBusy] = useState(false);
  const dates = nextNyDates(21);

  useEffect(() => {
    if (!open) return;
    (async () => {
      try {
        const { data } = await supabase.auth.getUser();
        const uid = data?.user?.id;
        if (!uid) return;
        const ls = await getMyListings(uid);
        const mapped = (ls || []).map((l: any) => ({ id: l.id, title: l.title || l.address || 'Listing' }));
        setListings(mapped);
        if (!listingId && mapped.length) setListingId(mapped[0].id);
      } catch (e: any) { setError(e?.message || 'Could not load your listings.'); }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const load = useCallback(async () => {
    if (!listingId) return;
    setLoading(true); setError(null);
    try { const r = await listHostAvailability(listingId); setRows(r.rows); setAvailable(r.available); }
    catch (e: any) { setError(e?.message || 'Could not load tour availability.'); }
    finally { setLoading(false); }
  }, [listingId]);
  useEffect(() => { if (open) load(); }, [open, load]);

  const add = async () => {
    const w = {
      weekday: mode === 'weekly' ? weekday : null,
      specificDate: mode === 'date' ? date : null,
      startMinute: start, endMinute: end, slotMinutes: slot, tourType, isOpen: true,
    };
    const problem = validateWindow(w);
    if (problem) { setError(problem); return; }
    if (!listingId) { setError('Pick a listing first.'); return; }
    setBusy(true); setError(null);
    try {
      const { data } = await supabase.auth.getUser();
      await addHostAvailability({ hostId: data?.user?.id || '', listingId, ...w });
      await load();
    } catch (e: any) { setError(e?.message || 'Could not save.'); }
    finally { setBusy(false); }
  };

  const preview = generateOpenSlots(rows, { days: 14 });

  return (
    <View style={{ backgroundColor: p.card, borderRadius: 14, borderWidth: 1, borderColor: p.line, padding: 16, gap: 10 }} testID="host-tour-availability">
      <Pressable onPress={() => setOpen(!open)} accessibilityRole="button" accessibilityState={{ expanded: open }}
        style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }} testID="host-tour-availability-toggle">
        <View style={{ flex: 1 }}>
          <Text style={{ color: p.ink, fontWeight: '800', fontSize: 15 }}>Tour availability</Text>
          <Hint p={p}>Set open tour times (New York time). Renters can ask for one; you still accept each request.</Hint>
        </View>
        <Text style={{ color: p.ink2, fontWeight: '700' }}>{open ? 'Hide' : 'Edit'}</Text>
      </Pressable>

      {open ? (
        <View style={{ gap: 10 }}>
          {!available ? <Hint p={p}>Tour availability is not switched on yet.</Hint> : null}
          {listings.length > 1 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
              {listings.map((l) => <Chip key={l.id} p={p} label={l.title} on={listingId === l.id} onPress={() => setListingId(l.id)} />)}
            </ScrollView>
          ) : null}
          {loading ? <ActivityIndicator color={p.primary} /> : null}

          {rows.length ? (
            <View style={{ gap: 6 }}>
              {rows.map((w) => (
                <View key={w.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderColor: p.line, borderRadius: 10, padding: 10, opacity: w.isOpen ? 1 : 0.55 }}>
                  <Text style={{ color: p.ink, flex: 1, fontSize: 13 }}>
                    {w.specificDate ? nyDayLabel(w.specificDate) : `Every ${WEEKDAY_LABELS[w.weekday ?? 0]}`} · {minuteLabel(w.startMinute)}–{minuteLabel(w.endMinute)} · {w.slotMinutes} min · {w.tourType === 'either' ? 'In person or virtual' : w.tourType === 'virtual' ? 'Virtual' : 'In person'}
                  </Text>
                  <Btn p={p} small kind="outline" label={w.isOpen ? 'Pause' : 'Resume'} onPress={async () => { try { await setHostAvailabilityOpen(w.id!, !w.isOpen); await load(); } catch (e: any) { setError(e?.message); } }} />
                  <Btn p={p} small kind="ghost" label="Remove" onPress={async () => { try { await deleteHostAvailability(w.id!); await load(); } catch (e: any) { setError(e?.message); } }} />
                </View>
              ))}
              <Hint p={p}>{preview.length} open tour time{preview.length === 1 ? '' : 's'} in the next 14 days.</Hint>
            </View>
          ) : !loading && available ? <Hint p={p}>No tour times set for this listing yet. Renters can still propose their own times.</Hint> : null}

          <View style={{ gap: 8, borderTopWidth: 1, borderTopColor: p.line, paddingTop: 10 }}>
            <Label p={p}>Add tour times</Label>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Chip p={p} label="Every week" on={mode === 'weekly'} onPress={() => setMode('weekly')} testID="avail-mode-weekly" />
              <Chip p={p} label="One date" on={mode === 'date'} onPress={() => setMode('date')} testID="avail-mode-date" />
            </View>
            {mode === 'weekly' ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {WEEKDAY_LABELS.map((d, i) => <Chip key={d} p={p} label={d} on={weekday === i} onPress={() => setWeekday(i)} />)}
              </View>
            ) : (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                {dates.map((d) => <Chip key={d} p={p} label={nyDayLabel(d)} on={date === d} onPress={() => setDate(d)} />)}
              </ScrollView>
            )}
            <Hint p={p}>From</Hint>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
              {START_CHOICES.map((m) => <Chip key={m} p={p} label={minuteLabel(m)} on={start === m} onPress={() => { setStart(m); if (end <= m) setEnd(m + 60); }} />)}
            </ScrollView>
            <Hint p={p}>Until</Hint>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
              {START_CHOICES.filter((m) => m > start).concat([20 * 60, 21 * 60]).filter((m, i, a) => a.indexOf(m) === i && m > start).map((m) => (
                <Chip key={m} p={p} label={minuteLabel(m)} on={end === m} onPress={() => setEnd(m)} />
              ))}
            </ScrollView>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
              <Hint p={p}>Each tour:</Hint>
              {[15, 30, 45, 60].map((m) => <Chip key={m} p={p} label={`${m} min`} on={slot === m} onPress={() => setSlot(m)} />)}
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              <Chip p={p} label="In person" on={tourType === 'in_person'} onPress={() => setTourType('in_person')} />
              <Chip p={p} label="Virtual" on={tourType === 'virtual'} onPress={() => setTourType('virtual')} />
              <Chip p={p} label="Either" on={tourType === 'either'} onPress={() => setTourType('either')} />
            </View>
            {error ? <Text style={{ color: p.danger, fontWeight: '600' }}>{error}</Text> : null}
            <Btn p={p} label="Save tour times" onPress={add} busy={busy} disabled={!available} testID="avail-save" />
          </View>
        </View>
      ) : null}
    </View>
  );
}

/** Host's in-app calendar: confirmed tours only (status tour_scheduled), grouped by New York day. */
export function HostTourCalendar({ p, userId }: { p: Palette; userId?: string | null }) {
  const [rows, setRows] = useState<ConfirmedTour[]>([]);
  const [available, setAvailable] = useState(true);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    (async () => {
      try {
        const r = await listMyConfirmedTours();
        if (r.available) { setRows(r.rows.filter((t) => t.role === 'host' && t.status === 'tour_scheduled')); return; }
        // Migration not applied yet: fall back to the existing host inquiry list (confirmed tours only).
        const h = await listHostApartmentInquiries();
        setAvailable(h.available);
        setRows(h.rows.filter((x) => x.status === 'tour_scheduled' && !!x.tourTime).map((x) => ({
          inquiryId: x.id, listingId: x.listingId, matchId: x.matchId, listingTitle: x.listingTitle, neighborhood: x.neighborhood,
          tourTime: x.tourTime!, tourType: 'in_person', status: x.status, confirmedAt: null, role: 'host' as const,
          otherName: x.otherName, calendarStatus: null, calendarEventId: null,
        })));
      } catch { setAvailable(false); }
      finally { setLoaded(true); }
    })();
  }, []);
  if (!loaded || !available) return null;
  const upcoming = rows.filter((t) => new Date(t.tourTime).getTime() > Date.now() - 3600000);
  const fmtDay = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'long', month: 'short', day: 'numeric' });
  const groups = new Map<string, ConfirmedTour[]>();
  for (const t of upcoming) { const k = fmtDay.format(new Date(t.tourTime)); if (!groups.has(k)) groups.set(k, []); groups.get(k)!.push(t); }
  return (
    <View style={{ backgroundColor: p.card, borderRadius: 14, borderWidth: 1, borderColor: p.line, padding: 16, gap: 10 }} testID="host-tour-calendar">
      <Text style={{ color: p.ink, fontWeight: '800', fontSize: 15 }}>Tour calendar</Text>
      <Hint p={p}>Confirmed tours only. A request shows up here after you accept it.</Hint>
      {upcoming.length === 0 ? <Hint p={p}>No confirmed tours coming up.</Hint> : [...groups.entries()].map(([day, list]) => (
        <View key={day} style={{ gap: 6 }}>
          <Text style={{ color: p.ink2, fontWeight: '700', fontSize: 13 }}>{day}</Text>
          {list.map((t) => (
            <View key={t.inquiryId} style={{ borderWidth: 1, borderColor: p.line, borderRadius: 10, padding: 10, gap: 6 }} testID={`host-tour-cal-${t.inquiryId}`}>
              <Text style={{ color: p.ink, fontWeight: '700' }}>{fmtTourTime(t.tourTime)} · {t.otherName}</Text>
              <Hint p={p}>{[t.listingTitle || 'Your listing', t.neighborhood, t.tourType === 'virtual' ? 'Virtual tour' : 'In person'].filter(Boolean).join(' · ')}</Hint>
              <TourCalendarActions p={p} role="host" userId={userId} autoSync={false} serverCalendarStatus={t.calendarStatus} compact
                tour={{ tourId: t.inquiryId, status: t.status, startIso: t.tourTime, listingTitle: t.listingTitle, listingId: t.listingId, neighborhood: t.neighborhood, tourType: t.tourType }} />
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}
