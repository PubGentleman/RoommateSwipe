import React, { useState, useEffect, useCallback } from 'react';
import WebOpenGroupsScreen from '../web/WebOpenGroupsScreen';
import { View, Text, StyleSheet, Pressable, ActivityIndicator, FlatList, Platform } from 'react-native';
import { Feather } from '../../components/VectorIcons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../hooks/useTheme';
import { useAuth } from '../../contexts/AuthContext';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { getOpenGroups, getMyAgentGroupRequests, requestToJoinAgentGroup } from '../../services/groupJoinService';
import { OpenGroupListing } from '../../types/models';
import { supabase } from '../../lib/supabase';
import { PrivateImage as Image } from '../../components/PrivateImage';
import { Spacing } from '../../constants/theme';
import { needsRoommates } from '../../utils/renterIntentUtils';
import { ReportBlockModal } from '../../components/ReportBlockModal';
import { reportGroup } from '../../services/moderationService';

import { palette } from '../../constants/tokens';
import { LiveG1Card } from '../../components/groups/LiveG1Card';
import { G1, fromOpenListing } from '../../utils/groupG1';
import { useNativeRenterShell } from '../../components/NativeRenterChrome';
export default function OpenGroupsScreen() {
  if (Platform.OS === 'web') return <WebOpenGroupsScreen />;
  const insets = useSafeAreaInsets();
  const inShell = useNativeRenterShell();
  const topPad = inShell ? 8 : insets.top + 12;
  const { theme, isDark } = useTheme();
  const styles = createStyles(theme);
  const { user } = useAuth();
  const navigation = useNavigation();

  const isRoommateSeeker = needsRoommates(user?.profileData?.apartment_search_type);

  const [groups, setGroups] = useState<OpenGroupListing[]>([]);
  const [loading, setLoading] = useState(true);
  const [showGroupReport, setShowGroupReport] = useState(false);
  const [reportGroupTarget, setReportGroupTarget] = useState<{ id: string; name: string } | null>(null);
  const [myAgentRequests, setMyAgentRequests] = useState<Record<string, string>>({});

  const [error, setError] = useState<string | null>(null);

  const loadGroups = useCallback(async () => {
    if (!user) return;
    try {
      setLoading(true);
      setError(null);
      const data = await getOpenGroups(user.id, {
        city: user.profileData?.city,
      });
      const blockedIds = new Set(user?.blockedUsers || []);
      const filtered = blockedIds.size > 0
        ? data.filter((g: OpenGroupListing) =>
            !(g.members || []).some(m => blockedIds.has(m.user_id)) &&
            !(g.agentId && blockedIds.has(g.agentId))
          )
        : data;
      setGroups(filtered);
      const agentRequestMap = await getMyAgentGroupRequests(user.id);
      setMyAgentRequests(agentRequestMap);
    } catch (err) {
      console.error('[OpenGroupsScreen] Failed to load open groups:', err);
      setError('Failed to load groups. Pull down to retry.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useFocusEffect(
    useCallback(() => {
      loadGroups();
    }, [loadGroups])
  );

  const renderGroupCard = ({ item }: { item: OpenGroupListing }) => {
    const typeBadge = item.groupType === 'pi_auto'
      ? { label: 'Pi Matched', color: '#C62F28' }
      : item.groupType === 'agent'
      ? { label: 'Agent Matched', color: '#7B5EA7' }
      : { label: 'Friends', color: '#22C55E' };

    const agentRequestStatus = item.groupType === 'agent' ? myAgentRequests[item.id] : undefined;

    if (item.groupType !== 'agent') {
      const model = fromOpenListing(item, user);
      const openDetail = () => (navigation as any).navigate('RoommateGroupDetail', { groupId: item.id, listing: item });
      return (
        <LiveG1Card
          group={model}
          variant="open"
          heroLabel={model.typeLabel || undefined}
          testID={`group-card-${item.id}`}
          onOpen={openDetail}
          style={{ marginBottom: 16 }}
          actions={[
            { key: 'request', label: 'Request to join', kind: 'primary', onPress: () => (navigation as any).navigate('GroupRequest', { group: item }) },
            { key: 'view', label: 'View group', onPress: openDetail },
            { key: 'report', icon: 'flag', a11y: 'Report group', onPress: () => { setReportGroupTarget({ id: item.id, name: model.name }); setShowGroupReport(true); } },
          ]}
        />
      );
    }

    return (
      <Pressable
        style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}
        onPress={() => {
          if (item.groupType === 'agent' && agentRequestStatus) return;
          navigation.navigate('GroupRequest' as never, {
            group: item,
          } as never);
        }}
      >
        <View style={styles.cardHeader}>
          <View style={styles.badgeRow}>
            <View style={[styles.typeBadge, { backgroundColor: typeBadge.color + '20' }]}>
              <Text style={[styles.typeBadgeText, { color: typeBadge.color }]}>
                {typeBadge.label}
              </Text>
            </View>
            {item.needsReplacement ? (
              <View style={[styles.typeBadge, { backgroundColor: '#F59E0B20' }]}>
                <Text style={[styles.typeBadgeText, { color: '#F59E0B' }]}>
                  Looking for {item.spotsOpen} replacement{item.spotsOpen !== 1 ? 's' : ''}
                </Text>
              </View>
            ) : null}
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text style={[styles.spotsText, { color: theme.primary }]}>
              {item.spotsOpen} spot{item.spotsOpen !== 1 ? 's' : ''} open
            </Text>
            <Pressable
              onPress={(e) => { e.stopPropagation?.(); setReportGroupTarget({ id: item.id, name: item.name || 'Group' }); setShowGroupReport(true); }}
              hitSlop={8}
            >
              <Feather name="flag" size={14} color={theme.textSecondary} />
            </Pressable>
          </View>
        </View>

        <View style={styles.membersRow}>
          {item.members.slice(0, 4).map((m, i) => (
            <View key={m.user_id} style={styles.memberAvatar}>
              {m.photo ? (
                <Image source={{ uri: m.photo }} style={styles.avatarImage} />
              ) : (
                <View style={[styles.avatarPlaceholder, { backgroundColor: theme.border }]}>
                  <Feather name="user" size={14} color={theme.textSecondary} />
                </View>
              )}
            </View>
          ))}
          <View style={styles.memberNames}>
            <Text style={[styles.memberNameText, { color: theme.text }]} numberOfLines={1}>
              {item.members.map(m => m.name.split(' ')[0]).join(', ')}
            </Text>
          </View>
        </View>

        {item.compatibility ? (
          <View style={styles.compatRow}>
            <Feather name="zap" size={14} color="#F59E0B" />
            <Text style={[styles.compatText, { color: '#F59E0B' }]}>
              {Math.round(item.compatibility)}% compatible
            </Text>
          </View>
        ) : null}

        <View style={styles.detailsRow}>
          {item.city ? (
            <View style={styles.detailChip}>
              <Feather name="map-pin" size={12} color={theme.textSecondary} />
              <Text style={[styles.detailText, { color: theme.textSecondary }]}>
                {item.neighborhoods?.join(', ') || item.city}
              </Text>
            </View>
          ) : null}
          {item.budgetMin || item.budgetMax ? (
            <View style={styles.detailChip}>
              <Feather name="dollar-sign" size={12} color={theme.textSecondary} />
              <Text style={[styles.detailText, { color: theme.textSecondary }]}>
                ${item.budgetMin?.toLocaleString() || '?'}-${item.budgetMax?.toLocaleString() || '?'}/mo
              </Text>
            </View>
          ) : null}
          {item.desiredBedrooms ? (
            <View style={styles.detailChip}>
              <Feather name="home" size={12} color={theme.textSecondary} />
              <Text style={[styles.detailText, { color: theme.textSecondary }]}>
                {item.desiredBedrooms} BR
              </Text>
            </View>
          ) : null}
        </View>

        {item.groupType === 'agent' && agentRequestStatus === 'pending' ? (
          <View style={[styles.requestBtn, { backgroundColor: theme.borderLight }]}>
            <Text style={[styles.requestBtnText, { color: '#fbbf24' }]}>Request Pending</Text>
          </View>
        ) : item.groupType === 'agent' && agentRequestStatus === 'declined' ? (
          <View style={[styles.requestBtn, { backgroundColor: theme.borderLight }]}>
            <Text style={[styles.requestBtnText, { color: '#888' }]}>Request Declined</Text>
          </View>
        ) : item.groupType === 'agent' && agentRequestStatus === 'approved' ? (
          <View style={[styles.requestBtn, { backgroundColor: 'rgba(34,197,94,0.12)' }]}>
            <Text style={[styles.requestBtnText, { color: '#22c55e' }]}>Accepted!</Text>
          </View>
        ) : (
          <Pressable
            style={[styles.requestBtn, { backgroundColor: item.groupType === 'agent' ? '#7B5EA7' : theme.primary }]}
            onPress={() =>
              navigation.navigate('GroupRequest' as never, {
                group: item,
              } as never)
            }
          >
            <Text style={styles.requestBtnText}>View & Request to Join</Text>
          </Pressable>
        )}
      </Pressable>
    );
  };

  if (!isRoommateSeeker) {
    return (
      <View style={[styles.container, { backgroundColor: isDark ? theme.background : G1.canvas }]}>
        <View style={[styles.header, { paddingTop: topPad }]}>
          <Pressable onPress={() => navigation.goBack()} hitSlop={12}>
            <Feather name="arrow-left" size={22} color={theme.text} />
          </Pressable>
          <Text style={[styles.headerTitle, { color: theme.text }]}>Find a Group</Text>
          <View style={{ width: 22 }} />
        </View>
        <View style={styles.centered}>
          <Feather name="info" size={40} color={theme.textSecondary} />
          <Text style={[styles.emptyTitle, { color: theme.text }]}>Not available</Text>
          <Text style={[styles.emptySubtitle, { color: theme.textSecondary }]}>
            Group browsing is only for renters looking for roommates. Update your search intent in Settings.
          </Text>
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: isDark ? theme.background : G1.canvas }]}>
      <View style={[styles.header, { paddingTop: topPad }]}>
        <Pressable onPress={() => navigation.goBack()} hitSlop={12}>
          <Feather name="arrow-left" size={22} color={theme.text} />
        </Pressable>
        <Text style={[styles.headerTitle, { color: theme.text }]}>Find a Group</Text>
        <View style={{ width: 22 }} />
      </View>

      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator color={theme.primary} size="large" />
        </View>
      ) : error ? (
        <View style={styles.centered}>
          <Feather name="alert-circle" size={48} color={palette.coral} />
          <Text style={[styles.emptyTitle, { color: theme.text, marginTop: 12 }]}>{error}</Text>
          <Pressable onPress={loadGroups} style={{ marginTop: 16, backgroundColor: theme.primary, paddingHorizontal: 24, paddingVertical: 12, borderRadius: 12 }}>
            <Text style={{ color: theme.text, fontWeight: '600', fontSize: 15 }}>Try Again</Text>
          </Pressable>
        </View>
      ) : groups.length === 0 ? (
        <View style={styles.centered}>
          <Feather name="users" size={48} color={theme.textSecondary} />
          <Text style={[styles.emptyTitle, { color: theme.text }]}>
            No open groups right now
          </Text>
          <Text style={[styles.emptySubtitle, { color: theme.textSecondary }]}>
            Pi is always assembling new ones — check back soon!
          </Text>
        </View>
      ) : (
        <FlatList
          data={groups}
          keyExtractor={item => item.id}
          renderItem={renderGroupCard}
          contentContainerStyle={[
            styles.list,
            { paddingBottom: insets.bottom + Spacing.xl },
          ]}
          showsVerticalScrollIndicator={false}
        />
      )}

      <ReportBlockModal
        visible={showGroupReport}
        onClose={() => { setShowGroupReport(false); setReportGroupTarget(null); }}
        userName={reportGroupTarget?.name || 'Group'}
        type="group"
        onReport={async (reason) => {
          if (!(reportGroupTarget)) throw new Error('Sign in and pick what you are reporting, then try again.'); await reportGroup(user!.id, reportGroupTarget.id, reason);
        }}
      />
    </View>
  );
}

