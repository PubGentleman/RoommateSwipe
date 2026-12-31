import { HostRenterGender } from '../../components/HostRenterGender';
import { WAVE2_D3 } from '../../theme/wave2D3';
import { fetchHostListingContacts, contactsWithoutCard } from '../../services/hostListingContacts';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, ScrollView, Pressable, StyleSheet, ActivityIndicator, Modal, useWindowDimensions } from 'react-native';
import { PrivateRNImage as Image } from '../../components/PrivateImage';
import { HostDeckControls } from '../../components/deck/DeckHeader';
import { getMyListings } from '../../services/listingService';
import { getShortlistedRenterIds } from '../../services/agentMatchmakerService';
import { useHostRenterScore } from '../../components/HostMatchScore';
import { InviteToApplySheet } from '../../components/InviteToApplySheet';
import { B6, B6_DISPLAY, B6_BODY } from '../../components/host/batch6Tokens';
import { useNavigation, useFocusEffect, useRoute } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { useAuth } from '../../contexts/AuthContext';
import { supabase } from '../../lib/supabase';
import { acceptInterestCard, rejectInterestCard, getReceivedInterestCards } from '../../services/discoverService';
import { acceptInquiry, declineInquiry } from '../../services/groupService';
import { C, Avatar, Badge, Button, H2, Sub, Card, WebPage } from './_shell';
import { notify, confirmAction } from './_actions';
import { notifyMatchAccepted } from '../../services/notificationService';
import { notifySidebarRefresh } from '../../utils/sidebarRefresh';
import { displayNameOf, safeInitials } from '../../utils/displayName';
import { useVerificationStatuses } from '../../hooks/useVerificationStatuses';
import { VerificationStatusChips } from '../../components/verification/VerificationStatusBadges';
import { VerifiedOnlyToggle } from '../../components/verification/VerifiedOnlyToggle';
import { isVerifiedStatus } from '../../utils/verificationBadges';
import { InviteToApplyButton, useHostInvites } from '../../components/InviteToApplySheet';
import HostApartmentInquiries from '../../components/wholeApartment/HostApartmentInquiries';
import { HostRenterScorePill } from '../../components/HostMatchScore';
import { WEB_WHOLE_PALETTE } from './_wholePalette';
import { useHostRoomWants } from '../../hooks/useHostRoomWants';

import { palette } from '../../constants/tokens';
type Status = 'pending' | 'accepted' | 'passed';
type FilterStatus = 'all' | Status;

type Inquiry = {
  id: string;
  senderId: string;
  senderName: string;
  senderAvatar?: string;
  listingTitle: string;
  listingId?: string;
  message: string;
  createdAt: string;
  status: Status | string;
  action?: string;
  groupId?: string;
  isSuperInterest?: boolean;
};

const GRADIENTS: [string, string][] = [['#FFE9E6', '#FFE9E6'], ['#FFE9E6', '#FFE9E6'], ['#FFE9E6', '#FFE9E6'], ['#FFE9E6', '#FFE9E6'], ['#FFE9E6', '#FFE9E6']];

const FILTER_LABELS: Record<FilterStatus, string> = {
  all: 'All', pending: 'Pending', accepted: 'Accepted', passed: 'Passed',
};

