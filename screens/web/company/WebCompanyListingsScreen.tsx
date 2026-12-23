import { displayNameOf } from '../../../utils/displayName';
import React, { useCallback, useMemo, useRef, useState } from 'react';
import { View, Text, Pressable, TextInput, ActivityIndicator } from 'react-native';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { CompanyShell, Card, Btn, Badge, H1, H4, Sub, Small, C } from './_shell';
import { useAuth } from '../../../contexts/AuthContext';
import { supabase } from '../../../lib/supabase';
import { getListingViewStats } from '../../../services/listingService';
import { confirmAction, notify } from '../_actions';

type Status = 'vacant' | 'active' | 'filled' | 'paused';
type ListingRow = {
  id: string;
  address: string;
  neighborhood: string;
  price: number;
  bedrooms: number;
  status: Status;
  agentName: string;
  views: number;
  inquiries: number;
};

const STATUS: Record<Status, { variant: 'warning' | 'info' | 'success' | 'neutral'; label: string }> = {
  vacant: { variant: 'warning', label: 'Vacant' },
  active: { variant: 'info', label: 'Active' },
  filled: { variant: 'success', label: 'Filled' },
  paused: { variant: 'neutral', label: 'Paused' },
};

function statusOf(l: any): Status {
  if (l.is_paused) return 'paused';
  if (l.is_rented) return 'filled';
  if (!l.is_active) return 'paused';
  return 'vacant';
}

