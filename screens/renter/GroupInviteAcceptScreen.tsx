import { computeDisplayName, ownNameParts } from '../../utils/displayName';
import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  ActivityIndicator,
  ScrollView,
  TextInput,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { B3, B3Button, B3Card, B3H1, B3Lead, B3Pill, B3Sub } from '../web/marketing/_batch3';
import { FONT_BODY } from '../web/marketing/_shell';
import { LiveG1Card } from '../../components/groups/LiveG1Card';
import { G1Actions } from '../../components/groups/G1GroupCard';
import { G1, fromGroupRow, fromPreformed } from '../../utils/groupG1';
import { useNativeRenterShell } from '../../components/NativeRenterChrome';
import { Feather } from '../../components/VectorIcons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../contexts/AuthContext';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import {
  getGroupByInviteCode,
  getGroupMembers,
} from '../../services/preformedGroupService';
import { joinGroupByCode as joinLiveGroupByCode } from '../../services/groupService';
import { supabase } from '../../lib/supabase';
import { PreformedGroup, PreformedGroupMember } from '../../types/models';
import { RhomeLogo } from '../../components/RhomeLogo';
import { useTheme } from '@/hooks/useTheme';

type RouteParams = {
  GroupInviteAccept: { inviteCode?: string; code?: string };
};

const NATIVE_AUTO_JOIN_KEY = 'rhome.group_invite_auto_join';

/** Redesign Batch 3 (P21): native signed-out invite card. Uses the existing pending_invite_code handoff. */
function SignedOutGroupInvite({ initialCode, invalid }: { initialCode: string; invalid: boolean }) {
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const [code, setCode] = useState(initialCode);
  const [showError, setShowError] = useState(invalid);

  const goAuth = async (mode: 'login' | 'signup') => {
    const clean = code.trim().toUpperCase();
    if (!/^[A-Z0-9-]{4,32}$/.test(clean) || (invalid && clean === initialCode)) {
      setShowError(true);
      return;
    }
    try {
      await AsyncStorage.setItem('pending_invite_code', clean);
      await AsyncStorage.setItem(NATIVE_AUTO_JOIN_KEY, JSON.stringify({ code: clean, at: Date.now() }));
      navigation.navigate('Login', mode === 'signup' ? { mode: 'signup' } : undefined);
    } catch {
      setShowError(true);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: B3.canvas, paddingTop: insets.top }}>
      <View style={{ height: 60, paddingHorizontal: 16, backgroundColor: B3.surface, borderBottomWidth: 1, borderBottomColor: B3.line, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <RhomeLogo variant="horizontal" size="sm" />
        <Text style={[{ fontSize: 15, fontWeight: '700', color: B3.ink }, FONT_BODY]}>NYC only · 18+</Text>
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 24, paddingHorizontal: 16, paddingBottom: insets.bottom + 24 }}>
        <B3Card testID="native-group-invite-signed-out-card" style={{ maxWidth: 500, width: '100%', paddingVertical: 28, paddingHorizontal: 24 }}>
          <B3Pill label="Group invite" tone="coral" />
          <B3H1>You're invited to join a NYC roommate group</B3H1>
          <B3Lead style={{ fontSize: 16, lineHeight: 25 }}>Team up to shortlist apartments, align on budget and neighborhoods, and message hosts together.</B3Lead>
          {showError ? (
            <View accessibilityRole="alert" style={{ backgroundColor: B3.tint, borderWidth: 1, borderColor: 'rgba(198,47,40,0.3)', borderRadius: 12, paddingVertical: 12, paddingHorizontal: 14 }}>
              <Text style={[{ fontSize: 14, lineHeight: 20, fontWeight: '600', color: B3.link }, FONT_BODY]}>This invite code is invalid or expired. Ask your friend for a fresh group link.</Text>
            </View>
          ) : null}
          <View style={{ gap: 6 }}>
            <Text style={[{ fontSize: 14, fontWeight: '600', color: B3.ink }, FONT_BODY]}>Invite code</Text>
            <TextInput
              accessibilityLabel="Invite code"
              value={code}
              onChangeText={(v) => { setCode(v.toUpperCase()); setShowError(false); }}
              autoCapitalize="characters"
              autoCorrect={false}
              style={[{ width: '100%', height: 48, borderRadius: 12, borderWidth: 1, borderColor: showError ? B3.link : B3.inputBorder, backgroundColor: B3.surface, color: B3.ink, fontSize: 16, fontWeight: '700', letterSpacing: 0.96, paddingHorizontal: 14 }, FONT_BODY]}
            />
          </View>
          <View style={{ gap: 10, marginTop: 4 }}>
            <B3Button label="Create account to join group" full onPress={() => goAuth('signup')} />
            <B3Button label="Log in to join" variant="outline" full onPress={() => goAuth('login')} />
          </View>
          <B3Sub style={{ textAlign: 'center' }}>Free to start for hosts and renters. NYC only · 18+.</B3Sub>
        </B3Card>
      </ScrollView>
    </View>
  );
}

