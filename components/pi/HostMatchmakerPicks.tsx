/**
 * Pi Host Matchmaker picks (CTO-33, Dec 25 2026), shown on Browse Renters (iOS + web).
 * Amber #FFB000 Pi identity, 1px #111111 keylines, text >= 14px, no shadows.
 * Reads only host-safe renter columns (no gender, age, birthday, zodiac, occupation). Scores come from the shared
 * matching engine through supabase/functions/_shared/matching/hostMatchmaker.ts. Nothing is padded or invented.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { supabase } from '../../lib/supabase';
import { USER_WITH_PROFILE_HOST_SAFE_SELECT, USER_PUBLIC_SELECT, PROFILE_PUBLIC_SELECT } from '../../lib/publicColumns';
import {
  buildHostMatchmakerPicks, scoreHostMatchmakerCandidate, hostMatchmakerTier, HOST_MATCHMAKER_TIER_NOTE,
  type HostMatchmakerHost, type HostMatchmakerPick, type HostMatchmakerRenter,
} from '../../supabase/functions/_shared/matching/hostMatchmaker';

const AMBER = '#FFE9E6';
const INK = '#111111';

type Row = Record<string, any>;

export interface HostMatchmakerPicksProps {
  listing: Row | null | undefined;
  /** Renters currently browsable on this screen (mapped AgentRenter rows). */
  renters: ReadonlyArray<Row>;
  hostId: string | null | undefined;
  hostType?: string | null;
  onOpenRenter?: (renterId: string) => void;
  /** Unified bidirectional/objective matchmaker scores for every browsable renter so cards match Pi's Picks. */
  onScores?: (scores: Map<string, number>) => void;
}

