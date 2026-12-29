import { WAVE2_D3 } from '../../theme/wave2D3';
import { GENDER_PREFERENCES_ENABLED } from '../../constants/featureFlags';
import { RoommateGenderOptIn, genderOptInSavedFields } from '../../components/RoommateGenderOptIn';
import { GENDER_PREFERENCE_CONFIRM } from '../../constants/genderFieldCopy';
import { gateGenderPreferenceChange } from '../../utils/genderPreferenceConfirm';
import { genderPreferenceConfirmStore } from '../../utils/genderPreferenceConfirmStore';
import React, { useState, useEffect, useCallback } from 'react';
import WebPiAutoMatchSettingsScreen from '../web/WebPiAutoMatchSettingsScreen';
import { View, Text, StyleSheet, Pressable, Switch, ActivityIndicator, ScrollView, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Feather } from '@expo/vector-icons';
import { ThemedText } from '../../components/ThemedText';
import { useTheme } from '../../hooks/useTheme';
import { useAuth } from '../../contexts/AuthContext';
import { useConfirm } from '../../contexts/ConfirmContext';
import { Spacing, BorderRadius } from '../../constants/theme';
import { PiAutoGroup, GenderPreference } from '../../types/models';
import {
  isAutoMatchEnabled,
  setAutoMatchEnabled,
  getAutoMatchStats,
  getUserAutoGroups,
  updateAutoMatchPreferences,
} from '../../services/piAutoMatchService';
import { fetchMyProfileRow } from '../../lib/publicColumns';
import { normalizeRenterPlan, getRenterPlanLimits } from '../../constants/renterPlanLimits';
import { needsRoommates } from '../../utils/renterIntentUtils';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { ProfileStackParamList } from '../../navigation/ProfileStackNavigator';
import { withRenterGate } from '../../components/renterPaywall/RenterGate';

import { palette } from '../../constants/tokens';
type ScreenNavProp = NativeStackNavigationProp<ProfileStackParamList, 'PiAutoMatchSettings'>;

type AutoMatchStatusType = 'forming' | 'pending_acceptance' | 'partial' | 'ready' | 'invited' | 'claimed' | 'placed' | 'expired' | 'dissolved';

const STATUS_CONFIG: Record<string, { label: string; color: string; icon: string }> = {
  forming: { label: 'Forming', color: '#7A4B00', icon: 'loader' },
  pending_acceptance: { label: 'Pending', color: '#7A4B00', icon: 'clock' },
  partial: { label: 'Partial', color: '#7A4B00', icon: 'users' },
  ready: { label: 'Ready', color: '#166534', icon: 'check-circle' },
  invited: { label: 'Invited', color: '#C62F28', icon: 'send' },
  claimed: { label: 'Claimed', color: '#7A4B00', icon: 'home' },
  placed: { label: 'Moved in', color: '#166534', icon: 'award' },
  expired: { label: 'Expired', color: '#4B5563', icon: 'x-circle' },
  dissolved: { label: 'Dissolved', color: '#B91C1C', icon: 'slash' },
};

const ROOMMATE_COUNT_OPTIONS = [
  { value: 0, label: 'No Preference' },
  { value: 1, label: '1 Roommate' },
  { value: 2, label: '2 Roommates' },
  { value: 3, label: '3 Roommates' },
  { value: 4, label: '4+ Roommates' },
];

const BEDROOM_COUNT_OPTIONS = [
  { value: 0, label: 'No Preference' },
  { value: -1, label: 'Studio' },
  { value: 1, label: '1 Bedroom' },
  { value: 2, label: '2 Bedrooms' },
  { value: 3, label: '3 Bedrooms' },
  { value: 4, label: '4+ Bedrooms' },
];

const GENDER_PREF_OPTIONS: { value: GenderPreference; label: string }[] = [
  { value: 'any', label: 'Any' },
  { value: 'same_gender', label: 'Same Gender' },
  { value: 'male_only', label: 'Male Only' },
  { value: 'female_only', label: 'Female Only' },
];