function timeAgo(iso: string) {
  const diff = Date.now() - new Date(iso).getTime();
  if (diff < 60_000) return 'just now';
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h ago`;
  return `${Math.floor(diff / 86_400_000)}d ago`;
}

function initialsOf(name: string) {
  return safeInitials(name);
}

export default function WebHostInquiriesScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { user, canRespondToInquiry, useInquiryResponse } = useAuth();
  const initialFilter = (route?.params?.filter as FilterStatus) || 'all';
  const initialListingId = (route?.params?.listingId as string) || 'all';
  const [filter, setFilter] = useState<FilterStatus>(initialFilter);
  const [listingFilter, setListingFilter] = useState<string>(initialListingId);
  const [verifiedRentersOnly, setVerifiedRentersOnly] = useState(false);
  const [showListingPicker, setShowListingPicker] = useState(false);
  const [items, setItems] = useState<Inquiry[]>([]);
  const verificationStatuses = useVerificationStatuses(useMemo(() => items.map((i) => i.senderId), [items]));
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const { width: winW } = useWindowDimensions();
  const [myListings, setMyListings] = useState<any[]>([]);
  const [shortlistCount, setShortlistCount] = useState(0);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [inviteFor, setInviteFor] = useState<Inquiry | null>(null);
  useEffect(() => {
    if (!user?.id) return;
    let cancelled = false;
    getMyListings(user.id).then((rows: any[]) => { if (!cancelled) setMyListings(rows || []); }).catch(() => {});
    getShortlistedRenterIds(user.id).then((ids) => { if (!cancelled) setShortlistCount((ids || []).length); }).catch(() => {});
    return () => { cancelled = true; };
  }, [user?.id]);
  const reqIdRef = useRef(0);
  const hostInvites = useHostInvites();
  const roomWants = useHostRoomWants(items.map((i) => i.listingId));

  const load = useCallback(async () => {
    if (!user?.id) { setLoading(false); return; }
    const myReq = ++reqIdRef.current;
    setError(null);
    try {
      const [rows, contacts] = await Promise.all([getReceivedInterestCards(user.id), fetchHostListingContacts(user.id).catch(() => [])]);
      if (myReq !== reqIdRef.current) return;
      const mapped: Inquiry[] = (rows || [])
        .filter((row: any) => row?.listing_id)
        .map((row: any) => ({
          id: row.id,
          senderId: row.sender?.id || row.sender_id,
          senderName: displayNameOf(row.sender, 'Renter'),
          senderAvatar: row.sender?.avatar_url,
          listingTitle: row.listing_title || 'Your listing',
          listingId: row.listing_id,
          message: row.personal_note || (row.action === 'super_interest' ? 'Sent Super message on your listing.' : 'Showed interest in your listing.'),
          createdAt: row.created_at,
          status: row.status || 'pending',
          action: row.action,
          groupId: row.group_id || undefined,
          isSuperInterest: row.action === 'super_interest',
        }));
      // "Contact host" threads (matches with listing_id) are inquiries too; count them like /WebMyListings does.
      const extra: Inquiry[] = contactsWithoutCard(contacts, mapped.map((m) => ({ listingId: m.listingId, senderId: m.senderId }))).map((c) => ({
        id: 'contact-' + c.matchId,
        senderId: c.renterId,
        senderName: displayNameOf(c.renter, 'Renter'),
        senderAvatar: c.renter?.avatar_url || undefined,
        listingTitle: c.listingTitle,
        listingId: c.listingId,
        message: 'Contacted you about this listing.',
        createdAt: c.createdAt || '',
        status: 'accepted',
        action: 'contact',
        groupId: undefined,
        isSuperInterest: false,
        contactMatchId: c.matchId,
      } as Inquiry));
      setItems([...mapped, ...extra].sort((a: any, b: any) => String(b.createdAt || '').localeCompare(String(a.createdAt || ''))));
    } catch (err: any) {
      console.warn('[WebHostInquiries] load failed', err?.message || err);
      if (myReq === reqIdRef.current) setError(err?.message || 'Could not load inquiries');
    } finally {
      if (myReq === reqIdRef.current) setLoading(false);
    }
  }, [user?.id]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  useEffect(() => {
    const f = route?.params?.filter as FilterStatus | undefined;
    if (f && (['all', 'pending', 'accepted', 'passed'] as const).includes(f as any)) setFilter(f);
  }, [route?.params?.filter]);

  useEffect(() => {
    const lid = route?.params?.listingId as string | undefined;
    if (lid) setListingFilter(lid);
  }, [route?.params?.listingId]);

  useEffect(() => {
    if (!user?.id) return;
    const channel = supabase
      .channel(`web-host-inquiries-${user.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'interest_cards', filter: `recipient_id=eq.${user.id}` }, () => load())
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [user?.id, load]);

  const checkResponseGate = async (): Promise<boolean> => {
    if (!canRespondToInquiry) return true;
    try {
      const r = await canRespondToInquiry();
      if (!r.allowed) {
        notify(r.reason || `You've used all ${r.limit} inquiry responses this month. Upgrade to Pro for unlimited responses.`);
        return false;
      }
      return true;
    } catch (err: any) {
      notify(`Could not verify response limit: ${err?.message || 'unknown error'}. Please try again.`);
      return false;
    }
  };

  const onAccept = async (i: Inquiry) => {
    if (!user?.id || busyId) return;
    if (!(await checkResponseGate())) return;
    setBusyId(i.id);
    try {
      const result = await acceptInterestCard(user.id, i.id, i.senderId, { listingId: i.listingId || null });
      try { if (useInquiryResponse) await useInquiryResponse(); } catch { /* no-op */ }
      if (i.groupId) {
        try {
          await acceptInquiry(i.groupId); // respond_to_inquiry RPC (direct UPDATE by the host matches 0 rows since draft 87)
        } catch (err: any) {
          console.warn('[WebHostInquiries] group accept sync failed', err?.message || err);
        }
      }
      await notifyMatchAccepted(i.senderId, (result as any)?.match?.id);
      notify(`Accepted inquiry from ${i.senderName}`);
      setItems(prev => prev.map(p => p.id === i.id ? { ...p, status: 'accepted' } : p));
      notifySidebarRefresh();
    } catch (err: any) {
      notify(`Could not accept: ${err?.message || 'unknown error'}`);
    } finally { setBusyId(null); }
  };

  const onDecline = async (i: Inquiry) => {
    if (!user?.id || busyId) return;
    if (!(await confirmAction(`Decline inquiry from ${i.senderName}?`))) return;
    if (!(await checkResponseGate())) return;
    setBusyId(i.id);
    try {
      await rejectInterestCard(user.id, i.id);
      try { if (useInquiryResponse) await useInquiryResponse(); } catch { /* no-op */ }
      if (i.groupId) {
        try {
          await declineInquiry(i.groupId);
        } catch (err: any) {
          console.warn('[WebHostInquiries] group decline sync failed', err?.message || err);
        }
      }
      notify('Inquiry declined');
      setItems(prev => prev.map(p => p.id === i.id ? { ...p, status: 'passed' } : p));
      notifySidebarRefresh();
    } catch (err: any) {
      notify(`Could not decline: ${err?.message || 'unknown error'}`);
    } finally { setBusyId(null); }
  };

  const counts: Record<FilterStatus, number> = useMemo(() => ({
    all: items.length,
    pending: items.filter(i => i.status === 'pending').length,
    accepted: items.filter(i => i.status === 'accepted').length,
    passed: items.filter(i => i.status === 'passed').length,
  }), [items]);

  const listingOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const i of items) {
      if (i.listingId && !map.has(i.listingId)) map.set(i.listingId, i.listingTitle);
    }
    return Array.from(map, ([id, title]) => ({ id, title }));
  }, [items]);

  const visible = useMemo(() => {
    return items
      .filter(i => filter === 'all' ? true : i.status === filter)
      .filter(i => listingFilter === 'all' ? true : i.listingId === listingFilter)
      .filter(i => !verifiedRentersOnly || isVerifiedStatus(verificationStatuses[i.senderId]))
      .sort((a, b) => {
        if (a.action === 'super_interest' && b.action !== 'super_interest') return -1;
        if (b.action === 'super_interest' && a.action !== 'super_interest') return 1;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });
  }, [items, filter, listingFilter, verifiedRentersOnly, verificationStatuses]);

  const activeListingTitle = listingFilter === 'all'
    ? 'All listings'
    : listingOptions.find(o => o.id === listingFilter)?.title || 'Selected listing';

  const activeListings = myListings.filter((l) => !l.is_archived && !l.is_draft && !l.is_rented && !l.is_paused && l.is_active !== false);
  const hoods = Array.from(new Set(activeListings.map((l) => l.neighborhood || l.borough).filter(Boolean)));
  const pickerTitle = listingFilter === 'all' ? 'All my listings' : (myListings.find((l) => l.id === listingFilter)?.title || activeListingTitle);
  const pickerSub = listingFilter === 'all'
    ? (activeListings.length ? activeListings.length + ' active' + (hoods.length ? ' · ' + hoods.join(', ') : '') : null)
    : (myListings.find((l) => l.id === listingFilter)?.neighborhood || null);
  const desktop = winW >= 1024;

  return (
    <WebPage bg={B6.canvas}>
      <ScrollView style={{ flex: 1, backgroundColor: B6.canvas }} contentContainerStyle={{ paddingBottom: 96 }}>
        {!desktop ? (
          <View style={iq.mobileBar}>
            <Pressable onPress={() => { try { if (navigation.canGoBack?.()) navigation.goBack(); else navigation.navigate('WebHostDashboard'); } catch { /* no-op */ } }} accessibilityRole="button" accessibilityLabel="Back" style={iq.backBtn}>
              <Feather name="arrow-left" size={22} color={B6.ink} />
            </Pressable>
            <Text style={iq.mobileTitle} accessibilityRole="header">Inquiries</Text>
          </View>
        ) : (
          <Text style={iq.h1} accessibilityRole="header">Inquiries</Text>
        )}

        <HostDeckControls
          title={pickerTitle}
          subtitle={pickerSub}
          onPickListing={() => setShowListingPicker(true)}
          isDesktop={desktop}
          shortlistCount={shortlistCount}
          onOpenShortlist={() => { try { navigation.navigate('WebRoommates' as any); } catch { /* no-op */ } }}
          activeFilterCount={verifiedRentersOnly ? 1 : 0}
          onOpenFilters={() => setFiltersOpen(true)}
          pickerTestID="host-inquiries-listing-picker"
          shortlistTestID="host-inquiries-shortlist-chip"
          filterTestID="host-inquiries-filter-btn"
        />

        <View style={iq.chips}>
          {(['all', 'pending', 'accepted', 'passed'] as FilterStatus[]).map(t => (
            <Pressable
              key={t}
              style={[iq.chip, filter === t && iq.chipOn]}
              onPress={() => setFilter(t)}
              accessibilityRole="tab"
              accessibilityState={{ selected: filter === t }}
              accessibilityLabel={FILTER_LABELS[t] + ' inquiries, ' + counts[t]}
            >
              <Text style={[iq.chipText, filter === t && iq.chipTextOn]}>{FILTER_LABELS[t]} ({counts[t]})</Text>
            </Pressable>
          ))}
        </View>

        <HostApartmentInquiries hideTours
          p={WEB_WHOLE_PALETTE}
          listingId={listingFilter === 'all' ? null : listingFilter}
          hasOtherInquiries={items.some((i) => listingFilter === 'all' || i.listingId === listingFilter)}
          confirm={(message) => Promise.resolve(confirmAction(message))}
          onOpenChat={(matchId, otherId, otherName) => navigation.navigate('WebChat', { matchId, otherId, otherName })}
        />

        {error ? (
          <View style={iq.card}>
            <Text style={iq.name}>Couldn't load inquiries</Text>
            <Text style={iq.meta}>{error}</Text>
            <Pressable onPress={() => load()} accessibilityRole="button" style={[iq.btn, iq.btnOutline, { alignSelf: 'flex-start', marginTop: 8 }]}><Text style={iq.btnText}>Retry</Text></Pressable>
          </View>
        ) : null}

        {loading ? (
          <View style={{ padding: 48, alignItems: 'center' }}><ActivityIndicator color={B6.coral} /></View>
        ) : visible.length === 0 ? (
          <View style={[iq.card, { alignItems: 'center', marginTop: 14 }]}>
            <Text style={iq.name}>{filter === 'all' ? 'No inquiries yet' : 'No ' + FILTER_LABELS[filter].toLowerCase() + ' inquiries'}</Text>
            <Text style={iq.meta}>{filter === 'all' ? "Once renters express interest in your listings, they'll appear here." : 'Try a different filter or clear the listing filter to see more.'}</Text>
          </View>
        ) : (
          <View style={[iq.grid, desktop && { flexDirection: 'row', flexWrap: 'wrap' }]}>
            {visible.map((i) => {
              const accepted = i.status === 'accepted';
              const passed = i.status === 'passed';
              const superMsg = i.action === 'super_interest' || i.isSuperInterest;
              const openChat = () => { try { navigation.navigate('WebMessages' as any, { participantId: i.senderId }); } catch { /* no-op */ } };
              const openProfile = () => { try { navigation.navigate('WebRenterProfileDetail' as any, { userId: i.senderId, renterId: i.senderId }); } catch { /* no-op */ } };
              return (
                <View key={i.id} style={[iq.card, desktop && { width: '48.8%' }]} testID={'inquiry-card-' + i.id}>
                  <View style={iq.rowBetween}>
                    <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                      {superMsg ? <View style={iq.superBadge}><Text style={iq.superText}>Super message</Text></View> : null}
                      {accepted ? <View style={iq.okBadge}><Text style={iq.okText}>Accepted</Text></View> : null}
                      {passed ? <View style={iq.neutralBadge}><Text style={iq.neutralText}>Passed</Text></View> : null}
                    </View>
                    <InquiryMatchPill listingId={i.listingId ?? null} renterId={i.senderId} />
                  </View>
                  <View style={iq.person}>
                    {i.senderAvatar ? (
                      <Image source={{ uri: i.senderAvatar }} style={[iq.avatar, { objectPosition: 'center 25%' } as any]} resizeMode="cover" />
                    ) : (
                      <View style={[iq.avatar, iq.avatarFallback]}><Text style={iq.avatarText}>{initialsOf(i.senderName)}</Text></View>
                    )}
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={iq.name}>{i.senderName}</Text>
                      <Text style={iq.meta}>{i.listingTitle} · {timeAgo(i.createdAt)}</Text>
                      <HostRenterGender renterId={i.senderId} />
                      {roomWants.wantsText(i.listingId, i.senderId) ? (
                        <Text testID={'inquiry-room-' + i.id} style={iq.meta}>{roomWants.wantsText(i.listingId, i.senderId)}</Text>
                      ) : null}
                    </View>
                  </View>
                  {i.message ? <Text style={iq.message}>“{i.message}”</Text> : null}
                  {accepted ? (
                    <View style={iq.actions}>
                      <Pressable onPress={openChat} accessibilityRole="button" style={[iq.btn, iq.btnCoral]}><Text style={iq.btnText}>Open thread</Text></Pressable>
                      <Pressable onPress={openProfile} accessibilityRole="button" style={[iq.btn, iq.btnOutline]}><Text style={iq.btnText}>View profile</Text></Pressable>
                    </View>
                  ) : passed ? (
                    <View style={iq.actions}>
                      <Pressable onPress={openProfile} accessibilityRole="button" style={[iq.btn, iq.btnOutline]}><Text style={iq.btnText}>View profile</Text></Pressable>
                    </View>
                  ) : (
                    <>
                      <View style={iq.actions}>
                        <Pressable onPress={() => setInviteFor(i)} accessibilityRole="button" accessibilityLabel={'Invite to apply ' + i.senderName} style={[iq.btn, iq.btnCoral]} testID="invite-to-apply"><Text style={iq.btnText}>Invite to apply</Text></Pressable>
                        <Pressable onPress={openChat} accessibilityRole="button" style={[iq.btn, iq.btnOutline]}><Text style={iq.btnText}>Message</Text></Pressable>
                      </View>
                      <Pressable onPress={() => onDecline(i)} accessibilityRole="button" style={[iq.btn, iq.btnOutline, { marginTop: 8 }]}><Text style={iq.btnText}>{busyId === i.id ? '…' : 'Decline'}</Text></Pressable>
                    </>
                  )}
                </View>
              );
            })}
          </View>
        )}
      </ScrollView>

      <Modal visible={showListingPicker} transparent animationType="fade" onRequestClose={() => setShowListingPicker(false)}>
        <Pressable style={iq.backdrop} onPress={() => setShowListingPicker(false)}>
          <Pressable style={iq.sheet} onPress={() => undefined}>
            <Text style={iq.sheetTitle}>Choose listing</Text>
            <ScrollView>
              <Pressable style={iq.option} onPress={() => { setListingFilter('all'); setShowListingPicker(false); }} accessibilityRole="button">
                <Text style={iq.optionText}>All my listings</Text>
              </Pressable>
              {(myListings.length ? myListings.filter((l) => !l.is_archived).map((l) => ({ id: l.id, title: l.title })) : listingOptions).map((opt) => (
                <Pressable key={opt.id} style={iq.option} onPress={() => { setListingFilter(opt.id); setShowListingPicker(false); }} accessibilityRole="button">
                  <Text style={iq.optionText}>{opt.title}</Text>
                </Pressable>
              ))}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal visible={filtersOpen} transparent animationType="fade" onRequestClose={() => setFiltersOpen(false)}>
        <Pressable style={iq.backdrop} onPress={() => setFiltersOpen(false)}>
          <Pressable style={iq.sheet} onPress={() => undefined}>
            <Text style={iq.sheetTitle}>Filters</Text>
            <VerifiedOnlyToggle value={verifiedRentersOnly} onChange={setVerifiedRentersOnly} />
            <Pressable onPress={() => setFiltersOpen(false)} accessibilityRole="button" style={[iq.btn, iq.btnCoral, { marginTop: 14 }]}><Text style={iq.btnText}>Done</Text></Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      {inviteFor ? (
        <InviteToApplySheet
          visible
          onClose={() => setInviteFor(null)}
          renterId={inviteFor.senderId}
          renterName={inviteFor.senderName}
          defaultListingId={inviteFor.listingId ?? null}
          host={hostInvites}
        />
      ) : null}
    </WebPage>
  );
}

