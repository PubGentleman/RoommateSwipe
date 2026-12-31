/**
 * Restored "Invite a group to apply" list (the pre-D3 WebHostInviteGroups screen).
 * The Groups tab is now the swipe deck; this deeper screen keeps manual group invites,
 * area/budget filters, quota copy, and the sent-invite history. Works on web and native.
 */
import React, { useCallback, useMemo, useState } from 'react';
import { View, Text, TextInput, ActivityIndicator, StyleSheet, Pressable, ScrollView } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { getOpenGroupsPublic } from '../../services/groupService';
import { getMyInviteQuota, type InviteQuota } from '../../services/inviteToApplyService';
import { sendGroupInvite, listMyGroupInvites, type GroupInviteRow } from '../../services/groupFeaturesService';
import { filterGroups, areaOptions, openSpots, DEFAULT_GROUP_FILTERS, parseMoney, type OpenGroupRow } from '../../utils/groupBrowse';
import { scrubInviteNote, remainingLabel, INVITE_UPSELL_BODY, INVITE_NOTE_MAX } from '../../utils/inviteToApply';
import { HOST_D3 } from '../../utils/hostTabsD3';

export default function HostGroupInvitesScreen({ useWebRoutes = false }: { useWebRoutes?: boolean }) {
  const navigation = useNavigation<any>();
  const [groups, setGroups] = useState<OpenGroupRow[]>([]);
  const [quota, setQuota] = useState<InviteQuota | null>(null);
  const [sent, setSent] = useState<GroupInviteRow[]>([]);
  const [invitesLive, setInvitesLive] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [area, setArea] = useState('');
  const [maxBudget, setMaxBudget] = useState('');
  const [openFor, setOpenFor] = useState<string | null>(null);
  const [listingId, setListingId] = useState<string>('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [g, qt, inv] = await Promise.all([getOpenGroupsPublic(), getMyInviteQuota(), listMyGroupInvites()]);
      setGroups(g as OpenGroupRow[]);
      setQuota(qt);
      setSent(inv.rows.filter((r) => r.direction === 'sent'));
      setInvitesLive(inv.available && qt.available);
    } catch (e: any) {
      setError(e?.message || 'Could not load groups');
    } finally {
      setLoading(false);
    }
  }, []);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const shown = useMemo(() => filterGroups(groups, { ...DEFAULT_GROUP_FILTERS, q, area, minBudget: null, maxBudget: null }).filter((g) => {
    const mb = parseMoney(maxBudget);
    return mb == null || g.budget_max == null || (Number(g.budget_max) >= 0 && Number(g.budget_min ?? 0) <= mb);
  }), [groups, q, area, maxBudget]);
  const sentKey = useMemo(() => new Set(sent.map((r) => r.groupId + ':' + r.listingId)), [sent]);
  const listings = quota?.listings || [];
  const areas = useMemo(() => areaOptions(groups), [groups]);

  const send = async (g: OpenGroupRow) => {
    const lid = listingId || listings[0]?.id;
    if (!lid) { setNotice('Add an active listing first'); return; }
    setBusy(true);
    try {
      const r = await sendGroupInvite(g.id, lid, note);
      setNotice('Invite sent to ' + g.name + '. ' + remainingLabel(r.remaining, r.monthlyLimit));
      setOpenFor(null);
      setNote('');
      await load();
    } catch (e: any) {
      setNotice(e?.message || 'Could not send the invite');
    } finally {
      setBusy(false);
    }
  };

  const goPlans = () => {
    try {
      navigation.navigate((useWebRoutes ? 'WebHostPricing' : 'ManageSubscription') as any);
    } catch { /* no-op */ }
  };

  return (
    <ScrollView style={s.page} contentContainerStyle={s.content} testID="host-group-invites-screen">
      <Text style={s.title} accessibilityRole="header">Invite a group to apply</Text>
      <Text style={s.sub}>Renter groups that are open to hosts. A group invite counts as one invite.</Text>
      {notice ? <Text style={s.notice} testID="host-group-invites-notice">{notice}</Text> : null}
      {error ? <Text style={s.notice}>{error}</Text> : null}
      {quota ? (
        <View style={s.quota}>
          <Text style={s.sub}>{!invitesLive ? 'Group invites are not switched on yet.' : quota.paid ? remainingLabel(quota.remaining, quota.monthlyLimit) : INVITE_UPSELL_BODY}</Text>
          {!quota.paid ? (
            <Pressable onPress={goPlans} accessibilityRole="button" accessibilityLabel="See plans" testID="host-group-invites-plans" style={s.smallBtn}>
              <Text style={s.smallBtnText}>See plans</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      <TextInput accessibilityLabel="Search groups to invite" value={q} onChangeText={setQ} placeholder="Search by group name or area" placeholderTextColor={HOST_D3.secondary} style={s.input} />
      <View style={s.chips}>
        <Pressable onPress={() => setArea('')} accessibilityRole="button" style={[s.chip, area === '' && s.chipOn]}>
          <Text style={[s.chipText, area === '' && s.chipTextOn]}>Any area</Text>
        </Pressable>
        {areas.map((a) => (
          <Pressable key={a} onPress={() => setArea(a)} accessibilityRole="button" style={[s.chip, area === a && s.chipOn]}>
            <Text style={[s.chipText, area === a && s.chipTextOn]}>{a}</Text>
          </Pressable>
        ))}
      </View>
      <TextInput accessibilityLabel="Invite filter rent per person" value={maxBudget} onChangeText={setMaxBudget} placeholder="My rent per person $" placeholderTextColor={HOST_D3.secondary} style={s.input} keyboardType="numeric" />
      {loading ? <ActivityIndicator style={{ marginTop: 32 }} color={HOST_D3.coral} /> : shown.length === 0 ? (
        <Text style={[s.sub, { marginTop: 16 }]}>No open groups match.</Text>
      ) : shown.map((g) => {
        const lid = listingId || listings[0]?.id;
        const already = !!lid && sentKey.has(g.id + ':' + lid);
        return (
          <View key={g.id} style={s.card} testID={'host-group-invite-row-' + g.id}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <View style={{ flex: 1 }}>
                <Text style={s.name}>{g.name}</Text>
                <Text style={s.sub}>{[g.city, g.state].filter(Boolean).join(', ') || 'Area not set'} · {g.member_count ?? 0} member{(g.member_count ?? 0) === 1 ? '' : 's'} · {openSpots(g)} open
                  {g.budget_max ? ' · up to $' + Number(g.budget_max).toLocaleString() + '/person' : ''}{g.move_in_date ? ' · move in ' + String(g.move_in_date).slice(0, 10) : ''}</Text>
              </View>
              {already ? <Text style={s.sent}>Sent ✓</Text> : (
                <Pressable
                  onPress={() => setOpenFor(openFor === g.id ? null : g.id)}
                  disabled={!quota?.paid && invitesLive}
                  accessibilityRole="button"
                  accessibilityLabel={(openFor === g.id ? 'Close invite for ' : 'Invite group ') + g.name}
                  style={s.smallBtn}
                >
                  <Text style={s.smallBtnText}>{openFor === g.id ? 'Close' : 'Invite group'}</Text>
                </Pressable>
              )}
            </View>
            {openFor === g.id ? (
              <View style={s.sheet}>
                <Text style={s.sub}>Listing</Text>
                <View style={s.chips}>
                  {listings.length === 0 ? <Text style={s.sub}>No active listings</Text> : listings.map((l) => {
                    const on = (listingId || listings[0]?.id) === l.id;
                    return (
                      <Pressable key={l.id} onPress={() => setListingId(l.id)} accessibilityRole="button" style={[s.chip, on && s.chipOn]}>
                        <Text style={[s.chipText, on && s.chipTextOn]}>{l.title || 'Listing'}</Text>
                      </Pressable>
                    );
                  })}
                </View>
                <TextInput accessibilityLabel="Group invite note" value={note} onChangeText={(v) => setNote(v.slice(0, INVITE_NOTE_MAX))} multiline placeholder="Add a note (optional)" placeholderTextColor={HOST_D3.secondary} style={[s.input, { minHeight: 70, marginTop: 10 }]} />
                {note && scrubInviteNote(note) !== note.trim() ? <Text style={s.sub}>Contact details are removed: “{scrubInviteNote(note)}”</Text> : null}
                <Text style={s.sub}>{note.length}/{INVITE_NOTE_MAX}</Text>
                <Pressable onPress={() => void send(g)} disabled={busy || listings.length === 0} accessibilityRole="button" style={[s.primary, { marginTop: 10, alignSelf: 'flex-start' }]}>
                  <Text style={s.primaryText}>{busy ? 'Sending…' : 'Send invite'}</Text>
                </Pressable>
              </View>
            ) : null}
          </View>
        );
      })}
      <Text style={[s.name, { marginTop: 24, marginBottom: 8 }]}>Group invites you sent ({sent.length})</Text>
      {sent.length === 0 ? <Text style={s.sub}>None yet.</Text> : sent.map((r) => (
        <View key={r.id} style={[s.card, { flexDirection: 'row', alignItems: 'center' }]}>
          <View style={{ flex: 1 }}><Text style={s.name}>{r.groupName}</Text><Text style={s.sub}>{r.listingTitle}</Text></View>
          {r.status === 'accepted' && r.inquiryGroupId ? (
            <Pressable
              onPress={() => {
                try {
                  if (useWebRoutes) navigation.navigate('WebGroupInfo' as any, { id: r.inquiryGroupId });
                  else navigation.navigate('Messages' as any);
                } catch { /* no-op */ }
              }}
              accessibilityRole="button"
            >
              <Text style={s.sent}>Accepted · open chat</Text>
            </Pressable>
          ) : <Text style={s.sub}>{r.status === 'accepted' ? 'Accepted' : 'Sent'}</Text>}
        </View>
      ))}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: HOST_D3.canvas },
  content: { padding: 16, paddingBottom: 80, maxWidth: 900, width: '100%', alignSelf: 'center' },
  title: { fontSize: 28, fontWeight: '800', color: HOST_D3.ink },
  sub: { fontSize: 14, color: HOST_D3.secondary, marginTop: 4 },
  notice: { marginTop: 10, fontSize: 14, fontWeight: '600', color: HOST_D3.ink },
  quota: { marginTop: 16, padding: 14, borderRadius: 14, borderWidth: 1, borderColor: HOST_D3.border, backgroundColor: HOST_D3.card, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  input: { marginTop: 12, borderWidth: 1, borderColor: HOST_D3.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, fontSize: 14, color: HOST_D3.ink, backgroundColor: HOST_D3.card },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, borderWidth: 1, borderColor: HOST_D3.border, backgroundColor: HOST_D3.card },
  chipOn: { backgroundColor: HOST_D3.ink, borderColor: HOST_D3.ink },
  chipText: { fontSize: 13, color: HOST_D3.ink, fontWeight: '600' },
  chipTextOn: { color: '#fff' },
  card: { marginTop: 12, padding: 16, borderRadius: 14, borderWidth: 1, borderColor: HOST_D3.border, backgroundColor: HOST_D3.card },
  name: { fontSize: 16, fontWeight: '700', color: HOST_D3.ink },
  sheet: { marginTop: 12, padding: 12, borderRadius: 12, backgroundColor: HOST_D3.canvas },
  smallBtn: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, borderWidth: 1, borderColor: HOST_D3.border },
  smallBtnText: { fontSize: 13, fontWeight: '700', color: HOST_D3.ink },
  primary: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10, backgroundColor: HOST_D3.coral },
  primaryText: { color: '#fff', fontWeight: '700' },
  sent: { fontSize: 13, fontWeight: '700', color: HOST_D3.ink },
});