const createStyles = (theme: any) => StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 12,
  },
  headerTitle: { fontSize: 18, fontWeight: '700' },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 40 },
  emptyTitle: { fontSize: 18, fontWeight: '700', marginTop: 16, textAlign: 'center' },
  emptySubtitle: { fontSize: 14, marginTop: 8, textAlign: 'center', lineHeight: 20 },
  list: { paddingHorizontal: 16, paddingTop: 8 },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    marginBottom: 14,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  badgeRow: {
    flexDirection: 'row',
    gap: 6,
    flexShrink: 1,
    flexWrap: 'wrap',
  },
  typeBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8 },
  typeBadgeText: { fontSize: 14, fontWeight: '700' },
  spotsText: { fontSize: 14, fontWeight: '600' },
  membersRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 12, gap: 8 },
  memberAvatar: { marginRight: -4 },
  avatarImage: { width: 36, height: 36, borderRadius: 18, borderWidth: 2, borderColor: theme.background },
  avatarPlaceholder: {
    width: 36, height: 36, borderRadius: 18,
    alignItems: 'center', justifyContent: 'center',
  },
  memberNames: { flex: 1, marginLeft: 8 },
  memberNameText: { fontSize: 15, fontWeight: '600' },
  memberOccupation: { fontSize: 14, marginTop: 2 },
  compatRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 10 },
  compatText: { fontSize: 14, fontWeight: '600' },
  detailsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 },
  detailChip: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  detailText: { fontSize: 14 },
  requestBtn: {
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
  requestBtnText: { color: theme.text, fontSize: 15, fontWeight: '700' },
});
