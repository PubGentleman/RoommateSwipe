import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, ScrollView, ActivityIndicator, Linking, Platform } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { C, Card, Button, H2, H3, Sub, WebPage } from './_shell';
import { notify } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import { startBackgroundCheck, getMyBackgroundCheck } from '../../services/backgroundCheckService';

const CHECKS: { label: string; icon: keyof typeof Feather.glyphMap }[] = [
  { label: 'Identity verification', icon: 'user-check' },
  { label: 'Eviction history (7 years)', icon: 'file-text' },
  { label: 'Criminal background (national)', icon: 'shield' },
  { label: 'Credit summary (soft pull, no impact)', icon: 'credit-card' },
];

const WHY = [
  'No more sending the same docs to every landlord',
  'Get the Verified badge — 3x more replies',
  'Powered by Checkr · SOC2 secure',
  'Results in 24–72 hours',
];

function statusLabel(s?: string): { text: string; color: string } {
  switch (s) {
    case 'clear':
    case 'completed':
      return { text: 'Verified', color: C.success };
    case 'pending':
    case 'in_progress':
      return { text: 'In progress', color: '#F59E0B' };
    case 'consider':
    case 'failed':
      return { text: 'Action needed', color: '#EF4444' };
    default:
      return { text: 'Not started', color: C.ink3 };
  }
}

export default function WebBackgroundCheckScreen() {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [badge, setBadge] = useState<any>(null);

  const load = useCallback(async () => {
    if (!user) { setLoading(false); return; }
    setLoading(true);
    try {
      const b = await getMyBackgroundCheck(user.id);
      setBadge(b);
    } catch (e: any) {
      notify(e?.message || 'Could not load status');
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => { load(); }, [load]);

  const onStart = async () => {
    if (!user) { notify('Please log in'); return; }
    setBusy(true);
    try {
      const result = await startBackgroundCheck('standard');
      const url = result?.shareableUrl;
      if (url) {
        if (Platform.OS === 'web' && typeof window !== 'undefined') {
          window.open(url, '_blank');
        } else {
          await Linking.openURL(url);
        }
        notify('Opening secure verification…');
      } else {
        notify('Background check started. We\'ll notify you when complete.');
      }
      load();
    } catch (e: any) {
      notify(e?.message || 'Could not start background check');
    } finally {
      setBusy(false);
    }
  };

  const status = statusLabel(badge?.status);
  const isVerified = badge?.status === 'clear' || badge?.status === 'completed';

  return (
    <WebPage>
      <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 24, maxWidth: 720, width: '100%', alignSelf: 'center' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Feather name="shield" size={22} color={C.ink} />
          <H2>Background check</H2>
        </View>
        <Sub>Faster lease approvals · Stand out to top hosts</Sub>

        {loading ? (
          <View style={{ padding: 48, alignItems: 'center' }}><ActivityIndicator color={C.primary} /></View>
        ) : (
          <>
            <Card style={{ marginTop: 20, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Feather name={isVerified ? 'check-circle' : 'clock'} size={20} color={status.color} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 13, color: C.ink3, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.4 }}>Your status</Text>
                <Text style={{ fontSize: 16, fontWeight: '800', color: status.color, marginTop: 2 }}>{status.text}</Text>
                {badge?.expires_at ? (
                  <Text style={{ fontSize: 12, color: C.ink3, marginTop: 2 }}>Valid until {new Date(badge.expires_at).toLocaleDateString()}</Text>
                ) : null}
              </View>
            </Card>

            <Card style={{ marginTop: 16, ...(({ backgroundImage: 'linear-gradient(135deg, #E6F9F0, #E6FAF8)' } as any)) }}>
              <Text style={{ fontSize: 13, fontWeight: '700', color: C.success, letterSpacing: 1 }}>WHY VERIFY</Text>
              <View style={{ marginTop: 8, gap: 6 }}>
                {WHY.map((t) => (
                  <View key={t} style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                    <Feather name="check" size={14} color={C.success} />
                    <Text style={{ fontSize: 14, color: C.ink2 }}>{t}</Text>
                  </View>
                ))}
              </View>
            </Card>

            <Card style={{ marginTop: 16 }}>
              <H3>What we check</H3>
              <View style={{ marginTop: 10, gap: 8 }}>
                {CHECKS.map((it) => (
                  <View key={it.label} style={{ flexDirection: 'row', gap: 12, alignItems: 'center', paddingVertical: 8 }}>
                    <Feather name={it.icon} size={18} color={C.ink3} />
                    <Text style={{ fontSize: 14, color: C.ink, flex: 1 }}>{it.label}</Text>
                  </View>
                ))}
              </View>
            </Card>

            {!isVerified ? (
              <Card style={{ marginTop: 16, alignItems: 'center' }}>
                <Text style={{ fontSize: 32, fontWeight: '900', color: C.ink }}>$29</Text>
                <Text style={{ fontSize: 12, color: C.ink3 }}>One-time · valid for 12 months</Text>
                <Button label={busy ? 'Starting…' : 'Start background check'} full onPress={onStart} disabled={busy} style={{ marginTop: 16 }} />
                <Text style={{ fontSize: 11, color: C.ink3, marginTop: 10, textAlign: 'center' }}>By continuing you authorize a soft credit pull and consumer report under the FCRA.</Text>
              </Card>
            ) : null}
          </>
        )}
      </ScrollView>
    </WebPage>
  );
}
