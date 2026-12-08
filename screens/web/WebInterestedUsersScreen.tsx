import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, Pressable, StyleSheet, ActivityIndicator } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { C, Avatar, WebPage } from './_shell';
import { useAuth } from '../../contexts/AuthContext';
import { getSentInterestCards } from '../../services/discoverService';
import { displayNameOf } from '../../utils/displayName';
import { InviteToApplyButton, useHostInvites } from '../../components/InviteToApplySheet';

const GRADIENTS: Array<[string, string]> = [
  ['#FF6B6B', '#FFA500'],
  ['#4ECDC4', '#5B7FFF'],
  ['#A855F7', '#FF6B6B'],
  ['#3ECF8E', '#4ECDC4'],
  ['#3B82F6', '#A855F7'],
];

type Tab = 'all' | 'liked' | 'super' | 'matched';
type Sort = 'score' | 'newest' | 'name';

function initialsOf(name?: string): string {
  if (!name) return '?';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] || '') + (parts[1]?.[0] || '')).toUpperCase() || '?';
}

function timeAgo(iso?: string): string {
  if (!iso) return '';
  const ms = Date.now() - new Date(iso).getTime();
  if (ms < 0) return 'now';
  const m = Math.floor(ms / 60000);
  if (m < 60) return `${Math.max(1, m)}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d}d`;
  return `${Math.floor(d / 30)}mo`;
}

function fmtBudget(min?: number | null, max?: number | null): string | null {
  if (min == null && max == null) return null;
  const f = (n: number) => `$${n.toLocaleString()}`;
  if (min != null && max != null) return `${f(min)}–${f(max)}/mo`;
  if (min != null) return `${f(min)}+/mo`;
  return `up to ${f(max as number)}/mo`;
}

