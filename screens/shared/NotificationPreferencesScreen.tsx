import MarketingUpdatesPreferences from '../../components/announcements/MarketingUpdatesPreferences';
import { WAVE2_D3 } from '../../theme/wave2D3';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import React, { useState, useEffect } from 'react';
import WebNotificationPreferencesScreen from '../web/WebNotificationPreferencesScreen';
import { View, StyleSheet, Switch, Pressable, Platform } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { ScreenScrollView } from '../../components/ScreenScrollView';
import { ThemedText } from '../../components/ThemedText';
import { useTheme } from '../../hooks/useTheme';
import { useAuth } from '../../contexts/AuthContext';
import { useNavigation } from '@react-navigation/native';
import { Spacing, BorderRadius, Typography } from '../../constants/theme';
import { getAffiliateForUser } from '../../services/affiliateService';
import { supabase } from '../../lib/supabase';
import { HOST_MATCH_ALERTS_PREF, showHostMatchAlertsPref } from '../../constants/matchingGapsFlags';
import { hostAlertsWanted } from '../../supabase/functions/_shared/matching/hostAlerts.ts';

interface PreferenceItem {
  key: string;
  label: string;
  description: string;
  icon: keyof typeof Feather.glyphMap;
}

const PREFERENCE_SECTIONS: { title: string; items: PreferenceItem[] }[] = [
  {
    title: 'Matching',
    items: [
      {
        key: 'matches',
        label: 'New Matches',
        description: 'When someone you liked also likes you back',
        icon: 'heart',
      },
      {
        key: 'superLikes',
        label: 'Super messages',
        description: 'When someone sends you a Super message',
        icon: 'star',
      },
    ],
  },
  {
    title: 'Messaging',
    items: [
      {
        key: 'messages',
        label: 'New Messages',
        description: 'When you receive a new message',
        icon: 'message-circle',
      },
    ],
  },
  {
    title: 'Groups',
    items: [
      {
        key: 'groupInvites',
        label: 'Group Invitations',
        description: 'When you are invited to join a group',
        icon: 'user-plus',
      },
      {
        key: 'groupUpdates',
        label: 'Group Updates',
        description: 'When members join or leave your groups',
        icon: 'users',
      },
    ],
  },
  {
    title: 'Properties',
    items: [
      {
        key: 'propertyUpdates',
        label: 'Property Updates',
        description: 'When saved properties change status or price',
        icon: 'home',
      },
    ],
  },
  {
    title: 'Other',
    items: [
      {
        key: 'boostReminders',
        label: 'Boost Reminders',
        description: 'Reminders when your profile boost is available',
        icon: 'trending-up',
      },
      {
        key: 'systemAlerts',
        label: 'System Alerts',
        description: 'Important account and security updates',
        icon: 'shield',
      },
    ],
  },
];

const DEFAULT_PREFERENCES = {
  matches: true,
  superLikes: true,
  messages: true,
  groupInvites: true,
  groupUpdates: true,
  propertyUpdates: true,
  boostReminders: true,
  systemAlerts: true,
  affiliateYearlySummary: true,
};

const AFFILIATE_SECTION: { title: string; items: PreferenceItem[] } = {
  title: 'Affiliate',
  items: [
    {
      key: 'affiliateYearlySummary',
      label: 'Yearly payout summary',
      description: 'A 1099-style email each January with your prior-year payouts',
      icon: 'file-text',
    },
  ],
};

