import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, TextInput, ActivityIndicator, ScrollView, useWindowDimensions, Platform } from 'react-native';
import { LiveG1Card } from '../../components/groups/LiveG1Card';
import { G1, fromGroupRow, toMember } from '../../utils/groupG1';
import { listMyGroupInvites, respondToGroupInvite, type MyInviteRow } from '../../services/groupInviteService';
import { friendlyInviteError } from '../../utils/groupInvite';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { C, Card, Avatar, Button, H1, H2, H3, Sub, WebPage } from './_shell';
import { notify } from './_actions';
import { displayNameOf, safeInitials } from '../../utils/displayName';
import { useAuth } from '../../contexts/AuthContext';
import { joinGroupByCode, getGroupMembers } from '../../services/groupService';
import { savePendingRedirect, readPendingRedirect, extractGroupInviteCode } from '../../utils/pendingRedirect';
import { saveRenterIntent } from '../../utils/renterIntent';
import { PublicBatch3Shell } from './marketing/_publicBatch3Shell';
import { B3, B3Card, B3H1, B3Lead, B3Pill, B3Button, B3Sub } from './marketing/_batch3';
import { FONT_BODY } from './marketing/_shell';
import { searchTypeUpdate } from '../../utils/wholeApartment';

const AUTO_JOIN_KEY = 'rhome.group_invite_auto_join';

