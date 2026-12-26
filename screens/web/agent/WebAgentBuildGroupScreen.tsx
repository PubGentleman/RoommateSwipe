import { safeInitials } from '../../../utils/displayName';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, StyleSheet, TextInput, ActivityIndicator } from 'react-native';
import { useNavigation, useRoute, useFocusEffect } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { A, R, AgentShell, Card, H1, H3, H4, Sub, Small, Badge, Btn, Avatar } from './_shell';
import { useAuth } from '../../../contexts/AuthContext';
import {
  AgentRenter,
  getDiscoverableRenters,
  calculatePairCompatibility,
  createAgentGroup,
  sendAgentInvites,
  AgentGroup,
} from '../../../services/agentMatchmakerService';

import { palette } from '../../../constants/tokens';
const PALETTE = [palette.coral, '#4ECDC4', '#FFA500', palette.amber, '#5B7FFF', '#3ECF8E'];
function colorFor(seed: string) {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return PALETTE[h % PALETTE.length];
}
function initials(name: string) {
  return safeInitials(name);
}

export default function WebAgentBuildGroupScreen() {
  const nav = useNavigation<any>();
  const route = useRoute<any>();
  const { user } = useAuth();
  const initialRenterId: string | undefined = route.params?.renterId;
  const initialRenterIds: string[] | undefined = Array.isArray(route.params?.renterIds) ? route.params.renterIds : undefined;

  const [name, setName] = useState('New Roommate Group');
  const [neighborhood, setNeighborhood] = useState('');
  const [moveIn, setMoveIn] = useState('');
  const [size, setSize] = useState('4');
  const [budgetMin, setBudgetMin] = useState('1500');
  const [budgetMax, setBudgetMax] = useState('2200');
  const [message, setMessage] = useState('');

  const [renters, setRenters] = useState<AgentRenter[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<string[]>(
    initialRenterIds && initialRenterIds.length > 0 ? initialRenterIds : initialRenterId ? [initialRenterId] : []
  );
  const [submitting, setSubmitting] = useState(false);
  const [submitErr, setSubmitErr] = useState<string | null>(null);
  const reqRef = useRef(0);

  const load = useCallback(async () => {
    if (!user?.id) { setLoading(false); return; }
    const reqId = ++reqRef.current;
    setError(null);
    setLoading(true);
    try {
      const list = await getDiscoverableRenters(user.id, { limit: 60 });
      if (reqId !== reqRef.current) return;
      setRenters(list);
    } catch (e: any) {
      if (reqId === reqRef.current) setError(e?.message || 'Failed to load suggestions');
    } finally {
      if (reqId === reqRef.current) setLoading(false);
    }
  }, [user?.id]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  useEffect(() => {
    if (initialRenterId && !picked.includes(initialRenterId)) {
      setPicked(p => [...p, initialRenterId]);
    }
    if (initialRenterIds && initialRenterIds.length > 0) {
      setPicked(p => Array.from(new Set([...p, ...initialRenterIds])));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialRenterId, initialRenterIds?.join(',')]);

  const pickedSet = useMemo(() => new Set(picked), [picked]);
  const pickedRenters = useMemo(() => renters.filter(r => pickedSet.has(r.id)), [renters, pickedSet]);

  const ranked = useMemo(() => {
    const minB = Number(budgetMin) || 0;
    const maxB = Number(budgetMax) || Infinity;
    const hood = neighborhood.trim().toLowerCase();
    return renters
      .filter(r => {
        if (hood) {
          const hay = `${r.city || ''} ${r.neighborhood || ''} ${(r.preferred_neighborhoods || []).join(' ')}`.toLowerCase();
          if (!hay.includes(hood)) return false;
        }
        if ((r.budgetMax ?? 0) < minB) return false;
        if ((r.budgetMin ?? 0) > maxB) return false;
        return true;
      })
      .map(r => {
        let rank = 50;
        if (pickedRenters.length > 0) {
          const scores = pickedRenters
            .filter(p => p.id !== r.id)
            .map(p => calculatePairCompatibility(p, r));
          if (scores.length > 0) rank = Math.round(scores.reduce((a, b) => a + b, 0) / scores.length);
        } else {
          if (r.bio) rank += 5;
          if ((r.photos || []).length > 0) rank += 5;
          if (r.cleanliness && r.cleanliness >= 7) rank += 5;
        }
        return { renter: r, rank };
      })
      .sort((a, b) => b.rank - a.rank);
  }, [renters, pickedRenters, neighborhood, budgetMin, budgetMax]);

  const cap = Math.max(1, Number(size) || 4);
  const combinedMin = pickedRenters.reduce((s, r) => s + (r.budgetMin ?? 0), 0);
  const combinedMax = pickedRenters.reduce((s, r) => s + (r.budgetMax ?? 0), 0);
  const avgMatch = useMemo(() => {
    if (pickedRenters.length < 2) return 0;
    const pairs: number[] = [];
    for (let i = 0; i < pickedRenters.length; i++) {
      for (let j = i + 1; j < pickedRenters.length; j++) {
        pairs.push(calculatePairCompatibility(pickedRenters[i], pickedRenters[j]));
      }
    }
    return Math.round(pairs.reduce((a, b) => a + b, 0) / pairs.length);
  }, [pickedRenters]);

  const toggle = (id: string) => {
    setPicked(p => {
      if (p.includes(id)) return p.filter(x => x !== id);
      if (p.length >= cap) return p;
      return [...p, id];
    });
  };

  const handleCreate = async (sendInvites: boolean) => {
    if (!user?.id) { setSubmitErr('Sign in required'); return; }
    if (!name.trim()) { setSubmitErr('Group needs a name'); return; }
    setSubmitting(true);
    setSubmitErr(null);
    try {
      const draft: AgentGroup = {
        id: '',
        name: name.trim(),
        agentId: user.id,
        members: pickedRenters,
        memberIds: picked,
        groupStatus: sendInvites && picked.length > 0 ? 'invited' : 'assembling',
        avgCompatibility: avgMatch,
        combinedBudgetMin: combinedMin,
        combinedBudgetMax: combinedMax,
        coversRent: false,
        invites: [],
        createdAt: new Date().toISOString(),
        agentMessage: message || undefined,
      };
      const created = await createAgentGroup(draft);
      if (sendInvites && picked.length > 0) {
        await sendAgentInvites(
          user.id,
          user.name || 'Your agent',
          created.id,
          picked,
          null,
          message || `${user.name || 'Your agent'} would like to add you to "${name.trim()}"`,
          pickedRenters.map(r => ({ id: r.id, name: r.name, photo: r.photos?.[0] })),
        );
      }
      try { nav.navigate('WebAgentGroupDetail', { groupId: created.id }); } catch { /* no-op */ }
    } catch (e: any) {
      setSubmitErr(e?.message || 'Failed to create group');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AgentShell activeKey="WebAgentBuildGroup">
      <View style={s.headerRow}>
        <View style={{ flex: 1 }}>
          <H1>Build a Group</H1>
          <Sub style={{ marginTop: 8 }}>Mix and match renters into a high-compatibility group.</Sub>
        </View>
        <Btn label="Save Draft" variant="outline" feather="save" onPress={() => handleCreate(false)} />
      </View>

      <View style={s.twoCol}>
        <Card style={{ flex: 1 }}>
          <H3 style={{ marginBottom: 16 }}>Group Setup</H3>
          <Field label="Group name">
            <TextInput value={name} onChangeText={setName} placeholderTextColor={A.ink4} style={s.input} />
          </Field>
          <View style={{ flexDirection: 'row', gap: 12 }}>
            <Field label="Target neighborhood" style={{ flex: 1 }}>
              <TextInput value={neighborhood} onChangeText={setNeighborhood} placeholder="e.g. Crown Heights" placeholderTextColor={A.ink4} style={s.input} />
            </Field>
            <Field label="Move-in date" style={{ flex: 1 }}>
              <TextInput value={moveIn} onChangeText={setMoveIn} placeholder="e.g. Feb 1, 2026" placeholderTextColor={A.ink4} style={s.input} />
            </Field>
          </View>
          <View style={{ flexDirection: 'row', gap: 12 }}>
            <Field label="Group size" style={{ flex: 1 }}>
              <TextInput value={size} onChangeText={setSize} keyboardType="numeric" placeholderTextColor={A.ink4} style={s.input} />
            </Field>
            <Field label="Min $/person" style={{ flex: 1 }}>
              <TextInput value={budgetMin} onChangeText={setBudgetMin} keyboardType="numeric" placeholderTextColor={A.ink4} style={s.input} />
            </Field>
            <Field label="Max $/person" style={{ flex: 1 }}>
              <TextInput value={budgetMax} onChangeText={setBudgetMax} keyboardType="numeric" placeholderTextColor={A.ink4} style={s.input} />
            </Field>
          </View>

          <Field label="Invite message (optional)">
            <TextInput
              value={message}
              onChangeText={setMessage}
              placeholder="Tell renters why this group is a great fit"
              placeholderTextColor={A.ink4}
              multiline
              style={[s.input, { height: 80, textAlignVertical: 'top' as any }]}
            />
          </Field>

          <View style={s.summaryBox}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 }}>
              <Text style={{ fontSize: 13, fontWeight: '700', color: A.ink }}>
                Selected: {picked.length} of {cap}
              </Text>
              {avgMatch > 0 ? <Badge variant="success">{avgMatch}% avg match</Badge> : null}
            </View>
            <Small>Combined budget: ${combinedMin.toLocaleString()}-${combinedMax.toLocaleString()}/mo</Small>
            {submitErr ? <Small style={{ color: A.primaryDark, marginTop: 8 }}>{submitErr}</Small> : null}
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 14 }}>
              <Btn
                label={submitting ? 'Saving…' : 'Save as Draft'}
                variant="outline"
                style={{ flex: 1 }}
                onPress={() => !submitting && handleCreate(false)}
              />
              <Btn
                label={submitting ? 'Sending…' : `Create & Invite${picked.length > 0 ? ` (${picked.length})` : ''}`}
                feather="send"
                style={{ flex: 1, opacity: picked.length === 0 || submitting ? 0.6 : 1 }}
                onPress={() => !submitting && picked.length > 0 && handleCreate(true)}
              />
            </View>
          </View>
        </Card>

        <View style={{ flex: 1.4 }}>
          <View style={s.subHeader}>
            <H3>Suggested Renters</H3>
            <Badge variant="info">{pickedRenters.length > 0 ? 'Ranked by group fit' : 'AI-ranked'}</Badge>
          </View>
          {loading ? (
            <Card><View style={{ alignItems: 'center', paddingVertical: 32 }}><ActivityIndicator color={A.primary} /></View></Card>
          ) : error ? (
            <Card>
              <H4>Couldn't load suggestions</H4>
              <Sub style={{ marginTop: 6, marginBottom: 14 }}>{error}</Sub>
              <Btn label="Try again" feather="refresh-cw" onPress={load} />
            </Card>
          ) : ranked.length === 0 ? (
            <Card>
              <View style={{ alignItems: 'center', paddingVertical: 24, gap: 8 }}>
                <Feather name="users" size={28} color={A.ink4} />
                <H4>No renters match these filters</H4>
                <Sub>Loosen the neighborhood or budget to see more.</Sub>
              </View>
            </Card>
          ) : (
            <View style={{ gap: 12 }}>
              {ranked.slice(0, 20).map(({ renter: r, rank }) => {
                const isPicked = pickedSet.has(r.id);
                const disabled = !isPicked && picked.length >= cap;
                return (
                  <Card key={r.id} style={[s.renterCard, isPicked && { borderColor: A.primary, borderWidth: 2 }]}>
                    <Avatar initials={initials(r.name)} size={48} color={colorFor(r.id)} />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <H4>{r.name}</H4>
                        <Badge variant={rank >= 80 ? 'success' : rank >= 60 ? 'info' : 'warning'}>{rank}% match</Badge>
                      </View>
                      <Small style={{ marginTop: 2 }}>
                        {[r.neighborhood || r.city].filter(Boolean).join(' · ') || '—'}
                      </Small>
                      {(r.budgetMin || r.budgetMax) ? (
                        <Small style={{ marginTop: 2, color: A.success, fontWeight: '700' }}>
                          ${(r.budgetMin ?? 0).toLocaleString()}-${(r.budgetMax ?? 0).toLocaleString()}/mo
                        </Small>
                      ) : null}
                      {(r.interests || []).length > 0 ? (
                        <View style={{ flexDirection: 'row', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
                          {(r.interests || []).slice(0, 3).map(t => (
                            <View key={t} style={s.tag}>
                              <Text style={{ fontSize: 11, color: A.ink3, fontWeight: '600' }}>{t}</Text>
                            </View>
                          ))}
                        </View>
                      ) : null}
                    </View>
                    <Btn
                      label={isPicked ? 'Added' : disabled ? 'Full' : 'Add'}
                      feather={isPicked ? 'check' : disabled ? 'slash' : 'plus'}
                      size="sm"
                      variant={isPicked ? 'success' : 'outline'}
                      style={{ opacity: disabled ? 0.5 : 1 }}
                      onPress={() => !disabled && toggle(r.id)}
                    />
                  </Card>
                );
              })}
            </View>
          )}
        </View>
      </View>
    </AgentShell>
  );
}

function Field({ label, children, style }: { label: string; children: React.ReactNode; style?: any }) {
  return (
    <View style={[{ marginBottom: 14 }, style]}>
      <Text style={{ fontSize: 12, fontWeight: '600', color: A.ink2, marginBottom: 6, letterSpacing: 0.3 }}>
        {label.toUpperCase()}
      </Text>
      {children}
    </View>
  );
}

const s = StyleSheet.create({
  headerRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 24 },
  twoCol: { flexDirection: 'row', gap: 24, alignItems: 'flex-start' },
  input: {
    paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10, borderWidth: 1, borderColor: A.line,
    backgroundColor: A.bg2, fontSize: 14, color: A.ink,
    ...(({ outlineStyle: 'none' } as any)),
  },
  summaryBox: { marginTop: 16, padding: 16, backgroundColor: A.bg2, borderRadius: R.md, borderWidth: 1, borderColor: A.line },
  subHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
  renterCard: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14 },
  tag: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999, backgroundColor: A.bg2, borderWidth: 1, borderColor: A.line },
});
