import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  ActivityIndicator,
  FlatList,
} from 'react-native';
import { Feather } from '../../components/VectorIcons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../hooks/useTheme';
import { useAuth } from '../../contexts/AuthContext';
import { useConfirm } from '../../contexts/ConfirmContext';
import { useNavigation, useRoute } from '@react-navigation/native';
import {
  getGroupRequests,
  voteOnRequest,
  decideOnRequest,
} from '../../services/groupJoinService';
import { GroupJoinRequest } from '../../types/models';
import { PrivateImage as Image } from '../../components/PrivateImage';
import { Spacing } from '../../constants/theme';

import { palette } from '../../constants/tokens';
import { G1OutgoingRequests, G1RequestCard, G1RequestTabs } from '../../components/groups/G1JoinRequests';
import { LiveG1Card } from '../../components/groups/LiveG1Card';
import { G1, fromPreformed, type G1Group } from '../../utils/groupG1';
import { getGroupById, getGroupMembers } from '../../services/preformedGroupService';
import { useNativeRenterShell } from '../../components/NativeRenterChrome';
export default function GroupRequestReviewScreen() {
  const insets = useSafeAreaInsets();
  const { theme } = useTheme();
  const { user } = useAuth();
  const { alert: showAlert } = useConfirm();
  const navigation = useNavigation();
  const route = useRoute();
  const params = route.params as {
    groupId: string;
    groupType: 'pi_auto' | 'preformed';
    isLead?: boolean;
    memberCount?: number;
  };

  const [requests, setRequests] = useState<GroupJoinRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState<string | null>(null);
  const [tab, setTab] = useState<'incoming' | 'outgoing'>('incoming');
  const [summary, setSummary] = useState<G1Group | null>(null);
  const inShell = useNativeRenterShell();
  useEffect(() => {
    let live = true;
    if (params.groupType === 'preformed') {
      Promise.all([getGroupById(params.groupId), getGroupMembers(params.groupId)]).then(([g, ms]) => { if (live && g) setSummary(fromPreformed(g, ms || [])); }).catch(() => {});
    }
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.groupId, params.groupType]);

  useEffect(() => {
    loadRequests();
  }, [params.groupId]);

  const loadRequests = async () => {
    setLoading(true);
    const data = await getGroupRequests(params.groupId, params.groupType);
    setRequests(data);
    setLoading(false);
  };

  const handleVote = async (requestId: string, vote: 'approve' | 'decline') => {
    if (!user) return;
    setProcessing(requestId);
    try {
      if (params.groupType === 'preformed' && params.isLead) {
        await decideOnRequest(user.id, requestId, vote);
        await showAlert({
          title: vote === 'approve' ? 'Approved' : 'Declined',
          message: vote === 'approve'
            ? 'They have been added to your group!'
            : 'The request has been declined.',
        });
      } else {
        const result = await voteOnRequest(user.id, requestId, vote);
        if (result.result === 'approved') {
          await showAlert({ title: 'Approved!', message: 'The group voted to accept this person.' });
        } else if (result.result === 'declined') {
          await showAlert({ title: 'Declined', message: 'The group voted to decline this request.' });
        } else {
          await showAlert({ title: 'Vote Recorded', message: 'Your vote has been recorded. Waiting for other members.' });
        }
      }
      await loadRequests();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Something went wrong';
      await showAlert({ title: 'Error', message: msg });
    } finally {
      setProcessing(null);
    }
  };

  const getTimeRemaining = (expiresAt?: string): string => {
    if (!expiresAt) return '';
    const ms = new Date(expiresAt).getTime() - Date.now();
    if (ms <= 0) return 'Expired';
    const hours = Math.floor(ms / (1000 * 60 * 60));
    if (hours > 0) return `${hours}h remaining`;
    const mins = Math.floor(ms / (1000 * 60));
    return `${mins}m remaining`;
  };

  const renderRequest = ({ item }: { item: GroupJoinRequest }) => {
    const req = item;
    const alreadyVoted = !!(req.approved_by?.includes(user?.id || '') || req.declined_by?.includes(user?.id || ''));
    const votesIn = (req.approved_by?.length || 0) + (req.declined_by?.length || 0);
    const totalVoters = params.memberCount || 2;
    return (
      <G1RequestCard
        r={req}
        viewer={user}
        remaining={getTimeRemaining(req.expires_at)}
        busy={processing === req.id}
        voted={alreadyVoted}
        progress={params.groupType === 'pi_auto' && !params.isLead ? `${votesIn} of ${totalVoters} members voted` : null}
        onDecide={(d) => handleVote(req.id, d)}
        onProfile={(m) => (navigation as any).navigate('Roommates', { screen: 'RoommatesList', params: { viewUserId: m.id } })}
      />
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: G1.canvas }]}>
      <View style={[styles.header, { paddingTop: inShell ? 8 : insets.top + 12 }]}>
        <Pressable onPress={() => navigation.goBack()} accessibilityRole="button" accessibilityLabel="Back" style={{ width: 48, height: 48, justifyContent: 'center' }}>
          <Feather name="arrow-left" size={22} color={G1.ink} />
        </Pressable>
        <Text style={[styles.headerTitle, { color: G1.ink }]}>Join requests</Text>
        <View style={{ width: 48 }} />
      </View>

      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator color={G1.coral} size="large" />
        </View>
      ) : (
        <FlatList
          data={tab === 'incoming' ? requests : []}
          keyExtractor={item => item.id}
          renderItem={renderRequest}
          ListHeaderComponent={
            <View>
              {summary ? <LiveG1Card group={summary} variant="summary" withFit={false} heroHeight={200} style={{ marginBottom: 16 }} /> : null}
              <G1RequestTabs tab={tab} onTab={setTab} incoming={requests.length} />
              {tab === 'outgoing' ? <G1OutgoingRequests userId={user?.id} onError={(message) => showAlert({ title: 'Error', message })} /> : null}
            </View>
          }
          ListEmptyComponent={tab === 'incoming' ? (
            <View style={[styles.centered, { paddingTop: 32 }]}>
              <Feather name="inbox" size={48} color={G1.muted} />
              <Text style={[styles.emptyTitle, { color: G1.ink }]}>No pending requests</Text>
              <Text style={[styles.emptySubtitle, { color: G1.muted }]}>
                When someone requests to join your group, it will show up here.
              </Text>
            </View>
          ) : null}
          contentContainerStyle={[
            styles.list,
            { paddingBottom: insets.bottom + Spacing.xl + 80 },
          ]}
          showsVerticalScrollIndicator={false}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 20, paddingBottom: 12,
  },
  headerTitle: { fontSize: 18, fontWeight: '700' },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 40 },
  emptyTitle: { fontSize: 18, fontWeight: '700', marginTop: 16, textAlign: 'center' },
  emptySubtitle: { fontSize: 14, marginTop: 8, textAlign: 'center', lineHeight: 20 },
  list: { paddingHorizontal: 16, paddingTop: 8 },
  requestCard: { borderRadius: 16, borderWidth: 1, padding: 16, marginBottom: 14 },
  requesterHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 12 },
  requesterPhoto: { width: 50, height: 50, borderRadius: 25 },
  requesterPhotoPlaceholder: {
    width: 50, height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center',
  },
  requesterName: { fontSize: 17, fontWeight: '700' },
  requesterDetail: { fontSize: 14, marginTop: 2 },
  timeRemaining: { fontSize: 14 },
  requesterBio: { fontSize: 14, lineHeight: 20, marginBottom: 10 },
  compatRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 10 },
  compatText: { fontSize: 14, fontWeight: '600' },
  piTakeBox: { borderRadius: 10, padding: 12, marginBottom: 10 },
  piTakeLabel: { fontSize: 14, fontWeight: '700', marginBottom: 4 },
  piTakeText: { fontSize: 14, lineHeight: 20 },
  messageBox: {
    flexDirection: 'row', alignItems: 'flex-start', gap: 8,
    borderRadius: 10, padding: 12, marginBottom: 10,
  },
  messageText: { fontSize: 14, lineHeight: 20, flex: 1, fontStyle: 'italic' },
  votingProgress: { marginBottom: 12 },
  votingText: { fontSize: 14 },
  votedBanner: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 8, borderRadius: 12, paddingVertical: 12,
  },
  votedText: { fontSize: 14, fontWeight: '600' },
  actionRow: { flexDirection: 'row', gap: 10 },
  declineBtn: {
    flex: 1, borderRadius: 12, borderWidth: 1, paddingVertical: 12, alignItems: 'center',
  },
  declineBtnText: { fontSize: 15, fontWeight: '600' },
  approveBtn: { flex: 1, borderRadius: 12, paddingVertical: 12, alignItems: 'center' },
  approveBtnText: { fontSize: 15, fontWeight: '700', color: '#fff' },
});
