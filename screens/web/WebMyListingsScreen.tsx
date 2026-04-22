import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, Pressable, StyleSheet, Platform, ActivityIndicator, Image, Alert } from 'react-native';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { useAuth } from '../../contexts/AuthContext';
import { HostShell, Card, Btn, Badge, H1, Sub, H } from './host/_shell';
import { notify } from './_actions';
import { getMyListings, deleteListing, updateListing } from '../../services/listingService';
import { supabase } from '../../lib/supabase';

interface Row {
  id: string;
  title: string;
  bedrooms: number;
  bathrooms: number;
  address: string;
  rent: number;
  status: 'Active' | 'Draft' | 'Paused' | 'Rented';
  views: number;
  inquiries: number;
  updatedAt: string;
  photo?: string;
}

const TABS: Row['status'][] = ['Active', 'Draft', 'Paused', 'Rented'];
type Tab = 'All' | Row['status'];

function timeAgo(iso: string): string {
  const ms = Date.now() - new Date(iso).getTime();
  const m = Math.floor(ms / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d}d ago`;
  return new Date(iso).toLocaleDateString();
}

function statusOf(l: any): Row['status'] {
  if (l.is_rented) return 'Rented';
  if (l.is_paused) return 'Paused';
  if (l.is_active === false) return 'Draft';
  return 'Active';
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
  const { user } = useAuth();
  const [active, setActive] = useState<Tab>('All');
  const [rows, setRows] = useState<Row[]>([]);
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
      let viewsById: Record<string, number> = {};
      let inquiriesById: Record<string, number> = {};
      if (ids.length > 0) {
        const { data: events, error: evErr } = await supabase
          .from('listing_events')
          .select('listing_id, event_type')
          .in('listing_id', ids);
        if (evErr) console.warn('[WebMyListings] listing_events failed', evErr.message);
        for (const e of events || []) {
          if (e.event_type === 'view') viewsById[e.listing_id] = (viewsById[e.listing_id] || 0) + 1;
          if (e.event_type === 'inquiry') inquiriesById[e.listing_id] = (inquiriesById[e.listing_id] || 0) + 1;
        }
      }
      if (myReq !== reqIdRef.current) return;
      const mapped: Row[] = (list || []).map((l: any) => ({
        id: l.id,
        title: l.title || 'Untitled',
        bedrooms: l.bedrooms || 0,
        bathrooms: l.bathrooms || 0,
        address: l.address || [l.neighborhood, l.city].filter(Boolean).join(', '),
        rent: l.rent || 0,
        status: statusOf(l),
        views: viewsById[l.id] || 0,
        inquiries: inquiriesById[l.id] || 0,
        updatedAt: l.updated_at || l.created_at,
        photo: l.photos?.[0],
      }));
      setRows(mapped);
    } catch (e: any) {
      console.warn('[WebMyListings] load failed', e?.message || e);
      if (myReq === reqIdRef.current) setError(e?.message || 'Could not load listings');
    } finally {
      if (myReq === reqIdRef.current) setLoading(false);
    }
  }, [user?.id]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  useEffect(() => {
    if (!user?.id) return;
    const channel = supabase
      .channel(`my-listings-${user.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'listings', filter: `host_id=eq.${user.id}` }, () => load())
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [user?.id, load]);

  const filtered = active === 'All' ? rows : rows.filter((r) => r.status === active);

  const togglePause = async (r: Row) => {
    setMenuOpenId(null);
    const next = r.status === 'Paused' ? false : true;
    try {
      await updateListing(r.id, { is_paused: next }, user?.id);
      notify(next ? 'Listing paused' : 'Listing resumed');
      load();
    } catch (e: any) {
      notify(`Could not update: ${e?.message || 'unknown error'}`);
    }
  };

  const markRented = async (r: Row) => {
    setMenuOpenId(null);
    try {
      await updateListing(r.id, { is_rented: true, rented_date: new Date().toISOString() }, user?.id);
      notify('Marked as rented');
      load();
    } catch (e: any) {
      notify(`Could not update: ${e?.message || 'unknown error'}`);
    }
  };

  const remove = async (r: Row) => {
    setMenuOpenId(null);
    if (!user?.id) { notify('You must be signed in to delete listings'); return; }
    if (!(await confirmAction(`Delete "${r.title}"? This cannot be undone.`))) return;
    try {
      await deleteListing(r.id, user.id);
      notify('Listing deleted');
      load();
    } catch (e: any) {
      notify(`Could not delete: ${e?.message || 'unknown error'}`);
    }
  };

  return (
    <HostShell activeKey="WebMyListings">
      <View style={s.header}>
        <H1>My Listings</H1>
        <Btn label="Add New Listing" feather="plus" onPress={() => go('WebCreateListing')} />
      </View>

      <View style={s.toolbar}>
        <View style={s.tabs}>
          {(['All', ...TABS] as Tab[]).map((t) => {
            const count = t === 'All' ? rows.length : rows.filter((r) => r.status === t).length;
            return (
              <Pressable key={t} onPress={() => setActive(t)} style={[s.tab, active === t && s.tabActive]}>
                <Text style={[s.tabText, active === t && { color: H.primaryDark }]}>{t}{count > 0 ? ` (${count})` : ''}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {error ? (
        <Card style={{ marginBottom: 16, borderColor: '#FCA5A5', backgroundColor: '#FEF2F2' }}>
          <Text style={{ color: '#B91C1C', fontWeight: '600' }}>Couldn’t load your listings</Text>
          <Sub style={{ marginTop: 4 }}>{error}</Sub>
          <View style={{ marginTop: 12, alignSelf: 'flex-start' }}>
            <Btn label="Try again" feather="refresh-cw" size="sm" onPress={load} />
          </View>
        </Card>
      ) : null}

      {loading ? (
        <Card><ActivityIndicator color={H.primary} /></Card>
      ) : rows.length === 0 ? (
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
          <Sub style={{ textAlign: 'center', paddingVertical: 16 }}>No {active.toLowerCase()} listings.</Sub>
        </Card>
      ) : (
        <Card style={{ padding: 0 }}>
          <View style={[s.row, s.headRow]}>
            <Text style={[s.cell, s.cellHead, { flex: 3 }]}>Listing</Text>
            <Text style={[s.cell, s.cellHead, { flex: 1.5 }]}>Address</Text>
            <Text style={[s.cell, s.cellHead, { flex: 1 }]}>Price</Text>
            <Text style={[s.cell, s.cellHead, { flex: 1 }]}>Status</Text>
            <Text style={[s.cell, s.cellHead, { flex: 0.6 }]}>Views</Text>
            <Text style={[s.cell, s.cellHead, { flex: 0.8 }]}>Inquiries</Text>
            <Text style={[s.cell, s.cellHead, { flex: 1.2 }]}>Last Updated</Text>
            <Text style={[s.cell, s.cellHead, { flex: 1.8, textAlign: 'center' }]}>Actions</Text>
          </View>
          {filtered.map((r) => {
            const variant: 'success' | 'warning' | 'info' | 'neutral' =
              r.status === 'Active' ? 'success' :
              r.status === 'Paused' ? 'warning' :
              r.status === 'Rented' ? 'neutral' : 'info';
            return (
              <View key={r.id} style={s.row}>
                <Pressable style={[s.cell, { flex: 3, flexDirection: 'row', alignItems: 'center', gap: 12 }]} onPress={() => go('WebHostListingDetail', { listingId: r.id })}>
                  {r.photo ? (
                    <Image source={{ uri: r.photo }} style={s.thumb} resizeMode="cover" />
                  ) : (
                    <View style={[s.thumb, { backgroundColor: H.bg2, alignItems: 'center', justifyContent: 'center' }]}>
                      <Feather name="home" size={18} color={H.ink4} />
                    </View>
                  )}
                  <View style={{ flexShrink: 1 }}>
                    <Text numberOfLines={1} style={{ fontSize: 13, fontWeight: '700', color: H.ink }}>{r.title}</Text>
                    <Text style={{ fontSize: 12, color: H.ink4, marginTop: 2 }}>{r.bedrooms} bed · {r.bathrooms} bath</Text>
                  </View>
                </Pressable>
                <Text numberOfLines={1} style={[s.cell, { flex: 1.5, color: H.ink2, fontSize: 13 }]}>{r.address || '—'}</Text>
                <Text style={[s.cell, { flex: 1, fontWeight: '700', color: H.ink, fontSize: 14 }]}>${r.rent.toLocaleString()}</Text>
                <View style={[s.cell, { flex: 1 }]}>
                  <Badge variant={variant}>{r.status}</Badge>
                </View>
                <Text style={[s.cell, { flex: 0.6, fontSize: 13, color: H.ink2 }]}>{r.views}</Text>
                <Text style={[s.cell, { flex: 0.8, fontSize: 13, color: H.ink2 }]}>{r.inquiries}</Text>
                <Text style={[s.cell, { flex: 1.2, fontSize: 12, color: H.ink4 }]}>{timeAgo(r.updatedAt)}</Text>
                <View style={[s.cell, { flex: 1.8, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 2, position: 'relative' as any }]}>
                  <Btn label="Edit" size="sm" variant="ghost" onPress={() => go('WebCreateListing', { listingId: r.id })} />
                  {r.status !== 'Rented' ? (
                    <Pressable
                      onPress={() => togglePause(r)}
                      style={s.iconAction}
                      accessibilityLabel={r.status === 'Paused' ? 'Resume listing' : 'Pause listing'}
                    >
                      <Feather name={r.status === 'Paused' ? 'play' : 'pause'} size={15} color={r.status === 'Paused' ? '#3ECF8E' : H.ink2} />
                    </Pressable>
                  ) : null}
                  <Pressable
                    onPress={() => go('WebListingBoost', { listingId: r.id })}
                    style={s.iconAction}
                    accessibilityLabel="Boost listing"
                  >
                    <Feather name="zap" size={15} color="#F59E0B" />
                  </Pressable>
                  <Pressable
                    onPress={() => setMenuOpenId(menuOpenId === r.id ? null : r.id)}
                    style={s.iconAction}
                    accessibilityLabel="More actions"
                  >
                    <Feather name="more-vertical" size={16} color={H.ink2} />
                  </Pressable>
                  {menuOpenId === r.id ? (
                    <View style={s.menu}>
                      <Pressable style={s.menuItem} onPress={() => { setMenuOpenId(null); go('WebHostListingDetail', { listingId: r.id }); }}>
                        <Feather name="external-link" size={14} color={H.ink2} />
                        <Text style={s.menuText}>View details</Text>
                      </Pressable>
                      <Pressable style={s.menuItem} onPress={() => { setMenuOpenId(null); go('WebListingBoost', { listingId: r.id }); }}>
                        <Feather name="zap" size={14} color={H.ink2} />
                        <Text style={s.menuText}>Boost listing</Text>
                      </Pressable>
                      {r.status !== 'Rented' ? (
                        <Pressable style={s.menuItem} onPress={() => togglePause(r)}>
                          <Feather name={r.status === 'Paused' ? 'play' : 'pause'} size={14} color={H.ink2} />
                          <Text style={s.menuText}>{r.status === 'Paused' ? 'Resume' : 'Pause'}</Text>
                        </Pressable>
                      ) : null}
                      {r.status !== 'Rented' ? (
                        <Pressable style={s.menuItem} onPress={() => markRented(r)}>
                          <Feather name="check-circle" size={14} color={H.ink2} />
                          <Text style={s.menuText}>Mark as rented</Text>
                        </Pressable>
                      ) : null}
                      <Pressable style={[s.menuItem, { borderTopWidth: 1, borderTopColor: H.lineLight }]} onPress={() => remove(r)}>
                        <Feather name="trash-2" size={14} color="#DC2626" />
                        <Text style={[s.menuText, { color: '#DC2626' }]}>Delete</Text>
                      </Pressable>
                    </View>
                  ) : null}
                </View>
              </View>
            );
          })}
        </Card>
      )}
    </HostShell>
  );
}

const s = StyleSheet.create({
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 32 },
  toolbar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 },
  tabs: { flexDirection: 'row', gap: 4, backgroundColor: H.bg, borderRadius: 12, padding: 4, borderWidth: 1, borderColor: H.line },
  tab: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8 },
  tabActive: { backgroundColor: H.primaryLight },
  tabText: { fontSize: 13, fontWeight: '600', color: H.ink3 },
  iconBtn: { width: 36, height: 36, borderRadius: 8, borderWidth: 1, borderColor: H.line, alignItems: 'center', justifyContent: 'center', backgroundColor: H.bg },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: H.lineLight },
  headRow: { backgroundColor: H.bg2, borderTopLeftRadius: 16, borderTopRightRadius: 16, paddingVertical: 12 },
  cell: { paddingHorizontal: 6 },
  cellHead: { fontSize: 11, fontWeight: '700', letterSpacing: 0.4, color: H.ink3, textTransform: 'uppercase' as any },
  thumb: { width: 48, height: 48, borderRadius: 10 },
  iconAction: { paddingHorizontal: 7, paddingVertical: 6, borderRadius: 8 },
  menu: {
    position: 'absolute' as any, top: 32, right: 0, minWidth: 180,
    backgroundColor: H.bg, borderRadius: 10, borderWidth: 1, borderColor: H.line,
    paddingVertical: 4, zIndex: 100,
    boxShadow: '0 4px 16px rgba(0,0,0,0.08)' as any,
  },
  menuItem: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 10 },
  menuText: { fontSize: 13, color: H.ink, fontWeight: '600' },
});
