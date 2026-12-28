import { parseLocalDate } from '../../utils/dateUtils';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { recordPiBrowseContext } from '../../utils/piStarterPrompts';
import { View, Text, Pressable, StyleSheet, ActivityIndicator, Modal, TextInput } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { HostShell, Card } from './host/_shell';
import { notify } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import { getGroupById, getGroupMembers } from '../../services/preformedGroupService';
import { getOpenGroupPublic, getOpenGroupsPublic } from '../../services/groupService';
import { checkGroupCooldown, getOutreachQuotaStatus, sendProactiveOutreach, type OutreachQuotaStatus } from '../../services/hostOutreachService';
import { resolveEffectiveAgentPlan } from '../../utils/planResolver';
import { canUseProactiveOutreach, type HostPlan } from '../../constants/planLimits';
import type { PreformedGroup, PreformedGroupMember } from '../../types/models';
import { G1GroupDetail } from '../../components/groups/G1GroupDetail';
import { G1Actions } from '../../components/groups/G1GroupCard';
import { useG1Group, useG1Shortlist } from '../../hooks/useG1Group';
import { G1, fromGroupRow, fromPreformed, type G1Group } from '../../utils/groupG1';
import { shareGroupLink } from '../shared/RoommateGroupDetailScreen';

const MIN_MSG_LENGTH = 50;
const EMPTY: G1Group = { id: '', name: '', members: [], memberCount: 0, maxMembers: 4, neighborhoods: [], vibes: [] };

function fmtDate(v?: string) {
  const d = parseLocalDate(v);
  return d ? d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : null;
}

