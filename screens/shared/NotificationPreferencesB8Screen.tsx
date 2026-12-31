import MarketingUpdatesPreferences from '../../components/announcements/MarketingUpdatesPreferences';
import React, { useState, useEffect } from 'react';
import { View } from 'react-native';
import { useAuth } from '../../contexts/AuthContext';
import { getAffiliateForUser } from '../../services/affiliateService';
import { supabase } from '../../lib/supabase';
import { HOST_MATCH_ALERTS_PREF, showHostMatchAlertsPref } from '../../constants/matchingGapsFlags';
import { hostAlertsWanted } from '../../supabase/functions/_shared/matching/hostAlerts.ts';
import { B8Page, B8Card, B8ToggleRow, B8Text } from '../../components/batch8/b8ui';

type Item = { key: string; label: string; description?: string };

// S04 groups. Each group toggles its underlying stored keys together, so existing enforcement keeps working.
const GROUPS: { id: string; title: string; sub: string; keys: string[] }[] = [
  { id: 'matches', title: 'Matches & messages', sub: 'New mutual matches and chat replies', keys: ['matches', 'superLikes', 'messages'] },
  { id: 'groups', title: 'Group invites & votes', sub: 'Invitations, join requests, and Pi replacement votes', keys: ['groupInvites', 'groupUpdates'] },
  { id: 'saved', title: 'Saved search alerts', sub: 'New NYC listings matching your saved filters', keys: ['propertyUpdates'] },
];

const DEFAULTS: Record<string, boolean> = {
  matches: true, superLikes: true, messages: true, groupInvites: true, groupUpdates: true,
  propertyUpdates: true, boostReminders: true, systemAlerts: true, affiliateYearlySummary: true,
};

const AGENT_ITEMS: Item[] = [
  { key: 'agentInviteResponses', label: 'Group invite responses', description: 'When renters accept or decline your group invites' },
  { key: 'agentPlacementConfirmations', label: 'Move-in confirmations', description: 'When a move-in is recorded' },
  { key: 'agentNewRenterAlerts', label: 'New renter alerts', description: 'When new renters match your listing criteria' },
  { key: 'agentResponseWarnings', label: 'Response time warnings', description: "When you haven't responded to a renter in 24+ hours" },
];

/** S04 Notification preferences. Shared by web and native, renter and host. */
export default function NotificationPreferencesB8Screen() {
  const { user, updateUser } = useAuth() as any;
  const [prefs, setPrefs] = useState<Record<string, boolean>>({ ...DEFAULTS, ...(user?.notificationPreferences as any) });
  const [isAffiliate, setIsAffiliate] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    setPrefs({ ...DEFAULTS, ...(user?.notificationPreferences as any) });
  }, [user?.notificationPreferences]);

  useEffect(() => {
    let cancelled = false;
    if (!user?.id) { setIsAffiliate(false); return; }
    getAffiliateForUser(user.id).then((aff: any) => { if (!cancelled) setIsAffiliate(!!aff); }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [user?.id]);

  const save = async (updated: Record<string, boolean>) => {
    const previous = prefs;
    setPrefs(updated);
    if (user?.id) {
      try {
        const { error } = await supabase.from('users').update({ notification_preferences: updated }).eq('id', user.id);
        if (error) throw error;
        setSaveError(null);
      } catch (e: any) {
        const detail = typeof e?.message === 'string' && e.message ? ' (' + e.message + ')' : '';
        setSaveError("Couldn't save your notification preferences" + detail + ". Please try again.");
        setPrefs(previous);
        return;
      }
    }
    await updateUser({ notificationPreferences: updated });
  };

  const isAgent = user?.hostType === 'agent' || user?.hostType === 'company';
  const extras: Item[] = [
    ...(showHostMatchAlertsPref(user as any) ? [{ ...(HOST_MATCH_ALERTS_PREF as any) }] : []),
    ...(isAgent ? AGENT_ITEMS : []),
    ...(isAffiliate ? [{ key: 'affiliateYearlySummary', label: 'Yearly payout summary', description: 'A 1099-style email each January with your prior-year payouts' }] : []),
    { key: 'boostReminders', label: 'Boost reminders', description: 'Reminders when your profile boost is available' },
  ];

  return (
    <B8Page title="Notification preferences" testID="notification-preferences">
      {saveError ? <B8Text testID="notification-prefs-save-error" style={{ color: '#B91C1C', fontWeight: '600' }}>{saveError}</B8Text> : null}
      <B8Card title="Notification preferences" testID="notification-preferences-card">
        {GROUPS.map((g) => (
          <B8ToggleRow
            key={g.id}
            title={g.title}
            sub={g.sub}
            value={g.keys.every((k) => prefs[k] ?? true)}
            onChange={(v) => { const next = { ...prefs }; g.keys.forEach((k) => { next[k] = v; }); void save(next); }}
            testID={'notif-pref-group-' + g.id}
          />
        ))}
        <B8ToggleRow
          title="Product announcements"
          sub="Occasional Rhome updates and NYC tips"
          value={prefs.productAnnouncements ?? true}
          onChange={(v) => { void save({ ...prefs, productAnnouncements: v }); }}
          testID="notif-pref-productAnnouncements"
          last
        />
      </B8Card>
      <B8Card title="More notifications" testID="notification-preferences-more">
        {extras.map((it) => {
          const val = it.key === 'hostMatchAlerts' ? hostAlertsWanted(prefs) : (prefs[it.key] ?? true);
          return <B8ToggleRow key={it.key} title={it.label} sub={it.description} value={val} onChange={(v) => { void save({ ...prefs, [it.key]: v }); }} testID={'notif-pref-' + it.key} />;
        })}
        <B8ToggleRow title="System alerts" sub="Important account and security updates" value={true} onChange={() => undefined} disabled testID="notif-pref-systemAlerts" last />
        <B8Text muted>System alerts cannot be disabled as they contain important account and security information.</B8Text>
      </B8Card>
      <View><MarketingUpdatesPreferences source="settings" /></View>
    </B8Page>
  );
}
