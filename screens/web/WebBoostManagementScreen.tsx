import { BOOST_EXPLAINER_LISTING as LegalBoostExplainer } from '../../constants/boostVsSuperCopy';
import { BoostedBadge } from '../../components/boost/BoostKit';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, ScrollView, ActivityIndicator, StyleSheet, Pressable } from 'react-native';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { useAuth } from '../../contexts/AuthContext';
import { getMyListings } from '../../services/listingService';
import {
  getBoostHistory,
  BoostHistoryEntry,
  getBoostSummary,
  BoostSummary,
  getAutoBoostSchedules,
  AutoBoostSchedule,
  toggleAutoBoostSchedule,
  deleteAutoBoostSchedule,
} from '../../services/boostManagementService';
import { StorageService } from '../../utils/storage';
import { BOOST_TIERS, boostTypeForDuration, isListingBoostActive } from '../../supabase/functions/_shared/boosts.ts';
import { C, Card, Button, WebPage } from './_shell';

import { palette } from '../../constants/tokens';
type ActiveBoost = {
  listingId: string;
  listingTitle: string;
  expiresAt: string;
  boostType: 'quick' | 'standard' | 'extended';
};

type Tier = 'quick' | 'standard' | 'extended';

// From the shared catalog: 24 hours / 3 days / 7 days (Errol, Dec 7 2026).
const TIER_HOURS: Record<Tier, number> = { quick: BOOST_TIERS.quick.hours, standard: BOOST_TIERS.standard.hours, extended: BOOST_TIERS.extended.hours };

const TIER_META: Record<Tier, { label: string; duration: string; accent: [string, string]; iconBg: string; iconColor: string }> = {
  quick: {
    label: 'Quick Boost', duration: `${BOOST_TIERS.quick.durationText} each`,
    accent: ['#FFA500', '#FFD700'], iconBg: 'rgba(255,165,0,0.10)', iconColor: '#FFA500',
  },
  standard: {
    label: 'Standard Boost', duration: `${BOOST_TIERS.standard.durationText} · Featured badge`,
    accent: [palette.coral, '#e83a2a'], iconBg: 'rgba(255,107,91,0.10)', iconColor: palette.coral,
  },
  extended: {
    label: 'Extended Boost', duration: `${BOOST_TIERS.extended.durationText} · Featured badge`,
    accent: [palette.amber, palette.amber], iconBg: 'rgba(255,176,0,0.10)', iconColor: palette.amber,
  },
};

function asTier(v: any): Tier {
  return v === 'standard' || v === 'extended' ? v : 'quick';
}

function formatRange(startISO: string, endISO: string) {
  const fmt = (d: Date) => d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  return `${fmt(new Date(startISO))} – ${fmt(new Date(endISO))}`;
}

function endsIn(iso: string) {
  const ms = new Date(iso).getTime() - Date.now();
  if (ms <= 0) return 'Ended';
  const totalMin = Math.floor(ms / 60000);
  const hrs = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  if (hrs >= 24) return `${Math.floor(hrs / 24)}d ${hrs % 24}h`;
  return `${hrs}h ${mins}m`;
}