function InquiryMatchPill({ listingId, renterId }: { listingId: string | null; renterId: string }) {
  const score = useHostRenterScore(listingId, renterId);
  if (!score || typeof score.score !== 'number') return null;
  return (
    <View style={iq.matchPill} testID="inquiry-match-pill">
      <Text style={iq.matchText}>{Math.round(score.score)}% match</Text>
    </View>
  );
}


const s = StyleSheet.create({
  tab: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999 },
  tabActive: { backgroundColor: C.primaryLight },
  tabText: { fontSize: 14, fontWeight: '600', color: C.ink3 },
  tabTextActive: { color: C.primaryDark },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, padding: 14, borderRadius: 12, backgroundColor: C.bg, borderWidth: 1, borderColor: C.lineLight },
  dropdown: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 8, borderWidth: 1, borderColor: C.lineLight, backgroundColor: C.bg, maxWidth: 200 },
  dropdownText: { fontSize: 14, fontWeight: '600', color: C.ink2, maxWidth: 130 },
  menu: { position: 'absolute' as any, top: 36, right: 0, minWidth: 220, maxHeight: 280, backgroundColor: C.bg, borderRadius: 10, borderWidth: 1, borderColor: C.lineLight, paddingVertical: 4, zIndex: 100, boxShadow: '0 4px 16px rgba(0,0,0,0.10)' as any },
  menuItem: { paddingHorizontal: 14, paddingVertical: 9 },
  menuItemActive: { backgroundColor: C.primaryLight },
  menuItemText: { fontSize: 14, fontWeight: '600', color: C.ink },
});