export default function WebRenterGroupDetailScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { user, getHostPlan } = useAuth() as any;
  const groupId: string | undefined = route?.params?.groupId || route?.params?.id;
  const action: string | undefined = route?.params?.action;

  const [group, setGroup] = useState<PreformedGroup | null>(null);
  const [members, setMembers] = useState<PreformedGroupMember[]>([]);
  const [openRow, setOpenRow] = useState<any | null>(null);
  // Pi intelligent starter pills: remember that the user was browsing groups (no group data stored).
  useEffect(() => {
    if (!group?.id) return;
    recordPiBrowseContext(undefined, { topic: 'group' }).catch(() => { /* ignore */ });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [group?.id]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [composing, setComposing] = useState(false);
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [quota, setQuota] = useState<OutreachQuotaStatus | null>(null);

  const hostPlan = (getHostPlan?.() ?? 'free') as string;
  const agentPlan = user?.hostType === 'agent' ? resolveEffectiveAgentPlan(user) : undefined;
  const plan = (agentPlan || hostPlan) as HostPlan;
  const canOutreach = canUseProactiveOutreach(plan);

  const back = () => { try { if (navigation.canGoBack?.()) navigation.goBack(); else navigation.navigate('WebGroupMatches'); } catch { /* no-op */ } };
  const compose = () => {
    if (!groupId || sent) return;
    if (!canOutreach) { try { navigation.navigate('WebHostPricing' as any); } catch { notify('Upgrade to message renter groups'); } return; }
    setMessage('');
    setComposing(true);
  };

  const load = useCallback(async () => {
    if (!groupId) { setErr('No group selected'); setLoading(false); return; }
    setLoading(true); setErr(null); setOpenRow(null);
    try {
      let [g, ms] = await Promise.all([
        getGroupById(groupId).catch(() => null),
        getGroupMembers(groupId).catch(() => []),
      ]);
      if (!g) {
        // Pass 22: discoverable renter groups live in `groups`, not preformed_groups. Use the public preview.
        const preview: any = await getOpenGroupPublic(groupId).catch(() => null);
        if (preview) {
          g = {
            id: preview.id,
            name: preview.name,
            group_size: preview.memberLimit || preview.memberCount || 0,
            combined_budget_min: preview.minBudget,
            combined_budget_max: null,
            move_in_date: null,
            preferred_neighborhoods: preview.targetNeighborhood ? [preview.targetNeighborhood] : [],
            city: preview.targetNeighborhood,
            status: 'searching',
            member_count: preview.memberCount,
          } as any;
          ms = [];
          const rows = await getOpenGroupsPublic().catch(() => []);
          setOpenRow(rows.find((r) => r.id === groupId) || { id: preview.id, name: preview.name, member_count: preview.memberCount, max_members: preview.memberLimit, budget_min: preview.minBudget, city: preview.targetNeighborhood });
        }
      }
      setGroup(g); setMembers(g ? (ms || []) : []);
    } catch (e: any) {
      setErr(e?.message || 'Could not load group');
    } finally {
      setLoading(false);
    }
  }, [groupId]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!user?.id || !groupId) return;
    getOutreachQuotaStatus(user.id, plan as string).then(setQuota).catch(() => {});
    checkGroupCooldown(user.id, groupId).then((ok) => setSent(!ok)).catch(() => {});
  }, [user?.id, groupId, plan]);

  const autoComposeRef = React.useRef(false);
  useEffect(() => {
    if (autoComposeRef.current) return;
    if (action === 'contact' && groupId && group) {
      autoComposeRef.current = true;
      compose();
    }
  }, [action, groupId, group]);

  const base = useMemo<G1Group | null>(() => {
    if (!group) return null;
    if (openRow) return { ...fromGroupRow(openRow), typeLabel: 'Renter' };
    return { ...fromPreformed(group, members), typeLabel: 'Pre-formed' };
  }, [group, members, openRow]);
  const { group: model } = useG1Group(base || EMPTY, user, { host: true, withFit: false });
  const shortlist = useG1Shortlist(base ? model : null, user?.id, openRow ? 'group' : 'preformed');

  const send = async () => {
    if (!user?.id || !groupId) return;
    const trimmed = message.trim();
    if (trimmed.length < MIN_MSG_LENGTH) { notify(`Message must be at least ${MIN_MSG_LENGTH} characters`); return; }
    setSending(true);
    try {
      await sendProactiveOutreach(user.id, groupId, trimmed, plan as string);
      setSent(true); setComposing(false); setMessage('');
      notify('Message sent');
    } catch (e: any) {
      const map: Record<string, string> = {
        MESSAGE_TOO_SHORT: `Message must be at least ${MIN_MSG_LENGTH} characters`,
        DAILY_LIMIT_REACHED: 'Daily outreach limit reached',
        HOURLY_LIMIT_REACHED: 'Hourly outreach limit reached — try again later',
        GROUP_COOLDOWN: 'You already messaged this group recently',
        SUSPENDED: 'Outreach is suspended on your account',
      };
      notify(map[e?.message] || 'Could not send message');
    } finally { setSending(false); }
  };

  const status = group ? ({ forming: 'Forming', ready: 'Ready', searching: 'Searching', applied: 'Applied', placed: 'Moved in' } as Record<string, string>)[group.status] || null : null;
  const closed = group?.open_to_requests === false;
  const pending = members.filter((m) => m.status === 'invited');

  return (
    <HostShell activeKey="WebBrowseRenterGroups" noPadding scroll={false} bg={G1.canvas}>
      {loading ? (
        <View style={{ padding: 48, alignItems: 'center' }}><ActivityIndicator color={G1.coral} /></View>
      ) : err || !group ? (
        <Card style={{ padding: 18, margin: 16 }}>
          <Text style={{ color: '#B91C1C', fontWeight: '700', fontSize: 15 }}>{err || 'Group not found'}</Text>
          <View style={{ marginTop: 12 }}>
            <G1Actions actions={[{ key: 'back', label: 'Back', onPress: back }, ...(groupId ? [{ key: 'retry', label: 'Retry', kind: 'primary' as const, onPress: load }] : [])]} />
          </View>
        </Card>
      ) : (
        <G1GroupDetail
          group={model}
          host
          status={status}
          onBack={back}
          onShare={async () => { const r = await shareGroupLink(model, `/host/groups/${model.id}`); if (r) notify(r); }}
          listings={shortlist.items}
          listingsTitle={shortlist.title}
          onListing={(l) => navigation.navigate('WebListingDetail', { listingId: l.id })}
          actions={[{ key: 'message', label: sent ? 'Message sent' : 'Message this group', icon: sent ? 'check' : 'message-circle', kind: 'primary', disabled: sent || closed || quota?.suspended === true, onPress: compose, testID: 'g1-host-message' }]}
          actionNote={closed ? 'This group is not accepting new outreach' : quota && canOutreach ? `${quota.remaining} of ${quota.dailyCap + quota.paidExtra} outreach messages left today` : 'Reach out to the group with your listing.'}
        >
          {pending.length ? (
            <View style={s.pending}>
              <Text style={s.h}>Invites pending</Text>
              {pending.map((m) => <Text key={m.id} style={s.muted}>{`${m.name || 'Member'}${fmtDate(m.invited_at) ? ` · invited ${fmtDate(m.invited_at)}` : ''}`}</Text>)}
            </View>
          ) : null}
        </G1GroupDetail>
      )}
      <Modal visible={composing} transparent animationType="fade" onRequestClose={() => setComposing(false)}>
        <Pressable style={s.overlay} onPress={() => setComposing(false)}>
          <Pressable style={s.sheet} onPress={() => {}}>
            <Text style={s.h}>Message {model.name}</Text>
            <TextInput value={message} onChangeText={setMessage} multiline editable={!sending} accessibilityLabel="Message to this group"
              placeholder={`Introduce yourself and your listing. Min ${MIN_MSG_LENGTH} characters.`} placeholderTextColor={G1.muted} style={s.input} />
            <Text style={s.muted}>{message.trim().length}/{MIN_MSG_LENGTH} chars</Text>
            <G1Actions actions={[
              { key: 'cancel', label: 'Cancel', disabled: sending, onPress: () => setComposing(false) },
              { key: 'send', label: sending ? 'Sending…' : 'Send', icon: 'send', kind: 'primary', disabled: sending || message.trim().length < MIN_MSG_LENGTH || !(quota?.canSend ?? true), onPress: send },
            ]} />
          </Pressable>
        </Pressable>
      </Modal>
    </HostShell>
  );
}

const s = StyleSheet.create({
  pending: { backgroundColor: G1.card, borderRadius: 16, padding: 16, gap: 6 },
  h: { fontSize: 18, fontWeight: '800', color: G1.ink },
  muted: { fontSize: 14, color: G1.muted },
  overlay: { flex: 1, backgroundColor: 'rgba(17,17,17,0.5)', alignItems: 'center', justifyContent: 'center', padding: 16 },
  sheet: { backgroundColor: G1.card, borderRadius: 16, padding: 20, gap: 12, width: '100%', maxWidth: 520 },
  input: { minHeight: 140, padding: 14, borderWidth: 1, borderColor: G1.outline, borderRadius: 12, fontSize: 16, color: G1.ink, textAlignVertical: 'top' },
});
