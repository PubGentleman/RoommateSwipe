import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, ScrollView, ActivityIndicator, Linking, Platform } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { C, Card, Button, H2, H3, Sub, WebPage } from './_shell';
import { notify } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import { startBackgroundCheck, getMyBackgroundCheck } from '../../services/backgroundCheckService';
import { ID_VERIFIED_BADGE_LABEL } from '../../constants/verification';

// Legal A3: the flow is Plaid Identity Verification ONLY. The page previously advertised
// eviction, criminal and credit checks, "Checkr", "$29" and an FCRA consumer-report
// authorization — none of which the backend does. Copy now matches what actually runs.
const CHECKS: { label: string; icon: keyof typeof Feather.glyphMap }[] = [
  { label: 'Government ID check', icon: 'user-check' },
  { label: 'Selfie match', icon: 'camera' },
];

const WHY = [
  `Shows "${ID_VERIFIED_BADGE_LABEL}" on your profile`,
  'Not a background, criminal, eviction or credit check',
  'Government ID and selfie check',
];

function statusLabel(s?: string): { text: string; color: string } {
  switch (s) {
    case 'approved':
    case 'clear':
    case 'completed':
      return { text: 'Verified', color: C.success };
    case 'pending':
    case 'processing':
    case 'in_progress':
      return { text: 'In progress', color: '#F59E0B' };
    case 'declined':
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
  const [startError, setStartError] = useState<string | null>(null);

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
    setStartError(null);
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
        notify('ID check started. We\'ll notify you when it\'s done.');
      }
      load();
    } catch (e: any) {
      const msg = e?.message || 'ID verification is temporarily unavailable. Please try again later.';
      setStartError(msg);
      notify(msg);
    } finally {
      setBusy(false);
    }
  };

  const status = statusLabel(badge?.status);
  // Bug fix: the service returns 'approved', which never matched 'clear'/'completed'.
  const isVerified = badge?.status === 'approved' || badge?.status === 'clear' || badge?.status === 'completed';

  return (
    <WebPage>
      <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 24, maxWidth: 720, width: '100%', alignSelf: 'center' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Feather name="shield" size={22} color={C.ink} />
          <H2>Verify your ID</H2>
        </View>
        <Sub>Identity only — not a background, criminal or credit check</Sub>

        {loading ? (
          <View style={{ padding: 48, alignItems: 'center' }}><ActivityIndicator color={C.primary} /></View>
        ) : (
          <>
            <Card style={{ marginTop: 20, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Feather name={isVerified ? 'check-circle' : 'clock'} size={20} color={status.color} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 13, color: C.ink3, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.4 }}>Your status</Text>
                <Text style={{ fontSize: 16, fontWeight: '800', color: status.color, marginTop: 2 }}>{status.text}</Text>
                {(badge?.expiresAt ?? badge?.expires_at) ? (
                  <Text style={{ fontSize: 12, color: C.ink3, marginTop: 2 }}>Valid until {new Date(badge.expiresAt ?? badge.expires_at).toLocaleDateString()}</Text>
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
              <H3>What this checks</H3>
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
                <Text style={{ fontSize: 12, color: C.ink3 }}>Valid for 12 months</Text>
                {startError ? (
                  <View accessibilityRole="alert" style={{ marginTop: 12, width: '100%', padding: 10, borderRadius: 8, backgroundColor: 'rgba(239,68,68,0.10)', borderWidth: 1, borderColor: 'rgba(239,68,68,0.35)' }}>
                    <Text style={{ color: '#DC2626', fontSize: 13, fontWeight: '600', textAlign: 'center' }}>{startError}</Text>
                  </View>
                ) : null}
                <Button label={busy ? 'Starting…' : 'Start ID check'} full onPress={onStart} disabled={busy} style={{ marginTop: 16 }} />
                <Text style={{ fontSize: 11, color: C.ink3, marginTop: 10, textAlign: 'center' }}>We check your government ID and a selfie. We don't run criminal, eviction or credit checks.</Text>
              </Card>
            ) : null}
          </>
        )}
      </ScrollView>
    </WebPage>
  );
}


