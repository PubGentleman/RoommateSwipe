import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, Pressable, StyleSheet, ActivityIndicator } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { A, R, AgentShell, Card, Btn, H3, H4, Sub, Small } from './_shell';
import { useAgentPairing, PairingResult } from '../../../hooks/useAgentPairing';
import { supabase } from '../../../lib/supabase';

const PALETTE = ['#FF6B6B', '#4ECDC4', '#FFA500', '#A855F7', '#5B7FFF', '#3ECF8E'];
function colorFor(seed: string) {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return PALETTE[h % PALETTE.length];
}
function initialsOf(name: string) {
  return name.split(' ').map((p) => p[0]).filter(Boolean).slice(0, 2).join('').toUpperCase() || '?';
}

type Listing = { id: string; title?: string; rent?: number; price_monthly?: number; bedrooms?: number; bathrooms?: number; neighborhood?: string; city?: string };
type RenterRow = { id: string; name?: string; date_of_birth?: string; occupation?: string; budget_min?: number; budget_max?: number };

function calcAge(dob?: string) {
  if (!dob) return undefined;
  const d = new Date(dob);
  if (isNaN(d.getTime())) return undefined;
  const diff = Date.now() - d.getTime();
  return Math.floor(diff / (365.25 * 86400000));
}
function fmtMoney(n?: number) {
  if (!n || isNaN(n)) return '';
  return `$${Math.round(n).toLocaleString()}`;
}

