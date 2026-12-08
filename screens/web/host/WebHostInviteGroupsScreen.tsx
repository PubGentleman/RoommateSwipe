/**
 * Host: invite whole groups to apply (draft 95, built on Invite to apply / draft 91). Same rules as inviting one renter:
 * paid host plans, shared monthly cap, note up to 300 characters with contact info removed, 7-day expiry, silent decline.
 * Hosts see open groups only (list_open_groups: name, area, budget, move-in, size; no member names).
 */
import React, { useCallback, useMemo, useState } from 'react';
import { View, Text, TextInput, ActivityIndicator, StyleSheet, Pressable } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { H, HostShell, Card, H1, H4, Sub, Small, Badge, Btn } from './_shell';
import { notify } from '../_actions';
import { getOpenGroupsPublic } from '../../../services/groupService';
import { getMyInviteQuota, type InviteQuota } from '../../../services/inviteToApplyService';
import { sendGroupInvite, listMyGroupInvites, type GroupInviteRow } from '../../../services/groupFeaturesService';
import { filterGroups, areaOptions, openSpots, DEFAULT_GROUP_FILTERS, parseMoney, type OpenGroupRow } from '../../../utils/groupBrowse';
import { scrubInviteNote, remainingLabel, INVITE_UPSELL_BODY, INVITE_NOTE_MAX } from '../../../utils/inviteToApply';

