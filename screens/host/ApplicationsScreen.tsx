import { HostRenterGender } from '../../components/HostRenterGender';
import { WAVE2_D3 } from '../../theme/wave2D3';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import React, { useState, useCallback } from 'react';
import WebApplicationsScreen from '../web/WebApplicationsScreen';
import { View, StyleSheet, Pressable, TextInput, Platform, Alert, KeyboardAvoidingView } from 'react-native';
import { PrivateRNImage as Image } from '../../components/PrivateImage';
import { Feather } from '@expo/vector-icons';
import { ScreenScrollView } from '../../components/ScreenScrollView';
import { ThemedText } from '../../components/ThemedText';
import { useTheme } from '../../hooks/useTheme';
import { useAuth } from '../../contexts/AuthContext';
import { Spacing, BorderRadius, Typography } from '../../constants/theme';
import { StorageService } from '../../utils/storage';
import { Application } from '../../types/models';
import { useFocusEffect } from '@react-navigation/native';
import * as Haptics from 'expo-haptics';
import { getInterestCardsForHost, updateInterestCardStatus } from '../../services/discoverService';
import { displayNameOf } from '../../utils/displayName';

type FilterStatus = 'all' | 'pending' | 'approved' | 'rejected';

export const ApplicationsScreen = () => {
  if (Platform.OS === 'web') return <WebApplicationsScreen />;
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const styles = createStyles(theme);
  const { user } = useAuth();
  const [applications, setApplications] = useState<Application[]>([]);
  const [filter, setFilter] = useState<FilterStatus>('all');
  const [editingNotes, setEditingNotes] = useState<Record<string, string>>({});

  const loadApplications = useCallback(async () => {
    if (!user) return;
    try {
      const supabaseCards = await getInterestCardsForHost(user.id);
      if (supabaseCards) {
        const mappedApps: Application[] = supabaseCards.map((card: any) => ({
          id: card.id,
          propertyId: card.listing_id || '',
          propertyTitle: card.listing_title || 'Roommate Match',
          applicantId: card.sender_id,
          applicantName: displayNameOf(card.sender, 'Unknown'),
          applicantPhoto: card.sender?.avatar_url || '',
          status: card.status === 'accepted' ? 'approved' : card.status === 'passed' ? 'rejected' : 'pending',
          message: card.personal_note || '',
          submittedDate: card.created_at,
          notes: '',
        }));
        setApplications(mappedApps);
        const notesMap: Record<string, string> = {};
        mappedApps.forEach((a: Application) => {
          if (a.notes) notesMap[a.id] = a.notes;
        });
        setEditingNotes(notesMap);
        return;
      }
    } catch (error) {
      console.log('[Applications] load failed:', error);
    }
    // No local mock fallback: when the server has nothing (or fails) the list is simply empty.
    setApplications([]);
    setEditingNotes({});
  }, [user]);

  useFocusEffect(
    useCallback(() => {
      loadApplications();
    }, [loadApplications])
  );

  const filteredApps = applications.filter(app => {
    if (filter === 'all') return true;
    return app.status === filter;
  });

  const updateApplicationStatus = async (appId: string, status: 'approved' | 'rejected') => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const app = applications.find(a => a.id === appId);
    if (!app) return;
    try {
      const supabaseStatus = status === 'approved' ? 'accepted' : 'passed';
      await updateInterestCardStatus(appId, supabaseStatus);
    } catch (error: any) {
      // Host listings audit Wave 1 item 6: it used to update the screen anyway, so a failed approve/reject looked done.
      Alert.alert(status === 'approved' ? 'Could not approve' : 'Could not decline', error?.message || 'Please check your connection and try again.');
      return;
    }
    const updated = { ...app, status };
    await StorageService.addOrUpdateApplication(updated);
    setApplications(prev => prev.map(a => a.id === appId ? updated : a));
  };

  const saveNote = async (appId: string) => {
    const app = applications.find(a => a.id === appId);
    if (!app) return;
    const updated = { ...app, notes: editingNotes[appId] || '' };
    await StorageService.addOrUpdateApplication(updated);
    setApplications(prev => prev.map(a => a.id === appId ? updated : a));
  };

  const formatDate = (date: string | Date | null | undefined) => {
    if (!date) return 'Unknown';
    const d = typeof date === 'string' ? new Date(date) : date;
    if (isNaN(d.getTime())) return 'Unknown';
    const days = Math.floor((new Date().getTime() - d.getTime()) / (1000 * 60 * 60 * 24));
    if (days === 0) return 'Today';
    if (days === 1) return 'Yesterday';
    return `${days} days ago`;
  };

  const getStatusColor = (status: string) => {
    if (status === 'approved') return '#E7F6EE';
    if (status === 'rejected') return '#FEE2E2';
    return '#FFF1D6';
  };

  const filterTabs: { key: FilterStatus; label: string }[] = [
    { key: 'all', label: 'All' },
    { key: 'pending', label: 'Pending' },
    { key: 'approved', label: 'Approved' },
    { key: 'rejected', label: 'Rejected' },
  ];

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: WAVE2_D3.canvas }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}><ScreenScrollView style={{ backgroundColor: WAVE2_D3.canvas }} contentContainerStyle={{ paddingTop: insets.top + Spacing.xl, paddingBottom: insets.bottom + Spacing.xl }}>
      <View style={styles.container}>
        <View style={styles.filterRow}>
          {filterTabs.map(tab => (
            <Pressable
              key={tab.key}
              style={[
                styles.filterPill,
                {
                  backgroundColor: filter === tab.key ? theme.primary : theme.backgroundSecondary,
                },
              ]}
              onPress={() => setFilter(tab.key)}
            >
              <ThemedText
                style={[
                  Typography.caption,
                  { color: filter === tab.key ? theme.text : theme.text, fontWeight: filter === tab.key ? '600' : '400' },
                ]}
              >
                {tab.label}
              </ThemedText>
            </Pressable>
          ))}
        </View>

        {filteredApps.length === 0 ? (
          <View style={styles.emptyState}>
            <Feather name="file-text" size={48} color={theme.textSecondary} />
            <ThemedText style={[Typography.h3, { color: theme.textSecondary, marginTop: Spacing.lg, textAlign: 'center' }]}>
              No applications
            </ThemedText>
            <ThemedText style={[Typography.body, { color: theme.textSecondary, marginTop: Spacing.sm, textAlign: 'center' }]}>
              {filter === 'all' ? 'No applications received yet' : `No ${filter} applications`}
            </ThemedText>
          </View>
        ) : (
          filteredApps.map(app => (
            <View
              key={app.id}
              style={[styles.applicationCard, { backgroundColor: theme.backgroundDefault }]}
            >
              <View style={styles.header}>
                <Image source={{ uri: app.applicantPhoto }} style={styles.avatar} />
                <View style={styles.applicantInfo}>
                  <ThemedText style={[Typography.body, { fontWeight: '600' }]}>{app.applicantName}</ThemedText>
                  <HostRenterGender renterId={app.applicantId} />
                  <ThemedText style={[Typography.caption, { color: theme.textSecondary }]}>
                    {app.propertyTitle}
                  </ThemedText>
                  <ThemedText style={[Typography.caption, { color: theme.textSecondary, marginTop: Spacing.xs }]}>
                    Applied {formatDate(app.submittedDate)}
                  </ThemedText>
                </View>
                <View style={[styles.statusBadge, { backgroundColor: getStatusColor(app.status) }]}>
                  <ThemedText style={[Typography.caption, { color: '#111111', fontWeight: '600' }]}>
                    {app.status.charAt(0).toUpperCase() + app.status.slice(1)}
                  </ThemedText>
                </View>
              </View>
              {app.message ? (
                <ThemedText style={[Typography.body, { marginTop: Spacing.lg }]} numberOfLines={3}>
                  {app.message}
                </ThemedText>
              ) : null}
              <View style={styles.notesContainer}>
                <ThemedText style={[Typography.caption, { color: theme.textSecondary, marginBottom: Spacing.xs }]}>
                  Notes
                </ThemedText>
                <TextInput
                  style={[
                    styles.notesInput,
                    {
                      backgroundColor: theme.backgroundSecondary,
                      color: theme.text,
                      borderColor: theme.border,
                    },
                  ]}
                  placeholder="Add a note about this applicant..."
                  placeholderTextColor={theme.textSecondary}
                  value={editingNotes[app.id] || ''}
                  onChangeText={(text) => setEditingNotes(prev => ({ ...prev, [app.id]: text }))}
                  onBlur={() => saveNote(app.id)}
                  multiline
                />
              </View>
              {app.status === 'pending' ? (
                <View style={styles.actions}>
                  <Pressable
                    style={[styles.actionButton, { backgroundColor: theme.success, flex: 1 }]}
                    onPress={() => updateApplicationStatus(app.id, 'approved')}
                  >
                    <Feather name="check" size={20} color="#FFFFFF" />
                    <ThemedText style={[Typography.body, { color: '#FFFFFF', marginLeft: Spacing.sm, fontWeight: '600' }]}>
                      Approve
                    </ThemedText>
                  </Pressable>
                  <Pressable
                    style={[styles.actionButton, { backgroundColor: theme.backgroundSecondary, flex: 1 }]}
                    onPress={() => updateApplicationStatus(app.id, 'rejected')}
                  >
                    <Feather name="x" size={20} color={theme.text} />
                    <ThemedText style={[Typography.body, { marginLeft: Spacing.sm, fontWeight: '600' }]}>
                      Reject
                    </ThemedText>
                  </Pressable>
                </View>
              ) : null}
            </View>
          ))
        )}
      </View>
    </ScreenScrollView></KeyboardAvoidingView>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  container: {
    padding: Spacing.lg,
  },
  filterRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
    marginBottom: Spacing.lg,
  },
  filterPill: { minHeight: 44, justifyContent: 'center',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
    borderRadius: BorderRadius.full,
  },
  applicationCard: {
    borderRadius: BorderRadius.medium,
    padding: Spacing.lg,
    marginBottom: Spacing.lg,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: 28,
    marginRight: Spacing.md,
  },
  applicantInfo: {
    flex: 1,
  },
  statusBadge: {
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: BorderRadius.small,
  },
  notesContainer: {
    marginTop: Spacing.lg,
  },
  notesInput: {
    borderWidth: 1,
    borderRadius: BorderRadius.small,
    padding: Spacing.md,
    minHeight: 60,
    fontSize: 16,
    textAlignVertical: 'top',
  },
  actions: {
    flexDirection: 'row',
    gap: Spacing.md,
    marginTop: Spacing.lg,
  },
  actionButton: { minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: Spacing.md,
    borderRadius: BorderRadius.medium,
  },
  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: Spacing.xxl * 2,
  },
});
