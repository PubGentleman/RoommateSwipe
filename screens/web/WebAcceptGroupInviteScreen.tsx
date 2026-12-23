import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, TextInput, ActivityIndicator } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { C, Card, Avatar, Button, H1, H2, H3, Sub, WebPage } from './_shell';
import { notify } from './_actions';
import { displayNameOf, safeInitials } from '../../utils/displayName';
import { useAuth } from '../../contexts/AuthContext';
import { joinGroupByCode, getGroupMembers } from '../../services/groupService';

export default function WebAcceptGroupInviteScreen() {
  const nav = useNavigation<any>();
  const route = useRoute<any>();
  const { user } = useAuth();
  const initialCode: string = (route.params?.code || '').toUpperCase();
  const [code, setCode] = useState(initialCode);
  const [busy, setBusy] = useState(false);
  const [joinedGroupId, setJoinedGroupId] = useState<string | null>(null);
  const [members, setMembers] = useState<any[]>([]);
  const [groupName, setGroupName] = useState<string>('Your new group');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [alreadyMember, setAlreadyMember] = useState(false);

  const loadMembers = useCallback(async (gid: string) => {
    try {
      const list = await getGroupMembers(gid);
      setMembers(list);
    } catch {}
  }, []);

  const submit = async (raw?: string) => {
    if (!user?.id) { nav.navigate('Login' as any); return; }
    const c = (raw ?? code).trim().toUpperCase();
    if (!c) { notify('Enter an invite code'); return; }
    setBusy(true);
    setErrorMsg(null);
    setAlreadyMember(false);
    try {
      const result = await joinGroupByCode(user.id, c);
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

  if (!user) {
    return (
      <WebPage>
        <View style={{ padding: 40, alignItems: 'center' }}>
          <H2>Sign in to join a group</H2>
          <View style={{ marginTop: 16 }}>
            <Button label="Sign in" onPress={() => nav.navigate('Login' as any)} />
          </View>
        </View>
      </WebPage>
    );
  }

  return (
    <WebPage>
      <View style={{ maxWidth: 640, alignSelf: 'center', width: '100%', padding: 24, gap: 16 }}>
        {!joinedGroupId ? (
          <>
            <H1>Accept group invite</H1>
            <Sub>Enter the invite code your friend shared to join their roommate group.</Sub>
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
                  <Text style={{ color: alreadyMember ? '#1D4ED8' : '#DC2626', fontSize: 13, fontWeight: '600' }}>{errorMsg}</Text>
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
            <Card>
              <H3>Group members ({members.length})</H3>
              {members.length === 0 ? (
                <View style={{ paddingVertical: 16, alignItems: 'center' }}><ActivityIndicator color={C.primary} /></View>
              ) : (
                <View style={{ marginTop: 12, gap: 8 }}>
                  {members.slice(0, 8).map((m: any) => {
                    // group-invites-1215: getGroupMembers returns users.display_name, not name, so every member showed as 'Member'.
                    const name = displayNameOf(m?.user, '') || m?.user?.name || m?.name || 'Member';
                    return (
                      <View key={m.user_id || m.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10 }}>
                        <Avatar initials={safeInitials(name).charAt(0)} />
                        <Text style={{ fontSize: 15, fontWeight: '600', color: C.ink }}>{name}</Text>
                      </View>
                    );
                  })}
                </View>
              )}
            </Card>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button label="Open group" icon="arrow-right" onPress={() => nav.navigate('WebMyGroup' as any, { groupId: joinedGroupId })} />
              <Button label="Browse listings" variant="outline" onPress={() => nav.navigate('WebExplore' as any)} />
            </View>
          </>
        )}
      </View>
    </WebPage>
  );
}
