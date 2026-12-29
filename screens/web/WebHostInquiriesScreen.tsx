import { HostRenterGender } from '../../components/HostRenterGender';
import { WAVE2_D3 } from '../../theme/wave2D3';
import { fetchHostListingContacts, contactsWithoutCard } from '../../services/hostListingContacts';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, ScrollView, Pressable, StyleSheet, ActivityIndicator } from 'react-native';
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

  return (
    <WebPage bg={WAVE2_D3.canvas}>
      <ScrollView style={{ flex: 1, backgroundColor: WAVE2_D3.canvas }} contentContainerStyle={{ padding: 24, maxWidth: 880, width: '100%', alignSelf: 'center' }}>
        <H2>Inquiries</H2>
        <Sub>Renters reaching out about your listings</Sub>
        <View style={{ marginTop: 16 }}>
          <HostApartmentInquiries
            p={WEB_WHOLE_PALETTE}
            listingId={listingFilter === 'all' ? null : listingFilter}
            hasOtherInquiries={items.some((i) => listingFilter === 'all' || i.listingId === listingFilter)}
            confirm={(message) => Promise.resolve(confirmAction(message))}
            onOpenChat={(matchId, otherId, otherName) => navigation.navigate('WebChat', { matchId, otherId, otherName })}
          />
        </View>

        <View style={{ flexDirection: 'row', gap: 6, marginTop: 16, alignItems: 'center', flexWrap: 'wrap', position: 'relative' as any, zIndex: 50 }}>
          <VerifiedOnlyToggle value={verifiedRentersOnly} onChange={setVerifiedRentersOnly} />
          {(['all', 'pending', 'accepted', 'passed'] as FilterStatus[]).map(t => (
            <Pressable
              key={t}
              style={[s.tab, filter === t && s.tabActive]}
              onPress={() => setFilter(t)}
              accessibilityRole="tab"
              accessibilityState={{ selected: filter === t }}
              accessibilityLabel={`${FILTER_LABELS[t]} inquiries${counts[t] > 0 ? `, ${counts[t]}` : ''}`}
            >
              <Text style={[s.tabText, filter === t && s.tabTextActive]}>
                {FILTER_LABELS[t]}{counts[t] > 0 ? ` (${counts[t]})` : ''}
              </Text>
            </Pressable>
          ))}
          <View style={{ flex: 1 }} />
          {listingOptions.length > 0 ? (
            <View style={{ position: 'relative' as any, zIndex: 50 }}>
              <Pressable
                style={s.dropdown}
                onPress={() => setShowListingPicker(v => !v)}
                accessibilityRole="button"
                accessibilityLabel={`Filter by listing: ${activeListingTitle}`}
                accessibilityState={{ expanded: showListingPicker }}
              >
                <Feather name="filter" size={12} color={C.ink2} />
                <Text style={s.dropdownText} numberOfLines={1}>{activeListingTitle}</Text>
                <Feather name={showListingPicker ? 'chevron-up' : 'chevron-down'} size={12} color={C.ink3} />
              </Pressable>
              {showListingPicker ? (
                <View style={s.menu}>
                  <Pressable
                    style={[s.menuItem, listingFilter === 'all' && s.menuItemActive]}
                    onPress={() => { setListingFilter('all'); setShowListingPicker(false); }}
                    accessibilityRole="menuitem"
                    accessibilityState={{ selected: listingFilter === 'all' }}
                  >
                    <Text style={s.menuItemText}>All listings</Text>
                  </Pressable>
                  {listingOptions.map(opt => (
                    <Pressable
                      key={opt.id}
                      style={[s.menuItem, listingFilter === opt.id && s.menuItemActive]}
                      onPress={() => { setListingFilter(opt.id); setShowListingPicker(false); }}
                      accessibilityRole="menuitem"
                      accessibilityState={{ selected: listingFilter === opt.id }}
                      accessibilityLabel={`Filter by ${opt.title}`}
                    >
                      <Text style={s.menuItemText} numberOfLines={1}>{opt.title}</Text>
                    </Pressable>
                  ))}
                </View>
              ) : null}
            </View>
          ) : null}
          <Button label="Refresh" variant="outline" size="sm" onPress={() => load()} />
        </View>

        {error ? (
          <Card style={{ marginTop: 16, borderColor: '#FCA5A5', backgroundColor: '#FEF2F2' }}>
            <Text style={{ color: '#B91C1C', fontWeight: '600' }}>Couldn&apos;t load inquiries</Text>
            <Text style={{ color: '#B91C1C', marginTop: 4, fontSize: 14 }}>{error}</Text>
            <View style={{ flexDirection: 'row', marginTop: 12 }}>
              <Button label="Retry" variant="outline" size="sm" onPress={() => load()} />
            </View>
          </Card>
        ) : null}

        {loading ? (
          <View style={{ padding: 48, alignItems: 'center' }}><ActivityIndicator color={C.primary} /></View>
        ) : visible.length === 0 ? (
          <Card style={{ marginTop: 16 }}>
            <View style={{ alignItems: 'center', paddingVertical: 24 }}>
              <Feather name="inbox" size={28} color={C.ink3} />
              <Text style={{ marginTop: 10, fontWeight: '700', color: C.ink }}>
                {filter === 'all' ? 'No inquiries yet' : `No ${FILTER_LABELS[filter].toLowerCase()} inquiries`}
              </Text>
              <Sub>
                {filter === 'all'
                  ? "Once renters express interest in your listings, they'll appear here."
                  : 'Try a different filter or clear the listing filter to see more.'}
              </Sub>
            </View>
          </Card>
        ) : (
          <View style={{ marginTop: 16, gap: 10 }}>
            {visible.map((i, idx) => {
              const grad = GRADIENTS[idx % GRADIENTS.length];
              const accepted = i.status === 'accepted';
              const passed = i.status === 'passed';
              return (
                <View key={i.id} style={s.row}>
                  <Avatar initials={initialsOf(i.senderName)} size={48} gradient={grad} />
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <Text style={{ fontSize: 15, fontWeight: '700', color: C.ink }}>{i.senderName}</Text>
                      {i.action === 'super_interest' ? <Badge variant="warning">Super message</Badge> : null}
                      <VerificationStatusChips status={verificationStatuses[i.senderId]} compact />
                      {accepted ? <Badge variant="success">Accepted</Badge> : null}
                      {passed ? <Badge variant="neutral">Passed</Badge> : null}
                    </View>
                    <HostRenterGender renterId={i.senderId} />
                    <Pressable onPress={() => { try { navigation.navigate('WebHostListingDetail' as any, { listingId: i.listingId }); } catch { /* no-op */ } }}>
                      <Text style={{ fontSize: 14, color: C.ink3 }}>{i.listingTitle} · {timeAgo(i.createdAt)}</Text>
                    </Pressable>
                    {roomWants.wantsText(i.listingId, i.senderId) ? (
                      <Text testID={'inquiry-room-' + i.id} style={{ fontSize: 14, color: C.ink, fontWeight: '700', marginTop: 4 }}>{roomWants.wantsText(i.listingId, i.senderId)}</Text>
                    ) : null}
                    <Text style={{ fontSize: 14, color: C.ink2, marginTop: 6 }} numberOfLines={3}>&ldquo;{i.message}&rdquo;</Text>
                    <HostRenterScorePill listingId={i.listingId ?? null} renterId={i.senderId} compact />
                  </View>
                  <View style={{ gap: 6, minWidth: 110 }}>
                    <InviteToApplyButton renterId={i.senderId} renterName={i.senderName} defaultListingId={i.listingId ?? null} host={hostInvites} compact />
                    {!accepted && !passed ? (
                      <>
                        <Button label={busyId === i.id ? '…' : 'Accept'} size="sm" onPress={() => onAccept(i)} />
                        <Button label="Decline" variant="outline" size="sm" onPress={() => onDecline(i)} />
                      </>
                    ) : (
                      <Button label="Message" variant="outline" size="sm" onPress={() => { try { navigation.navigate('WebMessages' as any, { participantId: i.senderId }); } catch { /* no-op */ } }} />
                    )}
                  </View>
                </View>
              );
            })}
          </View>
        )}
      </ScrollView>
    </WebPage>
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
