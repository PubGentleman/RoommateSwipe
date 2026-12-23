import React from 'react';
import { View, Text, Pressable, StyleSheet, TextInput, ActivityIndicator } from 'react-native';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { H, R, HostShell, Card } from './host/_shell';
import { notify } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import { getGroups } from '../../services/groupService';
import {
  getOutreachQuotaStatus,
  sendProactiveOutreach,
  getRecentlySentGroupIds,
  type OutreachQuotaStatus,
} from '../../services/hostOutreachService';
import { StorageService } from '../../utils/storage';

type Group = {
  id: string;
  name: string;
  detail: string;
  contacted?: boolean;
};

const MAX = 500;
const MIN_LEN = 50;

export default function WebGroupOutreachScreen() {
  const navigation = useNavigation<any>();
  const { user } = useAuth();
  const [message, setMessage] = React.useState('');
  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  const [groups, setGroups] = React.useState<Group[]>([]);
  const [quota, setQuota] = React.useState<OutreachQuotaStatus | null>(null);
  const [plan, setPlan] = React.useState<string>('free');
  const [loading, setLoading] = React.useState(true);
  const [sending, setSending] = React.useState(false);

  const back = () => { try { if (navigation.canGoBack?.()) navigation.goBack(); else navigation.navigate('WebGroupMatches' as any); } catch { /* no-op */ } };

  const load = React.useCallback(async () => {
    if (!user?.id) { setLoading(false); return; }
    setLoading(true);
    try {
      const sub = await StorageService.getHostSubscription(user.id).catch(() => ({ plan: 'free' }));
      const planName = (sub as any)?.plan || 'free';
      setPlan(planName);

      const [allGroups, sentIds, q] = await Promise.all([
        getGroups(undefined, 'roommate').catch(() => []),
        getRecentlySentGroupIds(user.id).catch(() => []),
        getOutreachQuotaStatus(user.id, planName).catch(() => null),
      ]);

      const sentSet = new Set(sentIds);
      const mapped: Group[] = (allGroups || []).map((g: any) => {
        const memberCount = Array.isArray(g.members)
          ? g.members.filter((m: any) => !m.status || m.status === 'active').length
          : (g.member_count || 0);
        const lo = g.budget_min ? `${Number(g.budget_min).toLocaleString()}` : null;
        const hi = g.budget_max ? `${Number(g.budget_max).toLocaleString()}` : null;
        const budgetLabel = lo && hi ? `${lo}–${hi}` : lo ? `From ${lo}` : hi ? `Up to ${hi}` : 'Budget TBD';
        const parts = [
          memberCount > 0 ? `${memberCount} ${memberCount === 1 ? 'member' : 'members'}` : null,
          g.bedrooms != null ? `${g.bedrooms} BR` : null,
          budgetLabel,
        ].filter(Boolean);
        return {
          id: g.id,
          name: g.name || 'Untitled Group',
          detail: parts.join(' · '),
          contacted: sentSet.has(g.id),
        };
      });
      setGroups(mapped);
      setQuota(q);
    } catch (e: any) {
      console.warn('[WebGroupOutreach] load failed', e?.message || e);
      notify(e?.message || 'Could not load groups');
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useFocusEffect(React.useCallback(() => { load(); }, [load]));

  const available = groups.filter((g) => !g.contacted);
  const allSelected = available.length > 0 && available.every((g) => selected.has(g.id));

  const toggle = (id: string, contacted?: boolean) => {
    if (contacted) return;
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const toggleAll = () => {
    if (allSelected) setSelected(new Set());
    else setSelected(new Set(available.map((g) => g.id)));
  };

  const selectedCount = selected.size;
  const remaining = quota?.remaining ?? 0;
  const tooMany = selectedCount > remaining;
  const messageOk = message.trim().length >= MIN_LEN;
  const canSend = !sending && selectedCount > 0 && messageOk && !tooMany && (quota?.canSend ?? false);

  const handleSend = async () => {
    if (!canSend || !user?.id) return;
    setSending(true);
    const ids = Array.from(selected);
    let ok = 0;
    let firstErr: string | null = null;
    for (const gid of ids) {
      try {
        await sendProactiveOutreach(user.id, gid, message.trim(), plan);
        ok += 1;
      } catch (e: any) {
        if (!firstErr) firstErr = e?.message || 'SEND_FAILED';
      }
    }
    setSending(false);
    notify(firstErr ? `Sent to ${ok} of ${ids.length}. ${firstErr}` : `Sent to ${ok} group${ok === 1 ? '' : 's'}`);
    setSelected(new Set());
    setMessage('');
    load();
  };

  return (
    <HostShell activeKey="WebGroupOutreach" noPadding>
      <View style={s.layout}>
        <Pressable onPress={back}><Text style={s.back}>← Back</Text></Pressable>
        <Text style={s.pageTitle}>Group Outreach</Text>
        <Text style={s.pageSubtitle}>Send your listing to renter groups looking in your area</Text>

        {/* Quota banner */}
        {quota ? (
          <View style={[
            s.infoCard,
            quota.suspended && { borderColor: '#FCA5A5', backgroundColor: 'rgba(254,202,202,0.25)' },
            !quota.suspended && quota.hitDailyLimit && { borderColor: '#FCD34D', backgroundColor: 'rgba(254,243,199,0.4)' },
          ]}>
            <Feather
              name={quota.suspended ? 'alert-triangle' : quota.hitDailyLimit ? 'clock' : 'send'}
              size={16}
              color={quota.suspended ? '#DC2626' : quota.hitDailyLimit ? '#D97706' : H.ink2}
              style={{ marginTop: 1 }}
            />
            <View style={{ flex: 1 }}>
              {quota.suspended ? (
                <Text style={s.infoText}>
                  Outreach is currently <Text style={s.infoBold}>suspended</Text> on your account. Contact support to reinstate.
                </Text>
              ) : quota.dailyCap === 0 ? (
                <Text style={s.infoText}>
                  Your plan does not include proactive outreach.{' '}
                  <Text style={[s.infoBold, { color: H.primary }]} onPress={() => { try { navigation.navigate('WebHostPricing' as any); } catch {} }}>
                    Upgrade to send.
                  </Text>
                </Text>
              ) : quota.hitDailyLimit ? (
                <Text style={s.infoText}>
                  Daily limit reached (<Text style={s.infoBold}>{quota.used}/{quota.dailyCap + quota.paidExtra}</Text>). Resets at midnight.
                </Text>
              ) : (
                <Text style={s.infoText}>
                  <Text style={s.infoBold}>{quota.remaining}</Text> outreach{quota.remaining === 1 ? '' : 'es'} remaining today
                  {' '}({quota.used} sent of {quota.dailyCap + quota.paidExtra}).
                </Text>
              )}
            </View>
          </View>
        ) : null}

        {/* Composer */}
        <Card style={{ padding: 18, marginBottom: 20 }}>
          <Text style={s.composerTitle}>Your message</Text>
          <Text style={s.composerHint}>One message sent to each group you select below. Minimum {MIN_LEN} characters.</Text>
          <TextInput
            value={message}
            onChangeText={(t) => setMessage(t.slice(0, MAX))}
            placeholder="Hi! I have a listing that looks like a strong fit for your group's budget and neighborhood preferences..."
            placeholderTextColor={H.ink3}
            multiline
            style={[s.input, { outlineStyle: 'none' } as any]}
          />
          <View style={s.charRow}>
            {!messageOk && message.length > 0 ? (
              <Text style={[s.charCount, { color: '#D97706' }]}>{MIN_LEN - message.trim().length} more chars needed</Text>
            ) : <View />}
            <Text style={s.charCount}>{message.length}/{MAX}</Text>
          </View>
        </Card>

        {/* Select all */}
        <View style={s.selectRow}>
          <Text style={s.selectLabel}>Select Groups ({available.length} available)</Text>
          {available.length > 0 ? (
            <Pressable onPress={toggleAll} style={s.selectAllBtn}>
              <Text style={[s.selectAllText, { color: H.primary }]}>
                {allSelected ? 'Deselect All' : 'Select All'}
              </Text>
            </Pressable>
          ) : null}
        </View>

        {loading ? (
          <View style={{ paddingVertical: 32, alignItems: 'center' }}>
            <ActivityIndicator color={H.primary} />
          </View>
        ) : groups.length === 0 ? (
          <Card style={{ padding: 28, alignItems: 'center', marginBottom: 16 }}>
            <Feather name="users" size={28} color={H.ink4} />
            <Text style={{ marginTop: 10, fontSize: 14, fontWeight: '700', color: H.ink }}>No groups available</Text>
            <Text style={{ marginTop: 4, fontSize: 12, color: H.ink3, textAlign: 'center' }}>
              No renter groups in your area yet. Check back soon.
            </Text>
          </Card>
        ) : (
          groups.map((g) => {
            const isSelected = selected.has(g.id);
            return (
              <Pressable
                key={g.id}
                onPress={() => toggle(g.id, g.contacted)}
                style={[
                  s.groupRow,
                  isSelected && { borderColor: H.primary, backgroundColor: 'rgba(255,107,91,0.08)' },
                  g.contacted && { opacity: 0.5 },
                ]}
              >
                <View style={[s.check, isSelected && { borderColor: H.primary, backgroundColor: H.primary }]}>
                  {isSelected ? <Feather name="check" size={14} color="#fff" /> : null}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.groupName}>{g.name}</Text>
                  <Text style={s.groupDetail}>{g.detail}</Text>
                </View>
                {g.contacted ? (
                  <View style={s.contactedBadge}>
                    <Text style={s.contactedText}>Already contacted</Text>
                  </View>
                ) : null}
              </Pressable>
            );
          })
        )}

        {tooMany ? (
          <Text style={{ fontSize: 12, color: '#D97706', marginTop: 8 }}>
            You've selected {selectedCount} but only {remaining} outreach{remaining === 1 ? '' : 'es'} remain today.
          </Text>
        ) : null}

        {/* Send */}
        <Pressable
          disabled={!canSend}
          onPress={handleSend}
          style={[
            s.sendBtn,
            { backgroundImage: `linear-gradient(90deg, ${H.primary}, #FF8A7A)` } as any,
            !canSend && { opacity: 0.5 },
          ]}
        >
          {sending ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Feather name="send" size={16} color="#fff" />
              <Text style={s.sendText}>
                Send to {selectedCount} Group{selectedCount === 1 ? '' : 's'}
              </Text>
            </View>
          )}
        </Pressable>
      </View>
    </HostShell>
  );
}

const s = StyleSheet.create({
  layout: { maxWidth: 580, width: '100%', alignSelf: 'center', paddingHorizontal: 24, paddingVertical: 32 },
  back: { color: H.ink2, fontSize: 14, marginBottom: 16 },
  pageTitle: { fontSize: 22, fontWeight: '800', color: H.ink, marginBottom: 4 },
  pageSubtitle: { fontSize: 13, color: H.ink2, marginBottom: 20 },

  infoCard: {
    flexDirection: 'row', alignItems: 'flex-start', gap: 10,
    paddingVertical: 14, paddingHorizontal: 14, borderRadius: R.md,
    backgroundColor: H.bg, borderWidth: 1, borderColor: H.line,
    marginBottom: 20,
  },
  infoText: { flex: 1, fontSize: 13, color: H.ink2, lineHeight: 19 },
  infoBold: { fontWeight: '800', color: H.ink },

  composerTitle: { fontSize: 15, fontWeight: '800', color: H.ink, marginBottom: 4 },
  composerHint: { fontSize: 13, color: H.ink2, marginBottom: 12 },
  input: {
    width: '100%', minHeight: 100, padding: 12,
    borderWidth: 1, borderColor: H.line, borderRadius: 12,
    backgroundColor: H.bg2, color: H.ink, fontSize: 14,
    textAlignVertical: 'top',
  },
  charRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 },
  charCount: { fontSize: 11, color: H.ink3 },

  selectRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  selectLabel: { fontSize: 14, fontWeight: '700', color: H.ink },
  selectAllBtn: {
    paddingVertical: 6, paddingHorizontal: 12, borderRadius: 8,
    borderWidth: 1, borderColor: H.line, backgroundColor: H.bg,
  },
  selectAllText: { fontSize: 12, fontWeight: '800' },

  groupRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingVertical: 14, paddingHorizontal: 14, borderRadius: R.md,
    backgroundColor: H.bg, borderWidth: 1, borderColor: H.line,
    marginBottom: 8,
  },
  check: {
    width: 22, height: 22, borderRadius: 6,
    borderWidth: 2, borderColor: H.line,
    alignItems: 'center', justifyContent: 'center',
  },
  groupName: { fontSize: 14, fontWeight: '700', color: H.ink },
  groupDetail: { fontSize: 12, color: H.ink2, marginTop: 2 },
  contactedBadge: {
    paddingVertical: 4, paddingHorizontal: 8, borderRadius: 6,
    backgroundColor: H.bg2,
  },
  contactedText: { fontSize: 11, color: H.ink3, fontWeight: '700' },

  sendBtn: {
    width: '100%', paddingVertical: 16, borderRadius: 14, marginTop: 16,
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: H.primary,
  },
  sendText: { color: '#fff', fontSize: 16, fontWeight: '800' },
});
