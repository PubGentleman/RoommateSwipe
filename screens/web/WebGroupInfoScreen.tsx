import { B5Page, B5TwoCol } from '../../components/groups/batch5/Batch5Page';
import { B5, B5Avatar, B5Badge, B5Button, B5Card, B5Divider, B5H2, B5H3, B5Input, B5Link, B5MemberRow, B5Muted, B5RowBetween, B5RowStart, B5SectionLabel, B5Strong, B5Switch, useB5Desktop } from '../../components/groups/batch5/Batch5UI';
import { b5MoveIn } from '../../components/groups/batch5/groupSummary';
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
  const desktopInfo = useB5Desktop();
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
      <B5Page subTitle="Group info" desktopTitle="Group info & settings" testID="group-info-loading">
        <View style={{ padding: 48, alignItems: 'center' }}><ActivityIndicator color={B5.coral} /></View>
      </B5Page>
    );
  }

  if (!details) {
    return (
      <B5Page subTitle="Group info" desktopTitle="Group info & settings">
        <B5Card style={{ alignItems: 'center', padding: 32 }}>
          <B5H3>Group not found</B5H3>
        </B5Card>
      </B5Page>
    );
  }

  if (details.isPreview) {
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
      <B5Page subTitle="Group info" desktopTitle="Group info" testID="group-preview">
        <B5Card>
          <B5H2>{details.name}</B5H2>
          <B5Muted>{`${pc} of ${pl} members`}{details.targetNeighborhood ? ' · ' + details.targetNeighborhood : ''}</B5Muted>
          <B5Muted>This is an open group. Join to chat with the members.</B5Muted>
          {groupId ? <GroupMembersDetailList groupId={groupId} /> : null}
          <B5Link label="See full group profile ›" onPress={() => navigation.navigate('WebRoommateGroupDetail' as any, { id: groupId, groupId })} />
          <B5Button label={pc >= pl ? 'Group is full' : busy ? 'Joining…' : 'Join group'} onPress={onJoin} disabled={busy || pc >= pl} full />
        </B5Card>
      </B5Page>
    );
  }

  const memberCount = details.memberCount ?? details.members.length;
  const memberLimit = details.memberLimit ?? memberCount;
  const moveIn = b5MoveIn((details as any).moveInDate || (details as any).move_in_date);
  const ll: any = details.linkedListing;
  const llPhoto = ll && Array.isArray(ll.photos) && ll.photos.length ? ll.photos[0] : null;
  const others = details.members.filter((m: any) => m.id && m.id !== user?.id && !m.isHost).length;

  const summaryCard = (
    <B5Card>
      <B5RowBetween>
        <View style={{ flex: 1, minWidth: 0 }}>
          <B5H2>{details.name}</B5H2>
          <B5Muted>{`${memberCount} of ${memberLimit} members`}{moveIn ? ' · Move-in ' + moveIn : ''}</B5Muted>
        </View>
        <B5Link label="Full profile ›" onPress={() => { try { navigation.navigate('WebRoommateGroupDetail' as any, { id: groupId, groupId }); } catch { /* no-op */ } }} />
      </B5RowBetween>
      {ll ? (
        <>
          <B5Divider />
          <B5SectionLabel>Linked listing</B5SectionLabel>
          <Pressable onPress={() => { try { navigation.navigate('WebListingDetail' as any, { listingId: ll.id }); } catch { /* no-op */ } }} accessibilityRole="button">
            <B5RowStart>
              {llPhoto ? (
                <Image source={{ uri: llPhoto }} style={[{ width: 64, height: 64, borderRadius: 12 }, Platform.OS === 'web' ? ({ objectFit: 'cover', objectPosition: 'center 25%' } as any) : null]} resizeMode="cover" accessibilityLabel="Linked apartment" />
              ) : (
                <View style={{ width: 64, height: 64, borderRadius: 12, backgroundColor: B5.bg }} />
              )}
              <View style={{ flex: 1, minWidth: 0 }}>
                <B5Strong style={{ fontWeight: '700' }}>{ll.title}</B5Strong>
                <B5Muted>{ll.rent ? '$' + Number(ll.rent).toLocaleString() + '/mo' : ''}{ll.rent && memberLimit ? ' · $' + Math.round(Number(ll.rent) / memberLimit).toLocaleString() + '/person' : ''}</B5Muted>
              </View>
            </B5RowStart>
          </Pressable>
        </>
      ) : null}
    </B5Card>
  );

  const membersCard = (
    <B5Card>
      <B5RowBetween>
        <B5SectionLabel>{`Members (${memberCount}/${memberLimit})`}</B5SectionLabel>
        <B5Link label="+ Invite" onPress={() => { try { navigation.navigate('WebGroupInvite' as any, { groupId }); } catch { /* no-op */ } }} testID="group-info-invite" />
      </B5RowBetween>
      {details.members.map((m: any, i: number) => (
        <B5MemberRow key={m.id || i} last={i === details.members.length - 1}>
          <Pressable
            style={{ flex: 1, minWidth: 0 }}
            accessibilityRole="button"
            accessibilityLabel={`View ${m.name || 'member'}'s profile`}
            testID={`group-detail-member-${m.id}`}
            onPress={() => { if (m.id) { try { navigation.navigate('WebRoommateDetail' as any, { userId: m.id }); } catch { /* no-op */ } } }}
          >
            <B5RowStart>
              <B5Avatar initials={safeInitials(m.name)} tone={(i % 3) as any} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <B5Strong numberOfLines={1}>{(m.name || 'Member') + (m.id === user?.id ? ' (You)' : '')}</B5Strong>
                {m.neighborhood || m.budget ? <B5Muted numberOfLines={1}>{[m.neighborhood, m.budget ? '$' + Number(m.budget).toLocaleString() : null].filter(Boolean).join(' · ')}</B5Muted> : null}
              </View>
            </B5RowStart>
          </Pressable>
          {m.isAdmin ? <B5Badge label="Admin" tone="tint" /> : m.isHost ? <B5Badge label="Host" tone="neutral" /> : <B5Muted>Member</B5Muted>}
          {canManageMember({ viewerIsAdmin: isAdmin, viewerId: user?.id, member: m, groupType: details.type }) ? (
            <B5Link label={memberBusy === m.id ? 'Removing…' : 'Remove'} onPress={() => onRemoveMember(m.id, m.name || 'this member')} testID="group-member-remove" />
          ) : null}
        </B5MemberRow>
      ))}
      {isAdmin && bans.length > 0 ? (
        <View style={{ gap: 0 }} testID="group-removed-list">
          <B5Divider />
          <B5SectionLabel style={{ marginTop: 12 }}>{`Removed (${bans.length})`}</B5SectionLabel>
          {bans.map((b, i) => (
            <B5MemberRow key={b.userId} last={i === bans.length - 1}>
              <View style={{ flex: 1 }}>
                <B5Strong>{b.name}</B5Strong>
                <B5Muted>Can't rejoin unless you allow it</B5Muted>
              </View>
              <B5Link label="Allow back" onPress={() => onAllowBack(b.userId, b.name)} testID="group-member-allow-back" />
            </B5MemberRow>
          ))}
        </View>
      ) : null}
    </B5Card>
  );

  const inviteCard = isAdmin ? (
    <B5Card>
      <B5SectionLabel>Invite link (Admin only)</B5SectionLabel>
      <B5Muted>Only the group admin can view and share this link.</B5Muted>
      {inviteUrl ? (
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <B5Input value={inviteUrl.replace(/^https?:\/\//, '')} editable={false} style={{ flex: 1 }} accessibilityLabel="Invite link" />
          <B5Button label="Copy" onPress={onCopy} />
        </View>
      ) : (
        <B5Muted>No invite link yet.</B5Muted>
      )}
    </B5Card>
  ) : null;

  const settingsCard = (
    <B5Card>
      <B5SectionLabel>Settings</B5SectionLabel>
      <B5RowBetween>
        <View style={{ flex: 1, minWidth: 0 }}>
          <B5Strong>Discoverable to hosts</B5Strong>
          <B5Muted>{isAdmin ? 'Let NYC hosts with matching listings see your group' : 'Only the group admin can change this'}</B5Muted>
        </View>
        <B5Switch value={discoverable} onValueChange={onToggleDiscoverable} disabled={!isAdmin} accessibilityLabel="Discoverable to hosts" />
      </B5RowBetween>
      {isAdmin && details.isMember !== false && others > 0 ? (
        <>
          <B5Divider />
          <Pressable onPress={() => { try { navigation.navigate('WebPromoteAdmin' as any, { id: groupId, groupId }); } catch { /* no-op */ } }} accessibilityRole="button" testID="group-info-transfer-admin" style={{ minHeight: 44, justifyContent: 'center' }}>
            <B5RowBetween>
              <B5Strong>Transfer admin</B5Strong>
              <B5Link label="Choose member ›" onPress={() => { try { navigation.navigate('WebPromoteAdmin' as any, { id: groupId, groupId }); } catch { /* no-op */ } }} />
            </B5RowBetween>
          </Pressable>
        </>
      ) : null}
      <B5Divider />
      <B5Button
        label={busy ? 'Leaving…' : isAdmin && details.members.filter((m: any) => !m.isHost).length <= 1 ? 'Dissolve group' : 'Leave group'}
        variant="danger"
        onPress={onLeave}
        disabled={busy}
        full
        testID="group-info-leave"
      />
    </B5Card>
  );

  const extras = (
    <>
      {details.type !== 'listing_inquiry' ? <WebGroupExtras groupId={details.id} isAdmin={isAdmin} /> : null}
      {isAdmin && groupId ? <WebGroupInvitesAdmin groupId={groupId} activeMemberIds={(details.members || []).map((m: any) => m.id).filter(Boolean)} /> : null}
      {details.isMember !== false && groupId ? <ShareAllLikesSwitch groupId={groupId} /> : null}
    </>
  );

  return (
    <B5Page subTitle="Group info" desktopTitle="Group info & settings" testID="group-info">
      {desktopInfo ? (
        <B5TwoCol
          left={<View style={{ gap: 16 }}>{summaryCard}{membersCard}</View>}
          right={<View style={{ gap: 16 }}>{inviteCard}{settingsCard}{extras}</View>}
        />
      ) : (
        <View style={{ gap: 14 }}>{summaryCard}{membersCard}{inviteCard}{settingsCard}{extras}</View>
      )}
    </B5Page>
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
