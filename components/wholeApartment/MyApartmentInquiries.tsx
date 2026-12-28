/**
 * Renter: "My apartments". Every whole-apartment tour request / inquiry they sent and where it stands
 * (sent, viewed, host replied, host suggested a time, tour scheduled, declined, closed). Web and phone.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, ActivityIndicator, Image, Pressable } from 'react-native';
import { Btn, Chip, Pill, Hint, type Palette } from './ui';
import { listMyApartmentInquiries, renterUpdateApartmentInquiry, type ApartmentInquiry } from '../../services/apartmentInquiryService';
import TourCalendarActions, { tourCalendarInputFromInquiry } from '../tours/TourCalendarActions';
import { INQUIRY_STATUS_TONE, inquiryStatusLabel, isOpenInquiry, fmtTourTime, sharedSummaryLines } from '../../utils/wholeApartment';

export default function MyApartmentInquiries({
  p, onOpenChat, onOpenListing, onExplore, confirm, reloadKey,
}: {
  p: Palette;
  onOpenChat: (matchId: string, otherId: string, otherName: string) => void;
  onOpenListing: (listingId: string) => void;
  onExplore: () => void;
  /** Ask before withdrawing (web: window.confirm wrapper; phone: Alert). Resolves true to go ahead. */
  confirm: (message: string) => Promise<boolean>;
  reloadKey?: number;
}) {
  const [rows, setRows] = useState<ApartmentInquiry[]>([]);
  const [available, setAvailable] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [tab, setTab] = useState<'open' | 'past'>('open');

  const load = useCallback(async () => {
    setError(null);
    try { const r = await listMyApartmentInquiries(); setRows(r.rows); setAvailable(r.available); }
    catch (e: any) { setError(e?.message || 'Could not load your inquiries.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load, reloadKey]);

  const act = async (r: ApartmentInquiry, action: 'accept' | 'withdraw') => {
    if (action === 'withdraw' && !(await confirm(`Withdraw your inquiry about ${r.listingTitle || 'this apartment'}? The host will be told.`))) return;
    setBusy(r.id); setError(null);
    try { await renterUpdateApartmentInquiry(r.id, action); await load(); }
    catch (e: any) { setError(e?.message || 'Could not update.'); }
    finally { setBusy(null); }
  };

  if (loading) return <ActivityIndicator style={{ marginTop: 32 }} color={p.primary} />;
  if (!available) return <Hint p={p}>Tour requests are not switched on yet.</Hint>;
  const open = rows.filter((r) => isOpenInquiry(r.status));
  const past = rows.filter((r) => !isOpenInquiry(r.status));
  const list = tab === 'open' ? open : past;

  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Chip p={p} label={`Active (${open.length})`} on={tab === 'open'} onPress={() => setTab('open')} testID="myapt-tab-open" />
        <Chip p={p} label={`Past (${past.length})`} on={tab === 'past'} onPress={() => setTab('past')} testID="myapt-tab-past" />
      </View>
      {error ? <Text style={{ color: p.danger }}>{error}</Text> : null}
      {list.length === 0 ? (
        <View style={{ backgroundColor: p.card, borderRadius: 14, borderWidth: 1, borderColor: p.line, padding: 20, gap: 10 }}>
          <Text style={{ color: p.ink, fontWeight: '700', fontSize: 16 }}>{tab === 'open' ? 'No active inquiries yet' : 'Nothing here yet'}</Text>
          <Hint p={p}>{tab === 'open' ? 'Open a whole apartment in Explore and tap "Request a tour" or "Message host". You\'ll see every step here.' : 'Declined and closed inquiries show up here.'}</Hint>
          {tab === 'open' ? <Btn p={p} label="Browse apartments" onPress={onExplore} /> : null}
        </View>
      ) : list.map((r) => {
        const shared = sharedSummaryLines(r.shared);
        return (
          <View key={r.id} testID={`myapt-row-${r.id}`} style={{ backgroundColor: p.card, borderRadius: 14, borderWidth: 1, borderColor: p.line, padding: 16, gap: 10 }}>
            <Pressable onPress={() => onOpenListing(r.listingId)} accessibilityRole="link" style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
              {r.listingPhoto ? <Image source={{ uri: r.listingPhoto }} style={{ width: 64, height: 48, borderRadius: 8 }} /> : <View style={{ width: 64, height: 48, borderRadius: 8, backgroundColor: p.bg }} />}
              <View style={{ flex: 1 }}>
                <Text style={{ color: p.ink, fontWeight: '700', fontSize: 15 }} numberOfLines={1}>{r.listingTitle || 'Apartment'}</Text>
                <Text style={{ color: p.muted, fontSize: 12 }} numberOfLines={1}>
                  {[r.neighborhood, r.rent ? `$${Number(r.rent).toLocaleString('en-US')}/mo` : null, r.bedrooms != null ? (r.bedrooms === 0 ? 'Studio' : `${r.bedrooms} BR`) : null, `Host: ${r.otherName}`].filter(Boolean).join(' · ')}
                </Text>
              </View>
              <Pill p={p} label={inquiryStatusLabel(r.status)} tone={INQUIRY_STATUS_TONE[r.status] ?? 'neutral'} />
            </Pressable>

            <View style={{ gap: 3 }}>
              <Text style={{ color: p.ink2, fontSize: 13, fontWeight: '700' }}>You sent {r.kind === 'tour' ? 'a tour request' : 'a message'} · {new Date(r.createdAt).toLocaleDateString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric' })}</Text>
              {r.kind === 'tour' && r.proposedTimes.length && r.status !== 'tour_scheduled' ? <Hint p={p}>Your times: {r.proposedTimes.map(fmtTourTime).join('; ')}</Hint> : null}
              {shared.length ? <Hint p={p}>Shared: {shared.join(' · ')}</Hint> : <Hint p={p}>Shared: your name only</Hint>}
              {r.note ? <Hint p={p}>“{r.note}”</Hint> : null}
            </View>

            {r.status === 'tour_scheduled' && r.tourTime ? (
              <View style={{ gap: 6 }}>
                <Text style={{ color: p.success, fontWeight: '700' }}>Confirmed tour: {fmtTourTime(r.tourTime)}</Text>
                <TourCalendarActions p={p} role="renter" tour={tourCalendarInputFromInquiry(r)} />
              </View>
            ) : null}
            {r.status === 'tour_proposed' && r.hostProposedTime ? (
              <View style={{ gap: 6 }}>
                <Text style={{ color: p.ink, fontWeight: '700' }}>The host suggested {fmtTourTime(r.hostProposedTime)}</Text>
                {r.hostNote ? <Hint p={p}>“{r.hostNote}”</Hint> : null}
              </View>
            ) : r.hostNote && r.status !== 'tour_proposed' ? <Hint p={p}>Host: “{r.hostNote}”</Hint> : null}
            {r.status === 'declined' ? <Hint p={p}>The host declined this one.</Hint> : null}
            {r.status === 'closed' ? <Hint p={p}>{r.closedByMe ? 'You withdrew this inquiry.' : 'The host closed this inquiry.'}</Hint> : null}

            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {r.status === 'tour_proposed' && r.hostProposedTime ? (
                <Btn p={p} small label="Accept time" onPress={() => act(r, 'accept')} busy={busy === r.id} testID={`myapt-accept-${r.id}`} />
              ) : null}
              {r.matchId ? <Btn p={p} small kind="outline" label="Open chat" onPress={() => onOpenChat(r.matchId!, r.otherId, r.otherName)} testID={`myapt-chat-${r.id}`} /> : null}
              <Btn p={p} small kind="outline" label="View listing" onPress={() => onOpenListing(r.listingId)} />
              {isOpenInquiry(r.status) ? <Btn p={p} small kind="ghost" label="Withdraw" onPress={() => act(r, 'withdraw')} disabled={busy === r.id} testID={`myapt-withdraw-${r.id}`} /> : null}
            </View>
            {r.status === 'tour_proposed' ? <Hint p={p}>Time doesn't work? Open the listing and send new times.</Hint> : null}
          </View>
        );
      })}
    </View>
  );
}