const PiAutoMatchSettingsScreenInner = () => {
  if (Platform.OS === 'web') return <WebPiAutoMatchSettingsScreen />;
  const { theme } = useTheme();
  const styles = createStyles(theme);
  const { user } = useAuth();
  const { alert: showAlert, confirm } = useConfirm();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<ScreenNavProp>();

  const isRoommateSeeker = needsRoommates(user?.profileData?.apartment_search_type);

  const renterPlan = normalizeRenterPlan(user?.subscription?.plan);
  const planLimits = getRenterPlanLimits(renterPlan);

  const [loading, setLoading] = useState(true);
  const [enabled, setEnabled] = useState(true);
  const [toggling, setToggling] = useState(false);
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [stats, setStats] = useState<{
    totalGroups: number;
    activeGroup: PiAutoGroup | null;
    pendingInvites: number;
    lastMatchAttempt: string | null;
  } | null>(null);
  const [groups, setGroups] = useState<PiAutoGroup[]>([]);
  const [desiredRoommateCount, setDesiredRoommateCount] = useState(0);
  const [desiredBedroomCount, setDesiredBedroomCount] = useState(0);
  const [genderPreference, setGenderPreference] = useState<GenderPreference>('any');
  // Dec 24 2026: explicit opt-in toggle, OFF by default; persisted in profiles.gender_filter_opt_in.
  const [genderOptIn, setGenderOptIn] = useState<boolean>(false);

  const loadData = useCallback(async () => {
    if (!user?.id) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [isEnabled, matchStats, userGroups, profileData] = await Promise.all([
        isAutoMatchEnabled(user.id),
        getAutoMatchStats(user.id),
        getUserAutoGroups(user.id),
        // Own row only, through get_my_profile(): the roommate gender preference is a private column (draft 89).
        fetchMyProfileRow(),
      ]);
      setEnabled(isEnabled);
      setStats(matchStats);
      setGroups(userGroups);
      if (profileData.data) {
        setDesiredRoommateCount(profileData.data.desired_roommate_count ?? 0);
        setDesiredBedroomCount(profileData.data.desired_bedroom_count ?? 0);
        setGenderPreference((profileData.data.household_gender_preference as GenderPreference) ?? 'any');
        setGenderOptIn(profileData.data.gender_filter_opt_in === true);
      }
    } catch {
      setEnabled(true);
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleToggle = async (value: boolean) => {
    if (!user?.id) return;
    setToggling(true);
    setEnabled(value);
    try {
      const success = await setAutoMatchEnabled(user.id, value);
      if (!success) {
        setEnabled(!value);
        await showAlert({ title: 'Error', message: 'Could not update setting. Please try again.' });
      } else {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      }
    } catch {
      setEnabled(!value);
    } finally {
      setToggling(false);
    }
  };

  const saveGenderOptIn = async (saved: { household_gender_preference: string; gender_filter_opt_in: boolean }) => {
    if (!user?.id) return;
    setSavingPrefs(true);
    try {
      const success = await updateAutoMatchPreferences(user.id, saved);
      if (!success) await showAlert({ title: 'Error', message: 'Could not save preference.' });
    } catch {
      await showAlert({ title: 'Error', message: 'Could not save preference.' });
    } finally {
      setSavingPrefs(false);
    }
  };

  const savePreference = async (field: string, value: number | string) => {
    if (!user?.id) return;
    setSavingPrefs(true);
    try {
      const success = await updateAutoMatchPreferences(user.id, { [field]: value });
      if (success) {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      } else {
        await showAlert({ title: 'Error', message: 'Could not save preference.' });
      }
    } catch {
      await showAlert({ title: 'Error', message: 'Could not save preference.' });
    } finally {
      setSavingPrefs(false);
    }
  };

  const handleRoommateCountChange = (value: number) => {
    setDesiredRoommateCount(value);
    savePreference('desired_roommate_count', value);
  };

  const handleBedroomCountChange = (value: number) => {
    setDesiredBedroomCount(value);
    savePreference('desired_bedroom_count', value);
  };

  const handleGenderPrefChange = async (value: GenderPreference) => {
    // One-time explainer the first time a preference is turned on; it is not saved until they confirm.
    const ok = await gateGenderPreferenceChange({ prev: genderPreference, next: value, userId: user?.id, store: genderPreferenceConfirmStore, ask: () => confirm({ ...GENDER_PREFERENCE_CONFIRM }) });
    if (!ok) return;
    setGenderPreference(value);
    savePreference('household_gender_preference', value);
  };

  const formatDate = (dateStr: string | null) => {
    if (!dateStr) return 'Never';
    try {
      return new Date(dateStr).toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      });
    } catch {
      return 'Unknown';
    }
  };

  const getStatusConfig = (status: string) => {
    return STATUS_CONFIG[status] ?? { label: status, color: '#4B5563', icon: 'help-circle' };
  };

  const getOverallStatus = (): { text: string; color: string; icon: string } => {
    if (!enabled) return { text: 'Not active', color: '#4B5563', icon: 'pause-circle' };
    if (stats?.pendingInvites && stats.pendingInvites > 0) {
      return { text: 'Pi found a match!', color: '#166534', icon: 'check-circle' };
    }
    if (stats?.activeGroup) {
      return { text: 'Pi is searching...', color: '#C62F28', icon: 'loader' };
    }
    return { text: 'Pi is searching...', color: '#111111', icon: 'search' };
  };

  if (loading) {
    return (
      <View style={[styles.container, { backgroundColor: WAVE2_D3.canvas, paddingTop: insets.top }]}>
        <View style={styles.header}>
          <Pressable onPress={() => navigation.goBack()} hitSlop={8}>
            <Feather name="chevron-left" size={28} color={theme.text} />
          </Pressable>
          <ThemedText style={styles.headerTitle}>Pi Auto-Match</ThemedText>
          <View style={{ width: 28 }} />
        </View>
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={theme.primary} />
        </View>
      </View>
    );
  }

  const overallStatus = getOverallStatus();

  if (!isRoommateSeeker) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.background, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 40 }}>
        <View style={{ paddingTop: insets.top }}>
          <Text style={{ fontSize: 18, fontWeight: '700', color: theme.text, textAlign: 'center', marginBottom: 8 }}>
            Not in roommate mode
          </Text>
          <Text style={{ fontSize: 14, color: theme.textSecondary, textAlign: 'center', lineHeight: 20, marginBottom: 24 }}>
            Pi Auto-Match is only available when you're looking for roommates. Update your search intent in Settings.
          </Text>
          <Pressable
            onPress={() => navigation.goBack()}
            style={{ backgroundColor: '#FF5A4A', borderRadius: 12, paddingVertical: 12, paddingHorizontal: 24, alignSelf: 'center' }}
          >
            <Text style={{ color: '#111111', fontSize: 15, fontWeight: '600' }}>Go Back</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: WAVE2_D3.canvas, paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Pressable onPress={() => navigation.goBack()} hitSlop={8}>
          <Feather name="chevron-left" size={28} color={theme.text} />
        </Pressable>
        <ThemedText style={styles.headerTitle}>Pi Auto-Match</ThemedText>
        <View style={{ width: 28 }} />
      </View>

      <ScrollView
        style={styles.scrollContent}
        contentContainerStyle={[styles.scrollInner, { paddingBottom: insets.bottom + 40 }]}
        showsVerticalScrollIndicator={false}
      >
        <LinearGradient
          colors={['#FFF1EF', '#FFF1EF']}
          style={styles.heroCard}
        >
          <View style={styles.piIconWrapper}>
            <Text style={styles.piIcon}>π</Text>
          </View>
          <ThemedText style={styles.heroTitle}>Pi Auto-Match</ThemedText>
          <ThemedText style={styles.heroSubtitle}>
            Let Pi automatically find and group you with compatible roommates based on your profile and preferences.
          </ThemedText>
        </LinearGradient>

        <View style={[styles.statusIndicator, { backgroundColor: overallStatus.color + '15', borderColor: overallStatus.color + '40' }]}>
          <Feather name={overallStatus.icon as React.ComponentProps<typeof Feather>['name']} size={16} color={overallStatus.color} />
          <Text style={[styles.statusIndicatorText, { color: overallStatus.color }]}>
            {overallStatus.text}
          </Text>
          {savingPrefs ? (
            <ActivityIndicator size="small" color={theme.primary} />
          ) : null}
        </View>

        <View style={[styles.settingCard, { backgroundColor: theme.card }]}>
          <View style={styles.settingRow}>
            <View style={styles.settingInfo}>
              <ThemedText style={styles.settingLabel}>Enable Auto-Match</ThemedText>
              <ThemedText style={[styles.settingDesc, { color: theme.textSecondary }]}>
                Pi will scan for compatible roommates and invite you to groups automatically
              </ThemedText>
            </View>
            <Switch
              value={enabled}
              onValueChange={handleToggle}
              disabled={toggling}
              trackColor={{ false: '#E4E6EB', true: '#FF5A4A' }}
              thumbColor={enabled ? palette.white : '#FFFFFF'}
            />
          </View>
        </View>

        <View style={[styles.prefsCard, { backgroundColor: theme.card }]}>
          <View style={styles.prefsHeader}>
            <Feather name="sliders" size={16} color={theme.primary} />
            <ThemedText style={styles.prefsTitle}>Matching Preferences</ThemedText>
          </View>

          <View style={styles.prefSection}>
            <ThemedText style={[styles.prefLabel, { color: theme.textSecondary }]}>
              Desired Roommates
            </ThemedText>
            <View style={styles.optionsRow}>
              {ROOMMATE_COUNT_OPTIONS.map(opt => (
                <Pressable
                  key={opt.value}
                  style={[
                    styles.optionChip,
                    { borderColor: desiredRoommateCount === opt.value ? theme.primary : theme.border },
                    desiredRoommateCount === opt.value ? { backgroundColor: theme.primary + '20' } : null,
                  ]}
                  onPress={() => handleRoommateCountChange(opt.value)}
                >
                  <Text style={[
                    styles.optionChipText,
                    { color: desiredRoommateCount === opt.value ? theme.primary : theme.textSecondary },
                  ]}>
                    {opt.label}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>

          <View style={styles.prefSection}>
            <ThemedText style={[styles.prefLabel, { color: theme.textSecondary }]}>
              Desired Bedrooms
            </ThemedText>
            <View style={styles.optionsRow}>
              {BEDROOM_COUNT_OPTIONS.map(opt => (
                <Pressable
                  key={opt.value}
                  style={[
                    styles.optionChip,
                    { borderColor: desiredBedroomCount === opt.value ? theme.primary : theme.border },
                    desiredBedroomCount === opt.value ? { backgroundColor: theme.primary + '20' } : null,
                  ]}
                  onPress={() => handleBedroomCountChange(opt.value)}
                >
                  <Text style={[
                    styles.optionChipText,
                    { color: desiredBedroomCount === opt.value ? theme.primary : theme.textSecondary },
                  ]}>
                    {opt.label}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>

          {GENDER_PREFERENCES_ENABLED ? (
          <View style={styles.prefSection}>
            <RoommateGenderOptIn
              value={{ optedIn: genderOptIn, preference: genderPreference }}
              onChange={(next) => {
                setGenderOptIn(next.optedIn);
                setGenderPreference(next.preference as GenderPreference);
                const saved = genderOptInSavedFields({ optedIn: next.optedIn, preference: next.preference });
                void saveGenderOptIn(saved);
              }}
              userId={user?.id}
              ask={(o) => confirm(o)}
              colors={{ ink: theme.text, muted: theme.textSecondary, primary: theme.primary, border: theme.border }}
            />
          </View>
          ) : null}
        </View>

        <View style={[styles.planCard, { backgroundColor: theme.card }]}>
          <View style={styles.planHeader}>
            <Feather name="zap" size={16} color={theme.primary} />
            <ThemedText style={styles.planTitle}>Your Plan: {planLimits.label}</ThemedText>
          </View>
          <View style={styles.planDetails}>
            <View style={styles.planRow}>
              <ThemedText style={[styles.planLabel, { color: theme.textSecondary }]}>
                Max pending groups
              </ThemedText>
              <ThemedText style={styles.planValue}>
                {planLimits.maxPendingAutoGroups}
              </ThemedText>
            </View>
            <View style={styles.planRow}>
              <ThemedText style={[styles.planLabel, { color: theme.textSecondary }]}>
                Match priority
              </ThemedText>
              <ThemedText style={[styles.planValue, { color: theme.primary }]}>
                {planLimits.autoMatchPriority === 'highest'
                  ? 'Highest'
                  : planLimits.autoMatchPriority === 'priority'
                  ? 'Priority'
                  : 'Standard'}
              </ThemedText>
            </View>
            <View style={styles.planRow}>
              <ThemedText style={[styles.planLabel, { color: theme.textSecondary }]}>
                Pi messages/day
              </ThemedText>
              <ThemedText style={styles.planValue}>
                {planLimits.piMessagesPerDay === -1 ? 'Unlimited' : String(planLimits.piMessagesPerDay)}
              </ThemedText>
            </View>
          </View>
          {renterPlan === 'free' ? (
            <Pressable
              style={[styles.upgradeBtn, { backgroundColor: '#FF5A4A' }]}
              onPress={() => (navigation as NativeStackNavigationProp<ProfileStackParamList>).navigate('Plans')}
            >
              <Feather name="arrow-up-circle" size={16} color="#111111" />
              <Text style={styles.upgradeBtnText}>Upgrade for priority matching</Text>
            </Pressable>
          ) : null}
        </View>

        {stats ? (
          <View style={[styles.statsCard, { backgroundColor: theme.card }]}>
            <View style={styles.sectionHeader}>
              <Feather name="bar-chart-2" size={16} color={theme.primary} />
              <ThemedText style={styles.sectionTitle}>Activity</ThemedText>
            </View>
            <View style={styles.statsGrid}>
              <View style={styles.statItem}>
                <ThemedText style={styles.statNumber}>{stats.totalGroups}</ThemedText>
                <ThemedText style={[styles.statLabel, { color: theme.textSecondary }]}>
                  Total Groups
                </ThemedText>
              </View>
              <View style={styles.statItem}>
                <ThemedText style={styles.statNumber}>{stats.pendingInvites}</ThemedText>
                <ThemedText style={[styles.statLabel, { color: theme.textSecondary }]}>
                  Pending
                </ThemedText>
              </View>
              <View style={styles.statItem}>
                <ThemedText style={[styles.statNumber, { fontSize: 14 }]}>
                  {formatDate(stats.lastMatchAttempt)}
                </ThemedText>
                <ThemedText style={[styles.statLabel, { color: theme.textSecondary }]}>
                  Last Match
                </ThemedText>
              </View>
            </View>
          </View>
        ) : null}

        {groups.length > 0 ? (
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Feather name="layers" size={16} color={theme.primary} />
              <ThemedText style={styles.sectionTitle}>Your Pi Groups</ThemedText>
            </View>
            {groups.map(group => {
              const statusConf = getStatusConfig(group.status);
              return (
                <View
                  key={group.id}
                  style={[styles.groupCard, { backgroundColor: theme.card }]}
                >
                  <View style={styles.groupHeader}>
                    <View style={[styles.statusBadge, { backgroundColor: statusConf.color + '20' }]}>
                      <Feather name={statusConf.icon as React.ComponentProps<typeof Feather>['name']} size={12} color={statusConf.color} />
                      <Text style={[styles.statusText, { color: statusConf.color }]}>
                        {statusConf.label}
                      </Text>
                    </View>
                    <ThemedText style={[styles.groupDate, { color: theme.textSecondary }]}>
                      {formatDate(group.created_at)}
                    </ThemedText>
                  </View>
                  <View style={styles.groupDetails}>
                    <View style={styles.groupDetailRow}>
                      <Feather name="users" size={14} color={theme.textSecondary} />
                      <ThemedText style={[styles.groupDetailText, { color: theme.textSecondary }]}>
                        {group.max_members} {group.max_members === 1 ? 'member' : 'members'} max
                      </ThemedText>
                    </View>
                    {group.city ? (
                      <View style={styles.groupDetailRow}>
                        <Feather name="map-pin" size={14} color={theme.textSecondary} />
                        <ThemedText style={[styles.groupDetailText, { color: theme.textSecondary }]}>
                          {group.city}
                        </ThemedText>
                      </View>
                    ) : null}
                  </View>
                </View>
              );
            })}
          </View>
        ) : null}

        <View style={styles.infoSection}>
          <Feather name="info" size={14} color={theme.textSecondary} />
          <ThemedText style={[styles.infoText, { color: theme.textSecondary }]}>
            Pi runs periodically to assemble groups. You will receive a notification when a match is found. Invites expire after 48 hours if not accepted.
          </ThemedText>
        </View>
      </ScrollView>
    </View>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.md,
    paddingVertical: 12,
  },
  headerTitle: { fontSize: 17, fontWeight: '600' },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scrollContent: { flex: 1 },
  scrollInner: { paddingHorizontal: Spacing.md },
  heroCard: {
    borderRadius: 16, borderWidth: 1, borderColor: '#FF5A4A',
    padding: 24,
    alignItems: 'center',
    marginBottom: 12,
  },
  piIconWrapper: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#FFE9E6', borderWidth: 1, borderColor: '#FF5A4A',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  piIcon: { fontSize: 28, fontWeight: '700', color: '#C62F28' },
  heroTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: '#111111',
    textAlign: 'center',
    marginBottom: 8,
  },
  heroSubtitle: {
    fontSize: 14,
    color: '#4B5563',
    textAlign: 'center',
    lineHeight: 20,
  },
  statusIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    marginBottom: 16,
  },
  statusIndicatorText: { fontSize: 14, fontWeight: '600', flex: 1 },
  settingCard: {
    borderRadius: BorderRadius.md,
    padding: 16,
    marginBottom: 16,
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  settingInfo: { flex: 1, marginRight: 12 },
  settingLabel: { fontSize: 16, fontWeight: '600', marginBottom: 4 },
  settingDesc: { fontSize: 14, lineHeight: 18 },
  prefsCard: {
    borderRadius: BorderRadius.md,
    padding: 16,
    marginBottom: 16,
  },
  prefsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 16,
  },
  prefsTitle: { fontSize: 16, fontWeight: '600' },
  prefSection: { marginBottom: 16 },
  prefLabel: { fontSize: 14, fontWeight: '500', marginBottom: 8 },
  optionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  optionChip: { minHeight: 44, justifyContent: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  optionChipText: { fontSize: 14, fontWeight: '500' },
  planCard: {
    borderRadius: BorderRadius.md,
    padding: 16,
    marginBottom: 16,
  },
  planHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
  },
  planTitle: { fontSize: 15, fontWeight: '600' },
  planDetails: { gap: 8 },
  planRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  planLabel: { fontSize: 14 },
  planValue: { fontSize: 14, fontWeight: '600' },
  upgradeBtn: { minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    borderRadius: BorderRadius.md,
    marginTop: 14,
  },
  upgradeBtnText: { color: '#111111', fontSize: 14, fontWeight: '600' },
  statsCard: {
    borderRadius: BorderRadius.md,
    padding: 16,
    marginBottom: 16,
  },
  statsGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  statItem: { alignItems: 'center', flex: 1 },
  statNumber: { fontSize: 20, fontWeight: '700' },
  statLabel: { fontSize: 14, marginTop: 4 },
  section: { marginBottom: 16 },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
  },
  sectionTitle: { fontSize: 16, fontWeight: '600' },
  groupCard: {
    borderRadius: BorderRadius.md,
    padding: 14,
    marginBottom: 8,
  },
  groupHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
  },
  statusText: { fontSize: 14, fontWeight: '600' },
  groupDate: { fontSize: 14 },
  groupDetails: { gap: 6 },
  groupDetailRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  groupDetailText: { fontSize: 14 },
  infoSection: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    paddingHorizontal: 4,
    marginTop: 8,
    marginBottom: 20,
  },
  infoText: { fontSize: 14, lineHeight: 18, flex: 1 },
});

/** Paid renter plans: 'pi' gate (lock); unchanged while RENTER_PAYWALL_ENABLED is OFF. */
export const PiAutoMatchSettingsScreen = withRenterGate(PiAutoMatchSettingsScreenInner, 'pi', 'lock');
