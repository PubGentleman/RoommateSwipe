import { WAVE2_D3 } from '../../theme/wave2D3';
import { safeInitials } from '../../utils/displayName';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useVerificationStatuses } from '../../hooks/useVerificationStatuses';
import { VerificationStatusChips } from '../../components/verification/VerificationStatusBadges';
import { View, Text, Pressable, StyleSheet, ScrollView, Platform, TextInput, ActivityIndicator } from 'react-native';
import { PrivateRNImage as Image } from '../../components/PrivateImage';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { C, R, WebPage } from './_shell';
import { notify, confirmAction } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import WebGroupExtras from '../../components/WebGroupExtras';
import { WebGroupInvitesAdmin, WebGroupMemberFit } from './_groupInvite';
import { getGroupCard, type GroupCard } from '../../services/groupInviteService';
import { getGroupDetails, leaveGroup, updateGroup, setGroupDiscoverable, getInviteCode, joinGroup, groupSupportsInviteCode, removeMember, listGroupBans, unbanGroupMember } from '../../services/groupService';
import { cleanRouteId, canManageMember } from '../../utils/groupAdmin';
import { GroupMembersDetailList } from '../../components/groups/GroupMembersDetailList';
import { spotsFilledLabel } from '../../utils/groupCardMembers';
import { goToGroupsAfterLeave } from '../../utils/groupLeaveNavigation';

import { palette } from '../../constants/tokens';
import { ShareAllLikesSwitch } from '../../components/groupShare/ShareAllLikesSwitch';
const RED = '#B91C1C';
const GREEN = '#166534';

const GRADIENTS: [string, string][] = [['#FFE9E6', '#FFE9E6'], ['#FFE9E6', '#FFE9E6'], ['#FFE9E6', '#FFE9E6'], ['#FFE9E6', '#FFE9E6'], ['#FFE9E6', '#FFE9E6']];

function GradientCircle({ initial, gradIdx, size = 44 }: { initial: string; gradIdx: number; size?: number }) {
  const g = GRADIENTS[gradIdx % GRADIENTS.length];
  return (
    <View
      style={[
        { width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: g[0] },
        null,
      ]}
    >
      <Text style={{ color: '#C62F28', fontWeight: '700', fontSize: Math.max(14, size * 0.42) }}>{initial}</Text>
    </View>
  );
}

function Toggle({ value, onChange, disabled }: { value: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <Pressable
      onPress={() => !disabled && onChange(!value)}
      style={[s.toggle, { backgroundColor: value ? 'rgba(255,90,74,0.5)' : C.line, opacity: disabled ? 0.5 : 1 }]}
    >
      <View style={[s.knob, { backgroundColor: value ? palette.coral : '#888', left: value ? 22 : 2 }]} />
    </Pressable>
  );
}

type Details = Awaited<ReturnType<typeof getGroupDetails>>;

