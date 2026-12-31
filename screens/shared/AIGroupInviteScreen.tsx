import { B5Page } from '../../components/groups/batch5/Batch5Page';
import WebAiGroupInviteScreen from '../web/WebAiGroupInviteScreen';
import { Platform } from 'react-native';
import { PiInviteLayout } from '../../components/groups/batch5/PiInviteLayout';
import { safeInitials } from '../../utils/displayName';
import { b5GroupSummary } from '../../components/groups/batch5/groupSummary';
import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, Pressable, ActivityIndicator } from 'react-native';
import { PrivateImage as Image } from '../../components/PrivateImage';
import { Feather } from '../../components/VectorIcons';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRoute, useNavigation } from '@react-navigation/native';
import { useAuth } from '../../contexts/AuthContext';
import { supabase, isSupabaseConfigured } from '../../lib/supabase';
import { StorageService } from '../../utils/storage';
import { withTimeout } from '../../utils/asyncHelpers';
import { useTheme } from '@/hooks/useTheme';
import { displayNameOf } from '../../utils/displayName';
import { palette } from '../../constants/tokens';
const ACCENT = palette.coral;

function NativeAIGroupInviteScreen() {

  const { theme } = useTheme();
  const styles = createStyles(theme);
  const route = useRoute<any>();
  const navigation = useNavigation<any>();
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const { groupId } = route.params;
  const [group, setGroup] = useState<any>(null);
  const [members, setMembers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [accepting, setAccepting] = useState(false);

  useEffect(() => {
    loadGroupData();
  }, []);

  const loadGroupData = async () => {
    try {
      if (isSupabaseConfigured) {
        const { data } = await supabase
          .from('groups')
          .select(`*, group_members(user_id, users!group_members_user_id_fkey(id, display_name, avatar_url, profile:profiles(photos, cleanliness, sleep_schedule)))`)
          .eq('id', groupId)
          .single();

        setGroup(data);
        setMembers(data?.group_members ?? []);
      } else {
        const groups = await StorageService.getGroups();
        const grp = groups.find((g: any) => g.id === groupId);
        setGroup(grp);

        if (grp) {
          const profiles = await StorageService.getRoommateProfiles();
          const rawMembers = grp.members || [];
          const memberIds = rawMembers.map((m: any) =>
            typeof m === 'string' ? m : m.id || m.user_id
          ).filter(Boolean);

          const memberData = memberIds
            .map((id: string) => profiles.find((p: any) => p.id === id))
            .filter(Boolean)
            .map((p: any) => ({
              user_id: p.id,
              users: {
                id: p.id,
                full_name: p.name || 'Renter',
                avatar_url: p.photos?.[0] || '',
                profile: {
                  photos: p.photos || [],
                  cleanliness: p.lifestyle?.cleanliness,
                  sleep_schedule: p.lifestyle?.workSchedule,
                },
              },
            }));
          setMembers(memberData);
        }
      }
    } catch (err) {
      console.warn('[AIGroupInvite] Error loading:', err);
    }
    setLoading(false);
  };

  const handleAccept = async () => {
    if (!user) return;
    setAccepting(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

    try {
      if (isSupabaseConfigured) {
        // Accept through the server (respond_to_group_invite checks capacity and adds the membership; direct writes are refused).
        const { data: inviteRow } = await supabase
          .from('group_invites')
          .select('id')
          .eq('group_id', groupId)
          .eq('invitee_id', user.id)
          .eq('status', 'pending')
          .maybeSingle();
        if (!inviteRow) {
          console.warn('[AIGroupInvite] No pending invite found');
          setAccepting(false);
          return;
        }
        const { error: acceptErr } = await supabase.rpc('respond_to_group_invite', { p_invite_id: inviteRow.id, p_accept: true });
        if (acceptErr) {
          console.warn('[AIGroupInvite] accept failed:', acceptErr.message);
          setAccepting(false);
          return;
        }

        const { data: pendingInvites } = await supabase
          .from('group_invites')
          .select('id')
          .eq('group_id', groupId)
          .eq('status', 'pending');

        if (!pendingInvites || pendingInvites.length === 0) {
          withTimeout(
    supabase.functions.invoke('match-groups-to-listings', {
            body: { groupId },
          }),
    30000,
    'match-groups-to-listings'
  );

          // C-5 follow-up: the old per-member 'group_complete' notification insert was removed. notifications only accepts
          // service-role inserts (policy notifications_insert_service_only), so it always failed. A server-side notification is a follow-up.
        }
      } else {
        const groups = await StorageService.getGroups();
        const grpIndex = groups.findIndex((g: any) => g.id === groupId);
        if (grpIndex >= 0) {
          const grp = groups[grpIndex];
          const memberIds = (grp.members || []).map((m: any) =>
            typeof m === 'string' ? m : m.id || m.user_id
          );
          if (!memberIds.includes(user.id)) {
            grp.members = [...memberIds, user.id];
            groups[grpIndex] = grp;
            await StorageService.setGroups(groups);
          }
        }
      }

      setAccepting(false);
      navigation.replace('GroupInfo' as never, { groupId, groupName: group?.name } as never);
    } catch (e) {
      console.error('Failed to accept invite:', e);
      setAccepting(false);
    }
  };

  const handleDecline = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

    if (isSupabaseConfigured && user) {
      const { data: inviteRow } = await supabase
        .from('group_invites')
        .select('id')
        .eq('group_id', groupId)
        .eq('invitee_id', user.id)
        .eq('status', 'pending')
        .maybeSingle();
      if (inviteRow) {
        await supabase.rpc('respond_to_group_invite', { p_invite_id: inviteRow.id, p_accept: false });
      }
    }

    navigation.goBack();
  };

  if (Platform.OS !== 'web') {
    if (loading) {
      return (
        <B5Page subTitle="Pi Group Invite" desktopTitle="Pi Group Invite">
          <View style={{ padding: 48, alignItems: 'center' }}><ActivityIndicator color="#FF5A4A" /></View>
        </B5Page>
      );
    }
    if (!group) {
      return <PiInviteLayout variant="ai" title="" people={[]} state="not_found" onBackToGroups={() => navigation.goBack()} testID="ai-group-invite" />;
    }
    const sum = b5GroupSummary(group);
    return (
      <PiInviteLayout
        variant="ai"
        title={group.name || "You've been invited to a group"}
        subtitle="Pi matched you based on your preferences. Once everyone accepts, we'll find apartments that work for your whole group."
        compatibility={typeof group.compatibility_score === 'number' ? group.compatibility_score : null}
        chips={sum.chips}
        people={members.filter((m: any) => m.user_id !== user?.id).map((m: any) => {
          const nm = displayNameOf(m.users, 'Renter');
          return { id: m.user_id, name: nm, initials: safeInitials(nm) };
        })}
        busy={accepting}
        onAccept={handleAccept}
        onDecline={handleDecline}
        testID="ai-group-invite"
      />
    );
  }

  if (loading) {
    return (
      <View style={[styles.screen, { paddingTop: insets.top + 40 }]}>
        <ActivityIndicator size="large" color={ACCENT} />
      </View>
    );
  }

  return (
    <View style={[styles.screen, { paddingTop: insets.top + 40, paddingBottom: insets.bottom + 24 }]}>
      <View style={styles.aiLabelRow}>
        <Feather name="zap" size={14} color={ACCENT} />
        <Text style={styles.aiLabel}>Pi matched you</Text>
      </View>
      <Text style={styles.title}>You've been invited to a group</Text>

      <View style={styles.membersSection}>
        {members.map((m: any) => (
          <View key={m.user_id} style={styles.memberRow}>
            {m.users?.profile?.photos?.[0] || m.users?.avatar_url ? (
              <Image
                source={{ uri: m.users?.profile?.photos?.[0] || m.users?.avatar_url }}
                style={styles.memberPhoto}
              />
            ) : (
              <LinearGradient colors={['#2A2A2A', '#2A2A2A']} style={styles.memberPhoto}>
                <Text style={styles.memberInitial}>
                  {(displayNameOf(m.users, 'R')).charAt(0).toUpperCase()}
                </Text>
              </LinearGradient>
            )}
            <View style={{ flex: 1 }}>
              <Text style={styles.memberName}>{displayNameOf(m.users, 'Renter')}</Text>
              <Text style={styles.memberDetail}>
                {m.users?.profile?.sleep_schedule
                  ? m.users.profile.sleep_schedule.replace(/_/g, ' ')
                  : ''}
                {m.users?.profile?.cleanliness
                  ? ` · Cleanliness ${m.users.profile.cleanliness}/10`
                  : ''}
              </Text>
            </View>
          </View>
        ))}
      </View>

      <Text style={styles.aiMessage}>
        AI matched you based on lifestyle compatibility.
        Once everyone accepts, we'll find apartments that work for your whole group.
      </Text>

      <Pressable style={styles.acceptBtn} onPress={handleAccept} disabled={accepting}>
        {accepting ? (
          <ActivityIndicator color={theme.text} />
        ) : (
          <Text style={styles.acceptBtnText}>Join Group</Text>
        )}
      </Pressable>

      <Pressable style={styles.declineBtn} onPress={handleDecline}>
        <Text style={styles.declineBtnText}>No thanks</Text>
      </Pressable>
    </View>
  );
}

const createStyles = (theme: any) => StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: theme.background,
    paddingHorizontal: 24,
  },
  aiLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 8,
  },
  aiLabel: {
    color: ACCENT,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  title: {
    color: theme.text,
    fontSize: 24,
    fontWeight: '800',
    marginBottom: 28,
  },
  membersSection: {
    gap: 16,
    marginBottom: 24,
  },
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: theme.card,
    borderRadius: 14,
    padding: 14,
  },
  memberPhoto: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  memberInitial: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '700',
  },
  memberName: {
    color: theme.text,
    fontSize: 16,
    fontWeight: '600',
  },
  memberDetail: {
    color: '#888',
    fontSize: 13,
    marginTop: 2,
  },
  aiMessage: {
    color: '#888',
    fontSize: 14,
    lineHeight: 22,
    marginBottom: 28,
    textAlign: 'center',
  },
  acceptBtn: {
    backgroundColor: ACCENT,
    borderRadius: 14,
    paddingVertical: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  acceptBtnText: {
    color: theme.text,
    fontSize: 17,
    fontWeight: '700',
  },
  declineBtn: {
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: 'center',
  },
  declineBtnText: {
    color: '#555',
    fontSize: 15,
  },
});

export function AIGroupInviteScreen() {
  return Platform.OS === 'web' ? <WebAiGroupInviteScreen /> : <NativeAIGroupInviteScreen />;
}
