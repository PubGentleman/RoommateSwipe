import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, Pressable, StyleSheet, Platform, ActivityIndicator, Image, Alert } from 'react-native';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useAuth } from '../../contexts/AuthContext';
import { HostShell, Card, Btn, H1, Sub, H } from './host/_shell';
import { notify } from './_actions';
import { getMyListings, deleteListing, updateListing, mapListingToProperty } from '../../services/listingService';
import { supabase } from '../../lib/supabase';
import { isListingBoosted } from '../../utils/hostPricing';
import { hasVerifiedBadge as planHasVerifiedBadge } from '../../utils/planGates';
import { getLinesForStop } from '../../utils/transitHelpers';
import SubwayLineBadge from '../../components/SubwayLineBadge';
import type { Property, HostPlanType } from '../../types/models';

type Status = 'active' | 'paused' | 'rented' | 'archived';
type Tab = 'all' | Status;

const TAB_LABELS: Record<Tab, string> = {
  all: 'All', active: 'Active', paused: 'Paused', rented: 'Rented', archived: 'Archived',
};

const COLORS = {
  green: '#22C55E', orange: '#F59E0B', blue: '#3B82F6', purple: '#A855F7',
  gold: '#EAB308', archived: '#6B7280', coral: '#FF6B6B',
};

function getStatus(p: Property): Status {
  if (p.isArchived) return 'archived';
  if (p.isRented || p.rentedDate) return 'rented';
  if (p.isPaused) return 'paused';
  if (!p.available) return 'paused';
  return 'active';
}

function statusColor(s: Status): string {
  if (s === 'active') return COLORS.green;
  if (s === 'paused') return COLORS.orange;
  if (s === 'archived') return COLORS.archived;
  return COLORS.blue;
}

function statusLabel(s: Status): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function listedAgo(p: Property): string {
  if (!p.availableDate) return 'New';
  const days = Math.floor((Date.now() - new Date(p.availableDate).getTime()) / 86400000);
  if (days < 1) return 'Listed today';
  if (days === 1) return 'Listed 1d ago';
  return `Listed ${days}d ago`;
}

function walkScoreColor(s: number): string {
  if (s >= 90) return '#22C55E';
  if (s >= 70) return '#84CC16';
  if (s >= 50) return '#F59E0B';
  return '#EF4444';
}