export default function WebGroupInfoScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { user } = useAuth();
  // fixes-1215b: a link built without an id ("/group/undefined/info?groupId=…") must fall back to the real groupId.
  const groupId: string | undefined = cleanRouteId(route?.params?.id) || cleanRouteId(route?.params?.groupId);

  const [details, setDetails] = useState<Details | null>(null);
  const [loading, setLoading] = useState(true);
  const [discoverable, setDiscoverable] = useState(false);
  const [busy, setBusy] = useState(false);
  const verificationStatuses = useVerificationStatuses(useMemo(() => (details?.members ?? []).map((m: any) => m.id), [details]));
  const [inviteCode, setInviteCode] = useState<string | null>(null);
  const [bans, setBans] = useState<{ userId: string; name: string; bannedAt: string | null }[]>([]);
  const [memberBusy, setMemberBusy] = useState<string | null>(null);

  const back = () => { try { navigation.goBack(); } catch { /* no-op */ } };

  const load = useCallback(async () => {
    if (!groupId || !user) { setLoading(false); return; }
    setLoading(true);
    try {
      const d = await getGroupDetails(user.id, groupId);
      setDetails(d);
      setDiscoverable(!!d.discoverable && d.visibleToHosts !== false);
      const meAdmin = d.adminId === user.id || (d.members || []).some((m: any) => m.id === user.id && m.isAdmin);
      if (meAdmin && groupSupportsInviteCode(d)) {
        try { setInviteCode(await getInviteCode(groupId)); } catch (e: any) { console.warn('[WebGroupInfo] invite code failed', e?.message || e); }
        try { setBans(await listGroupBans(groupId)); } catch (e: any) { console.warn('[WebGroupInfo] removed list failed', e?.message || e); setBans([]); }
      } else {
        setInviteCode(null);
        setBans([]);
      }
    } catch (e: any) {
      // qa12: a dissolved / missing group already shows the inline "Group not found" state; don't also toast it (twice,
      // when the load runs again on focus / user refresh).
      const msg = String(e?.message || 'Could not load group');
      if (/group not found/i.test(msg)) setDetails(null);
      else notify(msg);
    } finally {
      setLoading(false);
    }
  }, [groupId, user]);

  useEffect(() => { load(); }, [load]);
  // Pass 22: reload when returning from Promote & Leave so stale admin controls are not shown.
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const isAdmin = useMemo(() => {
    if (!details || !user) return false;
    return details.adminId === user.id || (details.members || []).some((m: any) => m.id === user.id && m.isAdmin);
  }, [details, user]);

  const onRemoveMember = async (memberId: string, memberName: string) => {
    if (!user || !groupId || !isAdmin) return;
    if (!(await confirmAction(`Remove ${memberName} from ${details?.name || 'this group'}? They lose access to the group and its chat right away. The invite link changes, so they can only come back if you allow it and share the new link.`))) return;
    setMemberBusy(memberId);
    try {
      await removeMember(user.id, groupId, memberId);
      notify(`${memberName} was removed from the group`);
      await load();
    } catch (e: any) {
      notify(e?.message || 'Could not remove this member');
    } finally {
      setMemberBusy(null);
    }
  };

  const onAllowBack = async (memberId: string, memberName: string) => {
    if (!user || !groupId || !isAdmin) return;
    if (!(await confirmAction(`Allow ${memberName} back? They can rejoin with the group's current invite link.`))) return;
    setMemberBusy(memberId);
    try {
      await unbanGroupMember(groupId, memberId);
      notify(`${memberName} can rejoin with the invite link`);
      setBans((curr) => curr.filter((b) => b.userId !== memberId));
    } catch (e: any) {
      notify(e?.message || 'Could not update');
    } finally {
      setMemberBusy(null);
    }
  };

  const inviteUrl = useMemo(() => {
    if (!inviteCode) return '';
    const base = (Platform.OS === 'web' && typeof window !== 'undefined') ? window.location.origin : 'https://rhomeapp.io';
    return `${base}/groups/accept?code=${inviteCode}`;
  }, [inviteCode]);

  const onCopy = async () => {
    if (!inviteUrl) return;
    try {
      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && (navigator as any).clipboard) {
        await (navigator as any).clipboard.writeText(inviteUrl);
        notify('Invite link copied');
        return;
      }
    } catch { /* fall through */ }
    notify('Could not copy. Select the link and copy it manually.');
  };

  const onToggleDiscoverable = async (v: boolean) => {
    if (!groupId || !isAdmin) return;
    const prev = discoverable;
    setDiscoverable(v);
    try {
      await updateGroup(groupId, { is_visible_to_hosts: v } as any);
      await setGroupDiscoverable(groupId, v);
      notify(v ? 'Group is now open to hosts and renters' : 'Group is private again');
    } catch (e: any) {
      setDiscoverable(prev);
      notify(e?.message || 'Could not update');
    }
  };

  const onLeave = async () => {
    if (!user || !groupId) return;
    if (!(await confirmAction('Leave this group? You can be re-invited later.'))) return;
    setBusy(true);
    try {
      await leaveGroup(user.id, groupId);
      notify('You left the group');
      goToGroupsAfterLeave(navigation, back);
    } catch (e: any) {
      if (e?.message === 'PROMOTE_REQUIRED') {
        // Pass 21 (P1-1): the admin has to hand admin over first; take them straight to the promote-admin screen.
        notify("You're the group admin. Choose another member to be admin before you leave.");
        try { navigation.navigate('WebPromoteAdmin' as any, { id: groupId, groupId }); } catch { /* no-op */ }
      } else {
        notify(e?.message || 'Could not leave');
      }
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <WebPage bg={WAVE2_D3.canvas}>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 64 }}>
          <ActivityIndicator color={C.primary} />
        </View>
      </WebPage>
    );
  }

  if (!details) {
    return (
      <WebPage bg={WAVE2_D3.canvas}>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 64, gap: 12 }}>
          <Feather name="users" size={28} color={C.ink3} />
          <Text style={{ color: C.ink, fontWeight: '700', fontSize: 16 }}>Group not found</Text>
        </View>
      </WebPage>
    );
  }

  if (details.isPreview) {
    // B-3: not a member of this open group: public preview only (no member list, no description), with a Join button.
    const pc = details.memberCount ?? 0;
    const pl = details.memberLimit ?? pc;
    const onJoin = async () => {
      if (!groupId || !user) return;
      setBusy(true);
      try {
        await joinGroup(user.id, groupId);
        notify(`You joined ${details.name}`);
        await load();
      } catch (e: any) {
        notify(e?.message || 'Could not join this group');
      } finally {
        setBusy(false);
      }
    };
    return (
      <WebPage bg={WAVE2_D3.canvas}>
        <ScrollView
          style={{ flex: 1, backgroundColor: WAVE2_D3.canvas }}
          contentContainerStyle={{ paddingHorizontal: 24, paddingTop: 32, paddingBottom: 40, alignSelf: 'center', width: '100%', maxWidth: 760 }}
        >
          <Pressable onPress={back} style={s.back}>
            <Text style={{ color: C.ink2, fontSize: 14 }}>← Back</Text>
          </Pressable>
          <View style={s.card} testID="group-preview">
            <Text style={s.groupTitle}>{details.name}</Text>
            <View style={s.metaRow}>
              <View style={s.meta}><Feather name="users" size={13} color={C.ink2} /><Text style={s.metaText}>{pc}/{pl} members</Text></View>
              {details.targetNeighborhood ? (
                <View style={s.meta}><Feather name="map-pin" size={13} color={C.ink2} /><Text style={s.metaText}>{details.targetNeighborhood}</Text></View>
              ) : null}
              {details.minBudget ? (
                <View style={s.meta}><Feather name="dollar-sign" size={13} color={C.ink2} /><Text style={s.metaText}>${details.minBudget.toLocaleString()}+/mo</Text></View>
              ) : null}
            </View>
            <Text style={[s.groupSubtitle, { marginTop: 12 }]}>This is an open group. Join to chat with the members.</Text>
            <View style={s.metaRow}>
              <View style={s.meta}><Feather name="check-circle" size={13} color={C.ink2} /><Text style={s.metaText}>{spotsFilledLabel(pc, pl)}</Text></View>
            </View>
            {groupId ? <GroupMembersDetailList groupId={groupId} /> : null}
            <Pressable onPress={() => navigation.navigate('WebRoommateGroupDetail' as any, { id: groupId, groupId })} accessibilityRole="button" style={{ minHeight: 44, justifyContent: 'center' }}>
              <Text style={{ color: '#C62F28', fontSize: 14, fontWeight: '800' }}>See full group profile ›</Text>
            </Pressable>
            <Pressable
              onPress={onJoin}
              disabled={busy || pc >= pl}
              style={{ marginTop: 16, backgroundColor: C.primary, borderRadius: 10, paddingVertical: 12, alignItems: 'center', opacity: busy || pc >= pl ? 0.6 : 1 }}
            >
              <Text style={{ color: '#111111', fontWeight: '700' }}>{pc >= pl ? 'Group is full' : busy ? 'Joining…' : 'Join group'}</Text>
            </Pressable>
          </View>
        </ScrollView>
      </WebPage>
    );
  }

  const memberCount = details.memberCount ?? details.members.length;
  const memberLimit = details.memberLimit ?? memberCount;
  const healthPct = memberLimit > 0 ? Math.min(100, Math.round((memberCount / memberLimit) * 100)) : 100;

  return (
    <WebPage bg={WAVE2_D3.canvas}>
      <ScrollView
        style={{ flex: 1, backgroundColor: WAVE2_D3.canvas }}
        contentContainerStyle={{ paddingHorizontal: 24, paddingTop: 32, paddingBottom: 40, alignSelf: 'center', width: '100%', maxWidth: 760 }}
      >
        <Pressable onPress={back} style={s.back}>
          <Text style={{ color: C.ink2, fontSize: 14 }}>← Back</Text>
        </Pressable>

        {/* Header */}
        <View style={s.card}>
          <Text style={s.groupTitle}>{details.name}</Text>
          {details.description ? <Text style={s.groupSubtitle}>{details.description}</Text> : null}
          <View style={s.metaRow}>
            <View style={s.meta}><Feather name="users" size={13} color={C.ink2} /><Text style={s.metaText}>{memberCount}/{memberLimit} members</Text></View>
            {details.targetNeighborhood ? (
              <View style={s.meta}><Feather name="map-pin" size={13} color={C.ink2} /><Text style={s.metaText}>{details.targetNeighborhood}</Text></View>
            ) : null}
            {details.minBudget ? (
              <View style={s.meta}><Feather name="dollar-sign" size={13} color={C.ink2} /><Text style={s.metaText}>${details.minBudget.toLocaleString()}+/mo</Text></View>
            ) : null}
          </View>
        </View>

        {details.type !== 'listing_inquiry' ? <WebGroupExtras groupId={details.id} isAdmin={isAdmin} /> : null}

        {/* Health */}
        <View style={[s.card, { padding: 16, marginBottom: 16 }]}>
          <View style={s.healthHeader}>
            <Feather name="heart" size={14} color={GREEN} />
            <Text style={s.healthTitle}>Group Capacity: {healthPct}%</Text>
          </View>
          <View style={s.healthBarWrap}>
            <View style={[s.healthBar, { width: `${healthPct}%`, backgroundColor: healthPct >= 100 ? GREEN : C.primary }]} />
          </View>
          <Text style={s.healthLabel}>
            {healthPct >= 100 ? 'Group is full' : `Add ${memberLimit - memberCount} more member${memberLimit - memberCount === 1 ? '' : 's'} to fill the group`}
          </Text>
        </View>

        {/* Linked Listing */}
        {details.linkedListing ? (
          <>
            <Text style={s.sectionLabel}>LINKED LISTING</Text>
            <View style={s.linkedListing}>
              <View
                style={[
                  s.listingThumb,
                  null,
                ]}
              />
              <View style={{ flex: 1 }}>
                <Text style={s.listingTitle}>{details.linkedListing.title}</Text>
                <Text style={s.listingAddr}>{details.linkedListing.address}{details.linkedListing.city ? `, ${details.linkedListing.city}` : ''}</Text>
                <Text style={[s.listingPrice, { color: '#C62F28' }]}>${details.linkedListing.rent?.toLocaleString()}/mo · {details.linkedListing.bedrooms} BR</Text>
              </View>
            </View>
          </>
        ) : null}

        {/* Members */}
        <View style={s.sectionHeader}>
          <Text style={s.sectionLabel}>MEMBERS ({memberCount}/{memberLimit})</Text>
          {isAdmin ? (
            <Pressable
              style={[s.sectionAction, { backgroundColor: C.primary }]}
              onPress={() => { try { navigation.navigate('WebInviteRoommates' as any, { groupId }); } catch { /* no-op */ } }}
              testID="group-info-invite"
            >
              <Feather name="user-plus" size={13} color="#111111" />
              <Text style={s.sectionActionText}>Invite</Text>
            </Pressable>
          ) : null}
        </View>
        {groupId && !isAdmin ? <GroupMembersDetailList groupId={groupId} fallbackMembers={details.members} /> : null}
        {(isAdmin ? details.members : []).map((m: any, i: number) => (
          <Pressable
            key={m.id || i}
            style={[s.memberCard, Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null]}
            accessibilityRole="button"
            accessibilityLabel={`View ${m.name || 'member'}'s profile`}
            testID={`group-detail-member-${m.id}`}
            onPress={() => { if (m.id) { try { navigation.navigate('WebRoommateDetail' as any, { userId: m.id }); } catch { /* no-op */ } } }}
          >
            {m.photo ? (
              <Image
                source={{ uri: m.photo }}
                style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: '#E2E8F0' }}
                resizeMode="cover"
                accessibilityLabel={`${m.name || 'Member'} photo`}
                testID={`group-member-photo-${m.id || i}`}
              />
            ) : (
              <GradientCircle initial={safeInitials(m.name).charAt(0)} gradIdx={i} />
            )}
            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text style={s.memberName}>{m.name || 'Member'}</Text>
                <VerificationStatusChips status={verificationStatuses[m.id]} compact />
                {m.isAdmin ? (
                  <View style={[s.adminBadge, { backgroundColor: 'rgba(255,90,74,0.10)' }]}>
                    <Text style={[s.adminBadgeText, { color: '#C62F28' }]}>Admin</Text>
                  </View>
                ) : null}
                {m.isHost ? (
                  <View style={[s.adminBadge, { backgroundColor: '#F2F3F5' }]}>
                    <Text style={[s.adminBadgeText, { color: '#111111' }]}>Host</Text>
                  </View>
                ) : null}
              </View>
              {/* Pass 21 (P2-6): never show member ages on the group page (hosts/agents attached to the group can open it). */}
              <Text style={s.memberRole}>{m.role || 'renter'}</Text>
            </View>
            {canManageMember({ viewerIsAdmin: isAdmin, viewerId: user?.id, member: m, groupType: details.type }) ? (
              <Pressable
                onPress={(e: any) => { try { e?.stopPropagation?.(); } catch { /* no-op */ } onRemoveMember(m.id, m.name || 'this member'); }}
                disabled={memberBusy === m.id}
                style={[s.removeBtn, memberBusy === m.id && { opacity: 0.5 }]}
                accessibilityRole="button"
                accessibilityLabel={`Remove ${m.name || 'member'} from group`}
                testID="group-member-remove"
              >
                <Feather name="user-minus" size={13} color={RED} />
                <Text style={s.removeBtnText}>{memberBusy === m.id ? 'Removing…' : 'Remove'}</Text>
              </Pressable>
            ) : null}
          </Pressable>
        ))}
        {isAdmin && groupId ? <GroupMembersDetailList groupId={groupId} fallbackMembers={details.members} title="Member profiles" /> : null}

        {isAdmin && bans.length > 0 ? (
          <View style={{ marginTop: 8 }} testID="group-removed-list">
            <Text style={s.sectionLabel}>REMOVED ({bans.length})</Text>
            {bans.map((b) => (
              <View key={b.userId} style={s.memberCard}>
                <View style={{ flex: 1 }}>
                  <Text style={s.memberName}>{b.name}</Text>
                  <Text style={s.memberRole}>Can't rejoin unless you allow it</Text>
                </View>
                <Pressable
                  onPress={() => onAllowBack(b.userId, b.name)}
                  disabled={memberBusy === b.userId}
                  style={[s.allowBtn, memberBusy === b.userId && { opacity: 0.5 }]}
                  accessibilityRole="button"
                  testID="group-member-allow-back"
                >
                  <Text style={s.allowBtnText}>Allow back</Text>
                </Pressable>
              </View>
            ))}
          </View>
        ) : null}

        {isAdmin && groupId ? <WebGroupInvitesAdmin groupId={groupId} activeMemberIds={(details.members || []).map((m: any) => m.id).filter(Boolean)} /> : null}

        {/* Invite Link */}
        <View style={[s.card, { padding: 14, marginTop: 16, marginBottom: 16 }]}>
          <Text style={s.inviteLabel}>Invite Link</Text>
          {inviteUrl ? (
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <TextInput value={inviteUrl} editable={false} style={s.inviteCode} />
              <Pressable style={[s.copyBtn, { backgroundColor: C.primary }]} onPress={onCopy}>
                <Text style={s.copyBtnText}>Copy</Text>
              </Pressable>
            </View>
          ) : (
            <Text style={{ fontSize: 14, color: C.ink3 }}>Only the group admin can see and share the invite link.</Text>
          )}
        </View>

        {/* Settings */}
        <Text style={s.sectionLabel}>SETTINGS</Text>
        {details.isMember !== false && groupId ? <ShareAllLikesSwitch groupId={groupId} /> : null}
        <View style={s.settingRow}>
          <View style={[s.settingIcon, { backgroundColor: 'rgba(255,90,74,0.10)' }]}>
            <Feather name="search" size={16} color={C.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={s.settingLabel}>Discoverable to hosts</Text>
            <Text style={s.settingDesc}>{isAdmin ? 'Let hosts find this group and let other renters join it' : 'Only the group admin can change this'}</Text>
          </View>
          <Toggle value={discoverable} onChange={onToggleDiscoverable} disabled={!isAdmin} />
        </View>

        {isAdmin && details.isMember !== false && details.members.filter((m: any) => m.id && m.id !== user?.id && !m.isHost).length > 0 ? (
          <Pressable
            style={[s.dangerBtn, { borderColor: C.line, marginTop: 24, marginBottom: -12 }]}
            onPress={() => { try { navigation.navigate('WebPromoteAdmin' as any, { id: groupId, groupId }); } catch { /* no-op */ } }}
            accessibilityRole="button"
            testID="group-info-transfer-admin"
          >
            <Text style={{ color: C.ink, fontSize: 14, fontWeight: '600' }}>Transfer admin</Text>
          </Pressable>
        ) : null}

        <Pressable
          style={[s.dangerBtn, { borderColor: '#B91C1C', backgroundColor: '#B91C1C', opacity: busy ? 0.6 : 1 }]}
          onPress={onLeave}
          disabled={busy}
          accessibilityRole="button"
          testID="group-info-leave"
        >
          <Text style={{ color: '#FFFFFF', fontSize: 15, fontWeight: '800' }}>{busy ? 'Leaving…' : isAdmin && details.members.filter((m: any) => !m.isHost).length <= 1 ? 'Dissolve Group' : 'Leave Group'}</Text>
        </Pressable>
      </ScrollView>
    </WebPage>
  );
}

