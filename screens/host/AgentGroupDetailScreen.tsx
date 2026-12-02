import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable, ActivityIndicator } from 'react-native';
import { PrivateRNImage as Image } from '../../components/PrivateImage';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { Feather } from '../../components/VectorIcons';
import { AppHeader } from '../../components/AppHeader';
import { useAuth } from '../../contexts/AuthContext';
import { useConfirm } from '../../contexts/ConfirmContext';
import {
  AgentGroup,
  AgentRenter,
  getGroupInviteStatuses,
  analyzeGroupDynamics,
  calculatePairCompatibility,
  calculatePairMatrix,
  scoreGroupForListing,
  removeMemberFromGroup,
  updateAgentGroupStatus,
} from '../../services/agentMatchmakerService';
import { supabase } from '../../lib/supabase';
import { shouldLoadMockData } from '../../utils/dataUtils';
import { useTheme } from '@/hooks/useTheme';
import { palette, readableOn, hitSlopFor } from '../../constants/tokens';

// Designer M1/M2: fills carry text that passes 4.5:1; status colors used as text are picked per theme.
const ACCENT = palette.coralDeep;
const GREEN = '#4CAF50';
const YELLOW = '#FFB300';
const RED = '#E53935';
const MESSAGE_FILL = '#1D4ED8';
const onFill = (bg: string) => readableOn(bg, [palette.ink, '#FFFFFF']);