export default function GroupInviteAcceptScreen() {
  const { theme } = useTheme();
  const styles = createStyles(theme);
  const insets = useSafeAreaInsets();
  const inShell = useNativeRenterShell();
  const navigation = useNavigation();
  const route = useRoute<RouteProp<RouteParams, 'GroupInviteAccept'>>();
  const { user, updateUser } = useAuth();
  const inviteCode = (route.params?.inviteCode || route.params?.code || '').trim().toUpperCase();

  const [group, setGroup] = useState<PreformedGroup | null>(null);
  const [members, setMembers] = useState<PreformedGroupMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState('');
  const [emailInvite, setEmailInvite] = useState<any>(null);
  const autoJoinChecked = useRef(false);

  useEffect(() => {
    loadGroup();
  }, [inviteCode]);

  const loadGroup = async () => {
    if (!inviteCode) {
      setError('Invalid invite link');
      setLoading(false);
      return;
    }
    const g = await getGroupByInviteCode(inviteCode);
    if (g) {
      const m = await getGroupMembers(g.id);
      setGroup(g);
      setMembers(m);
      setLoading(false);
      return;
    }

    try {
      const { data: inv } = await supabase
        .from('group_invites')
        // Phone check Dec 7 2026: group_invites links to groups (not preformed_groups), so the old embed always failed.
        .select('*, groups!group_invites_group_id_fkey(id, name, max_members, city, created_by)')
        .eq('invite_code', inviteCode)
        .eq('status', 'pending')
        .maybeSingle();

      if (inv?.groups) {
        setEmailInvite(inv);
        const g0 = inv.groups as any;
        // Shape the groups row like the preformed group this screen renders.
        const pg = { ...g0, group_lead_id: g0.created_by, group_size: g0.max_members, invite_code: inviteCode };
        setGroup(pg);
        const m = await getGroupMembers(pg.id);
        setMembers(m);
        setLoading(false);
        return;
      }
    } catch {}

    // Shareable codes live in group_invite_codes and are redeemed server-side via join_group_by_code RPC.
    if (/^[A-Z0-9]{4,32}$/.test(inviteCode)) {
      setGroup({
        id: 'pending-code',
        name: 'Roommate group invite',
        group_lead_id: '',
        group_size: 4,
        invite_code: inviteCode,
      } as PreformedGroup);
      setMembers([]);
      setLoading(false);
      return;
    }

    setError('Group not found or invite has expired');
    setLoading(false);
  };

  const handleAccept = async () => {
    if (!user || !group) return;
    setJoining(true);

    try {
      if (emailInvite) {
        const { respondToInvite } = await import('../../services/groupService');
        await respondToInvite(user.id, emailInvite.id, 'accepted');
      } else {
        await joinLiveGroupByCode(user.id, inviteCode);
      }
      await updateUser({
        profileData: {
          ...user.profileData,
          listing_type_preference: 'any' as const,
          apartment_search_type: 'have_group' as const,
        },
      });
      navigation.navigate('GroupsList' as never);
    } catch (e: any) {
      setError(e?.message || 'Failed to join group');
    }
    setJoining(false);
  };

  // Same as web: complete the join once after sign-in when the signed-out visitor chose to join.
  // Opening an invite while already signed in still asks the user to confirm.
  useEffect(() => {
    if (!user?.id || loading || error || !group) return;
    if (autoJoinChecked.current) return;
    autoJoinChecked.current = true;
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(NATIVE_AUTO_JOIN_KEY);
        if (!raw) return;
        const pending = JSON.parse(raw) as { code?: string; at?: number };
        await AsyncStorage.removeItem(NATIVE_AUTO_JOIN_KEY);
        if (pending?.code && pending.at && Date.now() - pending.at < 24 * 60 * 60 * 1000 && pending.code === inviteCode) {
          // Clear the handoff too, so returning to Groups doesn't open the same invite again.
          for (const key of ['pending_invite_code', 'pending_group_join_code']) {
            const stored = await AsyncStorage.getItem(key);
            if (stored && stored.trim().toUpperCase() === inviteCode) await AsyncStorage.removeItem(key);
          }
          await handleAccept();
        }
      } catch { /* The manual Join group button remains available. */ }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, loading, error, group?.id, inviteCode]);

  const handleDecline = async () => {
    if (emailInvite?.id && user) {
      try {
        const { respondToInvite } = await import('../../services/groupService');
        await respondToInvite(user.id, emailInvite.id, 'declined');
      } catch {}
    }
    navigation.goBack();
  };

  if (!user && !loading) {
    return <SignedOutGroupInvite initialCode={inviteCode} invalid={!!error && !!inviteCode} />;
  }

  if (loading) {
    return (
      <View style={[styles.container, { paddingTop: insets.top + 60 }]}>
        <ActivityIndicator color={G1.coral} size="large" />
        <Text style={styles.loadingText}>Loading invite...</Text>
      </View>
    );
  }

  if (error) {
    return (
      <View style={{ flex: 1, backgroundColor: B3.canvas, paddingTop: insets.top + 24, paddingHorizontal: 16, justifyContent: 'center' }}>
        <B3Card>
          <B3Pill label="Group invite" tone="coral" />
          <View accessibilityRole="alert" style={{ backgroundColor: B3.tint, borderWidth: 1, borderColor: 'rgba(198,47,40,0.3)', borderRadius: 12, paddingVertical: 12, paddingHorizontal: 14 }}>
            <Text style={[{ fontSize: 14, lineHeight: 20, fontWeight: '600', color: B3.link }, FONT_BODY]}>{error}</Text>
          </View>
          <B3Button label="Go Back" variant="outline" full onPress={() => navigation.goBack()} />
        </B3Card>
      </View>
    );
  }

  if (!group) return null;

  const leadMember = members.find(m => m.user_id === group.group_lead_id);
  const joinedCount = members.filter(m => m.status === 'joined').length;

  const model = emailInvite ? fromGroupRow({ ...group, max_members: group.group_size }) : fromPreformed(group, members);
  const inviteActions = [
    { key: 'decline', label: 'Decline', disabled: joining, onPress: handleDecline },
    { key: 'join', label: joining ? 'Joining…' : 'Join group', icon: 'check', kind: 'primary' as const, disabled: joining, onPress: handleAccept },
  ];
  return (
    <ScrollView style={{ flex: 1, backgroundColor: G1.canvas }} contentContainerStyle={{ padding: 16, paddingTop: inShell ? 12 : insets.top + 16, paddingBottom: insets.bottom + 110, gap: 14 }}>
      <View style={{ gap: 4 }}>
        <Text style={{ fontSize: 24, fontWeight: '800', color: G1.ink }}>You've been invited!</Text>
        <Text style={{ fontSize: 15, color: G1.muted }}>{leadMember ? `Created by ${leadMember.name.replace(' (Group Lead)', '')}` : `Join ${group.name || 'this roommate group'}`}</Text>
      </View>
      {group.id === 'pending-code' ? (
        <View style={{ backgroundColor: G1.card, borderRadius: 16, padding: 16, gap: 12 }}>
          <Text style={{ fontSize: 18, fontWeight: '800', color: G1.ink }}>Roommate group invite</Text>
          <Text style={{ fontSize: 15, lineHeight: 21, color: G1.muted }}>{`Invite code ${inviteCode}. You'll see the group and its members once you join.`}</Text>
          <G1Actions actions={inviteActions} />
        </View>
      ) : (
        <LiveG1Card
          group={model}
          variant="summary"
          actions={inviteActions}
          statuses={emailInvite?.is_couple ? [{ key: 'couple', label: 'Joining as a couple (sharing 1 bedroom)', icon: 'heart', tone: 'coral' }] : []}
        />
      )}
    </ScrollView>
  );
}

