import React, { useEffect, useState, useCallback } from 'react';
import { View, Switch } from 'react-native';
import { AdminShell, A, Card, H1, H3, Sub, Small } from './_shell';
import { getAppConfig, updateAppConfig } from '../../../services/adminService';
import { useAuth } from '../../../contexts/AuthContext';

export default function WebAdminSettingsScreen() {
  const { user } = useAuth();
  const [config, setConfig] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const rows = (await getAppConfig()) || [];
      const map: Record<string, boolean> = {};
      rows.forEach((r: any) => { map[r.key] = !!r.value; });
      setConfig(map);
    } catch { /* noop */ }
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const toggle = async (key: string, value: boolean) => {
    setConfig(prev => ({ ...prev, [key]: value }));
    try { await updateAppConfig(key, value, user?.id || ''); }
    catch (e: any) { alert(e?.message); setConfig(prev => ({ ...prev, [key]: !value })); }
  };

  const knownFlags = [
    { key: 'feature_pi_matchmaker', label: 'Pi Matchmaker', desc: 'Enable AI-powered group matchmaking' },
    { key: 'feature_swipe_v2', label: 'Swipe V2', desc: 'New swipe stack with smart reordering' },
    { key: 'feature_voice_messages', label: 'Voice messages', desc: 'Allow voice notes in chat' },
    { key: 'feature_video_chat', label: 'Video chat', desc: 'In-app video calls' },
    { key: 'feature_promo_codes', label: 'Promo codes', desc: 'User-redeemable promo codes' },
    { key: 'feature_referrals', label: 'Referral program', desc: 'Friend invite rewards' },
    { key: 'feature_affiliate', label: 'Affiliate program', desc: 'Public affiliate sign-ups' },
    { key: 'feature_community_events', label: 'Community events', desc: 'Discover & RSVP local events' },
    { key: 'maintenance_mode', label: 'Maintenance mode', desc: 'Show maintenance banner to all users' },
  ];

  const allKeys = Array.from(new Set([...knownFlags.map(f => f.key), ...Object.keys(config)]));

  return (
    <AdminShell activeKey="WebAdminSettings">
      <View style={{ maxWidth: 880, gap: 24 }}>
        <View>
          <H1>Feature flags</H1>
          <Sub style={{ marginTop: 6 }}>Toggle features without a new build</Sub>
        </View>

        {loading ? <Sub>Loading…</Sub> : (
          <Card style={{ padding: 0, overflow: 'hidden' as any }}>
            {allKeys.map(key => {
              const meta = knownFlags.find(f => f.key === key);
              const label = meta?.label || key;
              const desc = meta?.desc || 'Custom flag';
              const value = !!config[key];
              return (
                <View key={key} style={{
                  flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
                  padding: 20, borderTopWidth: 1, borderTopColor: A.lineLight,
                }}>
                  <View style={{ flex: 1, paddingRight: 16 }}>
                    <H3>{label}</H3>
                    <Sub style={{ marginTop: 2 }}>{desc}</Sub>
                    <Small style={{ marginTop: 4, fontFamily: 'monospace' as any }}>{key}</Small>
                  </View>
                  <Switch value={value} onValueChange={(v) => toggle(key, v)} trackColor={{ true: A.purple, false: A.line }} />
                </View>
              );
            })}
          </Card>
        )}
      </View>
    </AdminShell>
  );
}