export default function WebCompanyListingsScreen() {
  const nav = useNavigation<any>();
  const { user } = useAuth();
  const [rows, setRows] = useState<ListingRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | Status>('all');
  const [q, setQ] = useState('');
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const reqRef = useRef(0);

  const load = useCallback(async () => {
    if (!user?.id) { setLoading(false); return; }
    const reqId = ++reqRef.current;
    setLoading(true);
    setErr(null);
    try {
      const { data: listings, error } = await supabase
        .from('listings')
        .select('id, address, neighborhood, price, bedrooms, is_active, is_rented, is_paused, assigned_agent_id, agent:users!listings_assigned_agent_id_fkey(id, display_name)')
        .eq('host_id', user.id)
        .order('created_at', { ascending: false });
      if (error) throw error;

      const list = (listings || []) as any[];
      const ids = list.map(l => l.id);
      const [viewStats, inquiriesRes] = await Promise.all([
        getListingViewStats(ids).catch(() => []),
        ids.length === 0 ? Promise.resolve({ data: [] as any[] }) : supabase
          .from('matches')
          .select('listing_id', { count: undefined })
          .in('listing_id', ids),
      ]);

      const inquiriesByListing = new Map<string, number>();
      for (const m of ((inquiriesRes.data as any[]) || [])) {
        if (!m.listing_id) continue;
        inquiriesByListing.set(m.listing_id, (inquiriesByListing.get(m.listing_id) || 0) + 1);
      }
      const viewsById = new Map<string, number>();
      for (const v of viewStats) viewsById.set(v.listingId, v.totalViews);

      if (reqId !== reqRef.current) return;
      const mapped: ListingRow[] = list.map(l => {
        const a = Array.isArray(l.agent) ? l.agent[0] : l.agent;
        return {
          id: l.id,
          address: l.address || 'Untitled listing',
          neighborhood: l.neighborhood || '',
          price: l.price || 0,
          bedrooms: l.bedrooms || 0,
          status: statusOf(l),
          agentName: a ? displayNameOf(a, 'Unassigned') : 'Unassigned',
          views: viewsById.get(l.id) || 0,
          inquiries: inquiriesByListing.get(l.id) || 0,
        };
      });
      setRows(mapped);
    } catch (e: any) {
      if (reqId === reqRef.current) setErr(e?.message || 'Could not load listings');
    } finally {
      if (reqId === reqRef.current) setLoading(false);
    }
  }, [user?.id]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const counts = useMemo(() => ({
    all: rows.length,
    vacant: rows.filter(r => r.status === 'vacant').length,
    active: rows.filter(r => r.status === 'active').length,
    filled: rows.filter(r => r.status === 'filled').length,
    paused: rows.filter(r => r.status === 'paused').length,
  }), [rows]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return rows.filter(r =>
      (filter === 'all' || r.status === filter) &&
      (!needle || (r.address + ' ' + r.neighborhood + ' ' + r.agentName).toLowerCase().includes(needle))
    );
  }, [rows, filter, q]);

  const onAdd = () => { try { nav.navigate('WebCreateListing' as any); } catch { notify('Open the listing creator'); } };
  const onView = (id: string) => { try { nav.navigate('WebHostListingDetail' as any, { listingId: id }); } catch { /* no-op */ } };
  const onEdit = (id: string) => { try { nav.navigate('WebCreateListing' as any, { listingId: id }); } catch { /* no-op */ } };
  const onDelete = useCallback(async (row: ListingRow) => {
    if (!(await confirmAction(`Delete ${row.address}? This cannot be undone.`))) return;
    setDeletingId(row.id);
    try {
      const { error } = await supabase.from('listings').delete().eq('id', row.id).eq('host_id', user!.id);
      if (error) throw error;
      setRows(curr => curr.filter(x => x.id !== row.id));
    } catch (e: any) {
      setErr(e?.message || 'Failed to delete listing');
    } finally {
      setDeletingId(null);
    }
  }, [user?.id]);

  const FILTERS: Array<'all' | Status> = ['all', 'vacant', 'active', 'filled', 'paused'];

  return (
    <CompanyShell activeKey="WebCompanyListings">
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
        <View>
          <H1>My Listings</H1>
          <Sub style={{ marginTop: 8 }}>{counts.all} unit{counts.all === 1 ? '' : 's'} across the portfolio</Sub>
        </View>
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <Btn label="Refresh" feather="refresh-cw" variant="outline" onPress={load} />
          <Btn label="Add Listing" feather="plus" onPress={onAdd} />
        </View>
      </View>

      {err ? (
        <Card style={{ marginBottom: 16, borderColor: '#FCA5A5', backgroundColor: '#FEF2F2' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Feather name="alert-circle" size={18} color="#B91C1C" />
            <Text style={{ flex: 1, color: '#B91C1C', fontWeight: '600' }}>{err}</Text>
            <Btn label="Try again" feather="refresh-cw" size="sm" onPress={load} />
          </View>
        </Card>
      ) : null}

      <Card style={{ marginBottom: 16, padding: 16 }}>
        <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
          <View style={{ flex: 1, minWidth: 240, position: 'relative' as any }}>
            <Feather name="search" size={14} color={C.ink4} style={{ position: 'absolute' as any, left: 12, top: 13, zIndex: 1 }} />
            <TextInput
              value={q}
              onChangeText={setQ}
              placeholder="Search by address, neighborhood, or agent…"
              placeholderTextColor={C.ink4}
              style={{ paddingHorizontal: 14, paddingLeft: 32, height: 38, borderRadius: 10, borderWidth: 1, borderColor: C.line, fontSize: 14, color: C.ink, ...(({ outlineStyle: 'none' } as any)) }}
            />
          </View>
          <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
            {FILTERS.map((f) => {
              const isActive = filter === f;
              return (
                <Pressable key={f} onPress={() => setFilter(f)} style={{
                  paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8,
                  backgroundColor: isActive ? C.ink : C.bg, borderWidth: 1, borderColor: isActive ? C.ink : C.line,
                }}>
                  <Text style={{ fontSize: 12, fontWeight: '700', color: isActive ? '#fff' : C.ink2, textTransform: 'capitalize' }}>{f} ({counts[f]})</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      </Card>

      <Card style={{ padding: 0, overflow: 'hidden' }}>
        <View style={{ flexDirection: 'row', paddingVertical: 12, paddingHorizontal: 16, backgroundColor: C.bg2 }}>
          {[
            { l: 'PROPERTY', f: 3 },
            { l: 'AGENT', f: 1.4 },
            { l: 'PRICE', f: 1 },
            { l: 'STATUS', f: 1 },
            { l: 'VIEWS', f: 0.8 },
            { l: 'INQUIRIES', f: 1 },
            { l: 'ACTIONS', f: 1.6 },
          ].map((h) => (
            <Text key={h.l} style={{ flex: h.f, fontSize: 11, fontWeight: '700', color: C.ink3, letterSpacing: 0.6 }}>{h.l}</Text>
          ))}
        </View>
        {loading && rows.length === 0 ? (
          <View style={{ padding: 60, alignItems: 'center' }}><ActivityIndicator color={C.primary} /></View>
        ) : rows.length === 0 ? (
          <View style={{ padding: 40, alignItems: 'center', gap: 10 }}>
            <Feather name="home" size={28} color={C.ink4} />
            <H4>No listings yet</H4>
            <Small style={{ textAlign: 'center', maxWidth: 360 }}>Add your first listing to start receiving inquiries from groups and renters.</Small>
            <Btn label="Add Listing" feather="plus" onPress={onAdd} />
          </View>
        ) : filtered.length === 0 ? (
          <View style={{ padding: 32, alignItems: 'center' }}>
            <Sub>No listings match your filters.</Sub>
          </View>
        ) : filtered.map((l) => (
          <View key={l.id} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 14, paddingHorizontal: 16, borderTopWidth: 1, borderTopColor: C.lineLight }}>
            <View style={{ flex: 3, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <View style={{ width: 38, height: 38, borderRadius: 10, backgroundColor: C.bg2, alignItems: 'center', justifyContent: 'center' }}>
                <Feather name="home" size={18} color={C.ink2} />
              </View>
              <View style={{ flex: 1 }}>
                <H4 numberOfLines={1}>{l.address}</H4>
                <Small numberOfLines={1}>{l.neighborhood}{l.bedrooms ? ` · ${l.bedrooms} BR` : ''}</Small>
              </View>
            </View>
            <Text style={{ flex: 1.4, fontSize: 13, color: C.ink2 }} numberOfLines={1}>{l.agentName}</Text>
            <Text style={{ flex: 1, fontSize: 14, fontWeight: '700', color: C.primary }}>${l.price.toLocaleString()}<Text style={{ color: C.ink3, fontSize: 11, fontWeight: '500' }}>/mo</Text></Text>
            <View style={{ flex: 1 }}><Badge variant={STATUS[l.status].variant}>{STATUS[l.status].label}</Badge></View>
            <Text style={{ flex: 0.8, fontSize: 13, color: C.ink2 }}>{l.views}</Text>
            <Text style={{ flex: 1, fontSize: 13, fontWeight: '600', color: C.ink2 }}>{l.inquiries}</Text>
            <View style={{ flex: 1.6, flexDirection: 'row', gap: 6 }}>
              <Btn label="View" size="sm" variant="ghost" onPress={() => onView(l.id)} />
              <Btn label="Edit" size="sm" variant="ghost" onPress={() => onEdit(l.id)} />
              <Btn label={deletingId === l.id ? '…' : 'Delete'} size="sm" variant="ghost" onPress={() => onDelete(l)} />
            </View>
          </View>
        ))}
      </Card>
    </CompanyShell>
  );
}
