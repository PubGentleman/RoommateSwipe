/**
 * Web group swipe deck (Errol, Dec 7 2026). Same behavior as the native screens/renter/GroupsScreen.tsx deck:
 *   Like  -> group_likes row (draft 94 notifies the group's admins; liking a full group or a group with a block is refused)
 *   Skip  -> nothing is written (skips are kept for this browser session only, like native)
 *   Undo  -> takes back the last swipe; a like is deleted on the server. Gated on hasActiveUndoPass() exactly like native.
 *   When an admin likes you back the group shows "Liked you back" with a Join button (join_open_group). The native deck's
 *   join-request button (which always failed but still showed a success alert) is not copied.
 * Deck = open groups (list_open_groups) I am not in, not full, not already liked, not skipped — with the same filters as search.
 */
import { BudgetRangeSlider } from '../../components/BudgetRangeSlider';
import { BUDGET_NO_LIMIT } from '../../utils/money';
import React, { useCallback, useMemo, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, ActivityIndicator, Pressable, TextInput, useWindowDimensions } from 'react-native';
import { LiveG1Card } from '../../components/groups/LiveG1Card';
import { G1, fromGroupRow } from '../../utils/groupG1';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { C, Card, Badge, Button, H2, Sub, WebPage } from './_shell';
import { notify } from './_actions';
import { endSentence } from '../../utils/displayName';
import { useAuth } from '../../contexts/AuthContext';
import { getOpenGroupsPublic, joinGroup } from '../../services/groupService';
import { getMyLikedGroupIds, likeGroupServer, unlikeGroupServer } from '../../services/groupFeaturesService';
import { buildDeck, openSpots, DEFAULT_GROUP_FILTERS, areaOptions, type OpenGroupRow, type LastSwipe, type GroupFilters } from '../../utils/groupBrowse';

const SKIP_KEY = 'rhome.groupDeck.skipped';

function readSkipped(): Set<string> {
  try { return new Set(JSON.parse((globalThis as any).sessionStorage?.getItem(SKIP_KEY) || '[]')); } catch { return new Set(); }
}
function writeSkipped(s: Set<string>) {
  try { (globalThis as any).sessionStorage?.setItem(SKIP_KEY, JSON.stringify([...s])); } catch {}
}

function fmtBudget(g: OpenGroupRow): string {
  if (g.budget_min != null && g.budget_max != null) return `$${Number(g.budget_min).toLocaleString()}–$${Number(g.budget_max).toLocaleString()}/mo`;
  if (g.budget_min != null) return `From $${Number(g.budget_min).toLocaleString()}/mo`;
  return 'Budget not set';
}
function fmtMoveIn(v?: string | null): string {
  if (!v) return 'Flexible move-in';
  const d = new Date(String(v).slice(0, 10) + 'T12:00:00');
  return isNaN(d.getTime()) ? 'Flexible move-in' : `Move in ${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`;
}

