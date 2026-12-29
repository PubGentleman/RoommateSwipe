/**
 * Group chat composer picker: "My saved apartments" (saved_listings table merged with device-local saves,
 * no result cap and no bedroom filter) and "Search all". Pick a listing, check the preview, then send it
 * into the group chat as a listing card. Separate from the existing "Link a property" behavior.
 * Shared by mobile web, desktop web, native iOS and native Android.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, Pressable, Modal, ScrollView, StyleSheet, ActivityIndicator, TextInput, useWindowDimensions } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { PrivateImage as Image } from '../PrivateImage';
import { palette } from '../../constants/tokens';
import { useAuth } from '../../contexts/AuthContext';
import { getMySavedListings, searchListingsForGroup, sendListingToGroup } from '../../services/groupListingShareService';
import { bedsLabel, placeLabel, priceLabel, type SharedListing } from '../../utils/groupListingShare';
import { applyTransitSearch, parseTransitSearchQuery } from '../../utils/transitSearch';
import { applyBusSearch, loadBusStops, parseBusRouteQuery, type BusStopData } from '../../utils/busSearch';
import { applyCitiBikeSearch, loadCitiBikeStationsForSearch, parseCitiBikeQuery } from '../../utils/citiBikeSearch';
import type { CitiBikeStation } from '../../services/citiBikeService';
import { ListingPreviewRow } from './ShareToGroupSheet';

const INK = '#111111';
const MUTED = '#5B5B66';
const LINE = '#E6E6EA';

type Tab = 'saved' | 'search';

export function GroupChatListingPicker({
  visible, groupId, groupName, onClose, onSent,
}: {
  visible: boolean;
  groupId: string;
  groupName?: string | null;
  onClose: () => void;
  onSent?: () => void;
}) {
  const { user } = useAuth();
  const { width } = useWindowDimensions();
  const wide = width >= 768;
  const [tab, setTab] = useState<Tab>('saved');
  const [saved, setSaved] = useState<SharedListing[] | null>(null);
  const [results, setResults] = useState<SharedListing[] | null>(null);
  const [query, setQuery] = useState('');
  const [citiDocks, setCitiDocks] = useState<CitiBikeStation[] | null>(null);
  useEffect(() => {
    if (!parseCitiBikeQuery(query) || citiDocks) return;
    let alive = true;
    loadCitiBikeStationsForSearch().then((d) => { if (alive && d) setCitiDocks(d); }).catch(() => undefined);
    return () => { alive = false; };
  }, [query, citiDocks]);
  const [busData, setBusData] = useState<BusStopData | null>(null);
  useEffect(() => {
    if (!parseBusRouteQuery(query) || busData) return;
    let alive = true;
    loadBusStops().then((d) => { if (alive && d) setBusData(d); }).catch(() => undefined);
    return () => { alive = false; };
  }, [query, busData, citiDocks]);
  const [picked, setPicked] = useState<SharedListing | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    setTab('saved'); setPicked(null); setQuery(''); setError(null); setSending(false); setSaved(null); setResults(null);
    if (!user?.id) { setSaved([]); return; }
    getMySavedListings(user.id).then(setSaved).catch(() => { setSaved([]); setError('Could not load your saved apartments.'); });
  }, [visible, user?.id]);

  useEffect(() => {
    if (!visible || tab !== 'search') return;
    let alive = true;
    setResults(null);
    const t = setTimeout(() => {
      searchListingsForGroup(query, user?.id)
        .then((r) => { if (alive) setResults(r); })
        .catch(() => { if (alive) { setResults([]); setError('Could not search listings right now.'); } });
    }, 250);
    return () => { alive = false; clearTimeout(t); };
  }, [visible, tab, query, user?.id]);

  const list = tab === 'saved' ? saved : results;
  const savedFiltered = useMemo(() => {
    if (tab !== 'saved' || !saved) return list;
    const q = query.trim().toLowerCase();
    if (!q) return saved;
    const textMatch = (l: SharedListing) => [l.title, l.neighborhood, l.city].some((x) => (x || '').toLowerCase().includes(q));
    const cq = parseCitiBikeQuery(query);
    if (cq) return applyCitiBikeSearch(saved, citiDocks);
    const bq = parseBusRouteQuery(query);
    if (bq) return applyBusSearch(saved, bq, busData);
    const tq = parseTransitSearchQuery(query);
    if (tq) return applyTransitSearch(saved, tq, textMatch);
    return saved.filter(textMatch);
  }, [tab, saved, list, query, busData]);
  const shown = tab === 'saved' ? savedFiltered : results;

  const send = async () => {
    if (!user?.id || !picked || sending) return;
    setSending(true);
    setError(null);
    try {
      await sendListingToGroup(user.id, groupId, picked);
      onSent?.();
      onClose();
    } catch (e: any) {
      setError(e?.message || 'Could not send this listing. Please try again.');
    } finally {
      setSending(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType={wide ? 'fade' : 'slide'} onRequestClose={onClose}>
      <Pressable style={[s.backdrop, wide && s.backdropWide]} onPress={onClose} accessibilityLabel="Close apartment picker">
        <Pressable style={[s.sheet, wide && s.sheetWide]} onPress={() => {}} testID="group-chat-listing-picker">
          <View style={s.head}>
            {picked ? (
              <Pressable onPress={() => setPicked(null)} accessibilityRole="button" accessibilityLabel="Back to apartments" hitSlop={10} style={s.close} testID="group-chat-picker-back">
                <Feather name="arrow-left" size={20} color={INK} />
              </Pressable>
            ) : null}
            <Text style={s.title}>{picked ? 'Send this apartment?' : 'Share an apartment'}</Text>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" hitSlop={10} style={s.close}>
              <Feather name="x" size={20} color={INK} />
            </Pressable>
          </View>

          {picked ? (
            <View style={{ gap: 12 }} testID="group-chat-picker-preview">
              <ListingPreviewRow listing={picked} listingId={picked.id} />
              <Text style={s.body}>It will appear as a listing card in {groupName ? 'the ' + groupName + ' chat' : 'the group chat'}, where everyone can open it and add it to the Shortlist.</Text>
              {error ? <Text style={s.error} accessibilityRole="alert">{error}</Text> : null}
              <Pressable style={[s.primary, (sending || picked.availability !== 'available') && { opacity: 0.5 }]} disabled={sending || picked.availability !== 'available'} onPress={() => { void send(); }} accessibilityRole="button" testID="group-chat-picker-send">
                <Text style={s.primaryText}>{sending ? 'Sending…' : 'Send to group chat'}</Text>
              </Pressable>
            </View>
          ) : (
            <>
              <View style={s.tabs}>
                <Pressable style={[s.tab, tab === 'saved' && s.tabOn]} onPress={() => { setTab('saved'); setQuery(''); }} accessibilityRole="tab" accessibilityState={{ selected: tab === 'saved' }} testID="group-chat-picker-tab-saved">
                  <Feather name="heart" size={14} color={INK} />
                  <Text style={s.tabText}>My saved apartments</Text>
                </Pressable>
                <Pressable style={[s.tab, tab === 'search' && s.tabOn]} onPress={() => { setTab('search'); setQuery(''); }} accessibilityRole="tab" accessibilityState={{ selected: tab === 'search' }} testID="group-chat-picker-tab-search">
                  <Feather name="search" size={14} color={INK} />
                  <Text style={s.tabText}>Search all</Text>
                </Pressable>
              </View>
              <View style={s.searchBar}>
                <Feather name="search" size={16} color={MUTED} />
                <TextInput
                  value={query}
                  onChangeText={setQuery}
                  placeholder={tab === 'saved' ? 'Filter your saved apartments' : 'Search by name, street, or neighborhood'}
                  placeholderTextColor="#8A8A95"
                  style={s.searchInput}
                  accessibilityLabel={tab === 'saved' ? 'Filter saved apartments' : 'Search listings'}
                  testID="group-chat-picker-search"
                />
              </View>
              {error ? <Text style={s.error} accessibilityRole="alert">{error}</Text> : null}
              {shown === null || shown === undefined ? (
                <ActivityIndicator color={palette.coral} style={{ marginVertical: 24 }} />
              ) : shown.length === 0 ? (
                <View style={s.empty} testID="group-chat-picker-empty">
                  <Feather name={tab === 'saved' ? 'heart' : 'search'} size={22} color={MUTED} />
                  <Text style={s.emptyTitle}>{tab === 'saved' ? (query ? 'No saved apartments match' : 'No saved apartments yet') : 'No listings match'}</Text>
                  <Text style={s.body}>{tab === 'saved' ? 'Tap Save on any apartment to keep it here, or use Search all.' : 'Try another name or neighborhood.'}</Text>
                  {tab === 'saved' && !query ? (
                    <Pressable style={s.secondary} onPress={() => setTab('search')} accessibilityRole="button" testID="group-chat-picker-empty-search"><Text style={s.secondaryText}>Search all</Text></Pressable>
                  ) : null}
                </View>
              ) : (
                <ScrollView style={{ maxHeight: wide ? 420 : 440 }} keyboardShouldPersistTaps="handled" testID="group-chat-picker-list">
                  {shown.map((l) => {
                    const off = l.availability !== 'available';
                    return (
                      <Pressable key={l.id} style={[s.row, off && { opacity: 0.6 }]} disabled={off} onPress={() => setPicked(l)} accessibilityRole="button" accessibilityLabel={'Pick ' + l.title} testID={'group-chat-picker-item-' + l.id}>
                        {l.photo ? <Image source={{ uri: l.photo }} style={s.thumb} resizeMode="cover" /> : <View style={[s.thumb, s.thumbEmpty]}><Feather name="home" size={18} color={MUTED} /></View>}
                        <View style={{ flex: 1 }}>
                          <Text style={s.rowPrice}>{priceLabel(l.rent)}</Text>
                          <Text style={s.rowTitle} numberOfLines={1}>{l.title}</Text>
                          <Text style={s.rowMeta} numberOfLines={1}>{[bedsLabel(l.bedrooms), placeLabel(l)].filter(Boolean).join(' · ')}</Text>
                          {off ? <Text style={s.off}>{l.availability === 'blocked' ? 'Unavailable to you' : 'No longer available'}</Text> : null}
                        </View>
                        {!off ? <Feather name="chevron-right" size={18} color={MUTED} /> : null}
                      </Pressable>
                    );
                  })}
                </ScrollView>
              )}
            </>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(17,17,17,0.45)', justifyContent: 'flex-end' },
  backdropWide: { justifyContent: 'center', alignItems: 'center', padding: 24 },
  sheet: { backgroundColor: '#FFFFFF', borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, paddingBottom: 28, maxHeight: '90%' },
  sheetWide: { width: 520, maxWidth: '100%', borderRadius: 20 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 10 },
  title: { fontSize: 18, fontWeight: '800', color: INK, flex: 1 },
  close: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  body: { fontSize: 14, color: MUTED, lineHeight: 20 },
  error: { color: '#B91C1C', fontSize: 14, marginVertical: 6 },
  tabs: { flexDirection: 'row', gap: 8, marginBottom: 10 },
  tab: { flex: 1, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', minHeight: 44, borderRadius: 12, borderWidth: 1, borderColor: LINE, backgroundColor: '#FFFFFF' },
  tabOn: { backgroundColor: '#FFE9E6', borderColor: palette.coral },
  tabText: { fontSize: 14, fontWeight: '700', color: INK },
  searchBar: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderColor: LINE, borderRadius: 12, paddingHorizontal: 12, minHeight: 44, marginBottom: 10 },
  searchInput: { flex: 1, fontSize: 16, color: INK, paddingVertical: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '#F0F0F3', minHeight: 64 },
  thumb: { width: 60, height: 60, borderRadius: 10, backgroundColor: '#ECECF0' },
  thumbEmpty: { alignItems: 'center', justifyContent: 'center' },
  rowPrice: { fontSize: 15, fontWeight: '800', color: INK },
  rowTitle: { fontSize: 14, fontWeight: '600', color: INK },
  rowMeta: { fontSize: 13, color: MUTED },
  off: { fontSize: 13, color: '#B91C1C', fontWeight: '700' },
  empty: { alignItems: 'center', gap: 8, paddingVertical: 28 },
  emptyTitle: { fontSize: 16, fontWeight: '800', color: INK },
  primary: { minHeight: 48, borderRadius: 14, backgroundColor: palette.coral, alignItems: 'center', justifyContent: 'center' },
  primaryText: { color: INK, fontWeight: '800', fontSize: 15 },
  secondary: { minHeight: 44, paddingHorizontal: 18, borderRadius: 12, borderWidth: 1, borderColor: LINE, alignItems: 'center', justifyContent: 'center' },
  secondaryText: { color: INK, fontWeight: '700', fontSize: 14 },
});

export default GroupChatListingPicker;