export default function WebHostInviteGroupsScreen() {
  const navigation = useNavigation<any>();
  const [groups, setGroups] = useState<OpenGroupRow[]>([]);
  const [quota, setQuota] = useState<InviteQuota | null>(null);
  const [sent, setSent] = useState<GroupInviteRow[]>([]);
  const [invitesLive, setInvitesLive] = useState(true);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [area, setArea] = useState('');
  const [maxBudget, setMaxBudget] = useState('');
  const [openFor, setOpenFor] = useState<string | null>(null);
  const [listingId, setListingId] = useState<string>('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [g, qt, inv] = await Promise.all([getOpenGroupsPublic(), getMyInviteQuota(), listMyGroupInvites()]);
      setGroups(g as OpenGroupRow[]); setQuota(qt); setSent(inv.rows.filter((r) => r.direction === 'sent')); setInvitesLive(inv.available && qt.available);
    } catch (e: any) { notify(e?.message || 'Could not load groups'); } finally { setLoading(false); }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const shown = useMemo(() => filterGroups(groups, { ...DEFAULT_GROUP_FILTERS, q, area, minBudget: null, maxBudget: null }).filter((g) => {
    const mb = parseMoney(maxBudget);
    return mb == null || g.budget_max == null || Number(g.budget_max) >= 0 && Number(g.budget_min ?? 0) <= mb;
  }), [groups, q, area, maxBudget]);
  const sentKey = useMemo(() => new Set(sent.map((r) => `${r.groupId}:${r.listingId}`)), [sent]);
  const listings = quota?.listings || [];

  const send = async (g: OpenGroupRow) => {
    const lid = listingId || listings[0]?.id;
    if (!lid) { notify('Add an active listing first'); return; }
    setBusy(true);
    try {
      const r = await sendGroupInvite(g.id, lid, note);
      notify(`Invite sent to ${g.name}. ${remainingLabel(r.remaining, r.monthlyLimit)}`);
      setOpenFor(null); setNote('');
      await load();
    } catch (e: any) { notify(e?.message || 'Could not send the invite'); } finally { setBusy(false); }
  };

  return (
    <HostShell activeKey="WebHostInquiries">
      <View style={{ maxWidth: 900, width: '100%' }}>
        <H1>Invite a group to apply</H1>
        <Sub style={{ marginTop: 4 }}>Renter groups that are open to hosts. A group invite counts as one invite.</Sub>
        {quota ? (
          <Card style={{ marginTop: 16, padding: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Text style={{ color: H.ink2 }}>{!invitesLive ? 'Group invites are not switched on yet.' : quota.paid ? remainingLabel(quota.remaining, quota.monthlyLimit) : INVITE_UPSELL_BODY}</Text>
            {!quota.paid ? <Btn label="See plans" size="sm" onPress={() => navigation.navigate('WebHostPricing' as any)} /> : null}
          </Card>
        ) : null}
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 16, flexWrap: 'wrap' }}>
          <TextInput accessibilityLabel="Search groups to invite" value={q} onChangeText={setQ} placeholder="Search by group name or area" placeholderTextColor={H.ink3} style={[s.input, { flex: 2, minWidth: 220 }]} />
          <select aria-label="Invite filter area" value={area} onChange={(e: any) => setArea(e.target.value)} style={sel as any}>
            <option value="">Any area</option>
            {areaOptions(groups).map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
          <TextInput accessibilityLabel="Invite filter rent per person" value={maxBudget} onChangeText={setMaxBudget} placeholder="My rent per person $" placeholderTextColor={H.ink3} style={[s.input, { flex: 1, minWidth: 160 }]} />
        </View>
        {loading ? <ActivityIndicator style={{ marginTop: 32 }} color={H.primary} /> : shown.length === 0 ? (
          <Card style={{ marginTop: 16 }}><Sub>No open groups match.</Sub></Card>
        ) : shown.map((g) => {
          const lid = listingId || listings[0]?.id;
          const already = !!lid && sentKey.has(`${g.id}:${lid}`);
          return (
            <Card key={g.id} style={s.card}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <View style={{ flex: 1 }}>
                  <H4>{g.name}</H4>
                  <Small>{[g.city, g.state].filter(Boolean).join(', ') || 'Area not set'} · {g.member_count ?? 0} member{(g.member_count ?? 0) === 1 ? '' : 's'} · {openSpots(g)} open
                    {g.budget_max ? ` · up to $${Number(g.budget_max).toLocaleString()}/person` : ''}{g.move_in_date ? ` · move in ${String(g.move_in_date).slice(0, 10)}` : ''}</Small>
                </View>
                {already ? <Badge variant="neutral">Sent ✓</Badge> : (
                  <Btn label={openFor === g.id ? 'Close' : 'Invite group'} size="sm" onPress={() => setOpenFor(openFor === g.id ? null : g.id)} disabled={!quota?.paid && invitesLive} />
                )}
              </View>
              {openFor === g.id ? (
                <View style={s.sheet} accessibilityLabel="Group invite form">
                  <Small>Listing</Small>
                  <select aria-label="Invite listing" value={lid || ''} onChange={(e: any) => setListingId(e.target.value)} style={{ ...sel, width: '100%', marginTop: 4 } as any}>
                    {listings.length === 0 ? <option value="">No active listings</option> : listings.map((l) => (
                      <option key={l.id} value={l.id}>{l.title || 'Listing'}{l.neighborhood ? ` · ${l.neighborhood}` : ''}{l.rent ? ` · $${l.rent.toLocaleString()}` : ''}</option>
                    ))}
                  </select>
                  <TextInput accessibilityLabel="Group invite note" value={note} onChangeText={(v) => setNote(v.slice(0, INVITE_NOTE_MAX))} multiline placeholder="Add a note (optional)" placeholderTextColor={H.ink3} style={[s.input, { minHeight: 70, marginTop: 10 }]} />
                  {note && scrubInviteNote(note) !== note.trim() ? <Small style={{ marginTop: 4 }}>Contact details are removed: “{scrubInviteNote(note)}”</Small> : null}
                  <Small style={{ marginTop: 4 }}>{note.length}/{INVITE_NOTE_MAX}</Small>
                  <Btn label={busy ? 'Sending…' : 'Send invite'} onPress={() => send(g)} disabled={busy || listings.length === 0} style={{ marginTop: 10, alignSelf: 'flex-start' }} />
                </View>
              ) : null}
            </Card>
          );
        })}
        <H4 style={{ marginTop: 24, marginBottom: 8 }}>Group invites you sent ({sent.length})</H4>
        {sent.length === 0 ? <Sub>None yet.</Sub> : sent.map((r) => (
          <Card key={r.id} style={[s.card, { flexDirection: 'row', alignItems: 'center' }]}>
            <View style={{ flex: 1 }}><H4>{r.groupName}</H4><Small>{r.listingTitle}</Small></View>
            {r.status === 'accepted' && r.inquiryGroupId ? (
              <Pressable onPress={() => navigation.navigate('WebGroupInfo' as any, { id: r.inquiryGroupId })}><Badge variant="success">Accepted · open chat</Badge></Pressable>
            ) : <Badge variant="neutral">Sent</Badge>}
          </Card>
        ))}
      </View>
    </HostShell>
  );
}

const sel = { padding: 9, borderRadius: 10, border: '1px solid #ddd', fontSize: 14, background: 'transparent', minWidth: 150 };
const s = StyleSheet.create({
  input: { borderWidth: 1, borderColor: H.line, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, fontSize: 14, color: H.ink, backgroundColor: H.bg },
  card: { marginTop: 12, padding: 16 },
  sheet: { marginTop: 12, padding: 12, borderRadius: 12, backgroundColor: H.bg2 },
});