const createStyles = (theme: any) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.background,
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  logoWrap: {
    marginBottom: 24,
  },
  loadingText: {
    fontSize: 14,
    color: theme.textSecondary,
    marginTop: 12,
  },
  errorText: {
    fontSize: 16,
    color: '#EF4444',
    marginTop: 12,
    textAlign: 'center',
  },
  backBtn: {
    marginTop: 20,
    paddingVertical: 12,
    paddingHorizontal: 24,
    backgroundColor: theme.surface2,
    borderRadius: 10,
  },
  backBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.text,
  },
  inviteCard: {
    width: '100%',
    backgroundColor: theme.surface1,
    borderRadius: 20,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: theme.surface2,
    marginBottom: 28,
  },
  iconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: 'rgba(34,197,94,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  headline: {
    fontSize: 22,
    fontWeight: '700',
    color: theme.text,
    marginBottom: 4,
  },
  groupName: {
    fontSize: 16,
    fontWeight: '600',
    color: '#22C55E',
    marginBottom: 8,
  },
  leadText: {
    fontSize: 14,
    color: theme.textSecondary,
    marginBottom: 16,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 6,
  },
  detailText: {
    fontSize: 14,
    color: theme.textMuted,
  },
  membersList: {
    width: '100%',
    marginTop: 16,
    borderTopWidth: 1,
    borderTopColor: theme.surface2,
    paddingTop: 12,
  },
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 6,
  },
  memberDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  memberName: {
    fontSize: 14,
    color: theme.text,
  },
  acceptBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#22C55E',
    borderRadius: 14,
    paddingVertical: 16,
    width: '100%',
    marginBottom: 12,
  },
  btnDisabled: {
    opacity: 0.6,
  },
  acceptBtnText: {
    fontSize: 16,
    fontWeight: '700',
    color: theme.text,
  },
  declineBtn: {
    paddingVertical: 12,
  },
  declineBtnText: {
    fontSize: 14,
    color: theme.textSecondary,
  },
});