export const NotificationPreferencesScreen = () => {
  if (Platform.OS === 'web') return <WebNotificationPreferencesScreen />;
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const styles = createStyles(theme);
  const { user, updateUser } = useAuth();
  const navigation = useNavigation();

  const [isAffiliate, setIsAffiliate] = useState(false);
  useEffect(() => {
    let cancelled = false;
    if (!user?.id) { setIsAffiliate(false); return; }
    (async () => {
      try {
        const aff = await getAffiliateForUser(user.id);
        if (!cancelled) setIsAffiliate(!!aff);
      } catch { /* ignore */ }
    })();
    return () => { cancelled = true; };
  }, [user?.id]);

  const isAgent = user?.hostType === 'agent' || user?.hostType === 'company';
  const AGENT_SECTION: { title: string; items: PreferenceItem[] } = {
    title: 'Agent',
    items: [
      { key: 'agentInviteResponses', label: 'Group Invite Responses', description: 'When renters accept or decline your group invites', icon: 'user-check' },
      { key: 'agentPlacementConfirmations', label: 'Move-in confirmations', description: 'When a move-in is recorded', icon: 'check-circle' },
      { key: 'agentNewRenterAlerts', label: 'New Renter Alerts', description: 'When new renters match your listing criteria', icon: 'alert-circle' },
      { key: 'agentResponseWarnings', label: 'Response Time Warnings', description: "When you haven't responded to a renter in 24+ hours", icon: 'clock' },
    ],
  };
  const showHostAlerts = showHostMatchAlertsPref(user as any);
  const HOST_ALERTS_SECTION: { title: string; items: PreferenceItem[] } = {
    title: 'Hosting',
    items: [{ ...HOST_MATCH_ALERTS_PREF, icon: 'users' }],
  };
  const allSections = [
    ...PREFERENCE_SECTIONS,
    ...(showHostAlerts ? [HOST_ALERTS_SECTION] : []),
    ...(isAgent ? [AGENT_SECTION] : []),
    ...(isAffiliate ? [AFFILIATE_SECTION] : []),
  ];

  const [preferences, setPreferences] = useState(
    { ...DEFAULT_PREFERENCES, ...user?.notificationPreferences }
  );

  useEffect(() => {
    const merged = { ...DEFAULT_PREFERENCES, ...user?.notificationPreferences };
    setPreferences(merged);
    if (!user?.notificationPreferences) {
      updateUser({ notificationPreferences: merged });
    }
  }, [user?.notificationPreferences]);

  const [saveError, setSaveError] = useState<string | null>(null);

  /** Saves to the server first; returns false (and reports the error) when Supabase rejects the write. */
  const persistPrefsToServer = async (prefs: Record<string, boolean>): Promise<boolean> => {
    if (!user?.id) return true;
    try {
      // Supabase reports failures in { error } instead of throwing.
      const { error } = await supabase
        .from('users')
        .update({ notification_preferences: prefs })
        .eq('id', user.id);
      if (error) throw error;
      setSaveError(null);
      return true;
    } catch (e: any) {
      const detail = typeof e?.message === 'string' && e.message ? ` (${e.message})` : '';
      setSaveError(`Couldn't save your notification preferences${detail}. Please try again.`);
      return false;
    }
  };

  /** Applies a change locally, then rolls it back if the server save fails. */
  const savePrefs = async (updated: typeof preferences) => {
    const previous = preferences;
    setPreferences(updated);
    const ok = await persistPrefsToServer(updated);
    if (!ok) {
      setPreferences(previous);
      return;
    }
    await updateUser({ notificationPreferences: updated });
  };

  const handleToggle = async (key: string, value: boolean) => {
    await savePrefs({ ...preferences, [key]: value });
  };

  const handleEnableAll = async () => {
    const allEnabled = { ...DEFAULT_PREFERENCES, ...(showHostAlerts ? { hostMatchAlerts: true } : {}) };
    await savePrefs(allEnabled);
  };

  const handleDisableAll = async () => {
    const allDisabled = Object.fromEntries(
      Object.keys(DEFAULT_PREFERENCES).map(k => [k, k === 'systemAlerts' ? true : false])
    ) as typeof DEFAULT_PREFERENCES & { hostMatchAlerts?: boolean };
    if (showHostAlerts) allDisabled.hostMatchAlerts = false;
    await savePrefs(allDisabled);
  };

  const allEnabled = Object.entries(preferences).every(([_, v]) => v);
  const allDisabledExceptSystem = Object.entries(preferences)
    .filter(([k]) => k !== 'systemAlerts')
    .every(([_, v]) => !v);

  return (
    <ScreenScrollView style={{ backgroundColor: WAVE2_D3.canvas }} contentContainerStyle={{ backgroundColor: theme.background, paddingTop: insets.top + 16, paddingBottom: insets.bottom + 24 }}>
      <View style={styles.container}>
        {saveError ? (
          <ThemedText testID="notification-prefs-save-error" accessibilityRole="alert" style={{ color: '#D32F2F', paddingHorizontal: 16, paddingVertical: 8 }}>{saveError}</ThemedText>
        ) : null}
        <View style={styles.header}>
          <Pressable onPress={() => navigation.goBack()} hitSlop={8} style={styles.backButton}>
            <Feather name="chevron-left" size={28} color={theme.primary} />
          </Pressable>
          <ThemedText style={Typography.h2}>Notification Preferences</ThemedText>
          <View style={{ width: 32 }} />
        </View>

        <View style={styles.quickActions}>
          <Pressable
            style={[styles.quickActionButton, { backgroundColor: theme.card }]}
            onPress={handleEnableAll}
            disabled={allEnabled}
          >
            <Feather name="bell" size={16} color={allEnabled ? theme.textSecondary : theme.primary} />
            <ThemedText style={[Typography.caption, {
              color: allEnabled ? theme.textSecondary : theme.primary,
              fontWeight: '600',
              marginLeft: Spacing.xs,
            }]}>
              Enable All
            </ThemedText>
          </Pressable>
          <Pressable
            style={[styles.quickActionButton, { backgroundColor: theme.card }]}
            onPress={handleDisableAll}
            disabled={allDisabledExceptSystem}
          >
            <Feather name="bell-off" size={16} color={allDisabledExceptSystem ? theme.textSecondary : theme.error} />
            <ThemedText style={[Typography.caption, {
              color: allDisabledExceptSystem ? theme.textSecondary : theme.error,
              fontWeight: '600',
              marginLeft: Spacing.xs,
            }]}>
              Disable All
            </ThemedText>
          </Pressable>
        </View>

        {allSections.map((section) => (
          <View key={section.title} style={styles.section}>
            <ThemedText style={[Typography.h3, styles.sectionTitle]}>
              {section.title}
            </ThemedText>
            <View style={[styles.sectionCard, { backgroundColor: theme.card }]}>
              {section.items.map((item, index) => {
                const isEnabled = item.key === 'hostMatchAlerts'
                  ? hostAlertsWanted(preferences as any)
                  : preferences[item.key as keyof typeof preferences];
                const isSystemAlert = item.key === 'systemAlerts';
                return (
                  <View key={item.key}>
                    <View style={styles.preferenceRow}>
                      <View style={[styles.iconCircle, { backgroundColor: theme.primary + '15' }]}>
                        <Feather name={item.icon} size={18} color={theme.primary} />
                      </View>
                      <View style={styles.textContainer}>
                        <ThemedText style={[Typography.body, { fontWeight: '500' }]}>
                          {item.label}
                        </ThemedText>
                        <ThemedText style={[Typography.caption, { color: theme.textSecondary, marginTop: 2 }]}>
                          {item.description}
                        </ThemedText>
                      </View>
                      <Switch
                        value={isEnabled}
                        onValueChange={(value) => handleToggle(item.key, value)}
                        trackColor={{ false: theme.backgroundTertiary, true: theme.primary + '60' }}
                        thumbColor={isEnabled ? theme.primary : theme.textSecondary}
                        disabled={isSystemAlert}
                      />
                    </View>
                    {index < section.items.length - 1 ? (
                      <View style={[styles.divider, { backgroundColor: theme.border }]} />
                    ) : null}
                  </View>
                );
              })}
            </View>
          </View>
        ))}

        <View style={styles.footer}>
          <Feather name="info" size={14} color={theme.textSecondary} />
          <ThemedText style={[Typography.caption, { color: theme.textSecondary, marginLeft: Spacing.sm, flex: 1 }]}>
            System alerts cannot be disabled as they contain important account and security information.
          </ThemedText>
        </View>
      </View>
        <MarketingUpdatesPreferences source="settings" />
    </ScreenScrollView>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  container: {
    padding: Spacing.lg,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.xl,
  },
  backButton: { minWidth: 44, minHeight: 44,
    width: 32,
  },
  quickActions: {
    flexDirection: 'row',
    gap: Spacing.md,
    marginBottom: Spacing.xl,
  },
  quickActionButton: { minHeight: 44,
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: Spacing.md,
    borderRadius: BorderRadius.medium,
  },
  section: {
    marginBottom: Spacing.xl,
  },
  sectionTitle: {
    marginBottom: Spacing.md,
    marginLeft: Spacing.sm,
  },
  sectionCard: {
    borderRadius: BorderRadius.medium,
    overflow: 'hidden',
  },
  preferenceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: Spacing.lg,
  },
  iconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: Spacing.md,
  },
  textContainer: {
    flex: 1,
    marginRight: Spacing.md,
  },
  divider: {
    height: 1,
    marginLeft: 36 + Spacing.lg + Spacing.md,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingHorizontal: Spacing.sm,
    marginBottom: Spacing.xxl,
  },
});
