/**
 * Listing card shown inside a group chat (shared listing message, or a pasted rhomeapp.io listing link).
 * Photo, price, neighborhood, beds, and the nearest subway stop as walk / transit minutes (Pi proximity rule,
 * never raw distances). Members can open it, add it to the group's Shortlist, and vote Yes / Maybe / No
 * through setGroupVote. Shared by mobile web, desktop web, native iOS and native Android.
 * Fair Housing: only objective listing facts are shown.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, Pressable, StyleSheet, ActivityIndicator, Platform } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { PrivateImage as Image } from '../PrivateImage';
import { useNavigation } from '@react-navigation/native';
import { palette } from '../../constants/tokens';
import { getGroupVotes, setGroupVote, type VoteTally, type VoteValue } from '../../services/groupFeaturesService';
import { fetchSharedListings, isActiveGroupMember } from '../../services/groupListingShareService';
import { bedsLabel, placeLabel, priceLabel, type SharedListing } from '../../utils/groupListingShare';
import { listingPoint } from '../../utils/transitFit';
import { nearestStations, stationLines } from '../../utils/subwayCommute';
import { piProximityFromWalk } from '../../supabase/functions/_shared/piProximity';

const INK = '#111111';
const MUTED = '#5B5B66';
const LINE = '#E6E6EA';

/** Nearest subway stop as minutes: "Bedford Av (L) · 5 min walk", or transit minutes when farther than a 15 min walk. */
export function nearestStopLabel(l: SharedListing): string | null {
  try {
    const saved = l.transitInfo && Array.isArray(l.transitInfo.stops) ? l.transitInfo.stops : null;
    if (saved && saved.length) {
      const s = saved[0];
      const w = Number(s.walkMinutes ?? s.walk_minutes);
      if (s.name && Number.isFinite(w)) {
        const lines = Array.isArray(s.lines) && s.lines.length ? ' (' + s.lines.slice(0, 3).join('/') + ')' : '';
        return s.name + lines + ' · ' + piProximityFromWalk(w, 'subway');
      }
    }
    const pt = listingPoint({ lat: l.lat, lng: l.lng, coordinates: l.coordinates, neighborhood: l.neighborhood });
    if (!pt) return null;
    const near = nearestStations(pt, 1, 3);
    if (!near.length) return null;
    const st = near[0];
    const lines = stationLines(st.index);
    return st.name + (lines.length ? ' (' + lines.slice(0, 3).join('/') + ')' : '') + ' · ' + piProximityFromWalk(st.walkMin, 'subway');
  } catch {
    return null;
  }
}

export function openListing(navigation: any, listingId: string) {
  try {
    if (Platform.OS === 'web') navigation.navigate('WebListingDetail', { listingId });
    else navigation.navigate('Explore', { screen: 'ExploreMain', params: { viewListingId: listingId } });
  } catch {
    try { navigation.navigate('WebListingDetail', { listingId }); } catch { /* no-op */ }
  }
}