export default function WebAgentAIPairingScreen() {
  const nav = useNavigation<any>();
  const route = useRoute<any>();
  const params = (route.params || {}) as { listingId?: string; renterIds?: string[] };
  const listingId = params.listingId;
  const renterIds = useMemo(() => (Array.isArray(params.renterIds) ? params.renterIds : []), [params.renterIds]);

  const { getPairing, loading: pairingLoading, result, error: pairingError } = useAgentPairing();
  const [listing, setListing] = useState<Listing | null>(null);
  const [renterMap, setRenterMap] = useState<Record<string, RenterRow>>({});
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const reqRef = useRef(0);

  const back = () => { try { nav.goBack(); } catch { /* no-op */ } };

  const load = useCallback(async () => {
    if (!listingId || renterIds.length === 0) { setLoading(false); return; }
    const reqId = ++reqRef.current;
    setLoading(true);
    setErr(null);
    try {
      const [listingRes, rentersRes, _pair] = await Promise.all([
        supabase.from('properties').select('id, title, rent, price_monthly, bedrooms, bathrooms, neighborhood, city').eq('id', listingId).maybeSingle(),
        supabase.from('users').select('id, name, date_of_birth, occupation, budget_min, budget_max').in('id', renterIds),
        getPairing(renterIds, listingId),
      ]);
      if (reqId !== reqRef.current) return;
      setListing(listingRes.data as Listing | null);
      const map: Record<string, RenterRow> = {};
      (rentersRes.data || []).forEach((r: any) => { map[r.id] = r; });
      setRenterMap(map);
    } catch (e: any) {
      if (reqId === reqRef.current) setErr(e?.message || 'Could not load AI pairing data');
    } finally {
      if (reqId === reqRef.current) setLoading(false);
    }
  }, [listingId, renterIds, getPairing]);

  useEffect(() => { load(); }, [load]);

  const renderHeader = () => (
    <View style={s.headerRow}>
      <Pressable style={s.backBtn} onPress={back} accessibilityLabel="Go back">
        <Feather name="arrow-left" size={18} color={A.ink} />
      </Pressable>
      <View style={{ flex: 1 }}>
        <H3>AI Pairing Results</H3>
        <Small style={{ marginTop: 4 }}>Claude AI analyzed your shortlist and found the best match</Small>
      </View>
    </View>
  );

  if (!listingId || renterIds.length === 0) {
    return (
      <AgentShell activeKey="WebAgentBuildGroup">
        {renderHeader()}
        <Card style={{ padding: 32, alignItems: 'center' }}>
          <Feather name="zap" size={32} color={A.ink3} style={{ marginBottom: 12 }} />
          <H4 style={{ marginBottom: 6 }}>No shortlist selected</H4>
          <Small style={{ marginBottom: 16, textAlign: 'center', maxWidth: 420 }}>
            Open Build Group, pick a listing and at least 2 renters, then run AI pairing from there.
          </Small>
          <Btn label="Go to Build Group" feather="arrow-right" onPress={() => { try { nav.navigate('WebAgentBuildGroup' as any); } catch { /* no-op */ } }} />
        </Card>
      </AgentShell>
    );
  }

  const fullyLoading = loading || pairingLoading;
  const recIds = result?.recommendedGroup || [];
  const altIds = result?.alternativeGroup || [];
  const recMembers = recIds.map((id, i) => ({ id, name: renterMap[id]?.name || (result?.groupNames?.[i] ?? `Renter ${i + 1}`), age: calcAge(renterMap[id]?.date_of_birth), occupation: renterMap[id]?.occupation, budgetMin: renterMap[id]?.budget_min, budgetMax: renterMap[id]?.budget_max }));
  const altNames = altIds.map((id) => renterMap[id]?.name || 'Renter').join(', ');
  const totalBudget = recMembers.reduce((s, m) => s + (m.budgetMax || m.budgetMin || 0), 0);
  const rentMonthly = listing?.rent || listing?.price_monthly || 0;

  return (
    <AgentShell activeKey="WebAgentBuildGroup">
      {renderHeader()}

      {(err || pairingError) ? (
        <Card style={{ marginBottom: 24, borderColor: '#FCA5A5', backgroundColor: '#FEF2F2' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Feather name="alert-circle" size={18} color="#B91C1C" />
            <Text style={{ flex: 1, color: '#B91C1C', fontWeight: '600' }}>{err || pairingError}</Text>
            <Btn label="Try again" feather="refresh-cw" size="sm" onPress={load} />
          </View>
        </Card>
      ) : null}

      <Card style={{ marginBottom: 24, padding: 20 }}>
        <Text style={{ fontSize: 16, fontWeight: '700', color: A.ink, marginBottom: 4 }}>{listing?.title || 'Selected listing'}</Text>
        <Text style={{ fontSize: 13, color: A.ink2, marginBottom: 8 }}>
          {[
            rentMonthly ? `${fmtMoney(rentMonthly)}/mo` : null,
            listing?.bedrooms != null ? `${listing.bedrooms}BR` : null,
            listing?.bathrooms != null ? `${listing.bathrooms}BA` : null,
            listing?.neighborhood || listing?.city,
          ].filter(Boolean).join('  •  ')}
        </Text>
        <View style={s.tagPill}>
          <Feather name="users" size={12} color={A.primaryDark} style={{ marginRight: 4 }} />
          <Text style={{ fontSize: 12, fontWeight: '700', color: A.primaryDark }}>{renterIds.length} renters in shortlist</Text>
        </View>
      </Card>

      {fullyLoading ? (
        <Card style={{ padding: 40, alignItems: 'center' }}>
          <ActivityIndicator color={A.primary} />
          <Sub style={{ marginTop: 12 }}>Claude is analyzing compatibility…</Sub>
        </Card>
      ) : !result ? (
        <Card style={{ padding: 32, alignItems: 'center' }}>
          <Feather name="alert-triangle" size={26} color={A.warning} style={{ marginBottom: 8 }} />
          <Small style={{ textAlign: 'center' }}>No pairing result returned. Try again with a different shortlist.</Small>
        </Card>
      ) : (
        <>
          <Card style={{ marginBottom: 24, padding: 28 }}>
            <View style={s.confidence}>
              <Feather name="zap" size={14} color="#fff" />
              <Text style={{ color: '#fff', fontWeight: '700', fontSize: 14, marginLeft: 6 }}>{Math.round(result.confidence || 0)}% confidence</Text>
            </View>
            <Text style={{ fontSize: 22, fontWeight: '800', color: A.ink, lineHeight: 30 }}>
              {result.headline || 'Recommended group'}
            </Text>
          </Card>

          <Text style={s.sectionTitle}>Recommended Group</Text>
          <View style={s.memberGrid}>
            {recMembers.map((m) => {
              const trait = [
                m.budgetMax ? `${fmtMoney(m.budgetMax)} budget` : m.budgetMin ? `${fmtMoney(m.budgetMin)}+ budget` : null,
              ].filter(Boolean).join(' · ') || 'Profile pending';
              return (
                <View key={m.id} style={s.memberCard}>
                  <View style={[s.memberAvatar, { backgroundColor: colorFor(m.id) }]}>
                    <Text style={{ color: '#fff', fontWeight: '800', fontSize: 20 }}>{initialsOf(m.name)}</Text>
                  </View>
                  <H4 style={{ textAlign: 'center', marginBottom: 4 }}>{m.name}</H4>
                  <Small style={{ textAlign: 'center' }}>{m.age ? `${m.age} years old` : '—'}</Small>
                  <Small style={{ textAlign: 'center', marginBottom: 12 }}>{m.occupation || '—'}</Small>
                  <View style={s.traitBox}>
                    <Text style={{ fontSize: 13, color: A.ink2, lineHeight: 18, textAlign: 'center' }}>{trait}</Text>
                  </View>
                </View>
              );
            })}
          </View>

          {result.reasons && result.reasons.length > 0 ? (
            <Card style={{ marginBottom: 24 }}>
              <H4 style={{ marginBottom: 16 }}>Why this group works</H4>
              <View style={{ gap: 12 }}>
                {result.reasons.map((r, i) => (
                  <View key={i} style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
                    <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: A.primary, marginTop: 6 }} />
                    <Text style={{ flex: 1, fontSize: 14, color: A.ink2, lineHeight: 21 }}>{r}</Text>
                  </View>
                ))}
                {totalBudget > 0 && rentMonthly > 0 ? (
                  <View style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
                    <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: A.primary, marginTop: 6 }} />
                    <Text style={{ flex: 1, fontSize: 14, color: A.ink2, lineHeight: 21 }}>
                      Combined budget of {fmtMoney(totalBudget)}/mo {totalBudget >= rentMonthly ? 'comfortably covers' : 'falls short of'} {fmtMoney(rentMonthly)} rent.
                    </Text>
                  </View>
                ) : null}
              </View>
            </Card>
          ) : null}

          {result.concerns && result.concerns.length > 0 ? (
            <View style={s.confirmCard}>
              <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', marginBottom: 16 }}>
                <Feather name="alert-triangle" size={16} color={A.warning} />
                <H4>Things to confirm</H4>
              </View>
              <View style={{ gap: 12 }}>
                {result.concerns.map((c, i) => (
                  <View key={i} style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
                    <Feather name="circle" size={10} color={A.warning} style={{ marginTop: 6 }} />
                    <Text style={{ flex: 1, fontSize: 14, color: A.ink2, lineHeight: 21 }}>{c}</Text>
                  </View>
                ))}
              </View>
            </View>
          ) : null}

          {altIds.length > 0 ? (
            <View style={s.altCard}>
              <Feather name="zap" size={22} color="#A855F7" />
              <View style={{ flex: 1 }}>
                <Small style={{ marginBottom: 4, fontWeight: '700', letterSpacing: 0.5 }}>ALTERNATIVE OPTION</Small>
                <Text style={{ fontSize: 14, color: A.ink, fontWeight: '500' }}>
                  {result.alternativeReason || `Try this group instead: ${altNames}`}
                </Text>
              </View>
            </View>
          ) : null}

          {result.excludedRenters && result.excludedRenters.length > 0 ? (
            <Card style={{ marginBottom: 24 }}>
              <H4 style={{ marginBottom: 16 }}>Not recommended</H4>
              <View style={{ gap: 12 }}>
                {result.excludedRenters.map((n) => (
                  <View key={n.id} style={s.notRecRow}>
                    <Feather name="x" size={16} color={A.ink3} />
                    <Text style={{ flex: 1, fontSize: 14, color: A.ink2 }}>
                      <Text style={{ fontWeight: '700', color: A.ink }}>{n.name}</Text> — {n.reason}
                    </Text>
                  </View>
                ))}
              </View>
            </Card>
          ) : null}

          <View style={{ flexDirection: 'row', gap: 12, marginTop: 16, marginBottom: 16 }}>
            <Btn
              label="Use This Group"
              feather="check"
              onPress={() => { try { nav.navigate('WebAgentBuildGroup' as any, { renterIds: recIds }); } catch { /* no-op */ } }}
              style={{ flex: 1, paddingVertical: 14 }}
            />
            {altIds.length > 0 ? (
              <Btn
                label="Use Alternative"
                variant="outline"
                feather="refresh-cw"
                onPress={() => { try { nav.navigate('WebAgentBuildGroup' as any, { renterIds: altIds }); } catch { /* no-op */ } }}
                style={{ flex: 1, paddingVertical: 14 }}
              />
            ) : null}
          </View>
          <Text style={{ fontSize: 12, color: A.ink3, textAlign: 'center', paddingTop: 8 }}>Powered by Claude AI</Text>
        </>
      )}
    </AgentShell>
  );
}