export default function WebAcceptGroupInviteScreen() {
  const nav = useNavigation<any>();
  const route = useRoute<any>();
  const { user, updateUser } = useAuth();
  const initialCode: string = (
    route.params?.code
    || extractGroupInviteCode(readPendingRedirect())
    || ''
  ).toUpperCase();
  const [code, setCode] = useState(initialCode);
  const [busy, setBusy] = useState(false);
  const [joinedGroupId, setJoinedGroupId] = useState<string | null>(null);
  const [members, setMembers] = useState<any[]>([]);
  const [groupName, setGroupName] = useState<string>('Your new group');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [signedOutError, setSignedOutError] = useState(false);
  const [alreadyMember, setAlreadyMember] = useState(false);
  const { width } = useWindowDimensions();
  const [invites, setInvites] = useState<MyInviteRow[]>([]);
  const [answering, setAnswering] = useState<string | null>(null);
  useEffect(() => {
    if (!user?.id) return;
    listMyGroupInvites().then(setInvites).catch(() => setInvites([]));
  }, [user?.id]);
  const answer = async (inv: MyInviteRow, accept: boolean) => {
    setAnswering(inv.id);
    try {
      const r = await respondToGroupInvite(inv.id, accept);
      setInvites((cur) => cur.filter((x) => x.id !== inv.id));
      if (accept) {
        const gid = r.groupId || inv.group_id;
        setJoinedGroupId(gid);
        setGroupName(inv.group_name);
        await loadMembers(gid);
        notify('Welcome to the group!');
      } else notify('Invite declined');
    } catch (e) { notify(friendlyInviteError(e)); } finally { setAnswering(null); }
  };

  const loadMembers = useCallback(async (gid: string) => {
    try {
      const list = await getGroupMembers(gid);
      setMembers(list);
    } catch {}
  }, []);

  useEffect(() => {
    if (!user?.id && initialCode) {
      savePendingRedirect(`/groups/accept?code=${encodeURIComponent(initialCode)}`);
    }
  }, [user?.id, initialCode]);

  const goAuth = (screen: 'Login' | 'WebSignUp') => {
    const clean = (code || initialCode).trim().toUpperCase();
    savePendingRedirect(clean ? `/groups/accept?code=${encodeURIComponent(clean)}` : '/groups/accept');
    nav.navigate(screen as any);
  };

  const submit = async (raw?: string) => {
    if (!user?.id) { goAuth('Login'); return; }
    const c = (raw ?? code).trim().toUpperCase();
    if (!c) { notify('Enter an invite code'); return; }
    setBusy(true);
    setErrorMsg(null);
    setAlreadyMember(false);
    try {
      const result = await joinGroupByCode(user.id, c);
      // Auto-switch friend to have_group (entire_apartment) on both users and profiles.
      const updates = searchTypeUpdate('have_group');
      try {
        await updateUser({ profileData: { ...(user.profileData || {}), ...updates } } as any);
        await saveRenterIntent(user.id, updates);
      } catch { /* non-fatal: group join already succeeded */ }
      setJoinedGroupId(result.groupId);
      if (result.groupName) setGroupName(result.groupName);
      await loadMembers(result.groupId);
      notify('Welcome to the group!');
    } catch (e: any) {
      const raw = String(e?.message || '');
      const isAlready = /already in this group|duplicate|unique/i.test(raw);
      const msg = isAlready ? "You're already in this group." : (raw || 'Invalid or expired code');
      setAlreadyMember(isAlready);
      setErrorMsg(msg);
      notify(msg);
    }
    setBusy(false);
  };

  // The signed-out visitor explicitly chose "Create account to join group" or "Log in to join".
  // Complete that join once after authentication; opening a link while already signed in still asks to confirm.
  useEffect(() => {
    if (!user?.id || Platform.OS !== 'web') return;
    let pending: { code?: string; at?: number } | null = null;
    try {
      const raw = window.localStorage.getItem(AUTO_JOIN_KEY);
      if (!raw) return;
      window.localStorage.removeItem(AUTO_JOIN_KEY);
      pending = JSON.parse(raw);
    } catch { return; }
    const requested = (route.params?.code || code || '').trim().toUpperCase();
    if (pending?.code && pending.at && Date.now() - pending.at < 24 * 60 * 60 * 1000 && pending.code === requested) {
      setCode(pending.code);
      void submit(pending.code);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  if (!user) {
    // Redesign Batch 3 (P21): signed-out group invite card. Code stays editable; the pending redirect
    // keeps the (possibly edited) code so login/signup returns here and the existing join flow runs.
    const clean = (code || '').trim().toUpperCase();
    const malformed = clean.length > 0 && !/^[A-Z0-9-]{4,32}$/.test(clean);
    const showInvalid = malformed || signedOutError;
    const goAuthChecked = (screen: 'Login' | 'WebSignUp') => {
      if (!clean || malformed) { setSignedOutError(true); return; }
      try {
        if (Platform.OS === 'web') window.localStorage.setItem(AUTO_JOIN_KEY, JSON.stringify({ code: clean, at: Date.now() }));
      } catch { /* manual join remains available */ }
      goAuth(screen);
    };
    return (
      <PublicBatch3Shell>
        <View style={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 24, paddingHorizontal: 16 }}>
          <B3Card testID="group-invite-signed-out-card" style={{ maxWidth: 500, width: '100%', paddingVertical: 28, paddingHorizontal: 24 }}>
            <B3Pill label="Group invite" tone="coral" />
            <B3H1>You're invited to join a NYC roommate group</B3H1>
            <B3Lead style={{ fontSize: 16, lineHeight: 25 }}>Team up to shortlist apartments, align on budget and neighborhoods, and message hosts together.</B3Lead>
            {showInvalid ? (
              <View
                testID="group-invite-invalid"
                accessibilityRole="alert"
                accessibilityLiveRegion="polite"
                style={{ backgroundColor: B3.tint, borderWidth: 1, borderColor: 'rgba(198,47,40,0.3)', borderRadius: 12, paddingVertical: 12, paddingHorizontal: 14 }}
              >
                <Text style={[{ fontSize: 14, lineHeight: 20, fontWeight: '600', color: B3.link }, FONT_BODY]}>
                  {clean ? 'This invite code is invalid or expired. Ask your friend for a fresh group link.' : 'Enter the invite code your friend shared.'}
                </Text>
              </View>
            ) : null}
            <View style={{ gap: 6 }}>
              <Text nativeID="group-invite-code-label" style={[{ fontSize: 14, fontWeight: '600', color: B3.ink }, FONT_BODY]}>Invite code</Text>
              <TextInput
                testID="group-invite-code-input"
                accessibilityLabel="Invite code"
                value={code}
                onChangeText={(t) => { setCode(t.toUpperCase()); setSignedOutError(false); }}
                autoCapitalize="characters"
                autoCorrect={false}
                placeholder="ABC123"
                placeholderTextColor={B3.ink2}
                style={[{ width: '100%', height: 48, borderRadius: 12, borderWidth: 1, borderColor: showInvalid ? B3.link : B3.inputBorder, backgroundColor: B3.surface, color: B3.ink, fontSize: 16, fontWeight: '700', letterSpacing: 0.96, paddingHorizontal: 14 }, FONT_BODY]}
              />
            </View>
            <View style={{ gap: 10, marginTop: 4 }}>
              <B3Button label="Create account to join group" full onPress={() => goAuthChecked('WebSignUp')} testID="group-invite-signup" />
              <B3Button label="Log in to join" variant="outline" full onPress={() => goAuthChecked('Login')} testID="group-invite-login" />
            </View>
            <B3Sub style={{ textAlign: 'center' }}>Free to start for hosts and renters. NYC only · 18+.</B3Sub>
          </B3Card>
        </View>
      </PublicBatch3Shell>
    );
  }

  return (
    <WebPage bg={G1.canvas}>
      <ScrollView style={{ flex: 1, backgroundColor: G1.canvas }} contentContainerStyle={{ maxWidth: invites.length && !joinedGroupId && width >= 1000 ? 1040 : 640, alignSelf: 'center', width: '100%', padding: width < 520 ? 16 : 24, gap: 16 }}>
        {!joinedGroupId ? (
          <>
            <H1>Accept group invite</H1>
            <Sub>Enter the invite code your friend shared to join their roommate group.</Sub>
            <View style={invites.length && width >= 1000 ? { flexDirection: 'row', gap: 20, alignItems: 'flex-start' } : { gap: 16 }}>
            {invites.length ? (
              <View style={[{ gap: 16 }, width >= 1000 ? { width: 460 } : null]}>
                {invites.map((inv) => (
                  <LiveG1Card
                    key={inv.id}
                    group={fromGroupRow({ id: inv.group_id, name: inv.group_name })}
                    variant="summary"
                    statuses={[{ key: 'by', label: `Invited by ${inv.inviter_name}`, icon: 'mail', tone: 'coral' }]}
                    onOpen={() => nav.navigate('WebRoommateGroupDetail', { id: inv.group_id, groupId: inv.group_id })}
                    actions={[
                      { key: 'decline', label: 'Decline', disabled: answering === inv.id, onPress: () => answer(inv, false) },
                      { key: 'join', label: answering === inv.id ? 'Working…' : 'Join group', kind: 'primary', disabled: answering === inv.id, onPress: () => answer(inv, true) },
                    ]}
                  />
                ))}
              </View>
            ) : null}
            <View style={{ flex: 1, minWidth: 0, gap: 16 }}>
            <Card>
              <H3>Invite code</H3>
              <TextInput
                value={code}
                onChangeText={t => setCode(t.toUpperCase())}
                autoCapitalize="characters"
                autoCorrect={false}
                placeholder="ABC123"
                placeholderTextColor={C.ink4}
                style={{ marginTop: 12, padding: 16, borderWidth: 2, borderColor: C.line, borderRadius: 12, fontSize: 22, fontWeight: '800', color: C.ink, letterSpacing: 4, textAlign: 'center' }}
              />
              {errorMsg ? (
                <View accessibilityRole="alert" style={{ marginTop: 12, padding: 12, borderRadius: 10, backgroundColor: alreadyMember ? 'rgba(59,130,246,0.10)' : 'rgba(239,68,68,0.10)', borderWidth: 1, borderColor: alreadyMember ? 'rgba(59,130,246,0.35)' : 'rgba(239,68,68,0.35)', gap: 8 }}>
                  <Text style={{ color: alreadyMember ? '#1D4ED8' : '#DC2626', fontSize: 14, fontWeight: '600' }}>{errorMsg}</Text>
                  {alreadyMember ? <Button label="Open my groups" variant="outline" size="sm" onPress={() => nav.navigate('WebGroups' as any)} /> : null}
                </View>
              ) : null}
              <View style={{ marginTop: 16 }}>
                <Button label={busy ? 'Joining…' : 'Join group'} icon="arrow-right" full onPress={() => submit()} disabled={busy} />
              </View>
            </Card>
            <Card>
              <H3>Don't have a code?</H3>
              <Sub style={{ marginTop: 6 }}>Browse open groups and request to join one matched to your style.</Sub>
              <View style={{ marginTop: 12, flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                <Button label="Browse open groups" variant="outline" onPress={() => nav.navigate('WebOpenGroups' as any)} />
                <Button label="Create a new group" variant="outline" onPress={() => nav.navigate('WebNewGroup' as any)} />
              </View>
            </Card>
            </View>
            </View>
          </>
        ) : (
          <>
            <View style={{ alignItems: 'center', gap: 8, paddingVertical: 24 }}>
              <View style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: C.success, alignItems: 'center', justifyContent: 'center' }}>
                <Feather name="check" size={36} color="#fff" />
              </View>
              <H1 style={{ textAlign: 'center' }}>You're in!</H1>
              <Sub style={{ textAlign: 'center' }}>Welcome to {groupName}.</Sub>
            </View>
            {members.length === 0 ? (
              <View style={{ paddingVertical: 16, alignItems: 'center' }}><ActivityIndicator color={C.primary} /></View>
            ) : (
              <LiveG1Card
                group={fromGroupRow({ id: joinedGroupId, name: groupName, member_count: members.length }, members.map((m: any) => toMember({ id: m.user_id || m.id, name: displayNameOf(m?.user, '') || m?.user?.name || m?.name || 'Member', photo: m?.user?.avatar_url || null, role: m.role }, user)))}
                variant="mine"
                onOpen={() => nav.navigate('WebRoommateGroupDetail', { id: joinedGroupId, groupId: joinedGroupId })}
                actions={[
                  { key: 'open', label: 'Open group', icon: 'arrow-right', kind: 'primary', onPress: () => nav.navigate('WebMyGroup' as any, { groupId: joinedGroupId }) },
                  { key: 'browse', label: 'Browse listings', onPress: () => nav.navigate('WebExplore' as any) },
                ]}
              />
            )}
          </>
        )}
      </ScrollView>
    </WebPage>
  );
}
