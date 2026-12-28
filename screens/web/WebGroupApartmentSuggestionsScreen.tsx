import { WAVE2_D3 } from '../../theme/wave2D3';
/**
 * Group apartment suggestions with real data (Errol, Dec 7 2026: "build it for real, no placeholders").
 *   Matches: group_listing_matches for this group (match-groups-to-listings, member-scoped since v22), joined to live listings.
 *   Fill: when there are fewer than 6 matches, live listings in the group's area that fit its size and budget (no score shown).
 *   Votes: group_apartment_votes (yes / maybe / no per member), tallied for the group.
 *   Showings: "Book a showing" offers the host 1–3 times (draft 96); the group's showing requests are listed at the top.
 * Only active members can open this page.
 */
import React, { useCallback, useMemo, useState } from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView, ActivityIndicator, Image, TextInput } from 'react-native';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { C, R, Badge, Button, WebPage } from './_shell';
import { notify, confirmAction } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import { supabase } from '../../lib/supabase';
import {
  getGroupApartmentSuggestions, refreshGroupMatches, getGroupVotes, setGroupVote, listGroupShowings, requestGroupShowing,
  cancelGroupShowing, fmtShowingTime, nyLocalToIso, type SuggestedListing, type VoteTally, type VoteValue, type GroupShowing,
} from '../../services/groupFeaturesService';

type GroupInfo = { id: string; name: string; city: string | null; budget_min: number | null; budget_max: number | null; member_count: number };

function money(n: number | null | undefined) { return n == null ? '—' : `$${Number(n).toLocaleString('en-US')}`; }

import WebTransitRow from '../../components/web/WebTransitRow';
import WebWalkScoreRow from '../../components/web/WebWalkScoreRow';
import { useMyTransit } from '../../hooks/useMyTransit';
import { transitForCard, listingPoint } from '../../utils/transitFit';
import { nearestStations } from '../../utils/subwayCommute';
import { fetchGroupCommuteOverlap, type GroupCommute } from '../../services/commuteOverlapService';
import { groupShareDivisor } from '../../utils/groupShareDivisor';

