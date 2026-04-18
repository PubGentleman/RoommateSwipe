import React, { useCallback, useMemo, useRef, useState } from 'react';
import { View, Text, ActivityIndicator } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { CompanyShell, Card, Btn, H1, H3, H4, Sub, Small, ProgressBar, Avatar, C } from './_shell';
import { useAuth } from '../../../contexts/AuthContext';
import { supabase } from '../../../lib/supabase';
import { getCompanyAgents, getListingViewStats, getAgentStats } from '../../../services/listingService';

type Listing = { id: string; address: string; neighborhood: string | null; created_at: string; rented_at?: string | null; is_active?: boolean; is_rented?: boolean; is_paused?: boolean };
type Placement = { id: string; agent_id: string; listing_id: string; placement_fee_cents: number; placed_at: string };

const PALETTE = ['#FF6B6B', '#4ECDC4', '#FFA500', '#A855F7', '#5B7FFF', '#3ECF8E', '#FFB366', '#6C9AD1'];
function colorFor(seed: string) { let h = 0; for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0; return PALETTE[h % PALETTE.length]; }
function initialsOf(name?: string | null) { if (!name) return '?'; return name.trim().split(/\s+/).slice(0, 2).map(p => p[0]?.toUpperCase() || '').join('') || '?'; }
function monthKey(d: Date) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; }
function monthLabel(d: Date) { return d.toLocaleDateString([], { month: 'short' }); }

function StatCard({ value, label, sub, color }: { value: string; label: string; sub?: string; color?: string }) {
  return (
    <View style={{ flex: 1, padding: 20, backgroundColor: C.bg, borderRadius: 14, borderWidth: 1, borderColor: C.line }}>
      <Text style={{ fontSize: 28, fontWeight: '800', color: color || C.ink, letterSpacing: -0.5 }}>{value}</Text>
      <Text style={{ fontSize: 12, color: C.ink3, marginTop: 6, fontWeight: '600' }}>{label}</Text>
      {sub ? <Small style={{ marginTop: 2 }}>{sub}</Small> : null}
    </View>
  );
}