function timeAgo(ms: number) {
  const diff = Date.now() - ms;
  const m = Math.max(1, Math.floor(diff / 60000));
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

function fmtClock(ms: number) {
  const d = new Date(ms);
  return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

export default function WebBoostManagementScreen() {
  const navigation = useNavigation<any>();
  const { user } = useAuth();
  const [active, setActive] = useState<ActiveBoost[]>([]);
  const [history, setHistory] = useState<BoostHistoryEntry[]>([]);
  const [credits, setCredits] = useState<{ quick: number; standard: number; extended: number } | null>(null);
  const [summary, setSummary] = useState<BoostSummary | null>(null);
  const [schedules, setSchedules] = useState<AutoBoostSchedule[]>([]);
  const [scheduleBusy, setScheduleBusy] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const reqIdRef = useRef(0);

  const load = useCallback(async () => {
    if (!user?.id) { setLoading(false); return; }
    const myReq = ++reqIdRef.current;
    setError(null);
    try {
      const [listings, hist, c, sched] = await Promise.all([
        getMyListings(user.id).catch(() => []),
        getBoostHistory(user.id, 50).catch(() => []),
        StorageService.getBoostCredits(user.id).catch(() => ({ quick: 0, standard: 0, extended: 0 })),
        getAutoBoostSchedules(user.id).catch(() => [] as AutoBoostSchedule[]),
      ]);
      if (myReq !== reqIdRef.current) return;

      const now = Date.now();
      const live: ActiveBoost[] = (listings || [])
        .filter((l: any) => isListingBoostActive(l, now))   // real columns; expiry checked here, no cron
        .map((l: any) => ({
          listingId: l.id,
          listingTitle: l.title || 'Untitled listing',
          expiresAt: l.boost_expires_at,
          boostType: asTier(boostTypeForDuration(l.boost_duration) ?? 'quick'),
        }));

      setActive(live);
      setHistory(hist);
      setCredits(c);
      setSchedules(sched);

      try {
        const sum = await getBoostSummary(user.id, c);
        if (myReq === reqIdRef.current) setSummary(sum);
      } catch (e: any) {
        console.warn('[WebBoostManagement] summary failed', e?.message || e);
        if (myReq === reqIdRef.current) setSummary(null);
      }
    } catch (e: any) {
      console.warn('[WebBoostManagement] load failed', e?.message || e);
      if (myReq === reqIdRef.current) setError(e?.message || 'Could not load boosts');
    } finally {
      if (myReq === reqIdRef.current) setLoading(false);
    }
  }, [user?.id]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  // Tick once a minute so timers update.
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((n) => n + 1), 60000);
    return () => clearInterval(id);
  }, []);

  const totalCredits = (credits?.quick || 0) + (credits?.standard || 0) + (credits?.extended || 0);
  const ctaTier: Tier =
    (credits?.quick || 0) > 0 ? 'quick' :
    (credits?.standard || 0) > 0 ? 'standard' :
    (credits?.extended || 0) > 0 ? 'extended' : 'quick';
  const ctaCount = credits?.[ctaTier] || 0;

  return (
    <WebPage>
      <ScrollView
        style={{ flex: 1, backgroundColor: C.bg2 }}
        contentContainerStyle={{ padding: 32, paddingBottom: 80, maxWidth: 960, width: '100%', alignSelf: 'center' }}
      >
        {/* Page header */}
        <View style={s.pageHead}>
          <View style={{ flex: 1, minWidth: 240 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Feather name="trending-up" size={24} color={C.primary} />
              <Text style={s.pageTitle}>Boosts</Text>
            </View>
            <Text style={s.pageSub}>Get your listings in front of more renters</Text>
<Text testID="boost-explainer" style={{ fontSize: 14, lineHeight: 20, fontWeight: '400', color: '#4B5563', marginTop: 6, marginBottom: 8 }}>{LegalBoostExplainer}</Text>
          </View>
          <Pressable
            onPress={() => { try { navigation.navigate('WebBoostPacks' as any); } catch { /* no-op */ } }}
            style={s.btnBuy}
          >
            <Feather name="plus" size={16} color="#fff" />
            <Text style={s.btnBuyText}>Boost packs</Text>
          </Pressable>
        </View>

        {error ? (
          <Card style={{ marginBottom: 16, borderColor: '#FCA5A5', backgroundColor: '#FEF2F2' }}>
            <Text style={{ color: '#B91C1C', fontWeight: '600' }}>Couldn’t load boosts</Text>
            <Text style={{ color: '#B91C1C', marginTop: 4, fontSize: 13 }}>{error}</Text>
            <View style={{ flexDirection: 'row', marginTop: 12 }}>
              <Button label="Retry" variant="outline" size="sm" onPress={() => load()} />
            </View>
          </Card>
        ) : null}

        {loading ? (
          <View style={{ padding: 48, alignItems: 'center' }}><ActivityIndicator color={C.primary} /></View>
        ) : (
          <>
            {/* Credits row */}
            <View style={s.creditsRow}>
              {(['quick', 'standard', 'extended'] as Tier[]).map((tier) => {
                const meta = TIER_META[tier];
                const count = credits?.[tier] || 0;
                return (
                  <View key={tier} style={s.creditCard}>
                    <View
                      style={[
                        s.creditAccent,
                        { backgroundImage: `linear-gradient(90deg, ${meta.accent[0]}, ${meta.accent[1]})` } as any,
                        { backgroundColor: meta.accent[0] },
                      ]}
                    />
                    <Text style={s.creditTier}>{meta.label}</Text>
                    <Text style={[s.creditNum, count === 0 && s.creditNumZero]}>{count}</Text>
                    <Text style={s.creditMeta}>credits available</Text>
                    <View style={s.creditDuration}>
                      <Text style={s.creditDurationText}>{meta.duration}</Text>
                    </View>
                  </View>
                );
              })}
            </View>

            {/* Smart CTA */}
            {totalCredits > 0 ? (
              <View style={s.quickCta}>
                <View style={s.quickCtaIcon}>
                  <Feather name="trending-up" size={22} color="#fff" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.quickCtaTitle}>
                    You have {ctaCount} {TIER_META[ctaTier].label} credit{ctaCount === 1 ? '' : 's'} ready to use
                  </Text>
                  <Text style={s.quickCtaSub}>
                    Apply one to any listing to jump to the top of search.
                  </Text>
                </View>
                <Pressable
                  onPress={() => { try { navigation.navigate('WebMyListings' as any); } catch { /* no-op */ } }}
                  style={[s.btnBuy, { paddingHorizontal: 18, paddingVertical: 9 }]}
                >
                  <Text style={[s.btnBuyText, { fontSize: 13 }]}>Boost a Listing</Text>
                </Pressable>
              </View>
            ) : null}

            {summary && summary.totalBoosts > 0 ? (
              <View style={s.statsGrid}>
                <SummaryStat label="Total boosts" value={String(summary.totalBoosts)} />
                <SummaryStat label="Total spent" value={`$${(summary.totalSpentCents / 100).toFixed(2)}`} />
                <SummaryStat
                  label="Avg lift"
                  value={`${summary.avgLiftPercentage >= 0 ? '+' : ''}${summary.avgLiftPercentage}%`}
                  valueColor={summary.avgLiftPercentage >= 0 ? '#3ECF8E' : '#EF4444'}
                />
                <SummaryStat label="Avg views / boost" value={String(summary.avgViewsPerBoost)} />
                <SummaryStat label="Avg inquiries" value={String(summary.avgInquiriesPerBoost)} />
                {summary.bestBoostType ? (
                  <SummaryStat
                    label="Best performing"
                    value={TIER_META[asTier(summary.bestBoostType)].label}
                  />
                ) : null}
              </View>
            ) : null}

            {/* Active boosts */}
            <View style={s.sectionHead}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Feather name="activity" size={18} color="#3ECF8E" />
                <Text style={s.sectionTitle}>Active Boosts</Text>
                {active.length > 0 ? (
                  <View style={s.countBadge}><Text style={s.countText}>{active.length}</Text></View>
                ) : null}
              </View>
            </View>

            {active.length === 0 ? (
              <View style={s.emptyState}>
                <Feather name="trending-up" size={32} color="#D1D5DB" />
                <Text style={s.emptyTitle}>No live boosts right now</Text>
                <Text style={s.emptySub}>
                  Boost a listing from My Listings to push it to the top of search results.
                </Text>
                <View style={{ marginTop: 16 }}>
                  <Button
                    label="Go to My Listings" variant="outline" size="sm"
                    onPress={() => { try { navigation.navigate('WebMyListings' as any); } catch { /* no-op */ } }}
                  />
                </View>
              </View>
            ) : (
              <View style={{ gap: 12 }}>
                {active.map((b) => <ActiveBoostCard key={b.listingId} boost={b} />)}
              </View>
            )}

            {/* Auto-Boost Schedules */}
            {schedules.length > 0 ? (
              <>
                <View style={[s.sectionHead, { marginTop: 32 }]}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Feather name="repeat" size={18} color={palette.amber} />
                    <Text style={s.sectionTitle}>Auto-Boost Schedules</Text>
                    <View style={s.countBadge}><Text style={s.countText}>{schedules.length}</Text></View>
                  </View>
                </View>
                <View style={{ gap: 10 }}>
                  {schedules.map((sch) => {
                    const tier = asTier(sch.boostType);
                    const meta = TIER_META[tier];
                    const next = sch.nextBoostAt ? new Date(sch.nextBoostAt) : null;
                    const busy = scheduleBusy === sch.id;
                    return (
                      <View key={sch.id} style={s.scheduleCard}>
                        <View style={[s.histIcon, { backgroundColor: meta.iconBg }]}>
                          <Feather name="repeat" size={16} color={meta.iconColor} />
                        </View>
                        <View style={{ flex: 1, minWidth: 160 }}>
                          <Text style={s.histTitle} numberOfLines={1}>{sch.listingTitle}</Text>
                          <Text style={s.histMeta} numberOfLines={1}>
                            {meta.label} · {sch.frequency.replace(/_/g, ' ')} at {sch.preferredTime}
                          </Text>
                          {next ? (
                            <Text style={[s.histMeta, { marginTop: 2 }]}>
                              Next: {next.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} at{' '}
                              {next.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}
                            </Text>
                          ) : null}
                        </View>
                        <View style={{ flexDirection: 'row', gap: 8 }}>
                          <Button
                            label={sch.isActive ? 'Pause' : 'Resume'}
                            variant="outline"
                            size="sm"
                            disabled={busy}
                            onPress={async () => {
                              setScheduleBusy(sch.id);
                              try {
                                await toggleAutoBoostSchedule(sch.id, !sch.isActive);
                                await load();
                              } catch (e: any) {
                                console.warn('[WebBoostManagement] toggle failed', e?.message || e);
                              } finally {
                                setScheduleBusy(null);
                              }
                            }}
                          />
                          <Button
                            label="Delete"
                            variant="outline"
                            size="sm"
                            disabled={busy}
                            onPress={async () => {
                              setScheduleBusy(sch.id);
                              try {
                                await deleteAutoBoostSchedule(sch.id);
                                await load();
                              } catch (e: any) {
                                console.warn('[WebBoostManagement] delete failed', e?.message || e);
                              } finally {
                                setScheduleBusy(null);
                              }
                            }}
                          />
                        </View>
                      </View>
                    );
                  })}
                </View>
              </>
            ) : null}

            {/* History */}
            <View style={[s.sectionHead, { marginTop: 32 }]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Feather name="clock" size={18} color={C.ink4} />
                <Text style={s.sectionTitle}>Boost History</Text>
              </View>
            </View>

            {history.length === 0 ? (
              <View style={s.emptyState}>
                <Feather name="clock" size={28} color="#D1D5DB" />
                <Text style={s.emptyTitle}>No prior boosts yet</Text>
                <Text style={s.emptySub}>Your boost history and lift metrics will appear here.</Text>
              </View>
            ) : (
              <View style={s.historyCard}>
                {history.map((h, i) => {
                  const tier = asTier(h.boostType);
                  const meta = TIER_META[tier];
                  const lift = h.liftPercentage ?? 0;
                  return (
                    <View key={h.id} style={[s.historyRow, i === history.length - 1 && { borderBottomWidth: 0 }]}>
                      <View style={[s.histIcon, { backgroundColor: meta.iconBg }]}>
                        <Feather name="trending-up" size={16} color={meta.iconColor} />
                      </View>
                      <View style={{ flex: 1, minWidth: 140 }}>
                        <Text style={s.histTitle} numberOfLines={1}>{h.listingTitle}</Text>
                        <Text style={s.histMeta} numberOfLines={1}>
                          {meta.label} · {formatRange(h.startedAt, h.expiresAt)}
                        </Text>
                      </View>
                      <View style={s.histStats}>
                        <HistStat label="views" value={h.viewsDuring ?? 0} />
                        <HistStat label="inquiries" value={h.inquiriesDuring ?? 0} />
                        <HistStat label="saves" value={h.savesDuring ?? 0} />
                      </View>
                      <View style={s.histLift}>
                        <Text style={[s.liftPct, lift >= 0 ? s.liftUp : s.liftDown]}>
                          {lift >= 0 ? '+' : ''}{lift}%
                        </Text>
                        <Text style={s.liftCost}>
                          {h.usedCredit ? 'Free' : `$${(h.pricePaidCents / 100).toFixed(2)}`}
                        </Text>
                      </View>
                    </View>
                  );
                })}
              </View>
            )}
          </>
        )}
      </ScrollView>
    </WebPage>
  );
}

function SummaryStat({ label, value, valueColor }: { label: string; value: string; valueColor?: string }) {
  return (
    <View style={s.summaryStat}>
      <Text style={[s.summaryStatValue, valueColor ? { color: valueColor } : null]} numberOfLines={1}>{value}</Text>
      <Text style={s.summaryStatLabel} numberOfLines={1}>{label}</Text>
    </View>
  );
}

function ActiveBoostCard({ boost }: { boost: ActiveBoost }) {
  const navigation = useNavigation<any>();
  const endMs = new Date(boost.expiresAt).getTime();
  const startMs = endMs - TIER_HOURS[boost.boostType] * 3600 * 1000;
  const now = Date.now();
  const elapsed = Math.max(0, Math.min(1, (now - startMs) / Math.max(1, endMs - startMs)));
  const tierLabel = TIER_META[boost.boostType].label;

  return (
    <View style={s.activeCard}>
      <View style={s.activeTop}>
        <View style={s.activePulse} />
        <View style={{ flex: 1 }}>
          <Text style={s.activeTitle}>{boost.listingTitle}</Text>
          <Text style={s.activeSub}>{tierLabel} · Started {timeAgo(startMs)}</Text>
<BoostedBadge msLeft={endMs - now} style={{ alignSelf: 'flex-start', marginTop: 6 }} />
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={s.timerNum}>{endsIn(boost.expiresAt)}</Text>
          <Text style={s.timerLabel}>remaining</Text>
        </View>
      </View>

      <View style={s.boostProgress}>
        <View style={s.progressTrack}>
          <View
            style={[
              s.progressFill,
              { width: `${elapsed * 100}%` as any },
              { backgroundImage: 'linear-gradient(90deg, #3ECF8E, #4ADE80)' } as any,
            ]}
          />
        </View>
        <View style={s.progressLabels}>
          <Text style={s.progressLabel}>Started {fmtClock(startMs)}</Text>
          <Text style={s.progressLabel}>Ends {fmtClock(endMs)}</Text>
        </View>
      </View>

      <View style={s.activeBottom}>
        <Button
          label="View Listing" variant="outline" size="sm"
          onPress={() => { try { navigation.navigate('WebHostListingDetail' as any, { listingId: boost.listingId }); } catch { /* no-op */ } }}
        />
        <Button
          label="Extend Boost" size="sm"
          onPress={() => { try { navigation.navigate('WebListingBoost' as any, { listingId: boost.listingId }); } catch { /* no-op */ } }}
        />
      </View>
    </View>
  );
}

const HistStat = ({ label, value }: { label: string; value: number }) => (
  <View style={{ alignItems: 'center', minWidth: 44 }}>
    <Text style={s.histStatNum}>{value}</Text>
    <Text style={s.histStatLabel}>{label}</Text>
  </View>
);

const s = StyleSheet.create({
  pageHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, marginBottom: 28 },
  pageTitle: { fontSize: 26, fontWeight: '800', color: C.ink, letterSpacing: -0.5 },
  pageSub: { fontSize: 14, color: C.ink3, marginTop: 4, marginLeft: 34 },

  btnBuy: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    paddingVertical: 10, paddingHorizontal: 22,
    borderRadius: 10,
    backgroundImage: 'linear-gradient(135deg, palette.coral, #e83a2a)' as any,
    backgroundColor: C.primary,
  },
  btnBuyText: { color: '#fff', fontSize: 14, fontWeight: '700' },

  creditsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginBottom: 28 },
  creditCard: {
    flex: 1, minWidth: 220,
    backgroundColor: C.bg, borderRadius: 14,
    borderWidth: 1, borderColor: C.lineLight, padding: 20,
    position: 'relative', overflow: 'hidden',
  },
  creditAccent: { position: 'absolute', top: 0, left: 0, right: 0, height: 3 },
  creditTier: { fontSize: 12, fontWeight: '700', color: C.ink4, textTransform: 'uppercase', letterSpacing: 0.5 },
  creditNum: { fontSize: 36, fontWeight: '900', color: C.ink, marginVertical: 4 },
  creditNumZero: { color: '#D1D5DB' },
  creditMeta: { fontSize: 12, color: C.ink4 },
  creditDuration: {
    marginTop: 8, paddingHorizontal: 8, paddingVertical: 3,
    backgroundColor: C.bg2, borderRadius: 6, alignSelf: 'flex-start',
  },
  creditDurationText: { fontSize: 11, fontWeight: '600', color: C.ink3 },

  quickCta: {
    flexDirection: 'row', alignItems: 'center', gap: 16, flexWrap: 'wrap',
    backgroundImage: 'linear-gradient(135deg, #FFF5F5, #FFF0E0)' as any,
    backgroundColor: '#FFF5F5',
    borderWidth: 1, borderColor: 'rgba(255,107,91,0.15)',
    borderRadius: 14, paddingVertical: 20, paddingHorizontal: 24,
    marginBottom: 28,
  },
  quickCtaIcon: {
    width: 48, height: 48, borderRadius: 12,
    alignItems: 'center', justifyContent: 'center',
    backgroundImage: 'linear-gradient(135deg, palette.coral, #e83a2a)' as any,
    backgroundColor: C.primary,
  },
  quickCtaTitle: { fontSize: 15, fontWeight: '700', color: C.ink },
  quickCtaSub: { fontSize: 13, color: C.ink3, marginTop: 2 },

  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 },
  sectionTitle: { fontSize: 18, fontWeight: '700', color: C.ink },
  countBadge: { backgroundColor: '#3ECF8E', paddingVertical: 2, paddingHorizontal: 8, borderRadius: 99, marginLeft: 4 },
  countText: { fontSize: 12, fontWeight: '600', color: '#fff' },

  activeCard: {
    backgroundColor: C.bg, borderRadius: 14,
    borderWidth: 1, borderColor: C.lineLight, overflow: 'hidden',
  },
  activeTop: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 18, paddingHorizontal: 20 },
  activePulse: {
    width: 10, height: 10, borderRadius: 5, backgroundColor: '#3ECF8E',
    boxShadow: '0 0 0 3px rgba(62,207,142,0.2)' as any,
  },
  activeTitle: { fontSize: 15, fontWeight: '700', color: C.ink },
  activeSub: { fontSize: 12, color: C.ink3, marginTop: 2 },
  timerNum: { fontSize: 20, fontWeight: '900', color: C.primary },
  timerLabel: { fontSize: 11, color: C.ink4 },

  boostProgress: { paddingHorizontal: 20, marginBottom: 14 },
  progressTrack: { width: '100%', height: 6, backgroundColor: C.lineLight, borderRadius: 3, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 3, backgroundColor: '#3ECF8E' },
  progressLabels: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 },
  progressLabel: { fontSize: 10, color: C.ink4 },

  activeBottom: {
    flexDirection: 'row', gap: 8,
    paddingVertical: 14, paddingHorizontal: 20,
    backgroundColor: '#FAFBFC',
    borderTopWidth: 1, borderTopColor: C.lineLight,
  },

  emptyState: {
    backgroundColor: C.bg, borderRadius: 14,
    borderWidth: 2, borderStyle: 'dashed', borderColor: C.line,
    paddingVertical: 40, paddingHorizontal: 24, alignItems: 'center',
    marginBottom: 12,
  },
  emptyTitle: { fontSize: 16, fontWeight: '700', color: C.ink2, marginTop: 12 },
  emptySub: { fontSize: 13, color: C.ink4, marginTop: 6, textAlign: 'center', maxWidth: 320 },

  historyCard: {
    backgroundColor: C.bg, borderRadius: 14,
    borderWidth: 1, borderColor: C.lineLight, overflow: 'hidden',
  },
  historyRow: {
    flexDirection: 'row', alignItems: 'center', gap: 16, flexWrap: 'wrap',
    paddingVertical: 14, paddingHorizontal: 20,
    borderBottomWidth: 1, borderBottomColor: C.lineLight,
  },
  histIcon: {
    width: 36, height: 36, borderRadius: 8,
    alignItems: 'center', justifyContent: 'center',
  },
  histTitle: { fontSize: 14, fontWeight: '600', color: C.ink },
  histMeta: { fontSize: 12, color: C.ink4, marginTop: 1 },
  histStats: { flexDirection: 'row', gap: 16 },
  histStatNum: { fontSize: 15, fontWeight: '800', color: C.ink },
  histStatLabel: { fontSize: 10, color: C.ink4 },
  histLift: { alignItems: 'flex-end', minWidth: 60 },
  liftPct: { fontSize: 16, fontWeight: '800' },
  liftUp: { color: '#3ECF8E' },
  liftDown: { color: '#EF4444' },
  liftCost: { fontSize: 11, color: C.ink4 },

  statsGrid: { flexDirection: 'row', gap: 10, flexWrap: 'wrap', marginBottom: 22 },
  summaryStat: {
    flexBasis: 150, flexGrow: 1, minWidth: 130,
    backgroundColor: C.bg, borderRadius: 12,
    borderWidth: 1, borderColor: C.lineLight,
    paddingVertical: 14, paddingHorizontal: 14,
  },
  summaryStatValue: { fontSize: 18, fontWeight: '800', color: C.ink },
  summaryStatLabel: { fontSize: 11, color: C.ink4, marginTop: 4 },

  scheduleCard: {
    flexDirection: 'row', alignItems: 'center', gap: 14, flexWrap: 'wrap',
    backgroundColor: C.bg, borderRadius: 12,
    borderWidth: 1, borderColor: C.lineLight,
    paddingVertical: 14, paddingHorizontal: 16,
  },
});