function fmtMoveIn(iso?: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function firstHood(p?: any): string | null {
  const list = p?.preferred_neighborhoods;
  if (Array.isArray(list) && list.length) return String(list[0]);
  if (typeof list === 'string' && list.trim()) return list.split(',')[0]?.trim() || null;
  return null;
}

export default function WebInterestedUsersScreen() {
  const hostInvites = useHostInvites();
  const navigation = useNavigation<any>();
  const { user } = useAuth();
  const [tab, setTab] = useState<Tab>('all');
  const [sort, setSort] = useState<Sort>('score');
  const [cards, setCards] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user?.id) { setLoading(false); return; }
    setLoading(true); setErr(null);
    try {
      setCards(await getSentInterestCards(user.id));
    } catch (e: any) {
      setErr(e?.message || 'Could not load your likes');
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => { load(); }, [load]);

  const counts = useMemo(() => {
    const total = cards.length;
    const matched = cards.filter((c: any) => c.status === 'accepted').length;
    const supers = cards.filter((c: any) => c.action === 'super_interest').length;
    const likes = cards.filter((c: any) => c.action === 'like').length;
    const waiting = cards.filter((c: any) => c.status !== 'accepted' && c.status !== 'passed').length;
    return { total, matched, supers, likes, waiting };
  }, [cards]);

  const filtered = useMemo(() => {
    const f = cards.filter((c: any) => {
      if (tab === 'liked') return c.action === 'like';
      if (tab === 'super') return c.action === 'super_interest';
      if (tab === 'matched') return c.status === 'accepted';
      return true;
    });
    return [...f].sort((a: any, b: any) => {
      const am = a.status === 'accepted', bm = b.status === 'accepted';
      if (am && !bm) return -1;
      if (bm && !am) return 1;
      if (sort === 'score') return (Number(b.match_score) || 0) - (Number(a.match_score) || 0);
      if (sort === 'name') return String(displayNameOf(a.recipient, '')).localeCompare(String(displayNameOf(b.recipient, '')));
      return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime();
    });
  }, [cards, tab, sort]);

  return (
    <WebPage>
      <ScrollView
        style={{ flex: 1, backgroundColor: C.bg2 }}
        contentContainerStyle={{ padding: 32, paddingBottom: 80, maxWidth: 960, width: '100%', alignSelf: 'center' }}
      >
        {/* Page header */}
        <View style={s.pageHead}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Feather name="heart" size={24} color={C.primary} />
            <Text style={s.pageTitle}>Interested Renters</Text>
          </View>
          <Text style={s.pageSub}>People who liked your listings and your outgoing likes</Text>
        </View>

        {/* Summary */}
        <View style={s.summaryRow}>
          <StatCard num={counts.total} label="Total Likes" color={C.primary} />
          <StatCard num={counts.matched} label="Mutual Matches" color="#3ECF8E" />
          <StatCard num={counts.supers} label="Super Likes" color="#A855F7" />
          <StatCard num={counts.waiting} label="Waiting" color="#3B82F6" />
        </View>

        {/* Controls */}
        <View style={s.controls}>
          <View style={s.tabGroup}>
            {(
              [
                ['all', 'All', counts.total],
                ['liked', 'Likes', counts.likes],
                ['super', 'Super Likes', counts.supers],
                ['matched', 'Matched', counts.matched],
              ] as const
            ).map(([k, l, n], i, arr) => {
              const active = tab === k;
              return (
                <Pressable
                  key={k}
                  onPress={() => setTab(k as Tab)}
                  style={[
                    s.tabBtn,
                    i < arr.length - 1 && { borderRightWidth: 1, borderRightColor: C.line },
                    active && { backgroundColor: C.primary },
                  ]}
                >
                  <Text style={[s.tabText, active && { color: '#fff' }]}>{l}</Text>
                  {n > 0 ? (
                    <View style={[s.tabCount, active && { backgroundColor: '#fff' }]}>
                      <Text style={[s.tabCountText, active && { color: C.primary }]}>{n}</Text>
                    </View>
                  ) : null}
                </Pressable>
              );
            })}
          </View>

          <View style={s.sortGroup}>
            <Text style={s.sortLabel}>Sort:</Text>
            {(['score','newest','name'] as const).map((k) => {
              const active = sort === k;
              return (
                <Pressable
                  key={k}
                  onPress={() => setSort(k)}
                  style={[s.sortBtn, active && s.sortBtnActive]}
                >
                  <Text style={[s.sortText, active && { color: C.primary }]}>
                    {k === 'score' ? 'Score' : k === 'newest' ? 'Newest' : 'Name'}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {!user ? (
          <View style={{ padding: 32 }}><Text style={{ color: C.ink2 }}>Sign in to view your likes.</Text></View>
        ) : loading ? (
          <View style={{ padding: 48, alignItems: 'center' }}><ActivityIndicator color={C.primary} /></View>
        ) : err ? (
          <View style={{ padding: 24, borderRadius: 12, backgroundColor: '#FEF2F2', borderWidth: 1, borderColor: '#FCA5A5', marginTop: 16 }}>
            <Text style={{ color: '#B91C1C', fontWeight: '700' }}>{err}</Text>
            <Pressable onPress={load} style={[s.sortBtn, { alignSelf: 'flex-start', marginTop: 10 }]}>
              <Text style={s.sortText}>Retry</Text>
            </Pressable>
          </View>
        ) : filtered.length === 0 ? (
          <View style={s.emptyState}>
            <Feather name="heart" size={28} color="#D1D5DB" />
            <Text style={s.emptyTitle}>Nothing to show here yet</Text>
            <Text style={s.emptySub}>
              {tab === 'matched' ? 'No mutual matches yet — keep liking promising renters.' :
               tab === 'super' ? 'You haven’t sent any super likes yet.' :
               tab === 'liked' ? 'You haven’t liked anyone yet.' :
               'Once renters start liking your listings they’ll appear here.'}
            </Text>
          </View>
        ) : (
          <View style={{ gap: 10 }}>
            {filtered.map((c: any, idx: number) => (
              <RenterCard key={c.id} c={c} idx={idx} navigation={navigation} />
            ))}
          </View>
        )}
      </ScrollView>
    </WebPage>
  );
}

function StatCard({ num, label, color }: { num: number; label: string; color?: string }) {
  return (
    <View style={s.statCard}>
      <Text style={[s.statNum, color ? { color } : null]}>{num}</Text>
      <Text style={s.statLabel}>{label}</Text>
    </View>
  );
}

function Tag({ text, variant }: { text: string; variant: 'budget' | 'hood' | 'movein' }) {
  const styleMap = {
    budget: { bg: 'rgba(62,207,142,0.10)', fg: '#3ECF8E' },
    hood:   { bg: 'rgba(91,127,255,0.10)', fg: '#5B7FFF' },
    movein: { bg: 'rgba(255,165,0,0.10)',  fg: '#D97706' },
  }[variant];
  return (
    <View style={[s.tag, { backgroundColor: styleMap.bg }]}>
      <Text style={[s.tagText, { color: styleMap.fg }]}>{text}</Text>
    </View>
  );
}

function RenterCard({ c, idx, navigation }: { c: any; idx: number; navigation: any }) {
  const r = c.recipient || {};
  const p = c.recipient_profile || {};
  const name = displayNameOf(r, 'Member');
  const grad = GRADIENTS[idx % GRADIENTS.length];
  const matched = c.status === 'accepted';
  const passed = c.status === 'passed';
  const isSuper = c.action === 'super_interest';
  const score = c.match_score != null ? Math.round(Number(c.match_score)) : null;

  const budget = fmtBudget(p.budget_min, p.budget_max);
  const hood = firstHood(p);
  const moveIn = fmtMoveIn(p.move_in_date);

  const scoreClass =
    score == null ? null :
    score >= 80 ? { backgroundImage: 'linear-gradient(135deg, #4ADE80, #22C55E)', backgroundColor: '#22C55E' } :
    score >= 60 ? { backgroundImage: 'linear-gradient(135deg, #FBBF24, #F59E0B)', backgroundColor: '#F59E0B' } :
                  { backgroundImage: 'linear-gradient(135deg, #FF6B5B, #EF4444)', backgroundColor: '#EF4444' };

  const statusStyle =
    matched ? s.statusMatched : passed ? s.statusPassed : s.statusWaiting;
  const statusText = matched ? 'Matched' : passed ? 'Passed' : 'Waiting';

  const borderStyle =
    matched ? { borderLeftWidth: 4, borderLeftColor: '#3ECF8E' } :
    isSuper ? { borderLeftWidth: 4, borderLeftColor: '#A855F7' } : null;

  return (
    <View style={[s.renterCard, borderStyle, passed && { opacity: 0.6 }]}>
      <View style={s.cardInner}>
        <Avatar initials={initialsOf(name)} size={52} gradient={grad} />

        <View style={{ flex: 1, minWidth: 140 }}>
          <Text style={s.renterName} numberOfLines={1}>{name}</Text>
          <View style={s.renterMeta}>
            {r.occupation ? (
              <View style={s.metaItem}>
                <Feather name="briefcase" size={12} color={C.ink4} />
                <Text style={s.metaText}>{r.occupation}</Text>
              </View>
            ) : null}
            {r.occupation && r.city ? <Text style={s.metaText}>·</Text> : null}
            {r.city ? (
              <View style={s.metaItem}>
                <Feather name="map-pin" size={12} color={C.ink4} />
                <Text style={s.metaText}>{r.city}</Text>
              </View>
            ) : null}
          </View>
          {(budget || hood || moveIn) ? (
            <View style={s.renterTags}>
              {budget ? <Tag text={budget} variant="budget" /> : null}
              {hood ? <Tag text={hood} variant="hood" /> : null}
              {moveIn ? <Tag text={moveIn} variant="movein" /> : null}
            </View>
          ) : null}
        </View>

        {score != null ? (
          <View style={[s.scorePill, scoreClass as any]}>
            <Text style={s.scoreText}>{score}</Text>
          </View>
        ) : null}

        <View style={[s.statusBadge, statusStyle]}>
          <Text style={[s.statusText, statusStyle]}>{statusText}</Text>
        </View>

        <Text style={s.timeAgo}>{timeAgo(c.created_at)}</Text>

        <View style={s.actions}>
          <Pressable
            onPress={() => { try { navigation.navigate('WebRenterProfileDetail' as any, { userId: r.id }); } catch { /* no-op */ } }}
            style={[s.btnAct, s.btnOutline]}
          >
            <Feather name="user" size={14} color={C.ink2} />
            <Text style={[s.btnActText, { color: C.ink2 }]}>Profile</Text>
          </Pressable>
          <Pressable
            onPress={() => { try { navigation.navigate('WebMessages' as any, { participantId: r.id }); } catch { /* no-op */ } }}
            style={[s.btnAct, matched ? s.btnGreen : s.btnPrimary]}
          >
            <Feather name="message-circle" size={14} color="#fff" />
            <Text style={[s.btnActText, { color: '#fff' }]}>{matched ? 'Chat' : 'Message'}</Text>
          </Pressable>
          <InviteToApplyButton renterId={r.id} renterName={displayNameOf(r, 'Renter')} defaultListingId={c.listing_id ?? null} host={hostInvites} compact />
        </View>
      </View>

      {matched ? (
        <View style={s.matchBanner}>
          <Feather name="check-circle" size={16} color="#3ECF8E" />
          <Text style={s.matchBannerText}>Mutual match! Start a conversation.</Text>
        </View>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  pageHead: { marginBottom: 24 },
  pageTitle: { fontSize: 26, fontWeight: '800', color: C.ink, letterSpacing: -0.5 },
  pageSub: { fontSize: 14, color: C.ink3, marginTop: 4, marginLeft: 34 },

  summaryRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginBottom: 24 },
  statCard: {
    flex: 1, minWidth: 140, paddingVertical: 16, paddingHorizontal: 20,
    backgroundColor: C.bg, borderRadius: 12, borderWidth: 1, borderColor: C.lineLight,
  },
  statNum: { fontSize: 28, fontWeight: '900', color: C.ink },
  statLabel: { fontSize: 12, color: C.ink4, fontWeight: '500', marginTop: 2 },

  controls: { flexDirection: 'row', alignItems: 'center', gap: 16, flexWrap: 'wrap', marginBottom: 20 },
  tabGroup: {
    flexDirection: 'row', backgroundColor: C.bg, borderWidth: 1, borderColor: C.line,
    borderRadius: 10, overflow: 'hidden',
  },
  tabBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 8, paddingHorizontal: 18 },
  tabText: { fontSize: 13, fontWeight: '600', color: C.ink3 },
  tabCount: { backgroundColor: C.primary, paddingHorizontal: 6, paddingVertical: 1, borderRadius: 99 },
  tabCountText: { fontSize: 10, fontWeight: '700', color: '#fff' },

  sortGroup: { flexDirection: 'row', alignItems: 'center', gap: 6, marginLeft: 'auto' as any },
  sortLabel: { fontSize: 12, color: C.ink4 },
  sortBtn: {
    paddingVertical: 5, paddingHorizontal: 12, borderRadius: 8,
    borderWidth: 1, borderColor: C.line, backgroundColor: C.bg,
  },
  sortBtnActive: { backgroundColor: 'rgba(255,107,91,0.08)', borderColor: 'rgba(255,107,91,0.2)' },
  sortText: { fontSize: 12, fontWeight: '600', color: C.ink3 },

  renterCard: { backgroundColor: C.bg, borderRadius: 14, borderWidth: 1, borderColor: C.lineLight, overflow: 'hidden' },
  cardInner: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 16, paddingHorizontal: 20, flexWrap: 'wrap' },

  renterName: { fontSize: 15, fontWeight: '700', color: C.ink },
  renterMeta: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginTop: 2 },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  metaText: { fontSize: 12, color: C.ink4 },

  renterTags: { flexDirection: 'row', gap: 6, flexWrap: 'wrap', marginTop: 6 },
  tag: { paddingVertical: 2, paddingHorizontal: 8, borderRadius: 6 },
  tagText: { fontSize: 11, fontWeight: '600' },

  scorePill: {
    width: 44, height: 44, borderRadius: 22,
    alignItems: 'center', justifyContent: 'center',
  },
  scoreText: { fontSize: 14, fontWeight: '800', color: '#fff' },

  statusBadge: { paddingVertical: 4, paddingHorizontal: 10, borderRadius: 6 },
  statusText: { fontSize: 11, fontWeight: '700' },
  statusWaiting: { backgroundColor: 'rgba(255,165,0,0.10)', color: '#D97706' },
  statusMatched: { backgroundColor: 'rgba(62,207,142,0.10)', color: '#3ECF8E' },
  statusPassed: { backgroundColor: 'rgba(148,163,184,0.15)', color: '#94A3B8' },

  timeAgo: { fontSize: 11, color: '#CBD5E1', minWidth: 32, textAlign: 'right' },

  actions: { flexDirection: 'row', gap: 6 },
  btnAct: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    paddingVertical: 8, paddingHorizontal: 14, borderRadius: 8,
  },
  btnActText: { fontSize: 13, fontWeight: '600' },
  btnOutline: { backgroundColor: C.bg, borderWidth: 1.5, borderColor: C.line },
  btnPrimary: { backgroundColor: C.primary },
  btnGreen: { backgroundColor: '#3ECF8E' },

  matchBanner: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    paddingVertical: 10, paddingHorizontal: 20,
    backgroundColor: 'rgba(62,207,142,0.06)',
    borderTopWidth: 1, borderTopColor: 'rgba(62,207,142,0.12)',
  },
  matchBannerText: { fontSize: 13, fontWeight: '600', color: '#3ECF8E' },

  emptyState: {
    backgroundColor: C.bg, borderRadius: 14,
    borderWidth: 2, borderStyle: 'dashed', borderColor: C.line,
    paddingVertical: 40, paddingHorizontal: 24, alignItems: 'center',
  },
  emptyTitle: { fontSize: 16, fontWeight: '700', color: C.ink2, marginTop: 12 },
  emptySub: { fontSize: 13, color: C.ink4, marginTop: 6, textAlign: 'center', maxWidth: 320 },
});