const iq = StyleSheet.create({
  h1: { ...B6_DISPLAY, fontSize: 26, lineHeight: 32, fontWeight: '800', color: B6.ink, marginBottom: 16 },
  mobileBar: { flexDirection: 'row', alignItems: 'center', minHeight: 52, marginBottom: 8 },
  backBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  mobileTitle: { ...B6_DISPLAY, fontSize: 20, fontWeight: '800', color: B6.ink },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 },
  chip: { minHeight: 44, paddingHorizontal: 16, borderRadius: 999, borderWidth: 1, borderColor: B6.lineStrong, backgroundColor: B6.card, justifyContent: 'center' },
  chipOn: { backgroundColor: B6.ink, borderColor: B6.ink },
  chipText: { ...B6_BODY, fontSize: 14, fontWeight: '600', color: B6.ink },
  chipTextOn: { color: '#FFFFFF' },
  grid: { gap: 14, marginTop: 4 },
  card: { backgroundColor: B6.card, borderRadius: 16, borderWidth: 1, borderColor: B6.line, padding: 16 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 10 },
  superBadge: { backgroundColor: B6.coral, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  superText: { ...B6_BODY, fontSize: 14, fontWeight: '700', color: B6.ink },
  okBadge: { backgroundColor: B6.okBg, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  okText: { ...B6_BODY, fontSize: 14, fontWeight: '700', color: B6.okInk },
  neutralBadge: { backgroundColor: B6.canvas, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  neutralText: { ...B6_BODY, fontSize: 14, fontWeight: '600', color: B6.secondary },
  matchPill: { backgroundColor: B6.tint, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  matchText: { ...B6_BODY, fontSize: 14, fontWeight: '700', color: B6.ink },
  person: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  avatar: { width: 48, height: 48, borderRadius: 24, backgroundColor: B6.tint },
  avatarFallback: { alignItems: 'center', justifyContent: 'center' },
  avatarText: { ...B6_BODY, fontSize: 15, fontWeight: '700', color: B6.ink },
  name: { ...B6_DISPLAY, fontSize: 16, fontWeight: '700', color: B6.ink },
  meta: { ...B6_BODY, fontSize: 14, color: B6.secondary, marginTop: 2 },
  message: { ...B6_BODY, fontSize: 15, lineHeight: 22, color: B6.secondary, marginTop: 12 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 12 },
  btn: { flex: 1, minHeight: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14 },
  btnCoral: { backgroundColor: B6.coral },
  btnOutline: { backgroundColor: B6.card, borderWidth: 1.5, borderColor: B6.lineStrong },
  btnText: { ...B6_BODY, fontSize: 15, fontWeight: '600', color: B6.ink },
  backdrop: { flex: 1, backgroundColor: 'rgba(17,17,17,0.4)', alignItems: 'center', justifyContent: 'center', padding: 16 },
  sheet: { width: '100%', maxWidth: 420, maxHeight: '80%', backgroundColor: B6.card, borderRadius: 16, padding: 16 },
  sheetTitle: { ...B6_DISPLAY, fontSize: 18, fontWeight: '700', color: B6.ink, marginBottom: 8 },
  option: { minHeight: 48, justifyContent: 'center', borderBottomWidth: 1, borderBottomColor: B6.line },
  optionText: { ...B6_BODY, fontSize: 15, fontWeight: '600', color: B6.ink },
});