/** group-invites-1215: who's in an open group, with each member's match % with the viewer (names are the "First L." display names). */
function PreviewMembers({ groupId, viewerId }: { groupId: string; viewerId: string }) {
  const [card, setCard] = useState<GroupCard | null>(null);
  useEffect(() => { getGroupCard(groupId).then(setCard).catch(() => setCard(null)); }, [groupId]);
  if (!card || !card.members.length) return null;
  const names: Record<string, string> = {};
  card.members.forEach((m) => { names[m.id] = m.name; });
  return (
    <View style={{ marginTop: 14 }} testID="group-preview-members">
      <WebGroupMemberFit viewerId={viewerId} memberIds={card.members.map((m) => m.id)} names={names} />
    </View>
  );
}

const s = StyleSheet.create({
  back: { marginBottom: 16, alignSelf: 'flex-start' },
  card: { backgroundColor: '#fff', borderWidth: 1, borderColor: 'rgba(17,17,17,0.08)', borderRadius: R.lg, padding: 20, marginBottom: 20 },
  groupTitle: { fontSize: 22, fontWeight: '800', color: C.ink, marginBottom: 4 },
  groupSubtitle: { fontSize: 14, color: C.ink2, lineHeight: 21, marginBottom: 12 },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  metaText: { fontSize: 14, color: C.ink2 },
  healthHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 },
  healthTitle: { fontSize: 14, fontWeight: '700', color: C.ink },
  healthBarWrap: { height: 8, borderRadius: 4, backgroundColor: C.bg2, overflow: 'hidden' },
  healthBar: { height: '100%', borderRadius: 4 },
  healthLabel: { fontSize: 14, color: C.ink3, marginTop: 6 },
  sectionLabel: { fontSize: 14, fontWeight: '800', letterSpacing: 0.5, color: C.ink3, marginBottom: 12 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  sectionAction: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 6, paddingHorizontal: 12, borderRadius: R.sm },
  sectionActionText: { color: '#111111', fontSize: 14, fontWeight: '800' },
  linkedListing: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#fff', borderWidth: 1.5, borderColor: C.primary, borderRadius: R.md, padding: 12, marginBottom: 16 },
  listingThumb: { width: 52, height: 52, borderRadius: 10, backgroundColor: '#E4E6EB' },
  listingTitle: { fontSize: 14, fontWeight: '800', color: C.ink },
  listingAddr: { fontSize: 14, color: C.ink2, marginTop: 2 },
  listingPrice: { fontSize: 14, fontWeight: '800', marginTop: 3 },
  memberCard: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#fff', borderWidth: 1, borderColor: 'rgba(17,17,17,0.08)', borderRadius: R.md, padding: 14, marginBottom: 8 },
  memberName: { fontSize: 15, fontWeight: '700', color: C.ink },
  memberRole: { fontSize: 14, color: C.ink3, marginTop: 2 },
  adminBadge: { paddingVertical: 2, paddingHorizontal: 8, borderRadius: 999 },
  adminBadgeText: { fontSize: 14, fontWeight: '800' },
  inviteLabel: { fontSize: 14, color: C.ink2, marginBottom: 8 },
  inviteCode: { flex: 1, paddingVertical: 10, paddingHorizontal: 14, borderRadius: R.sm, backgroundColor: C.bg2, fontSize: 16, color: C.ink, borderWidth: 1, borderColor: C.line, ...(Platform.OS === 'web' ? ({ outlineStyle: 'none', fontFamily: 'monospace' } as any) : null) },
  copyBtn: { minHeight: 44, paddingVertical: 10, paddingHorizontal: 16, borderRadius: R.sm, alignItems: 'center', justifyContent: 'center' },
  copyBtnText: { color: '#111111', fontWeight: '700', fontSize: 14 },
  settingRow: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#fff', borderWidth: 1, borderColor: C.line, borderRadius: R.md, padding: 14, marginBottom: 8 },
  settingIcon: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  settingLabel: { fontSize: 14, fontWeight: '700', color: C.ink },
  settingDesc: { fontSize: 14, color: C.ink2, marginTop: 2 },
  toggle: { width: 44, height: 24, borderRadius: 12, justifyContent: 'center' },
  knob: { width: 20, height: 20, borderRadius: 10, position: 'absolute', top: 2 },
  removeBtn: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 8, borderWidth: 1, borderColor: RED },
  removeBtnText: { color: RED, fontWeight: '700', fontSize: 14 },
  allowBtn: { minHeight: 44, justifyContent: 'center', paddingVertical: 8, paddingHorizontal: 12, borderRadius: 8, borderWidth: 1, borderColor: C.line },
  allowBtnText: { color: C.ink, fontWeight: '700', fontSize: 14 },
  dangerBtn: { minHeight: 44, justifyContent: 'center', paddingVertical: 14, alignItems: 'center', borderWidth: 1, borderRadius: R.md, marginTop: 24, backgroundColor: 'transparent' },
});
