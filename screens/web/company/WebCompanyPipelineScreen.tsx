import React, { useCallback, useMemo, useRef, useState } from 'react';
import { View, Text, ActivityIndicator } from 'react-native';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { CompanyShell, Card, Btn, Badge, H1, H3, H4, Sub, Small, C } from './_shell';
import { useAuth } from '../../../contexts/AuthContext';
import { supabase } from '../../../lib/supabase';
import { getFillPipeline, FillPipelineItem } from '../../../services/companyMatchmakerService';

function fmtMoney(n: number) {
  if (!n) return '$0';
  return `$${Math.round(n).toLocaleString()}`;
}
function shortDate(iso?: string | null) {
  if (!iso) return '';
  const d = new Date(iso);
  return isNaN(d.getTime()) ? '' : d.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

type FilledRow = {
  id: string;
  address: string;
  neighborhood: string;
  price: number;
  bedrooms: number;
  tenantGroup: string | null;
  leaseStart: string | null;
};

function SummaryItem({ icon, bg, label, value, border, color }: { icon: any; bg: string; label: string; value: string; border?: boolean; color?: string }) {
  return (
    <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 24, borderRightWidth: border ? 1 : 0, borderRightColor: C.line }}>
      <View style={{ width: 48, height: 48, borderRadius: 12, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
        <Feather name={icon} size={22} color={color || C.ink} />
      </View>
      <View>
        <Small>{label}</Small>
        <Text style={{ fontSize: 22, fontWeight: '800', color: color || C.ink, marginTop: 2 }}>{value}</Text>
      </View>
    </View>
  );
}

function PipelineCard({ item, accent, onAIPair, onView }: { item: FillPipelineItem; accent: string; onAIPair: () => void; onView: () => void }) {
  const monthlyLoss = item.price > 0 ? item.price : 0;
  const isUrgent = item.status === 'urgent';
  const isActive = item.status === 'active';
  return (
    <View style={{ backgroundColor: C.bg, borderRadius: 12, padding: 16, borderWidth: 1, borderColor: C.line, borderLeftWidth: 4, borderLeftColor: accent, marginBottom: 12 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 }}>
        <View style={{ flex: 1, flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
          <View style={{ width: 38, height: 38, borderRadius: 10, backgroundColor: C.bg2, alignItems: 'center', justifyContent: 'center' }}>
            <Feather name="home" size={18} color={C.ink2} />
          </View>
          <View style={{ flex: 1 }}>
            <H4>{item.address || 'Listing'}</H4>
            <Small>{item.neighborhood || ''}{item.bedrooms ? ` · ${item.bedrooms} BR` : ''}</Small>
          </View>
        </View>
        {item.bestMatchScore > 0 ? <Badge variant="success">Pi {Math.round(item.bestMatchScore)}%</Badge> : null}
      </View>

      {isUrgent ? (
        <View style={{ flexDirection: 'row', gap: 12, marginBottom: 12 }}>
          <View style={{ flex: 1, padding: 10, backgroundColor: C.dangerLight, borderRadius: 8 }}>
            <Small>Monthly Loss</Small>
            <Text style={{ fontSize: 16, fontWeight: '800', color: C.danger, marginTop: 2 }}>{fmtMoney(monthlyLoss)}</Text>
          </View>
          <View style={{ flex: 1, padding: 10, backgroundColor: C.bg2, borderRadius: 8 }}>
            <Small>Vacant</Small>
            <Text style={{ fontSize: 16, fontWeight: '800', color: C.ink, marginTop: 2 }}>{item.daysVacant} day{item.daysVacant === 1 ? '' : 's'}</Text>
          </View>
          <View style={{ flex: 1, padding: 10, backgroundColor: C.bg2, borderRadius: 8 }}>
            <Small>Invites Sent</Small>
            <Text style={{ fontSize: 16, fontWeight: '800', color: C.ink, marginTop: 2 }}>{item.totalInvitesSent || 0}</Text>
          </View>
        </View>
      ) : null}

      {isActive ? (
        <View style={{ flexDirection: 'row', gap: 12, marginBottom: 12 }}>
          <View style={{ flex: 1, padding: 10, backgroundColor: C.bg2, borderRadius: 8 }}>
            <Small>Price</Small>
            <Text style={{ fontSize: 14, fontWeight: '800', color: C.primary, marginTop: 2 }}>{fmtMoney(item.price)}/mo</Text>
          </View>
          <View style={{ flex: 1, padding: 10, backgroundColor: C.bg2, borderRadius: 8 }}>
            <Small>Groups Matched</Small>
            <Text style={{ fontSize: 14, fontWeight: '800', color: C.ink, marginTop: 2 }}>{item.totalGroupsMatched || 0}</Text>
          </View>
          <View style={{ flex: 1, padding: 10, backgroundColor: C.bg2, borderRadius: 8 }}>
            <Small>Invites</Small>
            <Text style={{ fontSize: 14, fontWeight: '800', color: C.ink, marginTop: 2 }}>{item.totalInvitesSent || 0}</Text>
          </View>
        </View>
      ) : null}

      {item.projectedFillDate ? (
        <Small style={{ marginBottom: 10 }}>Pi projects fill by {shortDate(item.projectedFillDate)}</Small>
      ) : null}

      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Btn label="Ask Pi for Matches" feather="zap" size="sm" onPress={onAIPair} />
        <Btn label="View" variant="outline" size="sm" onPress={onView} />
      </View>
    </View>
  );
}

function FilledCard({ row, onView }: { row: FilledRow; onView: () => void }) {
  return (
    <View style={{ backgroundColor: C.bg, borderRadius: 12, padding: 16, borderWidth: 1, borderColor: C.line, borderLeftWidth: 4, borderLeftColor: C.success, marginBottom: 12 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 }}>
        <View style={{ flex: 1, flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
          <View style={{ width: 38, height: 38, borderRadius: 10, backgroundColor: C.successLight, alignItems: 'center', justifyContent: 'center' }}>
            <Feather name="check" size={18} color={C.successDark} />
          </View>
          <View style={{ flex: 1 }}>
            <H4 style={{ color: C.successDark }}>{row.address}</H4>
            <Small>{row.neighborhood}{row.bedrooms ? ` · ${row.bedrooms} BR` : ''}</Small>
          </View>
        </View>
        <Badge variant="success">Filled</Badge>
      </View>
      <View style={{ flexDirection: 'row', gap: 12, marginBottom: 12 }}>
        <View style={{ flex: 1, padding: 10, backgroundColor: C.successLight, borderRadius: 8 }}>
          <Small>Tenant</Small>
          <Text style={{ fontSize: 13, fontWeight: '700', color: C.successDark, marginTop: 2 }}>{row.tenantGroup || 'Group'}</Text>
        </View>
        <View style={{ flex: 1, padding: 10, backgroundColor: C.bg2, borderRadius: 8 }}>
          <Small>Lease Started</Small>
          <Text style={{ fontSize: 13, fontWeight: '700', color: C.ink, marginTop: 2 }}>{shortDate(row.leaseStart) || '—'}</Text>
        </View>
        <View style={{ flex: 1, padding: 10, backgroundColor: C.bg2, borderRadius: 8 }}>
          <Small>Price</Small>
          <Text style={{ fontSize: 13, fontWeight: '700', color: C.primary, marginTop: 2 }}>{fmtMoney(row.price)}/mo</Text>
        </View>
      </View>
      <Btn label="View Listing" variant="outline" size="sm" onPress={onView} />
    </View>
  );
}

function Section({ title, accent, count, hint, children }: { title: string; accent: string; count: number; hint: string; children: React.ReactNode }) {
  return (
    <View style={{ marginBottom: 24 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={{ width: 4, height: 22, backgroundColor: accent, borderRadius: 2 }} />
          <H3>{title}</H3>
          <View style={{ paddingHorizontal: 10, paddingVertical: 2, borderRadius: 999, backgroundColor: accent }}>
            <Text style={{ fontSize: 11, fontWeight: '800', color: '#fff' }}>{count}</Text>
          </View>
        </View>
        <Small>{hint}</Small>
      </View>
      {children}
    </View>
  );
}

export default function WebCompanyPipelineScreen() {
  const nav = useNavigation<any>();
  const { user } = useAuth();
  const [pipeline, setPipeline] = useState<FillPipelineItem[]>([]);
  const [filled, setFilled] = useState<FilledRow[]>([]);
  const [filledYtd, setFilledYtd] = useState<number>(0);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const reqRef = useRef(0);

  const load = useCallback(async () => {
    if (!user?.id) { setLoading(false); return; }
    const reqId = ++reqRef.current;
    setLoading(true);
    setErr(null);
    try {
      const startOfYear = new Date(new Date().getFullYear(), 0, 1).toISOString();
      const startOfMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString();

      const [fp, recentFilled, ytdCountRes] = await Promise.all([
        getFillPipeline(user.id),
        supabase
          .from('agent_group_completions') // was agent_placements (migration 0960); FK hint names below are unchanged constraint names
          .select(`
            id, completed_at, listing_id,
            listing:listings!agent_placements_listing_id_fkey(id, address, neighborhood, price, bedrooms, host_id),
            group:agent_groups!agent_placements_group_id_fkey(id, name)
          `)
          .gte('completed_at', startOfMonth)
          .order('completed_at', { ascending: false })
          .limit(20),
        supabase
          .from('agent_group_completions') // was agent_placements (migration 0960); FK hint names below are unchanged constraint names
          .select(`id, listing:listings!agent_placements_listing_id_fkey(host_id)`, { count: 'exact' })
          .gte('completed_at', startOfYear),
      ]);

      if (reqId !== reqRef.current) return;
      setPipeline(fp);

      const recentRows = ((recentFilled.data as any[]) || [])
        .map(r => {
          const listing = Array.isArray(r.listing) ? r.listing[0] : r.listing;
          const group = Array.isArray(r.group) ? r.group[0] : r.group;
          return { r, listing, group };
        })
        .filter(({ listing }) => listing?.host_id === user.id)
        .map(({ r, listing, group }) => ({
          id: r.id,
          address: listing?.address || 'Listing',
          neighborhood: listing?.neighborhood || '',
          price: listing?.price || 0,
          bedrooms: listing?.bedrooms || 0,
          tenantGroup: group?.name || null,
          leaseStart: r.completed_at,
        } as FilledRow));
      setFilled(recentRows);

      const ytdRows = ((ytdCountRes.data as any[]) || [])
        .filter(r => {
          const l = Array.isArray(r.listing) ? r.listing[0] : r.listing;
          return l?.host_id === user.id;
        }).length;
      setFilledYtd(ytdRows);
    } catch (e: any) {
      if (reqId === reqRef.current) setErr(e?.message || 'Could not load pipeline');
    } finally {
      if (reqId === reqRef.current) setLoading(false);
    }
  }, [user?.id]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const urgent = useMemo(() => pipeline.filter(p => p.status === 'urgent'), [pipeline]);
  const active = useMemo(() => pipeline.filter(p => p.status === 'active'), [pipeline]);

  const goAI = () => nav.navigate('WebCompanyAIPair' as any);
  const openListing = (id: string) => { try { nav.navigate('WebHostListingDetail' as any, { listingId: id }); } catch { /* no-op */ } };

  return (
    <CompanyShell activeKey="WebCompanyPipeline">
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
        <View>
          <H1>Fill Pipeline</H1>
          <Sub style={{ marginTop: 8 }}>AI-powered vacancy tracker · Pi suggests next-best actions</Sub>
        </View>
        <Btn label="Ask Pi to Pair All" feather="zap" onPress={goAI} />
      </View>

      {err ? (
        <Card style={{ marginBottom: 24, borderColor: '#FCA5A5', backgroundColor: '#FEF2F2' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Feather name="alert-circle" size={18} color="#B91C1C" />
            <Text style={{ flex: 1, color: '#B91C1C', fontWeight: '600' }}>{err}</Text>
            <Btn label="Try again" feather="refresh-cw" size="sm" onPress={load} />
          </View>
        </Card>
      ) : null}

      <Card style={{ marginBottom: 24, padding: 16 }}>
        <View style={{ flexDirection: 'row' }}>
          <SummaryItem icon="alert-triangle" bg={C.dangerLight} label="Urgent" value={String(urgent.length)} border color={C.danger} />
          <SummaryItem icon="bar-chart-2" bg={C.infoLight} label="Active" value={String(active.length)} border color={C.info} />
          <SummaryItem icon="check-circle" bg={C.successLight} label="Filled (YTD)" value={String(filledYtd)} color={C.successDark} />
        </View>
      </Card>

      {loading && pipeline.length === 0 ? (
        <View style={{ padding: 60, alignItems: 'center' }}><ActivityIndicator color={C.primary} /></View>
      ) : pipeline.length === 0 && filled.length === 0 ? (
        <Card style={{ padding: 32, alignItems: 'center', gap: 10 }}>
          <Feather name="home" size={28} color={C.ink4} />
          <H3>No listings yet</H3>
          <Small style={{ textAlign: 'center', maxWidth: 360 }}>Add your first listing to start tracking inquiries, vacancies, and Pi-recommended matches.</Small>
          <Btn label="Add Listing" feather="plus" onPress={() => nav.navigate('WebCompanyListings' as any)} />
        </Card>
      ) : (
        <>
          <Section title="Urgent · 30+ days vacant" accent={C.danger} count={urgent.length} hint="Losing revenue every day">
            {urgent.length === 0 ? (
              <Card style={{ padding: 16 }}><Small style={{ textAlign: 'center' }}>No listings sitting vacant 30+ days. Nice work.</Small></Card>
            ) : urgent.map((p) => (
              <PipelineCard key={p.listingId} item={p} accent={C.danger} onAIPair={goAI} onView={() => openListing(p.listingId)} />
            ))}
          </Section>

          <Section title="Active · accepting inquiries" accent={C.info} count={active.length} hint="Touring scheduled">
            {active.length === 0 ? (
              <Card style={{ padding: 16 }}><Small style={{ textAlign: 'center' }}>No active listings right now.</Small></Card>
            ) : active.map((p) => (
              <PipelineCard key={p.listingId} item={p} accent={C.info} onAIPair={goAI} onView={() => openListing(p.listingId)} />
            ))}
          </Section>

          <Section title="Filled · this month" accent={C.success} count={filled.length} hint="Recently leased">
            {filled.length === 0 ? (
              <Card style={{ padding: 16 }}><Small style={{ textAlign: 'center' }}>No move-ins recorded this month yet.</Small></Card>
            ) : filled.map((row) => (
              <FilledCard key={row.id} row={row} onView={() => openListing(row.id)} />
            ))}
          </Section>
        </>
      )}
    </CompanyShell>
  );
}