/** Loads the host's own profile (live-in tier only) and the raw host-safe rows for the browsable renters. */
function useMatchmakerRows(enabled: boolean, liveIn: boolean, hostId: string | null | undefined, renterIds: string[]) {
  const [host, setHost] = useState<HostMatchmakerHost | null>(null);
  const [rows, setRows] = useState<Map<string, { userRow: Row; profileRow: Row | null }>>(new Map());
  const key = renterIds.join(',');
  useEffect(() => {
    let cancelled = false;
    if (!enabled || !renterIds.length) { setRows(new Map()); return; }
    (async () => {
      try {
        const { data } = await supabase.from('users').select(USER_WITH_PROFILE_HOST_SAFE_SELECT).in('id', renterIds.slice(0, 200));
        if (cancelled) return;
        const m = new Map<string, { userRow: Row; profileRow: Row | null }>();
        for (const u of (data ?? []) as Row[]) {
          const p = Array.isArray(u.profile) ? (u.profile[0] ?? null) : (u.profile ?? null);
          m.set(u.id, { userRow: u, profileRow: p });
        }
        setRows(m);
      } catch { if (!cancelled) setRows(new Map()); }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, key]);
  useEffect(() => {
    let cancelled = false;
    if (!enabled || !liveIn || !hostId) { setHost(null); return; }
    (async () => {
      try {
        const [{ data: u }, { data: p }] = await Promise.all([
          supabase.from('users').select(USER_PUBLIC_SELECT).eq('id', hostId).maybeSingle(),
          supabase.from('profiles').select(PROFILE_PUBLIC_SELECT).eq('user_id', hostId).maybeSingle(),
        ]);
        if (!cancelled) setHost({ userRow: (u as Row) ?? null, profileRow: (p as Row) ?? null });
      } catch { if (!cancelled) setHost(null); }
    })();
    return () => { cancelled = true; };
  }, [enabled, liveIn, hostId]);
  return { host, rows };
}

export function HostMatchmakerPicks({ listing, renters, hostId, hostType, onOpenRenter, onScores }: HostMatchmakerPicksProps) {
  const tier = hostMatchmakerTier(listing as Row, hostType);
  const ids = useMemo(() => [...new Set((renters ?? []).map((r) => String(r?.id ?? '')).filter(Boolean))].sort(), [renters]);
  const { host, rows } = useMatchmakerRows(!!listing, tier === 'live_in', hostId, ids);

  const scoredInputs = useMemo<HostMatchmakerRenter[]>(() => {
    return (renters ?? []).filter((r) => r?.id).map((r) => {
      const raw = rows.get(String(r.id));
      return { ...(r as Row), id: String(r.id), name: r.name ?? null, userRow: raw?.userRow ?? null, profileRow: raw?.profileRow ?? null };
    });
  }, [renters, rows]);

  const result = useMemo(
    () => buildHostMatchmakerPicks(tier === 'live_in' ? host : null, scoredInputs, listing as Row, { hostType }),
    [scoredInputs, host, listing, hostType, tier],
  );

  useEffect(() => {
    if (!onScores || !listing) return;
    const map = new Map<string, number>();
    for (const r of scoredInputs) {
      const p = scoreHostMatchmakerCandidate(tier === 'live_in' ? host : null, r, listing as Row, { hostType });
      map.set(p.renterId, p.score);
    }
    onScores(map);
  }, [onScores, scoredInputs, host, listing, hostType, tier]);

  if (!listing) return null;

  return (
    <View style={st.card} testID="host-matchmaker-picks" accessibilityLabel="Pi host matchmaker picks">
      <View style={st.headRow}>
        <View style={st.piTag}><Text style={st.piTagText}>PI</Text></View>
        <Text style={st.title} accessibilityRole="header">Host Matchmaker picks</Text>
      </View>
      <Text style={st.note}>{HOST_MATCHMAKER_TIER_NOTE[result.tier]}</Text>
      {result.picks.length === 0 ? (
        <Text style={st.empty} testID="host-matchmaker-empty">{result.status}</Text>
      ) : (
        <>
          {result.picks.map((p: HostMatchmakerPick, i: number) => (
            <Pressable
              key={p.renterId}
              testID={'host-matchmaker-pick-' + p.renterId}
              onPress={onOpenRenter ? () => onOpenRenter(p.renterId) : undefined}
              accessibilityRole={onOpenRenter ? 'button' : undefined}
              accessibilityLabel={`${p.name}, ${p.badge}`}
              style={[st.pick, i > 0 ? st.pickDivider : null]}
            >
              <View style={st.pickTop}>
                <Text style={st.name} numberOfLines={1}>{p.name}</Text>
                <View style={st.badge}><Text style={st.badgeText}>{p.badge}</Text></View>
              </View>
              {p.reasons.map((line, j) => (
                <Text key={j} style={st.reason}>• {line}</Text>
              ))}
              {p.tier === 'live_in' && p.mutualFit != null && p.listingFit != null ? (
                <Text style={st.meta}>Listing fit {p.listingFit}%</Text>
              ) : null}
            </Pressable>
          ))}
          <Text style={st.meta}>{result.status}</Text>
        </>
      )}
      {result.tier === 'objective' && result.houseRules.length ? (
        <View style={st.rules} testID="host-matchmaker-house-rules">
          <Text style={st.rulesTitle}>Your house rules (shown as written, neutral rules only)</Text>
          {result.houseRules.map((r, j) => <Text key={j} style={st.reason}>• {r}</Text>)}
        </View>
      ) : null}
    </View>
  );
}

const st = StyleSheet.create({
  card: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: INK, borderRadius: 6, padding: 14, marginVertical: 12 },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  piTag: { backgroundColor: AMBER, borderWidth: 1, borderColor: '#FF5A4A', borderRadius: 999, paddingHorizontal: 6, paddingVertical: 2 },
  piTagText: { color: '#C62F28', fontSize: 14, fontWeight: '800', letterSpacing: 0.5 },
  title: { color: INK, fontSize: 17, fontWeight: '800', flexShrink: 1 },
  note: { color: '#3A3A3A', fontSize: 14, marginTop: 6, lineHeight: 20 },
  empty: { color: INK, fontSize: 14, marginTop: 10, lineHeight: 20 },
  pick: { paddingVertical: 10 },
  pickDivider: { borderTopWidth: 1, borderTopColor: '#E5E5E5' },
  pickTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  name: { color: INK, fontSize: 16, fontWeight: '700', flexShrink: 1 },
  badge: { backgroundColor: AMBER, borderWidth: 1, borderColor: '#FF5A4A', borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 },
  badgeText: { color: '#C62F28', fontSize: 14, fontWeight: '800' },
  reason: { color: INK, fontSize: 14, marginTop: 4, lineHeight: 20 },
  meta: { color: '#3A3A3A', fontSize: 14, marginTop: 6 },
  rules: { borderTopWidth: 1, borderTopColor: '#E5E5E5', marginTop: 8, paddingTop: 8 },
  rulesTitle: { color: INK, fontSize: 14, fontWeight: '700' },
});

export default HostMatchmakerPicks;
