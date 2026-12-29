import { INVITE_COPY } from '../../constants/boostDraftStrings';
import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, Pressable, StyleSheet, Platform, ActivityIndicator } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { C, R, Avatar, WebPage, Card } from './_shell';
import { notify } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import { getMyReferralCode, getReferralLink, trackLinkShare, getMyReferrals } from '../../services/referralService';
import { getGroup, getInviteCode } from '../../services/groupService';
import { displayNameOf, safeInitials } from '../../utils/displayName';
import { cleanRouteId, groupInviteUrl } from '../../utils/groupAdmin';
import { getMyGroupsForActions, inviteToGroup, suggestMember } from '../../services/groupInviteService';
import { getMatchedRoommates, getGroupInviteState, type MatchedRoommate } from '../../services/matchedRoommateInviteService';
import { pickerGroups, pickerRowState, type PickerGroup } from '../../utils/matchedRoommatePicker';

export const NON_ADMIN_INVITE_NOTE = 'Only your group admin can generate or manage the invite link. Ask your admin to share it with the people you want to add.';

async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && (navigator as any).clipboard) {
      await (navigator as any).clipboard.writeText(text);
      return true;
    }
  } catch { /* fall through */ }
  return false;
}

export default function WebInviteRoommatesScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { user } = useAuth();
  const groupId: string | undefined = cleanRouteId(route.params?.groupId);

  const [link, setLink] = useState('');
  const [groupName, setGroupName] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [referrals, setReferrals] = useState<any[]>([]);
  const [linkNote, setLinkNote] = useState<string | null>(null);
  // Pass 19: non-admins never call manage_group_invite_code (it returns HTTP 400 for them).
  const [notGroupAdmin, setNotGroupAdmin] = useState(false);
  const back = () => { try { navigation.goBack(); } catch { /* no-op */ } };

  const load = useCallback(async () => {
    if (!user) { setLoading(false); return; }
    setLoading(true);
    setLinkNote(null);
    try {
      if (groupId) {
        // fixes-1215b: a group invite shows the GROUP link (/groups/accept?code=…), never the personal referral link
        // (the old code checked a stale `link` and always replaced it with the referral link).
        let inviteErr: string | null = null;
        const grp: any = await getGroup(groupId).catch(() => null);
        setGroupName(grp?.name || null);
        const me = (grp?.members || []).find((m: any) => (m.user_id ?? m.user?.id) === user.id);
        const role = String(me?.role || '');
        const viewerIsAdmin = !!grp && (role === 'admin' || role === 'leader' || grp.created_by === user.id);
        if (grp && !viewerIsAdmin) {
          setNotGroupAdmin(true);
          setLink('');
          setLinkNote(NON_ADMIN_INVITE_NOTE);
          return;
        }
        setNotGroupAdmin(false);
        const code = grp ? await getInviteCode(groupId).catch((e: any) => { inviteErr = e?.message || null; return null; }) : null;
        if (!grp) inviteErr = 'Could not load this group. Please try again.';
        if (code) {
          const origin = (typeof window !== 'undefined' && window.location?.origin) || null;
          setLink(groupInviteUrl(origin, code));
        } else {
          setLink('');
          setLinkNote(inviteErr && /admin/i.test(inviteErr)
            ? 'Only the group admin can share the invite link. Ask your admin to send it to the people you want to add.'
            : (inviteErr || 'Could not get the group invite link. Please try again.'));
        }
        return;
      }
      const code = await getMyReferralCode(user.id);
      setLink(getReferralLink(code));
      const refs = await getMyReferrals(user.id).catch(() => []);
      setReferrals(refs || []);
    } catch (e: any) {
      notify(e?.message || 'Could not load invite link');
    } finally {
      setLoading(false);
    }
  }, [user?.id, groupId]);

  useEffect(() => { load(); }, [load]);

  const onCopy = async () => {
    if (!link) return;
    const ok = await copyToClipboard(link);
    notify(ok ? 'Link copied' : 'Copy failed — link is shown below');
    if (user && ok && !groupId) trackLinkShare(user.id, 'copy').catch(() => null);
  };

  const onShare = async () => {
    if (!link) return;
    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && (navigator as any).share) {
      try {
        await (navigator as any).share({ title: 'Join me on Rhome', text: 'Find roommates with me on Rhome', url: link });
        if (user && !groupId) trackLinkShare(user.id, 'native').catch(() => null);
        return;
      } catch { /* fall back to copy */ }
    }
    onCopy();
  };

  // Matched-roommate picker: invite someone you already matched with straight into a group.
  const [mates, setMates] = useState<MatchedRoommate[]>([]);
  const [matesLoading, setMatesLoading] = useState(true);
  const [matesError, setMatesError] = useState<string | null>(null);
  const [myGroups, setMyGroups] = useState<PickerGroup[]>([]);
  const [targetGroup, setTargetGroup] = useState<string | null>(groupId || null);
  const [groupState, setGroupState] = useState<{ memberIds: Set<string>; invitedIds: Set<string> }>({ memberIds: new Set(), invitedIds: new Set() });
  const [busyId, setBusyId] = useState<string | null>(null);
  const [sentIds, setSentIds] = useState<Record<string, 'invited' | 'suggested'>>({});

  useEffect(() => {
    if (!user?.id) { setMatesLoading(false); return; }
    let cancelled = false;
    setMatesLoading(true);
    Promise.all([
      getMatchedRoommates(user.id).catch((e: any) => { if (!cancelled) setMatesError(e?.message || 'Could not load your matches'); return [] as MatchedRoommate[]; }),
      getMyGroupsForActions(user.id).catch(() => []),
    ]).then(([list, groups]) => {
      if (cancelled) return;
      setMates(list || []);
      const pg = pickerGroups(groups as any, user.id);
      setMyGroups(pg);
      setTargetGroup((cur) => cur || groupId || (pg.length ? pg[0].id : null));
    }).finally(() => { if (!cancelled) setMatesLoading(false); });
    return () => { cancelled = true; };
  }, [user?.id, groupId]);

  useEffect(() => {
    if (!targetGroup) return;
    let cancelled = false;
    getGroupInviteState(targetGroup).then((st) => { if (!cancelled) setGroupState(st); }).catch(() => {});
    return () => { cancelled = true; };
  }, [targetGroup]);

  const targetIsAdmin = !!targetGroup && (myGroups.find((g) => g.id === targetGroup)?.isAdmin ?? !!groupId);

  const onPickMate = async (mate: MatchedRoommate) => {
    if (!targetGroup || busyId) return;
    setBusyId(mate.id);
    try {
      if (targetIsAdmin) {
        await inviteToGroup(targetGroup, mate.id);
        setSentIds((cur) => ({ ...cur, [mate.id]: 'invited' }));
        notify(`Invite sent to ${mate.name}`);
      } else {
        await suggestMember(targetGroup, mate.id);
        setSentIds((cur) => ({ ...cur, [mate.id]: 'suggested' }));
        notify(`Suggested ${mate.name} to the group admin`);
      }
    } catch (e: any) {
      notify(e?.message || 'Could not send the invite');
    } finally {
      setBusyId(null);
    }
  };

  const matesPicker = (
    <View style={s.picker} testID="matched-roommate-picker">
      <Text style={s.pickerTitle}>Invite a roommate you've matched with</Text>
      <Text style={s.pickerSub}>Send an invite straight to someone you already matched with on Rhome.</Text>
      {!groupId && myGroups.length > 1 ? (
        <View style={s.groupChips} testID="matched-roommate-group-picker">
          {myGroups.map((g) => (
            <Pressable key={g.id} onPress={() => setTargetGroup(g.id)} accessibilityRole="button" accessibilityState={{ selected: targetGroup === g.id }}
              style={[s.groupChip, targetGroup === g.id && s.groupChipActive]}>
              <Text style={[s.groupChipText, targetGroup === g.id && { color: '#fff' }]} numberOfLines={1}>{g.name}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      {matesLoading ? (
        <View style={{ padding: 16, alignItems: 'center' }}><ActivityIndicator color={C.primary} /></View>
      ) : matesError ? (
        <Text style={s.pickerEmpty} testID="matched-roommate-error">{matesError}</Text>
      ) : mates.length === 0 ? (
        <Text style={s.pickerEmpty} testID="matched-roommate-empty">No matched roommates yet. When you match with someone in Roommates, they'll show up here. {notGroupAdmin || (groupId && !link) ? '' : 'Until then, share your link above.'}</Text>
      ) : !targetGroup ? (
        <>
          <Text style={s.pickerEmpty} testID="matched-roommate-no-group">Create or join a group first, then you can invite your matches to it.</Text>
          {mates.map((m) => (
            <View key={m.id} style={s.mateRow}><Text style={s.refName}>{m.name}</Text></View>
          ))}
        </>
      ) : (
        mates.map((m) => {
          const sent = sentIds[m.id];
          const state = sent ? 'invited' : pickerRowState({ inGroup: groupState.memberIds.has(m.id), invited: groupState.invitedIds.has(m.id), isAdmin: targetIsAdmin });
          const label = sent === 'suggested' ? 'Suggested' : state === 'invited' ? 'Invited' : state === 'in_group' ? 'In group' : state === 'suggest' ? 'Suggest' : 'Invite';
          const disabled = state !== 'invite' && state !== 'suggest' || busyId === m.id;
          return (
            <View key={m.id} style={s.mateRow} testID={'matched-roommate-' + m.id}>
              <Avatar initials={safeInitials(m.name)} size={32} />
              <Text style={[s.refName, { flex: 1 }]} numberOfLines={1}>{m.name}</Text>
              <Pressable onPress={() => onPickMate(m)} disabled={disabled} accessibilityRole="button" accessibilityLabel={`${label} ${m.name}`}
                accessibilityState={{ disabled }} testID={'matched-roommate-action-' + m.id}
                style={[s.mateBtn, disabled && { opacity: 0.55 }]}>
                {busyId === m.id ? <ActivityIndicator size="small" color="#fff" /> : <Text style={s.mateBtnText}>{label}</Text>}
              </Pressable>
            </View>
          );
        })
      )}
    </View>
  );

  const completed = referrals.filter((r: any) => r.status === 'subscribed' || r.status === 'onboarded').length;
  const total = referrals.length;
  const pct = total ? Math.round((completed / total) * 100) : 0;

  return (
    <WebPage>
      <View style={s.layout}>
        <Pressable onPress={back}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 16 }}>
            <Feather name="arrow-left" size={14} color={C.ink2} />
            <Text style={s.back}>Back</Text>
          </View>
        </Pressable>
        <Text style={s.pageTitle}>{groupId ? 'Invite to group' : 'Invite roommates'}</Text>

        <Card style={s.introCard}>
          <View style={[s.introIconWrap, { backgroundColor: 'rgba(255,107,107,0.10)' }]}>
            <Feather name="link" size={26} color={C.primary} />
          </View>
          <Text style={s.introTitle}>{groupId ? `Add roommates to ${groupName || 'your group'}` : 'Invite friends to Rhome'}</Text>
          <Text style={s.introText}>
            {groupId
              ? (notGroupAdmin ? "Your group admin manages the invite link for this group." : "Share this link — anyone who joins will land in your group instantly.")
              : INVITE_COPY.entryLine}
          </Text>
        </Card>

        {loading ? (
          <View style={{ padding: 32, alignItems: 'center' }}><ActivityIndicator color={C.primary} /></View>
        ) : (
          <>
            {notGroupAdmin ? null : (
            <View style={s.linkBox}>
              <Text style={s.linkText} numberOfLines={1} testID="invite-link-text">{link || '—'}</Text>
            </View>
            )}
            {linkNote ? <Text style={[s.introText, { marginBottom: 12 }]} testID="invite-link-note">{linkNote}</Text> : null}

            {link ? <View style={s.actionRow}>
              <Pressable onPress={onShare} style={[s.shareBtn, { backgroundColor: C.primary }]}>
                <Feather name="share-2" size={14} color="#fff" />
                <Text style={s.shareText}>Share link</Text>
              </Pressable>
              <Pressable onPress={onCopy} style={[s.copyBtn, { borderColor: C.line, backgroundColor: C.bg }]}>
                <Feather name="copy" size={14} color={C.ink2} />
                <Text style={s.copyText}>Copy</Text>
              </Pressable>
            </View> : null}

            {matesPicker}

            {!groupId && total > 0 ? (
              <>
                <View style={s.progressRow}>
                  <View style={[s.progressBg, { backgroundColor: C.bg2 }]}>
                    <View style={{ width: `${pct}%`, height: '100%', borderRadius: 4, backgroundColor: C.primary }} />
                  </View>
                  <Text style={s.progressText}>{completed}/{total} completed</Text>
                </View>

                {referrals.slice(0, 8).map((r: any) => (
                  <Card key={r.id} style={{ padding: 14, marginBottom: 8 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                      <View style={s.refDot}>
                        <Feather name={r.status === 'subscribed' ? 'check' : r.status === 'onboarded' ? 'check' : 'user'} size={14} color={r.status === 'pending' ? C.ink3 : '#22C55E'} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={s.refName}>{displayNameOf(r.referred, '') || r.referred_email || 'Pending invite'}</Text>
                        <Text style={s.refStatus}>{r.status === 'subscribed' ? 'Subscribed' : r.status === 'onboarded' ? 'Onboarded' : 'Pending'}</Text>
                      </View>
                    </View>
                  </Card>
                ))}
              </>
            ) : null}
          </>
        )}
      </View>
    </WebPage>
  );
}

const s = StyleSheet.create({
  layout: { maxWidth: 560, width: '100%', alignSelf: 'center', paddingHorizontal: 24, paddingVertical: 32 },
  back: { color: C.ink2, fontSize: 14 },
  pageTitle: { fontSize: 20, fontWeight: '800', color: C.ink, marginBottom: 20 },

  introCard: { alignItems: 'center', padding: 24, marginBottom: 16 },
  introIconWrap: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  introTitle: { fontSize: 17, fontWeight: '800', color: C.ink, marginBottom: 6, textAlign: 'center' },
  introText: { fontSize: 13, color: C.ink2, lineHeight: 19, textAlign: 'center' },

  linkBox: { padding: 14, borderWidth: 1, borderColor: C.line, borderRadius: 12, backgroundColor: C.bg, marginBottom: 10 },
  linkText: { fontSize: 13, color: C.ink, fontWeight: '600' },

  actionRow: { flexDirection: 'row', gap: 8, marginBottom: 20 },
  shareBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 12, borderRadius: 10 },
  shareText: { color: '#fff', fontSize: 13, fontWeight: '800' },
  copyBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 10, borderWidth: 1 },
  copyText: { fontSize: 13, color: C.ink2, fontWeight: '700' },

  progressRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 16 },
  progressBg: { flex: 1, height: 8, borderRadius: 4, overflow: 'hidden' },
  progressText: { fontSize: 13, fontWeight: '700', color: C.ink2 },

  refDot: { width: 32, height: 32, borderRadius: 16, backgroundColor: C.bg2, alignItems: 'center', justifyContent: 'center' },
  refName: { fontSize: 14, fontWeight: '700', color: C.ink },
  refStatus: { fontSize: 12, color: C.ink3, marginTop: 2 },
  picker: { marginTop: 4, marginBottom: 20, padding: 16, borderWidth: 1, borderColor: C.line, borderRadius: 12, backgroundColor: C.bg },
  pickerTitle: { fontSize: 15, fontWeight: '800', color: C.ink },
  pickerSub: { fontSize: 12.5, color: C.ink3, marginTop: 4, marginBottom: 10 },
  pickerEmpty: { fontSize: 13, color: C.ink2, lineHeight: 19, paddingVertical: 6 },
  groupChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 },
  groupChip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, borderWidth: 1, borderColor: C.line, backgroundColor: C.bg2, maxWidth: 220 },
  groupChipActive: { backgroundColor: C.primary, borderColor: C.primary },
  groupChipText: { fontSize: 12, fontWeight: '700', color: C.ink2 },
  mateRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderTopWidth: 1, borderTopColor: C.lineLight },
  mateBtn: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 8, backgroundColor: C.primary, minWidth: 76, alignItems: 'center' },
  mateBtnText: { color: '#fff', fontSize: 12.5, fontWeight: '800' },
});