export default function WebGroupApartmentSuggestionsScreen() {
  const { user } = useAuth();
  const myTransit = useMyTransit();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const groupId: string | undefined = route.params?.id || route.params?.groupId;
  const [group, setGroup] = useState<GroupInfo | null>(null);
  const [notMember, setNotMember] = useState(false);
  const [items, setItems] = useState<SuggestedListing[]>([]);
  const [groupCommute, setGroupCommute] = useState<GroupCommute | null>(null);
  const [votes, setVotes] = useState<Record<string, VoteTally>>({});
  const [showings, setShowings] = useState<{ available: boolean; rows: GroupShowing[] }>({ available: true, rows: [] });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [booking, setBooking] = useState<string | null>(null);
  const [slots, setSlots] = useState<{ date: string; time: string }[]>([{ date: '', time: '18:00' }]);
  const [note, setNote] = useState('');
  const [sending, setSending] = useState(false);

  const load = useCallback(async () => {
    if (!user || !groupId) return;
    setLoading(true);
    try {
      const { data: mem } = await supabase.from('group_members').select('user_id, status').eq('group_id', groupId);
      const active = (mem || []).filter((m: any) => m.status === 'active');
      if (!active.some((m: any) => m.user_id === user.id)) { setNotMember(true); return; }
      fetchGroupCommuteOverlap(groupId).then(setGroupCommute);
      const { data: g } = await supabase.from('groups').select('id, name, city, budget_min, budget_max').eq('id', groupId).maybeSingle();
      if (!g) { setNotMember(true); return; }
      const info: GroupInfo = { ...(g as any), member_count: active.length };
      setGroup(info);
      const [list, v, sh] = await Promise.all([
        getGroupApartmentSuggestions(info),
        getGroupVotes(groupId, user.id).catch(() => ({})),
        listGroupShowings(groupId).catch(() => ({ available: false, rows: [] })),
      ]);
      setItems(list); setVotes(v as any); setShowings(sh as any);
    } catch (e: any) {
      notify(e?.message || 'Could not load suggestions');
    } finally {
      setLoading(false);
    }
  }, [user?.id, groupId]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const shortlisted = useMemo(() => items.filter((i) => i.source === 'shortlist' || (votes[i.id]?.yes ?? 0) > 0), [items, votes]);
  const shortlistedIdSet = useMemo(() => new Set(shortlisted.map((i) => i.id)), [shortlisted]);
  const matched = useMemo(() => items.filter((i) => i.source === 'match' && !shortlistedIdSet.has(i.id)), [items, shortlistedIdSet]);
  const fits = useMemo(() => items.filter((i) => i.source === 'fit' && !shortlistedIdSet.has(i.id)), [items, shortlistedIdSet]);
  const openShowingFor = (listingId: string) => showings.rows.find((r) => r.listingId === listingId && (r.status === 'requested' || (r.status === 'confirmed' && r.confirmedTime && new Date(r.confirmedTime) > new Date())));

  const onRefresh = async () => {
    if (!groupId) return;
    setRefreshing(true);
    try {
      const n = await refreshGroupMatches(groupId);
      notify(n > 0 ? `Found ${n} new match${n === 1 ? '' : 'es'}` : 'No new matches right now');
      await load();
    } catch (e: any) { notify(e?.message || 'Could not refresh'); } finally { setRefreshing(false); }
  };

  const vote = async (listingId: string, v: VoteValue) => {
    if (!user || !groupId) return;
    const mine = votes[listingId]?.mine;
    const next = mine === v ? null : v;
    try { await setGroupVote(groupId, listingId, user.id, next); setVotes(await getGroupVotes(groupId, user.id)); }
    catch (e: any) { notify(e?.message || 'Could not save your vote'); }
  };

  const sendShowing = async (listingId: string) => {
    if (!groupId) return;
    const times = slots.map((x) => nyLocalToIso(x.date, x.time)).filter(Boolean) as string[];
    if (times.length === 0) { notify('Pick at least one date and time'); return; }
    setSending(true);
    try {
      await requestGroupShowing(groupId, listingId, times, note);
      notify('Showing request sent to the host');
      setBooking(null); setSlots([{ date: '', time: '18:00' }]); setNote('');
      setShowings(await listGroupShowings(groupId));
    } catch (e: any) { notify(e?.message || 'Could not send the request'); } finally { setSending(false); }
  };

  const cancel = async (id: string) => {
    if (!groupId || !(await confirmAction('Cancel this showing?'))) return;
    try { await cancelGroupShowing(id); setShowings(await listGroupShowings(groupId)); } catch (e: any) { notify(e?.message || 'Could not cancel'); }
  };

  const back = () => (navigation.canGoBack() ? navigation.goBack() : navigation.navigate('WebGroups' as any));
  const minDate = new Date(Date.now() + 86400000).toISOString().slice(0, 10);

  // Group commute: with two or more members' commutes set, a listing within an 8 minute walk of a station that works for everyone is flagged and moved up.
  // Only the shared station set comes back from the database; nobody's work location or minutes are shared.
  const commuteActive = !!groupCommute && groupCommute.membersWithCommute >= 2;
  // Prefer what the server stored with the score (v23 score_breakdown.worksForEveryone: the listing is in every member's
  // commute area). Older rows without it fall back to the client check on the group's shared stations.
  const fitsEveryone = (l: SuggestedListing): boolean => {
    if (typeof l.worksForEveryone === 'boolean') return l.worksForEveryone && (l.membersWithCommute ?? 2) >= 2;
    if (!commuteActive || !groupCommute) return false;
    const pt = listingPoint({ coordinates: l.coordinates, neighborhood: l.neighborhood ?? null });
    if (!pt || pt.approx) return false;
    const shared = new Set(groupCommute.shared);
    return nearestStations(pt, 6, 0.4).some((st) => shared.has(st.index));
  };
  const byCommute = (arr: SuggestedListing[]) => (commuteActive ? [...arr].sort((a, b) => Number(fitsEveryone(b)) - Number(fitsEveryone(a))) : arr);

  const renderCard = (l: SuggestedListing) => {
    const t = votes[l.id] || { yes: 0, maybe: 0, no: 0, mine: null };
    const per = l.rent ? Math.round(l.rent / groupShareDivisor(group?.member_count, l.bedrooms)) : null;
    const open = openShowingFor(l.id);
    return (
      <View key={l.id} style={s.card} accessibilityLabel={`Suggestion ${l.title}`}>
        {l.photo ? <Image source={{ uri: l.photo }} style={s.photo} resizeMode="cover" /> : (
          <View style={[s.photo, s.noPhoto]}><Feather name="home" size={28} color={C.ink3} /><Text style={{ color: C.ink3, marginTop: 4 }}>No photos yet</Text></View>
        )}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
          <View style={{ flex: 1 }}>
            <Text style={s.title}>{l.title}</Text>
            <Text style={s.sub}>{[l.neighborhood, l.city].filter(Boolean).join(', ') || 'Area not listed'}</Text>
          </View>
          {l.matchScore != null ? <Badge variant="success">{l.matchScore}% match</Badge> : <Badge variant="neutral">Fits size & budget</Badge>}
        </View>
        {/* Every-member apartment fit (v24): the lowest member's fit, so it is only high when the place works for everyone. */}
        {l.listingKind === 'room' ? (
          <Text style={[s.sub, { marginTop: 4 }]}>Not a whole-apartment listing</Text>
        ) : l.groupFit != null ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 }}>
            <Badge variant={l.groupFitWorksForEveryone ? 'success' : 'neutral'}>{l.groupFit}% fit{l.groupFitWorksForEveryone ? ' for everyone' : ''}</Badge>
            {l.groupFitReason ? <Text style={[s.sub, { flexShrink: 1 }]} numberOfLines={1}>{l.groupFitReason}</Text> : null}
          </View>
        ) : null}
        <Text style={s.price}>{money(l.rent)}/mo{per ? ` · about ${money(per)}/person` : ''} · {l.bedrooms ?? '?'} BR{(l.listingKind === 'whole' || (l as any).roomType === 'entire' || (l as any).room_type === 'entire') ? ' · Entire unit' : l.roomsAvailable ? ` · ${l.roomsAvailable} open` : ''}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
          {l.availableDate ? <Badge variant="info">Available {new Date(l.availableDate + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</Badge> : null}
          {l.budgetScore != null ? <Badge variant="neutral">Budget fit {l.budgetScore}</Badge> : null}
          {l.transitFit != null ? <Badge variant="neutral">Transit fit {l.transitFit}</Badge> : null}
          {l.commuteScore != null ? <Badge variant={fitsEveryone(l) ? 'success' : 'neutral'}>Commute area {l.commuteScore}</Badge> : null}
          {fitsEveryone(l) ? <Badge variant="success">Works for everyone's commute</Badge>
            : l.commuteScore != null && l.commuteScore > 0 ? <Badge variant="neutral">In some members' commute areas</Badge> : null}
          {l.amenities.slice(0, 3).map((a) => <Badge key={a} variant="default">{a}</Badge>)}
        </View>
        {(() => { const t = transitForCard({ coordinates: l.coordinates, neighborhood: l.neighborhood, transitInfo: l.transitInfo }, myTransit); return <WebTransitRow view={t.view} myLines={myTransit.preferredLines} commuteMin={t.commuteMin} commuteApprox={t.commuteApprox} accent={C.primary} ink={C.ink2} muted={C.ink3} />; })()}
        <WebWalkScoreRow walkScore={l.walkScore} transitScore={l.transitScore} meta={l.walkScoreMeta} ink={C.ink2} muted={C.ink3} />
        <View style={s.voteRow}>
          {(['yes', 'maybe', 'no'] as VoteValue[]).map((v) => (
            <Pressable key={v} accessibilityRole="button" accessibilityLabel={`Vote ${v} on ${l.title}`} onPress={() => vote(l.id, v)}
              style={[s.voteBtn, t.mine === v && { borderColor: C.primary, backgroundColor: C.primaryLight }]}>
              <Text style={s.voteText}>{v === 'yes' ? '👍 Yes' : v === 'maybe' ? '🤔 Maybe' : '👎 No'} · {t[v]}</Text>
            </Pressable>
          ))}
        </View>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
          <Button label="View listing" variant="outline" size="sm" onPress={() => navigation.navigate('WebListingDetail' as any, { listingId: l.id })} />
          {open ? (
            <Badge variant={open.status === 'confirmed' ? 'success' : 'warning'}>{open.status === 'confirmed' ? `Showing ${fmtShowingTime(open.confirmedTime!)}` : 'Showing requested'}</Badge>
          ) : (
            <Button label={booking === l.id ? 'Close' : 'Book a showing'} size="sm" onPress={() => setBooking(booking === l.id ? null : l.id)} />
          )}
        </View>
        {booking === l.id ? (
          <View style={s.booker} accessibilityLabel="Showing request form">
            <Text style={s.bookTitle}>Offer the host up to 3 times (New York time)</Text>
            {slots.map((x, i) => (
              <View key={i} style={{ flexDirection: 'row', gap: 8, marginTop: 8, alignItems: 'center' }}>
                <input aria-label={`Showing date ${i + 1}`} type="date" min={minDate} value={x.date} onChange={(e: any) => setSlots(slots.map((y, j) => (j === i ? { ...y, date: e.target.value } : y)))} style={inp as any} />
                <input aria-label={`Showing time ${i + 1}`} type="time" step={900} value={x.time} onChange={(e: any) => setSlots(slots.map((y, j) => (j === i ? { ...y, time: e.target.value } : y)))} style={inp as any} />
                {slots.length > 1 ? <Pressable onPress={() => setSlots(slots.filter((_, j) => j !== i))} accessibilityLabel={`Remove time ${i + 1}`}><Feather name="x" size={16} color={C.ink3} /></Pressable> : null}
              </View>
            ))}
            {slots.length < 3 ? <Button label="+ Add another time" variant="ghost" size="sm" onPress={() => setSlots([...slots, { date: '', time: '18:00' }])} style={{ marginTop: 6 }} /> : null}
            <TextInput accessibilityLabel="Showing note" value={note} onChangeText={(v) => setNote(v.slice(0, 300))} placeholder="Note for the host (optional)" placeholderTextColor={C.ink3} style={s.note} multiline />
            <Button label={sending ? 'Sending…' : 'Send request'} onPress={() => sendShowing(l.id)} disabled={sending} style={{ marginTop: 10 }} />
            {!showings.available ? <Text style={{ color: C.ink3, fontSize: 14, marginTop: 6 }}>Booking showings is not switched on yet.</Text> : null}
          </View>
        ) : null}
      </View>
    );
  };

  if (notMember) {
    return (
      <WebPage bg={WAVE2_D3.canvas}><View style={{ padding: 48, alignItems: 'center' }}>
        <Text style={s.title}>Only group members can see apartment suggestions</Text>
        <Button label="Back" variant="outline" onPress={back} style={{ marginTop: 12 }} />
      </View></WebPage>
    );
  }

  return (
    <WebPage bg={WAVE2_D3.canvas}>
      <ScrollView style={{ flex: 1, backgroundColor: WAVE2_D3.canvas }} contentContainerStyle={{ padding: 24, maxWidth: 820, width: '100%', alignSelf: 'center' }}>
        <Pressable onPress={back}><Text style={{ color: C.ink2, marginBottom: 12 }}>← Back</Text></Pressable>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <View>
            <Text style={s.h1}>Apartments for {group?.name || 'your group'}</Text>
            <Text style={s.sub}>{group ? `${group.member_count} member${group.member_count === 1 ? '' : 's'}${group.city ? ` · ${group.city}` : ''}${group.budget_max ? ` · up to ${money(group.budget_max)}/person` : ''}` : ''}</Text>
          </View>
          <Button label={refreshing ? 'Checking…' : 'Refresh matches'} variant="outline" onPress={onRefresh} disabled={refreshing} />
        </View>

        {showings.rows.length > 0 ? (
          <View style={{ marginTop: 20 }}>
            <Text style={s.section}>Showings</Text>
            {showings.rows.map((r) => (
              <View key={r.id} style={s.showRow}>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontWeight: '700', color: C.ink }}>{r.listingTitle}</Text>
                  <Text style={s.sub}>
                    {r.status === 'confirmed' && r.confirmedTime ? `Confirmed for ${fmtShowingTime(r.confirmedTime)}`
                      : r.status === 'requested' ? `Waiting for the host · offered ${r.proposedTimes.map(fmtShowingTime).join(', ')}`
                      : r.status === 'declined' ? 'The host could not do those times' : 'Cancelled'}
                  </Text>
                  {r.hostNote ? <Text style={s.sub}>Host: {r.hostNote}</Text> : null}
                </View>
                {r.status === 'requested' || r.status === 'confirmed' ? <Button label="Cancel" variant="ghost" size="sm" onPress={() => cancel(r.id)} /> : null}
              </View>
            ))}
          </View>
        ) : null}

        {loading ? <View style={{ padding: 48, alignItems: 'center' }}><ActivityIndicator color={C.primary} /></View> : (
          <>
            {shortlisted.length > 0 ? (
              <View testID="group-shortlist-section">
                <Text style={s.section}>Shortlisted by your group ({shortlisted.length})</Text>
                {byCommute(shortlisted).map(renderCard)}
              </View>
            ) : null}
            <Text style={s.section}>Matched for your group ({matched.length})</Text>
            {matched.length === 0 ? (
              <Text style={s.sub}>No matches yet. Matches need at least 2 members with apartment preferences filled in. Tap Refresh matches after everyone has set theirs.</Text>
            ) : byCommute(matched).map(renderCard)}
            <Text style={s.section}>More places that fit your size and budget ({fits.length})</Text>
            {fits.length === 0 ? <Text style={s.sub}>No other live listings fit right now.</Text> : byCommute(fits).map(renderCard)}
          </>
        )}
      </ScrollView>
    </WebPage>
  );
}

