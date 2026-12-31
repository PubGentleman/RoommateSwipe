import { B8, B8Page, B8Grid, B8Card, B8Pill, B8Text, B8Button, B8Notice, BETA_LINE } from '../../components/batch8/b8ui';
import { BETA_MODE } from '../../constants/betaConfig';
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
      return { text: 'In progress', color: '#5F6368' };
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

  const label = status.text === 'Verified' ? 'Completed' : status.text;
  return (
    <B8Page title="Verification & screening" testID="background-check-b8">
      {loading ? <ActivityIndicator color={B8.ink} /> : (
        <B8Grid>
          <B8Card title="Optional screening report" right={<B8Pill label={label} tone={isVerified ? 'ok' : 'neutral'} />} testID="background-check-status">
            <B8Text muted>You control whether to run an optional third-party identity check. It is an identity check only, not a background, criminal or credit check.</B8Text>
            {(badge?.expiresAt ?? badge?.expires_at) ? <B8Text muted>Valid until {new Date(badge.expiresAt ?? badge.expires_at).toLocaleDateString()}</B8Text> : null}
            {!isVerified ? (
              <>
                {startError ? <Text accessibilityRole="alert" style={{ color: B8.link, fontSize: 14, marginTop: 8 }}>{startError}</Text> : null}
                {BETA_MODE ? <View style={{ marginTop: 8 }}><B8Notice>{BETA_LINE}</B8Notice></View> : null}
                <B8Button label={busy ? 'Starting…' : 'Start identity check'} variant="coral" disabled={busy} onPress={onStart} testID="background-check-start" style={{ marginTop: 12, alignSelf: 'flex-start' }} />
              </>
            ) : null}
          </B8Card>
          <B8Card title="How it works">
            {CHECKS.map((it) => (
              <View key={it.label} style={{ flexDirection: 'row', gap: 12, alignItems: 'center', paddingVertical: 8 }}>
                <Feather name={it.icon} size={18} color={B8.muted} />
                <B8Text>{it.label}</B8Text>
              </View>
            ))}
            {WHY.map((t) => <B8Text key={t} muted>{t}</B8Text>)}
            {!isVerified ? <B8Text muted style={{ marginTop: 8 }}>Valid for 12 months</B8Text> : null}
          </B8Card>
        </B8Grid>
      )}
    </B8Page>
  );
}