export default function WebGroupSwipeScreen() {
  const { user, hasActiveUndoPass } = useAuth() as any;
  const navigation = useNavigation<any>();
  const { width } = useWindowDimensions();
  const wide = width >= 1100;
  const openDetail = (id: string) => navigation.navigate('WebRoommateGroupDetail' as any, { id, groupId: id });
  const [rows, setRows] = useState<OpenGroupRow[]>([]);
  const [liked, setLiked] = useState<Set<string>>(new Set());
  const [mutual, setMutual] = useState<Set<string>>(new Set());
  const [skipped, setSkipped] = useState<Set<string>>(readSkipped());
  const [last, setLast] = useState<LastSwipe>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [area, setArea] = useState('');
  const [maxBudget, setMaxBudget] = useState('');

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const [all, likes] = await Promise.all([getOpenGroupsPublic(), getMyLikedGroupIds(user.id)]);
      setRows((all || []) as OpenGroupRow[]);
      setLiked(likes.liked);
      setMutual(likes.mutual);
    } catch (e: any) {
      notify(e?.message || 'Could not load groups');
    } finally {
      setLoading(false);
    }
  }, [user?.id]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const filters: GroupFilters = useMemo(() => ({
    ...DEFAULT_GROUP_FILTERS, area, maxBudget: Number(maxBudget.replace(/[^0-9]/g, '')) || null,
  }), [area, maxBudget]);
  const deck = useMemo(() => buildDeck(rows, liked, skipped, filters), [rows, liked, skipped, filters]);
  const current = deck[0];
  const likedRows = useMemo(() => rows.filter((g) => liked.has(g.id) && !g.is_member), [rows, liked]);

  const swipe = async (action: 'like' | 'skip') => {
    if (!current || !user || busy) return;
    setBusy(true);
    try {
      if (action === 'like') {
        await likeGroupServer(user.id, current.id);
        setLiked((p) => new Set(p).add(current.id));
        notify(`${endSentence(`You liked ${current.name}`)} The admin will see it.`);
      } else {
        const s = new Set(skipped).add(current.id);
        setSkipped(s); writeSkipped(s);
      }
      setLast({ group: current, action });
    } catch (e: any) {
      notify(e?.message || 'Could not save that');
      if (/full|not available/i.test(String(e?.message))) {
        const s = new Set(skipped).add(current.id); setSkipped(s); writeSkipped(s);
      }
    } finally {
      setBusy(false);
    }
  };

  const undo = async () => {
    if (!last || !user) return;
    if (typeof hasActiveUndoPass === 'function' && !hasActiveUndoPass()) {
      notify('Undo is part of Rhome Elite. Undo passes are coming soon.');
      return;
    }
    setBusy(true);
    try {
      if (last.action === 'like') {
        await unlikeGroupServer(user.id, last.group.id);
        setLiked((p) => { const s = new Set(p); s.delete(last.group.id); return s; });
      } else {
        const s = new Set(skipped); s.delete(last.group.id); setSkipped(s); writeSkipped(s);
      }
      setLast(null);
    } catch (e: any) {
      notify(e?.message || 'Could not undo');
    } finally {
      setBusy(false);
    }
  };

  const join = async (g: OpenGroupRow) => {
    if (!user) return;
    setBusy(true);
    try {
      await joinGroup(user.id, g.id);
      notify(`Joined ${g.name}`);
      navigation.navigate('WebGroupInfo' as any, { id: g.id });
    } catch (e: any) {
      notify(e?.message || 'Could not join');
    } finally {
      setBusy(false);
    }
  };

  const resetSkips = () => { const s = new Set<string>(); setSkipped(s); writeSkipped(s); };

  return (
    <WebPage>
      <ScrollView style={{ flex: 1, backgroundColor: G1.canvas }} contentContainerStyle={{ padding: width < 520 ? 16 : 24, maxWidth: 1100, width: '100%', alignSelf: 'center' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
          <View style={{ flexShrink: 1, minWidth: 200 }}>
            <H2>Swipe groups</H2>
            <Sub>Like groups you would want to live with. Admins see your like and can like you back.</Sub>
          </View>
          <Button label="Search & filters" variant="outline" onPress={() => navigation.navigate('WebOpenGroups' as any)} />
        </View>

        <View style={s.filterRow}>
          <View style={{ flex: 1, minWidth: 200 }}>
            <Text style={s.label}>Area</Text>
            <select aria-label="Deck area" value={area} onChange={(e: any) => setArea(e.target.value)} style={selStyle as any}>
              <option value="">Any area</option>
              {areaOptions(rows).map((a) => <option key={a} value={a}>{a}</option>)}
            </select>
          </View>
          <View style={{ flex: 1, minWidth: 220 }} accessibilityLabel="Deck max budget">
            <Text style={s.label}>My max budget</Text>
            <BudgetRangeSlider
              hideMin
              showDisplay={false}
              minValue={0}
              maxValue={maxBudget.trim() ? (Number(maxBudget.replace(/[^0-9]/g, '')) || BUDGET_NO_LIMIT) : BUDGET_NO_LIMIT}
              onMaxChange={(v) => setMaxBudget(v >= BUDGET_NO_LIMIT ? '' : String(v))}
            />
          </View>
        </View>

        <View style={wide ? { flexDirection: 'row', gap: 24, alignItems: 'flex-start', marginTop: 20 } : { marginTop: 20 }}>
        <View style={wide ? { width: 460 } : { width: '100%', maxWidth: 560, alignSelf: 'center' }}>
        {loading ? (
          <View style={{ padding: 64, alignItems: 'center' }}><ActivityIndicator color={C.primary} /></View>
        ) : current ? (
          <View>
            <LiveG1Card
              key={current.id}
              group={fromGroupRow(current)}
              variant="swipe"
              testID={`group-card-${current.id}`}
              onOpen={() => openDetail(current.id)}
              actions={[
                { key: 'undo', icon: 'rotate-ccw', a11y: 'Undo last swipe', disabled: !last || busy, onPress: undo },
                { key: 'skip', label: 'Pass', icon: 'x', a11y: 'Skip group', disabled: busy, onPress: () => swipe('skip') },
                { key: 'like', label: 'Like', icon: 'heart', kind: 'primary', a11y: 'Like group', disabled: busy, onPress: () => swipe('like') },
              ]}
            />
            <Text style={s.count}>{deck.length} group{deck.length === 1 ? '' : 's'} left</Text>
          </View>
        ) : (
          <Card style={[s.card, { alignItems: 'center' }]}>
            <Feather name="layers" size={28} color={C.ink3} />
            <Text style={[s.title, { marginTop: 10 }]}>You're all caught up</Text>
            <Sub style={{ textAlign: 'center', marginTop: 4 }}>
              {rows.length === 0 ? 'No open groups right now.' : 'No more groups match. Change the filters, or see the ones you skipped again.'}
            </Sub>
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 14, flexWrap: 'wrap', justifyContent: 'center' }}>
              {skipped.size > 0 ? <Button label={`Show ${skipped.size} skipped`} variant="outline" onPress={resetSkips} /> : null}
              {last ? <Button label="Undo last swipe" variant="outline" onPress={undo} /> : null}
              <Button label="+ Create group" onPress={() => navigation.navigate('WebGroupSetup' as any)} />
            </View>
          </Card>
        )}
        </View>

        <View style={wide ? { flex: 1, minWidth: 0 } : { marginTop: 28 }}>
        <Text style={s.section}>Groups you liked ({likedRows.length})</Text>
        {likedRows.length === 0 ? <Sub>None yet.</Sub> : likedRows.map((g) => (
          <Card key={g.id} style={s.likedRow}>
            <Pressable onPress={() => openDetail(g.id)} accessibilityRole="button" accessibilityLabel={`View ${g.name}`} style={{ flex: 1, minWidth: 160, minHeight: 44, justifyContent: 'center' }}>
              <Text style={{ fontWeight: '700', color: G1.ink, fontSize: 15 }}>{g.name}</Text>
              <Text style={{ color: G1.muted, fontSize: 14 }}>{[g.city, g.state].filter(Boolean).join(', ')} · {g.member_count ?? 0}/{g.max_members || 4}</Text>
            </Pressable>
            {mutual.has(g.id) ? (
              <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <Badge variant="success">Liked you back</Badge>
                <Button label="Join" onPress={() => join(g)} disabled={busy || openSpots(g) === 0} />
              </View>
            ) : (
              <Badge variant="neutral">{openSpots(g) === 0 ? 'Full' : 'Waiting for the admin'}</Badge>
            )}
          </Card>
        ))}
        </View>
        </View>
      </ScrollView>
    </WebPage>
  );
}

const selStyle = { width: '100%', padding: 10, borderRadius: 10, border: '1px solid #ddd', fontSize: 16, minHeight: 44, background: '#FFFFFF' };
const s = StyleSheet.create({
  filterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 16 },
  label: { fontSize: 14, fontWeight: '700', color: C.ink2, marginBottom: 4 },
  input: { borderWidth: 1, borderColor: C.line, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, fontSize: 14, color: C.ink },
  card: { marginTop: 20, padding: 24 },
  title: { fontSize: 22, fontWeight: '800', color: C.ink, flexShrink: 1 },
  meta: { marginTop: 6, color: C.ink2, fontSize: 14 },
  actions: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 24, marginTop: 24 },
  round: { width: 68, height: 68, borderRadius: 34, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  roundSm: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center' },
  count: { textAlign: 'center', marginTop: 12, color: G1.muted, fontSize: 14, fontWeight: '600' },
  section: { marginBottom: 10, fontSize: 18, fontWeight: '800', color: C.ink },
  likedRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 8, padding: 14 },
});