async function confirmAction(message: string): Promise<boolean> {
  if (Platform.OS === 'web') return typeof window !== 'undefined' && window.confirm(message);
  return new Promise((resolve) => {
    Alert.alert('Confirm', message, [
      { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
      { text: 'OK', onPress: () => resolve(true) },
    ]);
  });
}

export default function WebMyListingsScreen() {
  const navigation = useNavigation<any>();
  const { user, getHostPlan } = useAuth();
  const [active, setActive] = useState<Tab>('all');
  const [listings, setListings] = useState<Property[]>([]);
  const [inquiriesByListing, setInquiriesByListing] = useState<Record<string, number>>({});
  const [viewsByListing, setViewsByListing] = useState<Record<string, number>>({});
  const reqIdRef = useRef(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [menuOpenId, setMenuOpenId] = useState<string | null>(null);

  const go = (k: string, params?: any) => { try { navigation.navigate(k as any, params); } catch { /* no-op */ } };

  const load = useCallback(async () => {
    if (!user?.id) { setLoading(false); return; }
    const myReq = ++reqIdRef.current;
    setError(null);
    try {
      const list = await getMyListings(user.id);
      const ids = (list || []).map((l: any) => l.id);
      const views: Record<string, number> = {};
      const inq: Record<string, number> = {};
      if (ids.length > 0) {
        const [statsRes, cardsRes] = await Promise.all([
          supabase.from('listing_view_stats').select('listing_id, unique_viewers').in('listing_id', ids),
          supabase.from('interest_cards').select('listing_id').in('listing_id', ids),
        ]);
        for (const r of statsRes.data || []) {
          if (r.listing_id) views[r.listing_id] = r.unique_viewers || 0;
        }
        for (const c of cardsRes.data || []) {
          if (c.listing_id) inq[c.listing_id] = (inq[c.listing_id] || 0) + 1;
        }
      }
      if (myReq !== reqIdRef.current) return;
      setListings((list || []).map((l: any) => mapListingToProperty(l, user.name)));
      setViewsByListing(views);
      setInquiriesByListing(inq);
    } catch (e: any) {
      console.warn('[WebMyListings] load failed', e?.message || e);
      if (myReq === reqIdRef.current) setError(e?.message || 'Could not load listings');
    } finally {
      if (myReq === reqIdRef.current) setLoading(false);
    }
  }, [user?.id, user?.name]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const listingIdsKey = listings.map(l => l.id).join(',');
  useEffect(() => {
    if (!user?.id) return;
    const ids = listingIdsKey ? listingIdsKey.split(',') : [];
    const channel = supabase
      .channel(`my-listings-${user.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'listings', filter: `host_id=eq.${user.id}` }, () => load());
    if (ids.length > 0) {
      const filter = `listing_id=in.(${ids.join(',')})`;
      channel.on('postgres_changes', { event: '*', schema: 'public', table: 'interest_cards', filter }, () => load());
    }
    channel.subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [user?.id, load, listingIdsKey]);

  const counts: Record<Tab, number> = {
    all: listings.filter(p => getStatus(p) !== 'archived').length,
    active: listings.filter(p => getStatus(p) === 'active').length,
    paused: listings.filter(p => getStatus(p) === 'paused').length,
    rented: listings.filter(p => getStatus(p) === 'rented').length,
    archived: listings.filter(p => getStatus(p) === 'archived').length,
  };
  const tabs: Tab[] = ['all', 'active', 'paused', 'rented', ...(counts.archived > 0 ? ['archived' as Tab] : [])];
  const filtered = listings.filter(p => {
    const st = getStatus(p);
    if (active === 'all') return st !== 'archived';
    return st === active;
  });

  const togglePause = async (p: Property) => {
    setMenuOpenId(null);
    const st = getStatus(p);
    const next = st !== 'paused';
    try {
      await updateListing(p.id, { is_paused: next, is_active: true }, user?.id);
      notify(next ? 'Listing paused' : 'Listing resumed');
      load();
    } catch (e: any) { notify(`Could not update: ${e?.message || 'unknown error'}`); }
  };

  const markRented = async (p: Property) => {
    setMenuOpenId(null);
    if (!(await confirmAction('Mark this listing as rented?'))) return;
    try {
      const unlockAt = new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString();
      await updateListing(p.id, { is_rented: true, is_active: false, is_paused: false, rented_date: new Date().toISOString(), outreach_unlocked_at: unlockAt }, user?.id);
      notify('Marked as rented');
      load();
    } catch (e: any) { notify(`Could not update: ${e?.message || 'unknown error'}`); }
  };

  const markAvailable = async (p: Property) => {
    setMenuOpenId(null);
    try {
      await updateListing(p.id, { is_rented: false, is_paused: false, is_active: true }, user?.id);
      notify('Listing marked available');
      load();
    } catch (e: any) { notify(`Could not update: ${e?.message || 'unknown error'}`); }
  };

  const archiveListing = async (p: Property) => {
    setMenuOpenId(null);
    if (!(await confirmAction(`Archive "${p.title}"? You can restore it later.`))) return;
    try {
      await updateListing(p.id, { is_active: false, is_paused: false, is_rented: false, is_archived: true, archived_at: new Date().toISOString() }, user?.id);
      notify('Listing archived');
      load();
    } catch (e: any) { notify(`Could not archive: ${e?.message || 'unknown error'}`); }
  };

  const restoreListing = async (p: Property) => {
    setMenuOpenId(null);
    try {
      await updateListing(p.id, { is_active: true, is_paused: false, is_rented: false, is_archived: false, archived_at: null }, user?.id);
      notify('Listing restored');
      load();
    } catch (e: any) { notify(`Could not restore: ${e?.message || 'unknown error'}`); }
  };

  const remove = async (p: Property) => {
    setMenuOpenId(null);
    if (!user?.id) { notify('You must be signed in to delete listings'); return; }
    if (!(await confirmAction(`Delete "${p.title}" permanently? This cannot be undone.`))) return;
    try {
      await deleteListing(p.id, user.id);
      notify('Listing deleted');
      load();
    } catch (e: any) { notify(`Could not delete: ${e?.message || 'unknown error'}`); }
  };

  const verifiedHost = (user as any)?.purchases?.hostVerificationBadge === true || planHasVerifiedBadge((getHostPlan?.() as HostPlanType) || 'free');

  return (
    <HostShell activeKey="WebMyListings">
      <View style={s.header}>
        <View>
          <H1>My Listings</H1>
          <Sub style={{ marginTop: 4 }}>{counts.all} listing{counts.all !== 1 ? 's' : ''} · {counts.active} active</Sub>
        </View>
        <Btn label="Add New Listing" feather="plus" onPress={() => go('WebCreateListing')} />
      </View>

      <View style={s.tabs}>
        {tabs.map((t) => (
          <Pressable key={t} onPress={() => setActive(t)} style={[s.tab, active === t && s.tabActive]}>
            <Text style={[s.tabText, active === t && { color: H.primaryDark }]}>
              {TAB_LABELS[t]}{counts[t] > 0 ? ` (${counts[t]})` : ''}
            </Text>
          </Pressable>
        ))}
      </View>

      {error ? (
        <Card style={{ marginBottom: 16, borderColor: '#FCA5A5', backgroundColor: '#FEF2F2' }}>
          <Text style={{ color: '#B91C1C', fontWeight: '600' }}>Couldn't load your listings</Text>
          <Sub style={{ marginTop: 4 }}>{error}</Sub>
          <View style={{ marginTop: 12, alignSelf: 'flex-start' }}>
            <Btn label="Try again" feather="refresh-cw" size="sm" onPress={load} />
          </View>
        </Card>
      ) : null}

      {loading ? (
        <Card><ActivityIndicator color={H.primary} /></Card>
      ) : listings.length === 0 ? (
        <Card>
          <View style={{ alignItems: 'center', paddingVertical: 32 }}>
            <Feather name="home" size={36} color={H.ink4} />
            <Text style={{ marginTop: 12, fontWeight: '700', color: H.ink, fontSize: 16 }}>No listings yet</Text>
            <Sub style={{ marginTop: 4, marginBottom: 16, textAlign: 'center' }}>
              Add your first listing to start receiving inquiries from renters and groups.
            </Sub>
            <Btn label="Create Listing" feather="plus" onPress={() => go('WebCreateListing')} />
          </View>
        </Card>
      ) : filtered.length === 0 ? (
        <Card>
          <Sub style={{ textAlign: 'center', paddingVertical: 16 }}>No {TAB_LABELS[active].toLowerCase()} listings.</Sub>
        </Card>
      ) : (
        <View style={s.grid}>
          {filtered.map((p) => (
            <ListingCard
              key={p.id}
              p={p}
              views={viewsByListing[p.id] || 0}
              inquiries={inquiriesByListing[p.id] || 0}
              verifiedHost={verifiedHost}
              menuOpen={menuOpenId === p.id}
              onMenu={() => setMenuOpenId(menuOpenId === p.id ? null : p.id)}
              onClose={() => setMenuOpenId(null)}
              go={go}
              onTogglePause={() => togglePause(p)}
              onMarkRented={() => markRented(p)}
              onMarkAvailable={() => markAvailable(p)}
              onArchive={() => archiveListing(p)}
              onRestore={() => restoreListing(p)}
              onDelete={() => remove(p)}
            />
          ))}
        </View>
      )}
    </HostShell>
  );
}

interface CardProps {
  p: Property;
  views: number;
  inquiries: number;
  verifiedHost: boolean;
  menuOpen: boolean;
  onMenu: () => void;
  onClose: () => void;
  go: (k: string, params?: any) => void;
  onTogglePause: () => void;
  onMarkRented: () => void;
  onMarkAvailable: () => void;
  onArchive: () => void;
  onRestore: () => void;
  onDelete: () => void;
}

function ListingCard({
  p, views, inquiries, verifiedHost, menuOpen, onMenu, onClose, go,
  onTogglePause, onMarkRented, onMarkAvailable, onArchive, onRestore, onDelete,
}: CardProps) {
  const status = getStatus(p);
  const sColor = statusColor(status);
  const boosted = isListingBoosted(p);
  const featured = (p as any).featured && !boosted;
  const rate = views > 0 && inquiries > 0 ? ((inquiries / views) * 100).toFixed(1) : '0.0';

  const transitLines: string[] = [];
  ((p as any).transitInfo?.stops || []).forEach((stop: any) => {
    getLinesForStop(stop).forEach((line: string) => {
      if (!transitLines.includes(line)) transitLines.push(line);
    });
  });

  const ws = (p as any).walkScore as number | undefined;
  const wsLabel = (p as any).walkScoreLabel as string | undefined;

  return (
    <View style={s.card}>
      <Pressable onPress={() => go('WebHostListingDetail', { listingId: p.id })} style={s.cardPhoto}>
        {p.photos && p.photos.length > 0 ? (
          <Image source={{ uri: p.photos[0] }} style={s.photoImg} resizeMode="cover" />
        ) : (
          <View style={[s.photoImg, { backgroundColor: H.bg2, alignItems: 'center', justifyContent: 'center' }]}>
            <Feather name="home" size={36} color={H.ink4} />
          </View>
        )}
        <LinearGradient colors={['transparent', 'rgba(0,0,0,0.7)']} style={s.photoGradient} />
        <View style={[s.statusBadge, { backgroundColor: sColor }]}>
          <View style={s.statusDot} />
          <Text style={s.statusBadgeText}>{statusLabel(status)}</Text>
        </View>
        <View style={s.priceOnPhoto}>
          <Text style={s.priceText}>${p.price?.toLocaleString()}<Text style={s.pricePeriod}>/mo</Text></Text>
        </View>
        {boosted ? (
          <View style={s.boostedPill}>
            <Feather name="zap" size={10} color={COLORS.purple} />
            <Text style={s.boostedPillText}>Boosted</Text>
          </View>
        ) : featured ? (
          <View style={[s.boostedPill, { backgroundColor: 'rgba(234,179,8,0.18)', borderColor: 'rgba(234,179,8,0.4)' }]}>
            <Feather name="star" size={10} color={COLORS.gold} />
            <Text style={[s.boostedPillText, { color: COLORS.gold }]}>Featured</Text>
          </View>
        ) : null}
      </Pressable>

      <View style={s.cardBody}>
        <Pressable onPress={() => go('WebHostListingDetail', { listingId: p.id })}>
          <View style={s.titleRow}>
            <Text style={s.title} numberOfLines={1}>{p.title}</Text>
            {verifiedHost ? (
              <View style={s.verifiedBadge}>
                <Feather name="shield" size={10} color={COLORS.green} />
                <Text style={s.verifiedBadgeText}>Verified</Text>
              </View>
            ) : null}
          </View>
          <View style={s.locRow}>
            <Feather name="map-pin" size={11} color={COLORS.coral} />
            <Text style={s.locText} numberOfLines={1}>
              {p.neighborhood ? `${p.neighborhood}, ` : ''}{p.city}
              {p.bedrooms || p.bathrooms ? ` · ${p.bedrooms} bd ${p.bathrooms} ba` : ''}
            </Text>
          </View>
        </Pressable>

        {transitLines.length > 0 ? (
          <View style={s.transitRow}>
            <Feather name="navigation" size={10} color={H.ink4} />
            <View style={s.transitBadges}>
              {transitLines.slice(0, 8).map((line) => (
                <SubwayLineBadge key={line} line={line} size="sm" />
              ))}
              {transitLines.length > 8 ? <Text style={s.transitMore}>+{transitLines.length - 8}</Text> : null}
            </View>
          </View>
        ) : null}

        {ws != null ? (
          <View style={s.walkRow}>
            <View style={[s.walkScore, { borderColor: walkScoreColor(ws) }]}>
              <Text style={[s.walkScoreText, { color: walkScoreColor(ws) }]}>{ws}</Text>
            </View>
            <Text style={s.walkLabel}>{wsLabel || 'Walk Score'}</Text>
          </View>
        ) : null}

        <Pressable
          style={inquiries > 0 ? s.inquiryRow : s.inquiryRowEmpty}
          onPress={() => inquiries > 0 ? go('WebHostInquiries', { listingId: p.id }) : go('WebListingBoost', { listingId: p.id })}
        >
          <Feather name={inquiries > 0 ? 'users' : 'message-square'} size={14} color={inquiries > 0 ? COLORS.coral : H.ink3} />
          <Text style={inquiries > 0 ? s.inquiryRowText : s.inquiryRowTextEmpty}>
            {inquiries > 0
              ? <><Text style={{ color: COLORS.coral, fontWeight: '700' }}>{inquiries} renter{inquiries !== 1 ? 's' : ''}</Text> interested</>
              : <>No inquiries yet — <Text style={{ color: COLORS.coral, fontWeight: '700' }}>Boost to get noticed</Text></>}
          </Text>
          <Feather name="chevron-right" size={14} color={H.ink4} style={{ marginLeft: 'auto' as any }} />
        </Pressable>

        <Pressable style={s.statsBtn} onPress={() => go('WebListingPerformance', { listingId: p.id })}>
          <Feather name="bar-chart-2" size={12} color={COLORS.coral} />
          <Text style={s.statsBtnText}>View Stats</Text>
          <Feather name="chevron-right" size={12} color={H.ink4} style={{ marginLeft: 'auto' as any }} />
        </Pressable>

        <View style={s.chips}>
          <Chip icon="eye">{views} views</Chip>
          <Chip icon="heart" tint={inquiries > 0 ? 'coral' : undefined}>{inquiries} inquiries</Chip>
          {inquiries > 0 ? (
            <Chip icon="trending-up" tint="green">{rate}% rate</Chip>
          ) : (
            <Chip icon="clock">{listedAgo(p)}</Chip>
          )}
          <Chip icon={p.roomType === 'entire' ? 'home' : p.roomType === 'shared_room' ? 'users' : 'key'} tint={p.roomType === 'entire' ? 'purple' : 'blue'}>
            {p.roomType === 'entire' ? 'Entire' : p.roomType === 'shared_room' ? 'Shared' : 'Room'}
          </Chip>
        </View>

        <Pressable style={s.reviewsRow} onPress={() => go('WebHostListingDetail', { listingId: p.id })}>
          <Feather name="star" size={12} color={p.average_rating ? COLORS.gold : H.ink4} />
          <Text style={s.reviewsText}>
            {p.average_rating
              ? `${p.average_rating.toFixed(1)} rating · ${p.review_count || 0} review${(p.review_count || 0) !== 1 ? 's' : ''}`
              : 'No reviews yet'}
          </Text>
          <Feather name="chevron-right" size={12} color={H.ink4} style={{ marginLeft: 'auto' as any }} />
        </Pressable>

        <View style={s.divider} />

        <View style={s.actions}>
          <Pressable style={s.actGhost} onPress={() => go('WebCreateListing', { listingId: p.id })}>
            <Feather name="edit-2" size={11} color={H.ink2} />
            <Text style={s.actGhostText}>Edit</Text>
          </Pressable>
          {status === 'archived' ? (
            <>
              <Pressable style={s.actGhost} onPress={onRestore}>
                <Feather name="rotate-ccw" size={11} color={COLORS.green} />
                <Text style={[s.actGhostText, { color: COLORS.green }]}>Restore</Text>
              </Pressable>
              <Pressable style={s.actIcon} onPress={onDelete} accessibilityLabel="Delete permanently">
                <Feather name="trash-2" size={13} color="#DC2626" />
              </Pressable>
            </>
          ) : status === 'active' ? (
            <>
              <Pressable style={s.actGhost} onPress={() => go('WebHostBrowseRenters', { listingId: p.id })}>
                <Feather name="cpu" size={11} color={COLORS.purple} />
                <Text style={[s.actGhostText, { color: COLORS.purple }]}>π Pi's Picks</Text>
              </Pressable>
              <Pressable style={s.actGhost} onPress={() => go('WebListingBoost', { listingId: p.id })}>
                <Feather name="zap" size={11} color={COLORS.purple} />
                <Text style={[s.actGhostText, { color: COLORS.purple }]}>Boost</Text>
              </Pressable>
              <Pressable style={s.actGhost} onPress={onTogglePause}>
                <Feather name="pause" size={11} color={COLORS.orange} />
                <Text style={[s.actGhostText, { color: COLORS.orange }]}>Pause</Text>
              </Pressable>
              <Pressable style={s.actGhost} onPress={onMarkRented}>
                <Feather name="check" size={11} color={COLORS.green} />
                <Text style={[s.actGhostText, { color: COLORS.green }]}>Rented</Text>
              </Pressable>
            </>
          ) : (
            <>
              <Pressable style={s.actGhost} onPress={onMarkAvailable}>
                <Feather name="refresh-cw" size={11} color={COLORS.green} />
                <Text style={[s.actGhostText, { color: COLORS.green }]}>Available</Text>
              </Pressable>
            </>
          )}
          {status !== 'archived' ? (
            <Pressable style={s.actIcon} onPress={onArchive} accessibilityLabel="Archive">
              <Feather name="archive" size={13} color={COLORS.archived} />
            </Pressable>
          ) : null}
          <View style={{ position: 'relative' as any, marginLeft: 'auto' as any }}>
            <Pressable style={s.actIcon} onPress={onMenu} accessibilityLabel="More actions">
              <Feather name="more-vertical" size={14} color={H.ink2} />
            </Pressable>
            {menuOpen ? (
              <View style={s.menu}>
                <Pressable style={s.menuItem} onPress={() => { onClose(); go('WebHostListingDetail', { listingId: p.id }); }}>
                  <Feather name="external-link" size={13} color={H.ink2} />
                  <Text style={s.menuText}>View details</Text>
                </Pressable>
                <Pressable style={[s.menuItem, { borderTopWidth: 1, borderTopColor: H.lineLight }]} onPress={onDelete}>
                  <Feather name="trash-2" size={13} color="#DC2626" />
                  <Text style={[s.menuText, { color: '#DC2626' }]}>Delete</Text>
                </Pressable>
              </View>
            ) : null}
          </View>
        </View>
      </View>
    </View>
  );
}

function Chip({ icon, children, tint }: { icon: any; children: React.ReactNode; tint?: 'coral' | 'green' | 'purple' | 'blue' }) {
  const map: Record<string, { bg: string; fg: string }> = {
    coral: { bg: 'rgba(255,107,107,0.12)', fg: COLORS.coral },
    green: { bg: 'rgba(34,197,94,0.12)', fg: COLORS.green },
    purple: { bg: 'rgba(168,85,247,0.12)', fg: COLORS.purple },
    blue: { bg: 'rgba(59,130,246,0.12)', fg: COLORS.blue },
  };
  const c = tint ? map[tint] : { bg: H.bg2, fg: H.ink3 };
  return (
    <View style={[s.chip, { backgroundColor: c.bg }]}>
      <Feather name={icon} size={11} color={c.fg} />
      <Text style={[s.chipText, { color: c.fg }]}>{children}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 24 },
  tabs: { flexDirection: 'row', gap: 4, backgroundColor: H.bg, borderRadius: 12, padding: 4, borderWidth: 1, borderColor: H.line, marginBottom: 24, alignSelf: 'flex-start' },
  tab: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8 },
  tabActive: { backgroundColor: H.primaryLight },
  tabText: { fontSize: 13, fontWeight: '600', color: H.ink3 },

  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 20 },
  card: { width: 380, backgroundColor: H.bg, borderRadius: 16, borderWidth: 1, borderColor: H.line, overflow: 'hidden' },
  cardPhoto: { height: 200, position: 'relative' as any },
  photoImg: { width: '100%', height: '100%' },
  photoGradient: { position: 'absolute' as any, left: 0, right: 0, bottom: 0, height: 100 },
  statusBadge: { position: 'absolute' as any, top: 12, left: 12, flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999 },
  statusDot: { width: 5, height: 5, borderRadius: 2.5, backgroundColor: '#fff' },
  statusBadgeText: { fontSize: 10, fontWeight: '800', color: '#fff', letterSpacing: 0.4, textTransform: 'uppercase' as any },
  priceOnPhoto: { position: 'absolute' as any, left: 14, bottom: 12 },
  priceText: { fontSize: 22, fontWeight: '900', color: '#fff' },
  pricePeriod: { fontSize: 13, fontWeight: '600', color: 'rgba(255,255,255,0.85)' },
  boostedPill: { position: 'absolute' as any, top: 12, right: 12, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999, backgroundColor: 'rgba(168,85,247,0.18)', borderWidth: 1, borderColor: 'rgba(168,85,247,0.4)' },
  boostedPillText: { fontSize: 10, fontWeight: '800', color: COLORS.purple, letterSpacing: 0.3 },

  cardBody: { padding: 14, gap: 10 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { flex: 1, fontSize: 15, fontWeight: '800', color: H.ink },
  verifiedBadge: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 6, paddingVertical: 3, borderRadius: 6, backgroundColor: 'rgba(34,197,94,0.12)' },
  verifiedBadgeText: { fontSize: 9, fontWeight: '800', color: COLORS.green, letterSpacing: 0.3 },
  locRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 2 },
  locText: { flex: 1, fontSize: 12, color: H.ink3 },

  transitRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  transitBadges: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 4, alignItems: 'center' },
  transitMore: { fontSize: 11, fontWeight: '700', color: H.ink3, marginLeft: 4 },

  walkRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  walkScore: { width: 30, height: 30, borderRadius: 15, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  walkScoreText: { fontSize: 11, fontWeight: '800' },
  walkLabel: { fontSize: 12, color: H.ink3, fontWeight: '600' },

  inquiryRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 10, backgroundColor: 'rgba(255,107,107,0.08)', borderWidth: 1, borderColor: 'rgba(255,107,107,0.18)' },
  inquiryRowEmpty: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 10, backgroundColor: H.bg2, borderWidth: 1, borderColor: H.line },
  inquiryRowText: { fontSize: 12, color: H.ink2 },
  inquiryRowTextEmpty: { fontSize: 12, color: H.ink3 },

  statsBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 9, borderRadius: 10, borderWidth: 1, borderColor: 'rgba(255,107,107,0.3)', backgroundColor: 'rgba(255,107,107,0.05)' },
  statsBtnText: { fontSize: 12, fontWeight: '700', color: COLORS.coral },

  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999 },
  chipText: { fontSize: 11, fontWeight: '700' },

  reviewsRow: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 4 },
  reviewsText: { fontSize: 12, color: H.ink3, fontWeight: '600' },

  divider: { height: 1, backgroundColor: H.lineLight, marginVertical: 4 },

  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  actGhost: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 8, backgroundColor: H.bg2, borderWidth: 1, borderColor: H.line },
  actGhostText: { fontSize: 11, fontWeight: '700', color: H.ink2 },
  actIcon: { width: 30, height: 30, borderRadius: 8, borderWidth: 1, borderColor: H.line, alignItems: 'center', justifyContent: 'center', backgroundColor: H.bg2 },

  menu: { position: 'absolute' as any, top: 36, right: 0, minWidth: 170, backgroundColor: H.bg, borderRadius: 10, borderWidth: 1, borderColor: H.line, paddingVertical: 4, zIndex: 100, boxShadow: '0 4px 16px rgba(0,0,0,0.08)' as any },
  menuItem: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 10 },
  menuText: { fontSize: 13, color: H.ink, fontWeight: '600' },
});