export const AgentGroupDetailScreen = () => {
  const { theme } = useTheme();
  const styles = createStyles(theme);
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { alert: showAlert, confirm } = useConfirm();

  const groupParam: AgentGroup = route.params?.group;
  const groupId: string = route.params?.groupId || groupParam?.id;

  const [group, setGroup] = useState<AgentGroup>(groupParam);
  const [inviteStatuses, setInviteStatuses] = useState<{
    renterId: string; renterName: string; avatarUrl?: string;
    status: 'pending' | 'accepted' | 'declined'; respondedAt: string | null;
  }[]>([]);
  const [loading, setLoading] = useState(true);
  const [dynamics, setDynamics] = useState<ReturnType<typeof analyzeGroupDynamics> | null>(null);
  const [listingScore, setListingScore] = useState<ReturnType<typeof scoreGroupForListing> | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const statuses = await getGroupInviteStatuses(groupId);
      setInviteStatuses(statuses);

      if (group?.members?.length >= 2) {
        setDynamics(analyzeGroupDynamics(group.members));
        if (group.targetListing) {
          const matrix = calculatePairMatrix(group.members);
          setListingScore(scoreGroupForListing(group.members, group.targetListing as any, matrix));
        }
      }
    } catch (e) {
      console.warn('[GroupDetail] Load error:', e);
    }
    setLoading(false);
  }, [groupId, group?.members]);

  useEffect(() => { loadData(); }, [loadData]);

  useEffect(() => {
    if (!groupId || shouldLoadMockData()) return;
    const channel = supabase
      .channel(`group-invites-${groupId}`)
      .on('postgres_changes', {
        event: 'UPDATE',
        schema: 'public',
        table: 'agent_group_invites',
        filter: `group_id=eq.${groupId}`,
      }, (payload: any) => {
        setInviteStatuses(prev =>
          prev.map(inv =>
            inv.renterId === payload.new.renter_id
              ? { ...inv, status: payload.new.status, respondedAt: payload.new.responded_at }
              : inv
          )
        );
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [groupId]);

  const statusColor = (s: string) => {
    switch (s) {
      case 'assembling': return YELLOW;
      case 'invited': return '#42A5F5';
      case 'active': return GREEN;
      case 'complete': return '#AB47BC';
      case 'dissolved': return '#757575';
      default: return '#757575';
    }
  };

  const inviteStatusColor = (s: string) => {
    switch (s) {
      case 'accepted': return GREEN;
      case 'declined': return RED;
      default: return YELLOW;
    }
  };

  const handleRemoveMember = async (renterId: string, name: string) => {
    const ok = await confirm({ title: 'Remove Member', message: `Remove ${name} from this group?` });
    if (!ok) return;
    const result = await removeMemberFromGroup(groupId, renterId);
    if (result.success) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setGroup(prev => ({
        ...prev,
        members: prev.members.filter(m => m.id !== renterId),
        memberIds: prev.memberIds.filter(id => id !== renterId),
      }));
      setInviteStatuses(prev => prev.filter(inv => inv.renterId !== renterId));
    } else {
      showAlert({ title: 'Error', message: result.error || 'Could not remove member.' });
    }
  };

  const handleRecordMoveIn = async () => {
    if (!user || !group) return;
    // Pricing (Errol, Nov 30 2026 6:54 PM ET, final): flat subscription + top-ups. Completing a
    // group never charges anything; the old fee path was removed, not just switched off.
    const ok = await confirm({ title: 'Record move-in', message: 'Record that this group moved in? This is your own record. Rhome does not place renters. No charge applies.' });
    if (!ok) return;
    try {
      await updateAgentGroupStatus(groupId, 'complete'); // was 'placed' (migration 0960)
      setGroup(prev => ({ ...prev, groupStatus: 'complete' }));
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (e: any) {
      showAlert({ title: 'Error', message: e?.message || 'Could not record the move-in.' });
    }
  };

  const handleDissolve = async () => {
    const ok = await confirm({ title: 'Dissolve Group', message: 'This action cannot be undone. Continue?' });
    if (!ok) return;
    await updateAgentGroupStatus(groupId, 'dissolved');
    setGroup(prev => ({ ...prev, groupStatus: 'dissolved' }));
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
  };

  const handleMessageAll = () => {
    navigation.navigate('Chat', { conversationId: `agent-group-${groupId}`, otherUser: { id: groupId, name: group.name } });
  };

  const canModify = group?.groupStatus === 'assembling' || group?.groupStatus === 'invited';

  if (!group) {
    return (
      <View style={[styles.container, { paddingTop: insets.top }]}>
        <Text style={styles.emptyText}>Group not found</Text>
      </View>
    );
  }

  const acceptedCount = inviteStatuses.filter(i => i.status === 'accepted').length;
  const totalInvites = inviteStatuses.length;

  return (
    <View style={styles.container}>
      <AppHeader title="Group Detail" mode="back" role="host" />

      <ScrollView contentContainerStyle={{ paddingBottom: 120, paddingHorizontal: 16 }} showsVerticalScrollIndicator={false}>
        <View style={styles.card}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={styles.groupName} numberOfLines={2}>{group.name}</Text>
            <View style={[styles.statusBadge, { backgroundColor: statusColor(group.groupStatus) + '22', borderColor: statusColor(group.groupStatus) }]}>
              <Text style={[styles.statusText, { color: statusColor(group.groupStatus) }]}>
                {group.groupStatus.charAt(0).toUpperCase() + group.groupStatus.slice(1)}
              </Text>
            </View>
          </View>
          <Text style={styles.subText}>Created {group.createdAt ? new Date(group.createdAt).toLocaleDateString() : 'N/A'}</Text>

          {group.targetListing ? (
            <Pressable style={styles.listingCard} accessibilityRole="button" accessibilityLabel="Open target listing" onPress={() => navigation.navigate('HostListingDetail', { listingId: group.targetListingId })}>
              <Feather name="home" size={16} color={ACCENT} />
              <View style={{ marginLeft: 10, flex: 1 }}>
                <Text style={styles.listingTitle} numberOfLines={1}>{(group.targetListing as any).title}</Text>
                <Text style={styles.listingPrice}>${(group.targetListing as any).price?.toLocaleString()}/mo</Text>
              </View>
              <Feather name="chevron-right" size={18} color={theme.textFaint} />
            </Pressable>
          ) : null}
        </View>

        <Text style={styles.sectionTitle}>Members ({group.members.length})</Text>
        {loading ? (
          <ActivityIndicator color={ACCENT} style={{ marginVertical: 20 }} />
        ) : (
          group.members.map((member, idx) => {
            const invite = inviteStatuses.find(i => i.renterId === member.id);
            return (
              <View key={member.id} style={styles.memberRow}>
                <Image source={{ uri: member.photos?.[0] || 'https://via.placeholder.com/40' }} style={styles.avatar} />
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    <Text style={styles.memberName}>{member.name}</Text>
                    {member.age ? <Text style={styles.memberAge}>, {member.age}</Text> : null}
                  </View>
                  <Text style={styles.memberDetail}>
                    {member.budgetMin || member.budgetMax ? `$${member.budgetMin ?? '?'}-$${member.budgetMax ?? '?'}/mo` : 'Budget N/A'}
                    {member.moveInDate ? ` · ${new Date(member.moveInDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}` : ''}
                  </Text>
                  {group.members.length > 1 ? (
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 4 }}>
                      {group.members.filter(m => m.id !== member.id).map(other => {
                        const pairScore = calculatePairCompatibility(member, other);
                        const color = pairScore >= 70 ? GREEN : pairScore >= 50 ? YELLOW : RED;
                        return (
                          <View key={other.id} style={[styles.pairBadge, { borderColor: color }]}>
                            <Text style={[styles.pairText, { color }]}>{other.name.split(' ')[0]}: {pairScore}%</Text>
                          </View>
                        );
                      })}
                    </View>
                  ) : null}
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  {invite ? (
                    <View style={[styles.inviteBadge, { backgroundColor: inviteStatusColor(invite.status) + '22' }]}>
                      <Text style={[styles.inviteBadgeText, { color: inviteStatusColor(invite.status) }]}>
                        {invite.status.charAt(0).toUpperCase() + invite.status.slice(1)}
                      </Text>
                    </View>
                  ) : null}
                  <View style={{ flexDirection: 'row', marginTop: 8 }}>
                    <Pressable onPress={() => navigation.navigate('Chat', { conversationId: `agent-renter-${member.id}`, otherUser: { id: member.id, name: member.name } })} hitSlop={hitSlopFor(18)} accessibilityRole="button" accessibilityLabel={`Message ${member.name}`}>
                      <Feather name="message-circle" size={18} color={theme.textFaint} />
                    </Pressable>
                    {canModify ? (
                      <Pressable onPress={() => handleRemoveMember(member.id, member.name)} hitSlop={hitSlopFor(18)} style={{ marginLeft: 16 }} accessibilityRole="button" accessibilityLabel={`Remove ${member.name} from group`}>
                        <Feather name="x" size={18} color={theme.error} />
                      </Pressable>
                    ) : null}
                  </View>
                </View>
              </View>
            );
          })
        )}

        {totalInvites > 0 ? (
          <View style={styles.card}>
            <Text style={styles.cardLabel}>Invite Responses</Text>
            <View style={styles.progressBarBg}>
              <View style={[styles.progressBarFill, { width: `${totalInvites > 0 ? (acceptedCount / totalInvites) * 100 : 0}%` }]} />
            </View>
            <Text style={styles.subText}>{acceptedCount}/{totalInvites} accepted</Text>
          </View>
        ) : null}

        {dynamics ? (
          <View style={styles.card}>
            <Text style={styles.cardLabel}>Group Dynamics</Text>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 }}>
              <View style={{ alignItems: 'center' }}>
                <Text style={[styles.metricValue, { color: dynamics.avgScore >= 70 ? GREEN : dynamics.avgScore >= 50 ? YELLOW : RED }]}>
                  {dynamics.avgScore}%
                </Text>
                <Text style={styles.metricLabel}>Avg Score</Text>
              </View>
              <View style={{ alignItems: 'center' }}>
                <Text style={[styles.metricValue, { color: dynamics.minPairScore >= 60 ? GREEN : dynamics.minPairScore >= 40 ? YELLOW : RED }]}>
                  {dynamics.minPairScore}%
                </Text>
                <Text style={styles.metricLabel}>Min Pair</Text>
              </View>
              <View style={{ alignItems: 'center' }}>
                <Text style={[styles.metricValue, { color: group.coversRent ? GREEN : RED }]}>
                  {group.coversRent ? 'Yes' : 'No'}
                </Text>
                <Text style={styles.metricLabel}>Covers Rent</Text>
              </View>
            </View>
            <Text style={styles.subText}>
              Budget: ${group.combinedBudgetMin?.toLocaleString() ?? 0} - ${group.combinedBudgetMax?.toLocaleString() ?? 0}/mo
            </Text>
            {dynamics.conflicts.map((c, i) => (
              <View key={i} style={styles.conflictRow}>
                <Feather name="alert-triangle" size={14} color={YELLOW} />
                <Text style={styles.conflictText}>{c}</Text>
              </View>
            ))}
            {dynamics.strengths.map((s, i) => (
              <View key={i} style={styles.strengthRow}>
                <Feather name="check-circle" size={14} color={GREEN} />
                <Text style={styles.strengthText}>{s}</Text>
              </View>
            ))}
          </View>
        ) : null}

        {listingScore ? (
          <View style={styles.card}>
            <Text style={styles.cardLabel}>Listing Fit: {listingScore.total}/100</Text>
            {[
              { label: 'Compatibility', value: listingScore.compatibility },
              { label: 'Budget Fit', value: listingScore.budgetFit },
              { label: 'Location Fit', value: listingScore.locationFit },
              { label: 'Timeline Fit', value: listingScore.timelineFit },
            ].map(item => (
              <View key={item.label} style={styles.scoreRow}>
                <Text style={styles.scoreLabel}>{item.label}</Text>
                <View style={styles.scoreBg}>
                  <View style={[styles.scoreFill, { width: `${item.value}%`, backgroundColor: item.value >= 70 ? GREEN : item.value >= 50 ? YELLOW : RED }]} />
                </View>
                <Text style={styles.scoreValue}>{item.value}%</Text>
              </View>
            ))}
          </View>
        ) : null}

        <View style={styles.card}>
          <Text style={styles.cardLabel}>Timeline</Text>
          <View style={styles.timelineItem}>
            <Feather name="plus-circle" size={14} color={theme.textFaint} />
            <Text style={styles.timelineText}>Created {group.createdAt ? new Date(group.createdAt).toLocaleDateString() : 'N/A'}</Text>
          </View>
          {totalInvites > 0 ? (
            <View style={styles.timelineItem}>
              <Feather name="send" size={14} color={theme.textFaint} />
              <Text style={styles.timelineText}>Invites sent to {totalInvites} renters</Text>
            </View>
          ) : null}
          {acceptedCount > 0 ? (
            <View style={styles.timelineItem}>
              <Feather name="check" size={14} color={GREEN} />
              <Text style={styles.timelineText}>{acceptedCount}/{totalInvites} accepted</Text>
            </View>
          ) : null}
          {group.groupStatus === 'complete' ? (
            <View style={styles.timelineItem}>
              <Feather name="award" size={14} color="#AB47BC" />
              <Text style={styles.timelineText}>Group complete</Text>
            </View>
          ) : null}
          {group.groupStatus === 'dissolved' ? (
            <View style={styles.timelineItem}>
              <Feather name="x-circle" size={14} color="#757575" />
              <Text style={styles.timelineText}>Dissolved</Text>
            </View>
          ) : null}
        </View>
      </ScrollView>

      <View style={[styles.actionBar, { paddingBottom: Math.max(insets.bottom, 16) }]}>
        {group.groupStatus === 'assembling' ? (
          <>
            <Pressable style={[styles.actionBtn, { backgroundColor: ACCENT }]} accessibilityRole="button" accessibilityLabel="Edit group"
              onPress={() => navigation.navigate('AgentGroupBuilder', { preselectedIds: group.memberIds, listingId: group.targetListingId })}>
              <Text style={[styles.actionBtnText, { color: onFill(ACCENT) }]}>Edit Group</Text>
            </Pressable>
          </>
        ) : group.groupStatus === 'invited' ? (
          <>
            <Pressable style={[styles.actionBtn, { backgroundColor: theme.backgroundDefault }]} onPress={handleDissolve} accessibilityRole="button" accessibilityLabel="Dissolve group">
              <Text style={[styles.actionBtnText, { color: theme.error }]}>Dissolve</Text>
            </Pressable>
          </>
        ) : group.groupStatus === 'active' ? (
          <>
            <Pressable style={[styles.actionBtn, { backgroundColor: GREEN }]} onPress={handleRecordMoveIn} accessibilityRole="button" accessibilityLabel="Record move-in">
              <Feather name="check" size={16} color={onFill(GREEN)} />
              <Text style={[styles.actionBtnText, { color: onFill(GREEN) }]}>Record move-in</Text>
            </Pressable>
            <Pressable style={[styles.actionBtn, { backgroundColor: MESSAGE_FILL, marginLeft: 10 }]} onPress={handleMessageAll} accessibilityRole="button" accessibilityLabel="Message all members">
              <Feather name="message-circle" size={16} color={onFill(MESSAGE_FILL)} />
              <Text style={[styles.actionBtnText, { color: onFill(MESSAGE_FILL) }]}>Message All</Text>
            </Pressable>
            <Pressable style={[styles.actionBtn, { backgroundColor: theme.backgroundDefault, marginLeft: 10 }]} onPress={handleDissolve} accessibilityRole="button" accessibilityLabel="Dissolve group">
              <Feather name="x" size={16} color={theme.error} />
            </Pressable>
          </>
        ) : group.groupStatus === 'complete' ? (
          <View style={[styles.actionBtn, { backgroundColor: '#AB47BC22' }]}>
            <Feather name="award" size={16} color={theme.pi} />
            <Text style={[styles.actionBtnText, { color: theme.pi }]}>Complete</Text>
          </View>
        ) : (
          <View style={[styles.actionBtn, { backgroundColor: '#75757522' }]}>
            <Text style={[styles.actionBtnText, { color: theme.textSecondary }]}>Dissolved</Text>
          </View>
        )}
      </View>
    </View>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.background },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 12 },
  headerTitle: { fontSize: 18, fontWeight: '700', color: theme.text, flex: 1, textAlign: 'center' },
  card: { backgroundColor: theme.card, borderRadius: 14, padding: 16, marginTop: 12 },
  groupName: { fontSize: 18, fontWeight: '700', color: theme.text, flex: 1, marginRight: 10 },
  statusBadge: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4 },
  statusText: { fontSize: 12, fontWeight: '600' },
  subText: { color: theme.textFaint, fontSize: 14, marginTop: 6 },
  listingCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: theme.backgroundDefault, borderRadius: 10, padding: 12, marginTop: 12 },
  listingTitle: { color: theme.text, fontSize: 14, fontWeight: '600' },
  listingPrice: { color: theme.primary, fontSize: 14, fontWeight: '600', marginTop: 2 },
  sectionTitle: { color: theme.text, fontSize: 16, fontWeight: '700', marginTop: 20, marginBottom: 4 },
  memberRow: { flexDirection: 'row', alignItems: 'flex-start', backgroundColor: theme.card, borderRadius: 12, padding: 14, marginTop: 8 },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: theme.borderLight },
  memberName: { color: theme.text, fontSize: 15, fontWeight: '600' },
  memberAge: { color: theme.textFaint, fontSize: 14 },
  memberDetail: { color: theme.textFaint, fontSize: 14, marginTop: 2 },
  pairBadge: { borderWidth: 1, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2, marginRight: 6, marginTop: 2 },
  pairText: { fontSize: 10, fontWeight: '600' },
  inviteBadge: { borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 },
  inviteBadgeText: { fontSize: 11, fontWeight: '600' },
  cardLabel: { color: theme.text, fontSize: 15, fontWeight: '700' },
  progressBarBg: { height: 6, backgroundColor: theme.borderLight, borderRadius: 3, marginTop: 10, overflow: 'hidden' },
  progressBarFill: { height: 6, backgroundColor: GREEN, borderRadius: 3 },
  metricValue: { fontSize: 22, fontWeight: '700' },
  metricLabel: { color: theme.textFaint, fontSize: 14, marginTop: 2 },
  conflictRow: { flexDirection: 'row', alignItems: 'center', marginTop: 8 },
  conflictText: { color: theme.warning, fontSize: 14, marginLeft: 8, flex: 1 },
  strengthRow: { flexDirection: 'row', alignItems: 'center', marginTop: 8 },
  strengthText: { color: theme.success, fontSize: 14, marginLeft: 8, flex: 1 },
  scoreRow: { flexDirection: 'row', alignItems: 'center', marginTop: 8 },
  scoreLabel: { color: theme.textMuted, fontSize: 14, width: 90 },
  scoreBg: { flex: 1, height: 6, backgroundColor: theme.borderLight, borderRadius: 3, overflow: 'hidden', marginHorizontal: 8 },
  scoreFill: { height: 6, borderRadius: 3 },
  scoreValue: { color: theme.text, fontSize: 14, fontWeight: '600', width: 35, textAlign: 'right' },
  timelineItem: { flexDirection: 'row', alignItems: 'center', marginTop: 10 },
  timelineText: { color: theme.textMuted, fontSize: 14, marginLeft: 10 },
  actionBar: { position: 'absolute', bottom: 0, left: 0, right: 0, flexDirection: 'row', paddingHorizontal: 16, paddingTop: 12, backgroundColor: theme.background, borderTopWidth: 1},
  actionBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', flex: 1, minHeight: 48, paddingVertical: 14, borderRadius: 12, gap: 6 },
  actionBtnText: { color: theme.text, fontSize: 15, fontWeight: '700' },
  emptyText: { color: theme.textFaint, textAlign: 'center', marginTop: 60, fontSize: 16 },
});
