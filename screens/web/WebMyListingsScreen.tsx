import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, Pressable, StyleSheet, Platform, ActivityIndicator, Alert } from 'react-native';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { useAuth } from '../../contexts/AuthContext';
import { HostShell, Card, Btn, H1, Sub, H } from './host/_shell';
import { notify } from './_actions';
import { getMyListings, deleteListing, updateListing, mapListingToProperty } from '../../services/listingService';
import { supabase } from '../../lib/supabase';
import { hasVerifiedBadge as planHasVerifiedBadge } from '../../utils/planGates';
import { ListingCard, getStatus, type Status } from './host/_listingCard';
import type { Property, HostPlanType } from '../../types/models';

type Tab = 'all' | Status;

const TAB_LABELS: Record<Tab, string> = {
  all: 'All', active: 'Active', paused: 'Paused', rented: 'Rented', archived: 'Archived',
};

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
  const { user, getHostPlan, canAddListing } = useAuth();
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

  const counts: Record<Tab, number> = useMemo(() => ({
    all: listings.filter(p => getStatus(p) !== 'archived').length,
    active: listings.filter(p => getStatus(p) === 'active').length,
    paused: listings.filter(p => getStatus(p) === 'paused').length,
    rented: listings.filter(p => getStatus(p) === 'rented').length,
    archived: listings.filter(p => getStatus(p) === 'archived').length,
  }), [listings]);
  const tabs: Tab[] = ['all', 'active', 'paused', 'rented', ...(counts.archived > 0 ? ['archived' as Tab] : [])];
  const filtered = listings.filter(p => {
    const st = getStatus(p);
    if (active === 'all') return st !== 'archived';
    return st === active;
  });

  const hostPlan = (getHostPlan?.() as HostPlanType) || 'free';
  const planTier = hostPlan.replace(/^(agent_|company_)/, '');
  const canFeature = planTier === 'business' || planTier === 'enterprise';
  const limitInfo = canAddListing ? canAddListing(counts.active) : { allowed: true, limit: 0 };
  const hasFiniteLimit = !!limitInfo && limitInfo.limit > 0;
  const showLimitBanner = hasFiniteLimit && counts.active >= limitInfo.limit;

  const togglePause = async (p: Property) => {
    setMenuOpenId(null);
    const next = getStatus(p) !== 'paused';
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

  const toggleFeatured = async (p: Property) => {
    if (!canFeature) {
      notify('Featured listings require the Business plan. Upgrade to feature your listings.');
      return;
    }
    try {
      await updateListing(p.id, { is_featured: !(p as any).featured }, user?.id);
      notify((p as any).featured ? 'Removed from featured' : 'Listing featured');
      load();
    } catch (e: any) { notify(`Could not update: ${e?.message || 'unknown error'}`); }
  };

  const handleAddListing = () => {
    if (limitInfo && !limitInfo.allowed) {
      notify(limitInfo.reason || `You've reached your plan's listing limit (${limitInfo.limit}). Upgrade to add more.`);
      go('WebBillingHistory');
      return;
    }
    go('WebCreateListing');
  };

  const verifiedHost = (user as any)?.purchases?.hostVerificationBadge === true || planHasVerifiedBadge(hostPlan);

  return (
    <HostShell activeKey="WebMyListings">
      <View style={s.header}>
        <View>
          <H1>My Listings</H1>
          <Sub style={{ marginTop: 4 }}>{counts.all} listing{counts.all !== 1 ? 's' : ''} · {counts.active} active{hasFiniteLimit ? ` of ${limitInfo.limit}` : ''}</Sub>
        </View>
        <Btn label="Add New Listing" feather="plus" onPress={handleAddListing} />
      </View>

      {showLimitBanner ? (
        <Card style={{ marginBottom: 16, borderColor: '#FCD34D', backgroundColor: '#FFFBEB' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Feather name="alert-triangle" size={18} color="#B45309" />
            <View style={{ flex: 1 }}>
              <Text style={{ color: '#92400E', fontWeight: '700' }}>You&apos;ve hit your active listing limit</Text>
              <Sub style={{ marginTop: 2, color: '#92400E' }}>
                {counts.active} of {limitInfo.limit} active listings used. Upgrade to add more.
              </Sub>
            </View>
            <Btn label="Upgrade" feather="arrow-up-right" size="sm" onPress={() => go('WebBillingHistory')} />
          </View>
        </Card>
      ) : null}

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
          <Text style={{ color: '#B91C1C', fontWeight: '600' }}>Couldn&apos;t load your listings</Text>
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
              canFeature={canFeature}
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
              onToggleFeatured={() => toggleFeatured(p)}
            />
          ))}
        </View>
      )}
    </HostShell>
  );
}

const s = StyleSheet.create({
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 24 },
  tabs: { flexDirection: 'row', gap: 4, backgroundColor: H.bg, borderRadius: 12, padding: 4, borderWidth: 1, borderColor: H.line, marginBottom: 24, alignSelf: 'flex-start' },
  tab: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8 },
  tabActive: { backgroundColor: H.primaryLight },
  tabText: { fontSize: 13, fontWeight: '600', color: H.ink3 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 20 },
});