export function GroupListingMessageCard({
  listingId, groupId, viewerId, canShortlist = true, compact = false,
}: {
  listingId: string;
  groupId: string | null;
  viewerId: string | null | undefined;
  /** Shortlist actions only make sense in roommate group chats. */
  canShortlist?: boolean;
  compact?: boolean;
}) {
  const navigation = useNavigation<any>();
  const [listing, setListing] = useState<SharedListing | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'missing' | 'error' | 'forbidden'>('loading');
  const [tally, setTally] = useState<VoteTally | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const loadVotes = useCallback(async () => {
    if (!groupId || !viewerId) return;
    try {
      const all = await getGroupVotes(groupId, viewerId);
      setTally(all[listingId] || { yes: 0, maybe: 0, no: 0, mine: null });
    } catch { /* votes are optional */ }
  }, [groupId, viewerId, listingId]);

  useEffect(() => {
    let alive = true;
    if (!groupId || !viewerId) {
      setListing(null);
      setState('forbidden');
      return () => { alive = false; };
    }
    setState('loading');
    isActiveGroupMember(groupId, viewerId)
      .then((isMember) => {
        if (!alive) return;
        if (!isMember) {
          setListing(null);
          setState('forbidden');
          return;
        }
        return fetchSharedListings([listingId], viewerId)
          .then((m) => {
            if (!alive) return;
            const l = m[listingId.toLowerCase()];
            if (!l) { setListing(null); setState('missing'); return; }
            setListing(l);
            setState('ready');
          })
          .catch(() => { if (alive) setState('error'); });
      })
      .catch(() => { if (alive) setState('forbidden'); });
    void loadVotes();
    return () => { alive = false; };
  }, [listingId, groupId, viewerId, loadVotes]);

  const vote = async (v: VoteValue) => {
    if (!groupId || !viewerId || busy) return;
    setBusy(true);
    setNote(null);
    const next = tally?.mine === v ? null : v;
    try {
      await setGroupVote(groupId, listingId, viewerId, next);
      await loadVotes();
      if (v === 'yes') setNote(next ? 'Added to your group Shortlist' : 'Removed your Shortlist pick');
    } catch (e: any) {
      setNote(e?.message ? 'Could not save: ' + e.message : 'Could not save your pick right now.');
    } finally {
      setBusy(false);
    }
  };

  if (state === 'forbidden' || !groupId || !viewerId) {
    return null;
  }

  if (state === 'loading') {
    return (
      <View style={[s.card, s.center]} testID="group-listing-card-loading">
        <ActivityIndicator color={palette.coral} />
      </View>
    );
  }

  if (state !== 'ready' || !listing || listing.availability !== 'available') {
    const msg = state === 'error'
      ? 'Could not load this listing right now.'
      : listing?.availability === 'blocked'
        ? 'This listing is from someone you blocked or who blocked you.'
        : 'This listing is no longer available.';
    return (
      <View style={[s.card, s.unavailable]} testID="group-listing-card-unavailable" accessibilityLabel={msg}>
        <Feather name="home" size={18} color={MUTED} />
        <Text style={s.unavailableText}>{msg}</Text>
        {state === 'error' ? (
          <Pressable onPress={() => { setState('loading'); fetchSharedListings([listingId], viewerId).then((m) => { const l = m[listingId.toLowerCase()]; setListing(l || null); setState(l ? 'ready' : 'missing'); }).catch(() => setState('error')); }} accessibilityRole="button" style={s.retry}>
            <Text style={s.retryText}>Try again</Text>
          </Pressable>
        ) : null}
      </View>
    );
  }

  const beds = bedsLabel(listing.bedrooms);
  const place = placeLabel(listing);
  const stop = nearestStopLabel(listing);
  const onList = (tally?.yes ?? 0) > 0;
  const mine = tally?.mine ?? null;
  const showActions = canShortlist && !!groupId && !!viewerId;

  return (
    <View style={[s.card, compact && { width: 250 }]} testID="group-listing-card">
      <Pressable onPress={() => openListing(navigation, listing.id)} accessibilityRole="button" accessibilityLabel={'Open listing: ' + listing.title} style={{ width: '100%', minWidth: 0 }} testID="group-listing-card-open">
        {listing.photo ? (
          <Image source={{ uri: listing.photo }} style={s.photo} resizeMode="cover" accessibilityLabel={listing.title} />
        ) : (
          <View style={[s.photo, s.photoEmpty]}><Feather name="home" size={26} color={MUTED} /></View>
        )}
        <View style={s.body}>
          <View style={s.priceRow}>
            <Text style={s.price}>{priceLabel(listing.rent)}</Text>
            {onList ? <View style={s.pill}><Text style={s.pillText}>On Shortlist</Text></View> : null}
          </View>
          <Text style={s.title} numberOfLines={2}>{listing.title}</Text>
          <Text style={s.meta} numberOfLines={3}>{[beds, place].filter(Boolean).join(' · ')}</Text>
          {stop ? (
            <View style={s.stopRow}>
              <Feather name="navigation" size={13} color={MUTED} />
              <Text style={s.stop} numberOfLines={2}>{stop}</Text>
            </View>
          ) : null}
        </View>
      </Pressable>
      {showActions ? (
        <View style={s.actions}>
          <Pressable
            onPress={() => { void vote('yes'); }}
            disabled={busy}
            accessibilityRole="button"
            accessibilityState={{ selected: mine === 'yes', disabled: busy }}
            style={[s.shortBtn, mine === 'yes' && s.shortBtnOn]}
            testID="group-listing-card-shortlist"
          >
            <Feather name={mine === 'yes' ? 'check' : 'plus'} size={14} color={INK} />
            <Text style={s.shortText}>{mine === 'yes' ? 'On Shortlist (you)' : 'Add to Shortlist'}</Text>
          </Pressable>
          <View style={s.voteRow}>
            {(['yes', 'maybe', 'no'] as VoteValue[]).map((v) => (
              <Pressable
                key={v}
                onPress={() => { void vote(v); }}
                disabled={busy}
                accessibilityRole="button"
                accessibilityLabel={'Vote ' + v + ' on ' + listing.title}
                accessibilityState={{ selected: mine === v }}
                style={[s.voteBtn, mine === v && s.voteBtnOn]}
                testID={'group-listing-card-vote-' + v}
              >
                <Text style={s.voteText} numberOfLines={2}>{(v === 'yes' ? '👍 Yes' : v === 'maybe' ? '🤔 Maybe' : '👎 No') + ' · ' + (tally?.[v] ?? 0)}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}
      {note ? <Text style={s.note} accessibilityLiveRegion="polite">{note}</Text> : null}
    </View>
  );
}

/** Message text with rhomeapp.io listing links made tappable. */
export function ListingLinkText({ segments, color, onOpen }: { segments: Array<{ type: 'text'; text: string } | { type: 'link'; text: string; listingId: string }>; color: string; onOpen: (id: string) => void }) {
  return (
    <Text style={{ fontSize: 14, color, lineHeight: 20 }}>
      {segments.map((seg, i) => seg.type === 'link' ? (
        <Text key={i} onPress={() => onOpen(seg.listingId)} accessibilityRole="link" style={{ textDecorationLine: 'underline', fontWeight: '700' }} testID="chat-listing-link-text">{seg.text}</Text>
      ) : <Text key={i}>{seg.text}</Text>)}
    </Text>
  );
}

const s = StyleSheet.create({
  card: { width: '100%', maxWidth: '100%', minWidth: 0, alignSelf: 'stretch', backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: LINE, overflow: 'hidden' },
  center: { alignItems: 'center', justifyContent: 'center', minHeight: 80 },
  unavailable: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 14, flexWrap: 'wrap' },
  unavailableText: { color: MUTED, fontSize: 14, flexShrink: 1 },
  retry: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, backgroundColor: '#F3F3F6' },
  retryText: { color: INK, fontWeight: '700', fontSize: 14 },
  photo: { width: '100%', height: 140, backgroundColor: '#F1F1F4' },
  photoEmpty: { alignItems: 'center', justifyContent: 'center' },
  body: { padding: 12, gap: 3 },
  priceRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  price: { fontSize: 17, fontWeight: '800', color: INK },
  pill: { backgroundColor: '#FFE9E6', borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  pillText: { fontSize: 12, fontWeight: '800', color: '#9E241E' },
  title: { fontSize: 15, fontWeight: '700', color: INK },
  meta: { fontSize: 14, color: MUTED },
  stopRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
  stop: { fontSize: 14, color: MUTED, flexShrink: 1 },
  actions: { paddingHorizontal: 12, paddingBottom: 12, gap: 8 },
  shortBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 44, borderRadius: 12, backgroundColor: palette.coral },
  shortBtnOn: { backgroundColor: '#FFD2CC' },
  shortText: { color: INK, fontWeight: '800', fontSize: 14 },
  voteRow: { flexDirection: 'row', gap: 6 },
  voteBtn: { flex: 1, minWidth: 0, minHeight: 40, paddingVertical: 3, borderRadius: 10, borderWidth: 1, borderColor: LINE, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 2 },
  voteBtnOn: { borderColor: palette.coral, backgroundColor: '#FFF1EF' },
  voteText: { fontSize: 12, fontWeight: '700', color: INK, textAlign: 'center' },
  note: { paddingHorizontal: 12, paddingBottom: 10, fontSize: 13, color: MUTED },
});

export default GroupListingMessageCard;
