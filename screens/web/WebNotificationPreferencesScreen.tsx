import MarketingUpdatesPreferences from '../../components/announcements/MarketingUpdatesPreferences';
import { WAVE2_D3 } from '../../theme/wave2D3';
import React, { useState, useEffect } from 'react';
import { View, Text, ScrollView, StyleSheet, Switch } from 'react-native';
import { C, Card, H2, H3, Sub, WebPage } from './_shell';
import { useAuth } from '../../contexts/AuthContext';
import { getAffiliateForUser } from '../../services/affiliateService';
import { supabase } from '../../lib/supabase';
import { HOST_MATCH_ALERTS_PREF, showHostMatchAlertsPref } from '../../constants/matchingGapsFlags';
import { hostAlertsWanted } from '../../supabase/functions/_shared/matching/hostAlerts.ts';

const HOST_ALERTS_SECTION: { title: string; items: PreferenceItem[] } = {
  title: 'Hosting',
  items: [{ ...HOST_MATCH_ALERTS_PREF }],
};

interface PreferenceItem {
  key: string;
  label: string;
  description?: string;
}

const PREFERENCE_SECTIONS: { title: string; items: PreferenceItem[] }[] = [
  {
    title: 'Matching',
    items: [
      { key: 'matches', label: 'New Matches', description: 'When someone you liked also likes you back' },
      { key: 'superLikes', label: 'Super messages', description: 'When someone sends you a Super message' },
    ],
  },
  {
    title: 'Messaging',
    items: [
      { key: 'messages', label: 'New Messages', description: 'When you receive a new message' },
    ],
  },
  {
    title: 'Groups',
    items: [
      { key: 'groupInvites', label: 'Group Invitations', description: 'When you are invited to join a group' },
      { key: 'groupUpdates', label: 'Group Updates', description: 'When members join or leave your groups' },
    ],
  },
  {
    title: 'Properties',
    items: [
      { key: 'propertyUpdates', label: 'Property Updates', description: 'When saved properties change status or price' },
    ],
  },
  {
    title: 'Other',
    items: [
      { key: 'boostReminders', label: 'Boost Reminders', description: 'Reminders when your profile boost is available' },
      { key: 'systemAlerts', label: 'System Alerts', description: 'Important account and security updates' },
    ],
  },
];

const AGENT_SECTION: { title: string; items: PreferenceItem[] } = {
  title: 'Agent',
  items: [
    { key: 'agentInviteResponses', label: 'Group Invite Responses', description: 'When renters accept or decline your group invites' },
    { key: 'agentPlacementConfirmations', label: 'Move-in confirmations', description: 'When a move-in is recorded' },
    { key: 'agentNewRenterAlerts', label: 'New Renter Alerts', description: 'When new renters match your listing criteria' },
    { key: 'agentResponseWarnings', label: 'Response Time Warnings', description: "When you haven't responded to a renter in 24+ hours" },
  ],
};

const AFFILIATE_SECTION: { title: string; items: PreferenceItem[] } = {
  title: 'Affiliate',
  items: [
    { key: 'affiliateYearlySummary', label: 'Yearly payout summary', description: 'A 1099-style email each January with your prior-year payouts' },
  ],
};

const DEFAULT_PREFERENCES: Record<string, boolean> = {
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

export default function WebNotificationPreferencesScreen() {
  const { user, updateUser } = useAuth();

  const [preferences, setPreferences] = useState<Record<string, boolean>>({
    ...DEFAULT_PREFERENCES,
    ...(user?.notificationPreferences as Record<string, boolean> | undefined),
  });

  useEffect(() => {
    const merged = { ...DEFAULT_PREFERENCES, ...(user?.notificationPreferences as Record<string, boolean> | undefined) };
    setPreferences(merged);
    if (user && !user.notificationPreferences) {
      updateUser({ notificationPreferences: merged });
    }
  }, [user?.notificationPreferences]);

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

  const allSections = [
    ...PREFERENCE_SECTIONS,
    ...(showHostMatchAlertsPref(user as any) ? [HOST_ALERTS_SECTION] : []),
    ...(isAgent ? [AGENT_SECTION] : []),
    ...(isAffiliate ? [AFFILIATE_SECTION] : []),
  ];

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

  return (
    <WebPage bg={WAVE2_D3.canvas}>
      <ScrollView style={{ flex: 1, backgroundColor: WAVE2_D3.canvas }} contentContainerStyle={{ padding: 24, maxWidth: 720, width: '100%', alignSelf: 'center' }}>
        <H2>Notifications</H2>
        <Sub>Choose what you want to hear about</Sub>
        {saveError ? (
          <Text testID="notification-prefs-save-error" accessibilityRole="alert" style={{ color: '#B91C1C', marginTop: 8, fontWeight: '600' }}>{saveError}</Text>
        ) : null}

        <View style={{ marginTop: 20, gap: 16 }}>
          {allSections.map((sec) => (
            <Card key={sec.title}>
              <H3>{sec.title}</H3>
              {sec.items.map((it) => {
                const isEnabled = it.key === 'hostMatchAlerts' ? hostAlertsWanted(preferences) : (preferences[it.key] ?? true);
                const isSystemAlert = it.key === 'systemAlerts';
                return (
                  <View key={it.key} style={s.row}>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 14, color: C.ink, fontWeight: '500' }}>{it.label}</Text>
                      {it.description ? (
                        <Text style={{ fontSize: 14, color: C.ink3, marginTop: 2 }}>{it.description}</Text>
                      ) : null}
                    </View>
                    <Switch
                      value={isEnabled}
                      onValueChange={(v) => handleToggle(it.key, v)}
                      testID={'notif-pref-' + it.key}
                      disabled={isSystemAlert}
                    />
                  </View>
                );
              })}
            </Card>
          ))}

          <Text style={{ fontSize: 14, color: C.ink3, paddingHorizontal: 4 }}>
            System alerts cannot be disabled as they contain important account and security information.
          </Text>
        </View>
        <MarketingUpdatesPreferences source="settings" />
      </ScrollView>
    </WebPage>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: C.lineLight },
});