const s = StyleSheet.create({
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 32 },
  backBtn: { width: 40, height: 40, borderRadius: 999, borderWidth: 1, borderColor: A.line, backgroundColor: A.bg, alignItems: 'center', justifyContent: 'center' },
  tagPill: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, backgroundColor: A.primaryLight },
  confidence: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 8, borderRadius: 999, backgroundColor: A.primary, marginBottom: 16 },
  sectionTitle: { fontSize: 18, fontWeight: '700', color: A.ink, marginBottom: 16, marginTop: 8 },
  memberGrid: { flexDirection: 'row', gap: 16, marginBottom: 32, flexWrap: 'wrap' },
  memberCard: { flex: 1, minWidth: 200, padding: 20, backgroundColor: A.bg, borderWidth: 1, borderColor: A.line, borderRadius: R.lg, alignItems: 'center' },
  memberAvatar: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  traitBox: { padding: 8, backgroundColor: A.bg2, borderRadius: R.md, width: '100%' },
  confirmCard: { backgroundColor: A.bg, borderWidth: 1, borderColor: A.warningLight, borderLeftWidth: 4, borderLeftColor: A.warning, borderRadius: R.lg, padding: 24, marginBottom: 24 },
  altCard: { backgroundColor: A.bg2, borderWidth: 1, borderColor: A.line, borderRadius: R.lg, padding: 24, marginBottom: 24, flexDirection: 'row', alignItems: 'center', gap: 16 },
  notRecRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, backgroundColor: A.bg2, borderRadius: R.md },
});
