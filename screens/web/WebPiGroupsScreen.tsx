import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, Pressable, StyleSheet, TextInput, ScrollView, Platform, ActivityIndicator } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { HostShell, Btn, H1, Sub, H, R } from './host/_shell';
import { notify } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import { getGroups } from '../../services/groupService';

type GroupCard = {
  id: string;
  name: string;
  size: string;
  bedrooms: string;
  status?: 'forming' | 'preformed';
  score: number;
  scoreColor: 'green' | 'gold' | 'coral';
  city: string;
  budget: string;
  moveIn: string;
  gender: string;
  neighborhoods: string[];
  amenities: string[];
  rationale: string;
  forming?: { accepted: number; total: number };
  primaryAction?: 'claim' | 'contact' | 'watch';
};

const PI_PURPLE = '#A855F7';
const SCORE_COLORS = { green: '#4ADE80', gold: '#FBBF24', coral: H.primary };

function scoreColor(score: number): 'green' | 'gold' | 'coral' {
  if (score >= 85) return 'green';
  if (score >= 65) return 'gold';
  return 'coral';
}
function fmtBudget(min?: number, max?: number) {
  if (min && max) return `$${min.toLocaleString()} – $${max.toLocaleString()} /mo each`;
  if (max) return `Up to $${max.toLocaleString()} /mo each`;
  return 'Budget flexible';
}
function fmtDateRange(start?: string, end?: string) {
  const fmt = (d: string) => new Date(d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  if (start && end) return `${fmt(start)} – ${fmt(end)}`;
  if (start) return `From ${fmt(start)}`;
  return 'Flexible';
}

function mapGroup(g: any): GroupCard {
  const members = Array.isArray(g.members) ? g.members.filter((m: any) => m.status !== 'rejected') : [];
  const total = g.target_size || g.max_members || members.length || 1;
  const accepted = members.filter((m: any) => m.status === 'accepted' || m.status === 'active').length;
  const forming = accepted > 0 && accepted < total;
  const preformed = !forming && accepted === total && total >= 2;
  const score = Math.round(g.compatibility_score || g.match_score || 0);
  const neighborhoods: string[] = g.preferred_neighborhoods || g.neighborhoods || [];
  const amenities: string[] = g.preferred_amenities || g.amenities || [];

  return {
    id: g.id,
    name: g.name || 'Untitled group',
    size: forming ? `${accepted} / ${total}` : `${members.length || total} members`,
    bedrooms: g.bedrooms ? `${g.bedrooms} BR` : 'Any BR',
    status: preformed ? 'preformed' : forming ? 'forming' : undefined,
    score,
    scoreColor: scoreColor(score),
    city: g.city || 'Any city',
    budget: fmtBudget(g.budget_min, g.budget_max),
    moveIn: fmtDateRange(g.move_in_start, g.move_in_end),
    gender: g.gender_preference || 'Mixed',
    neighborhoods: neighborhoods.slice(0, 4),
    amenities: amenities.slice(0, 4),
    rationale: g.description || g.notes || 'A potential group match for your listings — review their preferences.',
    forming: forming ? { accepted, total } : undefined,
    primaryAction: preformed ? 'contact' : forming ? 'watch' : 'claim',
  };
}

function ScoreRing({ value, color }: { value: number; color: 'green' | 'gold' | 'coral' }) {
  const c = SCORE_COLORS[color];
  return (
    <View style={[s.scoreRing, { borderColor: c }]}>
      <Text style={[s.scoreValue, { color: c }]}>{value}</Text>
      <Text style={s.scoreLabel}>MATCH</Text>
    </View>
  );
}
function Chip({ label, bg, fg }: { label: string; bg: string; fg: string }) {
  return <View style={[s.chip, { backgroundColor: bg }]}><Text style={[s.chipText, { color: fg }]}>{label}</Text></View>;
}
function MetaRow({ icon, text }: { icon: keyof typeof Feather.glyphMap; text: string }) {
  return (
    <View style={s.metaRow}>
      <Feather name={icon} size={13} color={H.ink3} />
      <Text style={s.metaText}>{text}</Text>
    </View>
  );
}

function GroupCardView({ g, onClaim, onContact, onDetails, onWatch }: {
  g: GroupCard;
  onClaim: () => void;
  onContact: () => void;
  onDetails: () => void;
  onWatch: () => void;
}) {
  return (
    <View style={s.card}>
      <View style={s.cardTop}>
        <View style={s.badges}>
          <Chip label={g.size} bg="rgba(168,85,247,0.15)" fg={PI_PURPLE} />
          <Chip label={g.bedrooms} bg="rgba(59,130,246,0.15)" fg="#3B82F6" />
          {g.status === 'forming' ? <Chip label="Forming" bg="rgba(245,158,11,0.15)" fg="#F59E0B" /> : null}
          {g.status === 'preformed' ? <Chip label="Pre-formed" bg="rgba(46,204,113,0.15)" fg="#2ECC71" /> : null}
        </View>
        {g.score > 0 ? <ScoreRing value={g.score} color={g.scoreColor} /> : null}
      </View>

      <View style={s.cardBody}>
        <Text style={{ fontSize: 15, fontWeight: '700', color: H.ink, marginBottom: 8 }} numberOfLines={1}>{g.name}</Text>
        <MetaRow icon="map-pin" text={g.city} />
        <MetaRow icon="dollar-sign" text={g.budget} />
        <MetaRow icon="calendar" text={`Move-in: ${g.moveIn}`} />
        <MetaRow icon="users" text={g.gender} />

        {g.neighborhoods.length > 0 ? (
          <View style={s.tagRow}>
            {g.neighborhoods.map((n) => (
              <View key={n} style={s.neighborhoodTag}><Text style={s.neighborhoodTagText}>{n}</Text></View>
            ))}
          </View>
        ) : null}

        {g.amenities.length > 0 ? (
          <View style={s.tagRow}>
            {g.amenities.map((a) => (
              <View key={a} style={s.amenityChip}><Text style={s.amenityChipText}>{a}</Text></View>
            ))}
          </View>
        ) : null}

        {g.forming ? (
          <View style={{ marginBottom: 12 }}>
            <View style={s.formingLabelRow}>
              <Text style={s.formingLabel}>Acceptance</Text>
              <Text style={s.formingLabel}>{g.forming.accepted} of {g.forming.total} accepted</Text>
            </View>
            <View style={s.formingBar}>
              <View style={[s.formingBarFill, { width: `${(g.forming.accepted / g.forming.total) * 100}%` }]} />
            </View>
          </View>
        ) : null}

        <View style={s.rationale}>
          <Text style={s.rationaleLabel}>π Pi&rsquo;s take</Text>
          <Text style={s.rationaleText} numberOfLines={3}>{g.rationale}</Text>
        </View>
      </View>

      <View style={s.cardFooter}>
        {g.primaryAction === 'claim' ? (
          <>
            <Pressable style={[s.footerBtn, { backgroundColor: PI_PURPLE }]} onPress={onClaim}>
              <Text style={[s.footerBtnText, { color: '#fff' }]}>Claim Group</Text>
            </Pressable>
            <Pressable style={[s.footerBtn, { backgroundColor: H.bg2 }]} onPress={onDetails}>
              <Text style={[s.footerBtnText, { color: H.ink2 }]}>Details</Text>
            </Pressable>
          </>
        ) : null}
        {g.primaryAction === 'contact' ? (
          <>
            <Pressable style={[s.footerBtn, { backgroundColor: 'rgba(46,204,113,0.12)' }]} onPress={onContact}>
              <Text style={[s.footerBtnText, { color: '#2ECC71' }]}>Contact Group</Text>
            </Pressable>
            <Pressable style={[s.footerBtn, { backgroundColor: H.bg2 }]} onPress={onDetails}>
              <Text style={[s.footerBtnText, { color: H.ink2 }]}>Details</Text>
            </Pressable>
          </>
        ) : null}
        {g.primaryAction === 'watch' ? (
          <Pressable style={[s.footerBtn, { backgroundColor: H.bg2, flex: 1 }]} onPress={onWatch}>
            <Text style={[s.footerBtnText, { color: H.ink2 }]}>Watch · Not Claimable Yet</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

export default function WebPiGroupsScreen() {
  const navigation = useNavigation<any>();
  const { user } = useAuth();
  const [groups, setGroups] = useState<GroupCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [city, setCity] = useState('');
  const [minBudget, setMinBudget] = useState('');
  const [maxBudget, setMaxBudget] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getGroups(city || undefined);
      setGroups((data || []).map(mapGroup));
    } catch (e: any) {
      notify(e?.message || 'Could not load groups');
    } finally {
      setLoading(false);
    }
  }, [city]);

  useEffect(() => { load(); }, [load]);

  const filtered = useMemo(() => {
    const min = minBudget ? parseInt(minBudget, 10) : 0;
    const max = maxBudget ? parseInt(maxBudget, 10) : Infinity;
    return groups
      .filter((g) => {
        if (!min && !maxBudget) return true;
        const m = g.budget.match(/\$([\d,]+)\s*–\s*\$([\d,]+)/);
        if (!m) return true;
        const gMin = parseInt(m[1].replace(/,/g, ''), 10);
        const gMax = parseInt(m[2].replace(/,/g, ''), 10);
        return gMax >= min && gMin <= max;
      })
      .sort((a, b) => b.score - a.score);
  }, [groups, minBudget, maxBudget]);

  const onClaim = (g: GroupCard) => {
    notify(`Claiming "${g.name}"`);
    try { navigation.navigate('WebPayment' as any, { plan: 'pro', billingCycle: 'monthly', isHost: true }); } catch {}
  };
  const onContact = (g: GroupCard) => { try { navigation.navigate('WebMessages' as any, { groupId: g.id }); } catch {} };
  const onWatch = (g: GroupCard) => notify(`You'll be notified when "${g.name}" is ready`);
  const onDetails = (id: string) => { try { navigation.navigate('WebPiGroupDetail' as any, { id }); } catch {} };

  return (
    <HostShell activeKey="WebPiGroups">
      <View style={s.header}>
        <View style={s.headerTitleRow}>
          <View style={s.piIcon}><Text style={{ fontSize: 18, fontWeight: '700', color: H.primary }}>π</Text></View>
          <H1>Pi Matched Groups</H1>
        </View>
      </View>

      <View style={s.claimsBanner}>
        <View style={s.claimsLeft}>
          <Feather name="zap" size={16} color={H.info} />
          <Text style={s.claimsText}>
            <Text style={{ color: H.info, fontWeight: '700' }}>Free claims</Text> reset monthly · Upgrade for unlimited contacts
          </Text>
        </View>
        <Btn label="Upgrade Plan" size="sm" onPress={() => { try { navigation.navigate('WebHostPricing' as any); } catch {} }} />
      </View>

      <View style={s.filterBar}>
        <TextInput
          value={city}
          onChangeText={setCity}
          placeholder="City (e.g. Brooklyn)"
          placeholderTextColor={H.ink4}
          style={[s.input, { width: 180 }]}
        />
        <TextInput
          value={minBudget}
          onChangeText={setMinBudget}
          placeholder="Min Budget"
          placeholderTextColor={H.ink4}
          keyboardType="numeric"
          style={[s.input, { width: 110 }]}
        />
        <TextInput
          value={maxBudget}
          onChangeText={setMaxBudget}
          placeholder="Max Budget"
          placeholderTextColor={H.ink4}
          keyboardType="numeric"
          style={[s.input, { width: 110 }]}
        />
        <Pressable style={s.sortBtn} onPress={load}>
          <Feather name="refresh-cw" size={13} color={H.ink2} />
          <Text style={{ color: H.ink2, fontSize: 13, marginLeft: 6 }}>Refresh</Text>
        </Pressable>
      </View>

      {loading ? (
        <View style={{ paddingVertical: 64, alignItems: 'center' }}>
          <ActivityIndicator color={H.primary} />
        </View>
      ) : filtered.length === 0 ? (
        <View style={{ paddingVertical: 64, alignItems: 'center' }}>
          <Feather name="users" size={28} color={H.ink4} />
          <Text style={{ marginTop: 12, fontSize: 15, fontWeight: '700', color: H.ink2 }}>
            {groups.length === 0 ? 'No matched groups yet' : 'No groups match your filters'}
          </Text>
          <Sub style={{ marginTop: 4, textAlign: 'center', maxWidth: 360 }}>
            {groups.length === 0
              ? 'Pi will surface groups here as renters create them and we find a fit for your listings.'
              : 'Try clearing your budget or city filter.'}
          </Sub>
        </View>
      ) : (
        <ScrollView contentContainerStyle={s.grid} showsVerticalScrollIndicator={false}>
          {filtered.map((g) => (
            <View key={g.id} style={s.gridItem}>
              <GroupCardView
                g={g}
                onClaim={() => onClaim(g)}
                onContact={() => onContact(g)}
                onWatch={() => onWatch(g)}
                onDetails={() => onDetails(g.id)}
              />
            </View>
          ))}
        </ScrollView>
      )}

      <View style={{ height: 32 }} />
    </HostShell>
  );
}

const s = StyleSheet.create({
  header: { marginBottom: 24 },
  headerTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  piIcon: {
    width: 36, height: 36, borderRadius: 18,
    backgroundColor: 'rgba(255,107,107,0.15)',
    alignItems: 'center', justifyContent: 'center',
  },

  claimsBanner: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: H.infoLight, borderWidth: 1, borderColor: 'rgba(91,127,255,0.25)',
    borderRadius: R.md, paddingVertical: 14, paddingHorizontal: 18, marginBottom: 24, gap: 12,
  },
  claimsLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  claimsText: { fontSize: 14, color: H.ink, flex: 1 },

  filterBar: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 24, alignItems: 'center' },
  input: {
    paddingHorizontal: 14, paddingVertical: 8,
    borderRadius: R.sm, borderWidth: 1, borderColor: H.line,
    backgroundColor: H.bg, color: H.ink, fontSize: 14,
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : {}),
  },
  sortBtn: {
    marginLeft: 'auto',
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: 14, paddingVertical: 8,
    borderRadius: R.sm, borderWidth: 1, borderColor: H.line, backgroundColor: H.bg,
  },

  grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -10 },
  gridItem: { width: '50%', paddingHorizontal: 10, marginBottom: 20 },

  card: { backgroundColor: H.bg, borderWidth: 1, borderColor: H.line, borderRadius: R.lg, overflow: 'hidden' },
  cardTop: {
    paddingTop: 16, paddingHorizontal: 18, paddingBottom: 12,
    flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12,
  },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, flex: 1 },
  chip: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: R.sm },
  chipText: { fontSize: 11, fontWeight: '700' },

  scoreRing: { width: 52, height: 52, borderRadius: 26, borderWidth: 3, alignItems: 'center', justifyContent: 'center' },
  scoreValue: { fontSize: 16, fontWeight: '800', lineHeight: 18 },
  scoreLabel: { fontSize: 8, color: H.ink3, letterSpacing: 0.5, fontWeight: '700' },

  cardBody: { paddingHorizontal: 18, paddingBottom: 16 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 },
  metaText: { fontSize: 13, color: H.ink2 },

  tagRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6, marginBottom: 6 },
  neighborhoodTag: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999, backgroundColor: H.bg2 },
  neighborhoodTagText: { fontSize: 11, color: H.ink2, fontWeight: '500' },
  amenityChip: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: R.sm, backgroundColor: '#E6F8F6' },
  amenityChipText: { fontSize: 11, color: '#0E8A80', fontWeight: '600' },

  formingLabelRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 6, marginBottom: 6 },
  formingLabel: { fontSize: 12, color: H.ink3 },
  formingBar: { height: 6, borderRadius: 3, backgroundColor: H.bg3, overflow: 'hidden' },
  formingBarFill: { height: '100%', backgroundColor: '#F59E0B', borderRadius: 3 },

  rationale: {
    backgroundColor: 'rgba(168,85,247,0.08)', borderRadius: R.sm,
    paddingHorizontal: 12, paddingVertical: 10, marginTop: 10, marginBottom: 4,
  },
  rationaleLabel: { fontSize: 11, fontWeight: '700', color: PI_PURPLE, marginBottom: 4 },
  rationaleText: { fontSize: 13, color: H.ink2, lineHeight: 19 },

  cardFooter: {
    paddingHorizontal: 18, paddingVertical: 12,
    borderTopWidth: 1, borderTopColor: H.line,
    flexDirection: 'row', gap: 8,
  },
  footerBtn: { flex: 1, paddingVertical: 10, paddingHorizontal: 12, borderRadius: R.sm, alignItems: 'center', justifyContent: 'center' },
  footerBtnText: { fontSize: 13, fontWeight: '700' },
});