function StatusDonut({ vacant, active, filled, paused }: { vacant: number; active: number; filled: number; paused: number }) {
  const total = vacant + active + filled + paused;
  const items = [
    { label: 'Vacant', value: vacant, color: C.warning },
    { label: 'Active inquiries', value: active, color: C.info },
    { label: 'Filled', value: filled, color: C.success },
    { label: 'Paused', value: paused, color: C.ink4 },
  ];
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 24 }}>
      <View style={{ width: 160, height: 160, borderRadius: 80, borderWidth: 28, borderColor: filled > 0 ? C.success : C.line, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ fontSize: 22, fontWeight: '800', color: C.ink }}>{total}</Text>
        <Small>Listings</Small>
      </View>
      <View style={{ flex: 1, gap: 10 }}>
        {items.map(s => (
          <View key={s.label} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <View style={{ width: 12, height: 12, borderRadius: 3, backgroundColor: s.color }} />
            <Text style={{ flex: 1, fontSize: 13, color: C.ink2, fontWeight: '600' }}>{s.label}</Text>
            <Text style={{ fontSize: 13, color: C.ink, fontWeight: '700' }}>{total ? Math.round((s.value / total) * 100) : 0}%</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

export default function WebCompanyAnalyticsScreen() {
  const { user } = useAuth();
  const [listings, setListings] = useState<Listing[]>([]);
  const [placements, setPlacements] = useState<Placement[]>([]);
  const [agents, setAgents] = useState<{ id: string; full_name: string; avatar_url?: string }[]>([]);
  const [agentStats, setAgentStats] = useState<{ agentId: string; agentName: string; activeListings: number; pendingBookings: number; confirmedBookings: number }[]>([]);
  const [viewsByMonth, setViewsByMonth] = useState<Array<{ key: string; label: string; count: number }>>([]);
  const [topListings, setTopListings] = useState<Array<{ id: string; name: string; loc: string; views: number; inquiries: number }>>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const reqRef = useRef(0);

  const load = useCallback(async () => {
    if (!user?.id) { setLoading(false); return; }
    const reqId = ++reqRef.current;
    setLoading(true); setErr(null);
    try {
      const yearStart = new Date(new Date().getFullYear(), 0, 1).toISOString();
      const sixMonthsAgo = new Date(); sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 5); sixMonthsAgo.setDate(1); sixMonthsAgo.setHours(0, 0, 0, 0);

      const [listingsRes, agentsList, stats] = await Promise.all([
        supabase.from('listings').select('id, address, neighborhood, created_at, rented_at, is_active, is_rented, is_paused').eq('host_id', user.id),
        getCompanyAgents(user.id).catch(() => []),
        getAgentStats(user.id).catch(() => []),
      ]);
      const allListings = ((listingsRes.data as Listing[]) || []);
      const listingIds = allListings.map(l => l.id);

      const [placementsRes, viewsRes, inquiriesRes, viewStatsArr] = await Promise.all([
        listingIds.length === 0 ? Promise.resolve({ data: [] as Placement[] }) :
          supabase.from('agent_placements').select('id, agent_id, listing_id, placement_fee_cents, placed_at').in('listing_id', listingIds).gte('placed_at', yearStart),
        listingIds.length === 0 ? Promise.resolve({ data: [] as any[] }) :
          supabase.from('listing_views').select('listing_id, view_date').in('listing_id', listingIds).gte('view_date', sixMonthsAgo.toISOString()),
        listingIds.length === 0 ? Promise.resolve({ data: [] as any[] }) :
          supabase.from('matches').select('listing_id').in('listing_id', listingIds),
        getListingViewStats(listingIds).catch(() => []),
      ]);

      if (reqId !== reqRef.current) return;

      const placementsList = ((placementsRes.data as Placement[]) || []);
      const viewsRows = ((viewsRes.data as any[]) || []);
      const inquiryRows = ((inquiriesRes.data as any[]) || []);

      // Monthly views aggregation (last 6 months including current)
      const months: Array<{ key: string; label: string; count: number }> = [];
      const cursor = new Date(sixMonthsAgo);
      for (let i = 0; i < 6; i++) {
        const d = new Date(cursor); d.setMonth(d.getMonth() + i);
        months.push({ key: monthKey(d), label: monthLabel(d), count: 0 });
      }
      for (const v of viewsRows) {
        if (!v.view_date) continue;
        const d = new Date(v.view_date);
        const k = monthKey(d);
        const m = months.find(x => x.key === k);
        if (m) m.count += 1;
      }

      // Top listings: combine view stats + inquiry counts
      const inqByListing = new Map<string, number>();
      for (const row of inquiryRows) {
        if (!row.listing_id) continue;
        inqByListing.set(row.listing_id, (inqByListing.get(row.listing_id) || 0) + 1);
      }
      const viewsById = new Map<string, number>();
      for (const v of viewStatsArr) viewsById.set(v.listingId, v.totalViews);
      const top = allListings
        .map(l => ({ id: l.id, name: l.address || 'Listing', loc: l.neighborhood || '—', views: viewsById.get(l.id) || 0, inquiries: inqByListing.get(l.id) || 0 }))
        .sort((a, b) => b.views - a.views)
        .slice(0, 5);

      setListings(allListings);
      setPlacements(placementsList);
      setAgents(agentsList);
      setAgentStats(stats);
      setViewsByMonth(months);
      setTopListings(top);
    } catch (e: any) {
      if (reqId === reqRef.current) setErr(e?.message || 'Could not load analytics');
    } finally {
      if (reqId === reqRef.current) setLoading(false);
    }
  }, [user?.id]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const placementsYTD = placements.length;
  const commissionThisQuarter = useMemo(() => {
    const now = new Date();
    const qStart = new Date(now.getFullYear(), Math.floor(now.getMonth() / 3) * 3, 1);
    return placements
      .filter(p => new Date(p.placed_at) >= qStart)
      .reduce((s, p) => s + (p.placement_fee_cents || 0), 0);
  }, [placements]);
  const avgTimeToFillDays = useMemo(() => {
    const filled = listings.filter(l => l.rented_at && l.created_at);
    if (filled.length === 0) return 0;
    const days = filled.map(l => Math.max(0, Math.floor((new Date(l.rented_at!).getTime() - new Date(l.created_at).getTime()) / 86400000)));
    return Math.round(days.reduce((a, b) => a + b, 0) / days.length);
  }, [listings]);
  const totalViews = useMemo(() => viewsByMonth.reduce((s, m) => s + m.count, 0), [viewsByMonth]);
  const peakViews = useMemo(() => Math.max(1, ...viewsByMonth.map(m => m.count)), [viewsByMonth]);

  const statusBuckets = useMemo(() => {
    const filledThisYear = placements.length;
    const paused = listings.filter(l => l.is_paused).length;
    const filled = listings.filter(l => l.is_rented).length;
    const active = listings.filter(l => !l.is_rented && !l.is_paused && (l.is_active ?? true)).length;
    const inquiriesByListing = new Map<string, number>();
    for (const t of topListings) inquiriesByListing.set(t.id, t.inquiries);
    const activeWithInquiries = listings.filter(l => !l.is_rented && !l.is_paused && (inquiriesByListing.get(l.id) || 0) > 0).length;
    const vacant = Math.max(0, active - activeWithInquiries);
    return { vacant, active: activeWithInquiries, filled: Math.max(filled, filledThisYear === 0 ? 0 : 0), paused };
  }, [listings, placements.length, topListings]);

  // Agent performance: per agent, count placements + average time to fill + conversion (placements/active)
  const agentPerf = useMemo(() => {
    const byAgent = new Map<string, { placements: number; days: number[] }>();
    const listingsById = new Map(listings.map(l => [l.id, l]));
    for (const p of placements) {
      const cur = byAgent.get(p.agent_id) || { placements: 0, days: [] };
      cur.placements += 1;
      const li = listingsById.get(p.listing_id);
      if (li?.created_at) {
        cur.days.push(Math.max(0, Math.floor((new Date(p.placed_at).getTime() - new Date(li.created_at).getTime()) / 86400000)));
      }
      byAgent.set(p.agent_id, cur);
    }
    return agents
      .map(a => {
        const v = byAgent.get(a.id) || { placements: 0, days: [] };
        const stat = agentStats.find(s => s.agentId === a.id);
        const totalAssigned = (stat?.activeListings || 0) + (stat?.pendingBookings || 0) + (stat?.confirmedBookings || 0);
        const conv = totalAssigned > 0 ? Math.round(((stat?.confirmedBookings || v.placements) / totalAssigned) * 100) : 0;
        const avg = v.days.length ? Math.round(v.days.reduce((a, b) => a + b, 0) / v.days.length) : null;
        return { id: a.id, name: a.full_name, placements: v.placements, avg, conv };
      })
      .sort((a, b) => b.placements - a.placements);
  }, [agents, agentStats, placements, listings]);

  const neighborhoodDemand = useMemo(() => {
    const listingsById = new Map(listings.map(l => [l.id, l]));
    const counts = new Map<string, number>();
    for (const p of placements) {
      const li = listingsById.get(p.listing_id);
      const n = li?.neighborhood || 'Other';
      counts.set(n, (counts.get(n) || 0) + 1);
    }
    const arr = Array.from(counts.entries()).map(([name, placementsCt]) => ({ name, placements: placementsCt }));
    arr.sort((a, b) => b.placements - a.placements);
    const top5 = arr.slice(0, 5);
    const max = Math.max(1, ...top5.map(x => x.placements));
    return top5.map(x => ({ ...x, pct: Math.round((x.placements / max) * 100) }));
  }, [placements, listings]);

  if (!user?.id) {
    return (
      <CompanyShell activeKey="WebCompanyAnalytics">
        <View style={{ padding: 40, alignItems: 'center', gap: 10 }}>
          <Feather name="lock" size={26} color={C.ink3} />
          <H4>Sign in to view analytics</H4>
        </View>
      </CompanyShell>
    );
  }

  return (
    <CompanyShell activeKey="WebCompanyAnalytics">
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
        <View>
          <H1>Analytics</H1>
          <Sub style={{ marginTop: 8 }}>Performance metrics across your portfolio</Sub>
        </View>
        <Btn label="Refresh" feather="refresh-cw" variant="outline" onPress={load} />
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

      {loading && listings.length === 0 ? (
        <Card style={{ padding: 60, alignItems: 'center' }}><ActivityIndicator color={C.primary} /></Card>
      ) : (
        <>
          <View style={{ flexDirection: 'row', gap: 16, marginBottom: 24 }}>
            <StatCard value={String(placementsYTD)} label="Placements (YTD)" sub={placementsYTD === 0 ? 'No placements recorded yet' : `${placementsYTD} group${placementsYTD === 1 ? '' : 's'} placed`} color={C.successDark} />
            <StatCard value={`$${(commissionThisQuarter / 100).toLocaleString(undefined, { maximumFractionDigits: 0 })}`} label="Commission (This Quarter)" sub="placement fees" />
            <StatCard value={avgTimeToFillDays > 0 ? `${avgTimeToFillDays}d` : '—'} label="Avg. Time to Fill" sub={avgTimeToFillDays > 0 ? 'across filled listings' : 'no filled listings yet'} color={C.info} />
            <StatCard value={String(listings.length)} label="Total Listings" sub={`${listings.filter(l => !l.is_rented && !l.is_paused && (l.is_active ?? true)).length} active`} color={C.warning} />
          </View>

          <Card style={{ marginBottom: 24 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 16 }}>
              <View>
                <H3>Listing Views (Last 6 Months)</H3>
                <Small>Across {listings.length} listing{listings.length === 1 ? '' : 's'}</Small>
              </View>
              <Text style={{ fontSize: 22, fontWeight: '800', color: C.ink }}>{totalViews.toLocaleString()}</Text>
            </View>
            {totalViews === 0 ? (
              <View style={{ padding: 40, alignItems: 'center', gap: 10 }}>
                <Feather name="bar-chart-2" size={26} color={C.ink4} />
                <Sub>No views recorded in the last 6 months.</Sub>
              </View>
            ) : (
              <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 12, paddingVertical: 8, height: 200 }}>
                {viewsByMonth.map((mo, i) => {
                  const isHi = i === viewsByMonth.length - 1;
                  return (
                    <View key={mo.key} style={{ flex: 1, alignItems: 'center' }}>
                      <View style={{ width: '70%' as any, height: Math.max(2, (mo.count / peakViews) * 170), backgroundColor: isHi ? C.success : C.successLight, borderRadius: 6 }} />
                      <Text style={{ marginTop: 8, fontSize: 11, color: isHi ? C.successDark : C.ink4, fontWeight: isHi ? '700' : '500' }}>{mo.label}</Text>
                      <Small>{mo.count}</Small>
                    </View>
                  );
                })}
              </View>
            )}
          </Card>

          <View style={{ flexDirection: 'row', gap: 24, marginBottom: 24 }}>
            <Card style={{ flex: 1 }}>
              <H3 style={{ marginBottom: 14 }}>Top Performing Listings</H3>
              {topListings.length === 0 ? (
                <View style={{ padding: 24, alignItems: 'center', gap: 8 }}>
                  <Feather name="home" size={22} color={C.ink4} />
                  <Sub>No listing activity yet.</Sub>
                </View>
              ) : topListings.map((l, i) => (
                <View key={l.id} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 12, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: C.lineLight }}>
                  <Text style={{ width: 24, fontSize: 14, fontWeight: '800', color: i === 0 ? C.warning : C.ink3 }}>{i + 1}</Text>
                  <View style={{ flex: 1 }}>
                    <H4 numberOfLines={1}>{l.name}</H4>
                    <Small>{l.loc}</Small>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={{ fontSize: 13, fontWeight: '700', color: C.ink }}>{l.views} <Text style={{ fontSize: 11, color: C.ink3, fontWeight: '500' }}>views</Text></Text>
                    <Small>{l.inquiries} inquir{l.inquiries === 1 ? 'y' : 'ies'}</Small>
                  </View>
                </View>
              ))}
            </Card>
            <Card style={{ flex: 1 }}>
              <H3 style={{ marginBottom: 14 }}>Portfolio Status</H3>
              <StatusDonut vacant={statusBuckets.vacant} active={statusBuckets.active} filled={listings.filter(l => l.is_rented).length} paused={statusBuckets.paused} />
            </Card>
          </View>

          <Card style={{ marginBottom: 24 }}>
            <H3 style={{ marginBottom: 14 }}>Agent Performance</H3>
            <View style={{ flexDirection: 'row', paddingVertical: 12, paddingHorizontal: 8, backgroundColor: C.bg2, borderRadius: 8 }}>
              {[
                { l: 'AGENT', f: 2 },
                { l: 'PLACEMENTS', f: 1 },
                { l: 'AVG TIME TO FILL', f: 1.2 },
                { l: 'CONVERSION', f: 1 },
              ].map((h) => (
                <Text key={h.l} style={{ flex: h.f, fontSize: 11, fontWeight: '700', color: C.ink3, letterSpacing: 0.6 }}>{h.l}</Text>
              ))}
            </View>
            {agentPerf.length === 0 ? (
              <View style={{ padding: 24, alignItems: 'center', gap: 8 }}>
                <Feather name="users" size={22} color={C.ink4} />
                <Sub>No agents on your team yet.</Sub>
              </View>
            ) : agentPerf.map((a) => (
              <View key={a.id} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 12, paddingHorizontal: 8, borderTopWidth: 1, borderTopColor: C.lineLight }}>
                <View style={{ flex: 2, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <Avatar initials={initialsOf(a.name)} color={colorFor(a.id)} />
                  <Text style={{ fontSize: 14, fontWeight: '600', color: C.ink }}>{a.name}</Text>
                </View>
                <Text style={{ flex: 1, fontSize: 14, fontWeight: '700', color: C.ink }}>{a.placements}</Text>
                <Text style={{ flex: 1.2, fontSize: 13, color: C.ink2 }}>{a.avg !== null ? `${a.avg}d` : '—'}</Text>
                <Text style={{ flex: 1, fontSize: 13, color: a.conv > 0 ? C.successDark : C.ink3, fontWeight: '700' }}>{a.conv}%</Text>
              </View>
            ))}
          </Card>

          <Card>
            <H3 style={{ marginBottom: 14 }}>Neighborhood Demand</H3>
            {neighborhoodDemand.length === 0 ? (
              <View style={{ padding: 24, alignItems: 'center', gap: 8 }}>
                <Feather name="map" size={22} color={C.ink4} />
                <Sub>No placement data yet — close your first deal to see neighborhood trends.</Sub>
              </View>
            ) : (
              <View style={{ gap: 16 }}>
                {neighborhoodDemand.map((n) => (
                  <View key={n.name}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 }}>
                      <Text style={{ fontSize: 13, fontWeight: '600', color: C.ink2 }}>{n.name}</Text>
                      <Small>{n.placements} placement{n.placements === 1 ? '' : 's'}</Small>
                    </View>
                    <ProgressBar pct={n.pct} color={C.success} h={8} />
                  </View>
                ))}
              </View>
            )}
          </Card>
        </>
      )}
    </CompanyShell>
  );
}