const inp = { padding: 8, borderRadius: 8, border: '1px solid #ddd', fontSize: 16 };
const s = StyleSheet.create({
  h1: { fontSize: 24, fontWeight: '800', color: C.ink },
  sub: { fontSize: 14, color: C.ink3, marginTop: 2 },
  section: { fontSize: 15, fontWeight: '800', color: C.ink2, marginTop: 24, marginBottom: 10 },
  card: { backgroundColor: C.bg, borderRadius: R.lg, borderWidth: 1, borderColor: 'rgba(17,17,17,0.08)', padding: 16, marginBottom: 14 },
  photo: { width: '100%', height: 180, borderRadius: 12, marginBottom: 12, backgroundColor: C.bg3 },
  noPhoto: { alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 17, fontWeight: '800', color: C.ink },
  price: { fontSize: 15, fontWeight: '700', color: C.primaryText, marginTop: 8 },
  voteRow: { flexDirection: 'row', gap: 8, marginTop: 12 },
  voteBtn: { minHeight: 44, justifyContent: 'center', flex: 1, alignItems: 'center', paddingVertical: 9, borderRadius: 10, borderWidth: 1, borderColor: C.line },
  voteText: { fontSize: 14, color: C.ink2, fontWeight: '600' },
  booker: { marginTop: 12, padding: 12, borderRadius: 12, backgroundColor: C.bg2, borderWidth: 1, borderColor: C.line },
  bookTitle: { fontWeight: '700', color: C.ink },
  note: { fontSize: 16, marginTop: 10, borderWidth: 1, borderColor: C.line, borderRadius: 10, padding: 10, minHeight: 60, color: C.ink, backgroundColor: C.bg },
  showRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.bg, borderRadius: 12, borderWidth: 1, borderColor: C.line, padding: 12, marginBottom: 8 },
});
