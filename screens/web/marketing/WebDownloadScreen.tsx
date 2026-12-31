import React, { useState } from 'react';
import { View, Text, TextInput, Platform, ActivityIndicator } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { PublicBatch3Shell } from './_publicBatch3Shell';
import { B3, B3_PHOTOS, B3Container, B3Display, B3Lead, B3Sub, B3H2, B3H3, B3Pill, B3Button, B3Card, B3Grid, B3PhotoBox, useB3Width } from './_batch3';
import { FONT_BODY } from './_shell';
import { HoneypotField, HONEYPOT_FIELD } from './_turnstile';
import { invokeEdge } from '../../../lib/invokeEdge';

/** /download — "Get the app", Redesign Batch 3 (P05). The old beta framing and the banned word are removed. */
const FEATURES = [
  { n: '01', title: 'Clear matching', body: 'Match using the budget, NYC neighborhoods, move-in date, and lifestyle answers you choose. Pi AI summary is opt-in.' },
  { n: '02', title: 'Direct host messaging', body: 'Message matches and hosts directly without paying per message or placement.' },
  { n: '03', title: 'Group formation', body: 'Team up with matches and coordinate your NYC apartment search together.' },
  { n: '04', title: 'Rooms & apartments', body: 'Browse private rooms, shared rooms, and whole units across all five NYC boroughs.' },
  { n: '05', title: 'Optional ID check', body: 'Members can confirm identity with an optional ID check. Identity only — not a background check.' },
  { n: '06', title: 'Budget clarity', body: 'Compare monthly rent, move-in timing, and commute options in one view.' },
];

type WaitlistResponse = { success?: boolean; message?: string };

export default function WebDownloadScreen() {
  if (Platform.OS !== 'web') return null;
  const navigation = useNavigation<any>();
  const { mobile } = useB3Width();
  const [email, setEmail] = useState('');
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [honeypot, setHoneypot] = useState('');

  const join = async () => {
    if (sending) return;
    setStatus(null);
    if (honeypot) {
      // Silently pretend success for bots that filled the trap field.
      setStatus({ kind: 'success', text: "You're on the list." });
      setEmail('');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setStatus({ kind: 'error', text: 'Please enter a valid email address.' });
      return;
    }
    setSending(true);
    try {
      const data = await invokeEdge<WaitlistResponse>('beta-waitlist-join', {
        email: email.trim(),
        source: 'download_page',
        [HONEYPOT_FIELD]: honeypot,
      });
      if (!data?.success) {
        setStatus({ kind: 'error', text: data?.message || 'We could not save your email. Please try again in a moment.' });
        return;
      }
      setStatus({ kind: 'success', text: data.message ?? "You're on the list." });
      setEmail('');
    } catch (err: any) {
      setStatus({ kind: 'error', text: err?.message || 'We could not save your email. Please check your connection and try again.' });
    } finally {
      setSending(false);
    }
  };

  return (
    <PublicBatch3Shell active="WebDownload">
      <B3Container>
        <View style={{ flexDirection: mobile ? 'column' : 'row', gap: 18, alignItems: mobile ? 'stretch' : 'center' }}>
          <View style={mobile ? { flexShrink: 0, gap: 16, minWidth: 0 } : { flex: 1, gap: 16, minWidth: 0 }}>
            <B3Pill label="NYC only · 18+" tone="tint" />
            <B3Display>Get the Rhome app.</B3Display>
            <B3Lead>Use Rhome on the web today from any phone or computer. Want iOS and Android download links as soon as they open? Leave your email below.</B3Lead>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
              <B3Button label="Open Rhome on web" href="/discover" onPress={() => { try { navigation.navigate('WebDiscover'); } catch { /* no-op */ } }} />
              <B3Pill label="iOS & Android · Coming soon" tone="white" style={{ height: 48, paddingHorizontal: 16 }} />
            </View>
            <B3Card style={{ padding: 18, gap: 10 }} testID="download-notify-card">
              <Text style={[{ fontSize: 15, fontWeight: '700', color: B3.ink }, FONT_BODY]}>Get notified when mobile apps open</Text>
              <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
                <TextInput
                  testID="download-email"
                  value={email}
                  onChangeText={(t) => { setEmail(t); if (status) setStatus(null); }}
                  placeholder="you@example.com"
                  placeholderTextColor={B3.ink2}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  accessibilityLabel="Email address"
                  onSubmitEditing={join}
                  style={[{ flex: 1, minWidth: 180, height: 48, borderRadius: 12, borderWidth: 1, borderColor: status?.kind === 'error' ? B3.link : B3.inputBorder, backgroundColor: B3.surface, color: B3.ink, fontSize: 16, paddingHorizontal: 14 }, FONT_BODY]}
                />
                <B3Button label={sending ? 'Sending…' : 'Notify me'} testID="download-notify" onPress={join} disabled={sending} />
              </View>
              <HoneypotField value={honeypot} onChange={setHoneypot} />
              {sending ? <ActivityIndicator size="small" color={B3.coral} style={{ alignSelf: 'flex-start' }} /> : null}
              {status ? (
                <View
                  testID={`download-status-${status.kind}`}
                  accessibilityRole={status.kind === 'error' ? 'alert' : undefined}
                  accessibilityLiveRegion="polite"
                  style={status.kind === 'success'
                    ? { flexDirection: 'row', gap: 8, alignItems: 'center', backgroundColor: B3.tint, borderRadius: 12, paddingVertical: 10, paddingHorizontal: 12 }
                    : undefined}
                >
                  {status.kind === 'success' ? <Text style={[{ fontSize: 14, fontWeight: '800', color: B3.ink }, FONT_BODY]}>✓</Text> : null}
                  <Text style={[{ flex: 1, fontSize: 14, lineHeight: 20, fontWeight: status.kind === 'error' ? '600' : '500', color: status.kind === 'error' ? B3.link : B3.ink }, FONT_BODY]}>{status.text}</Text>
                </View>
              ) : null}
              <B3Sub>We'll only email you with the App Store and Google Play links.</B3Sub>
            </B3Card>
          </View>
          <View style={mobile ? { flexShrink: 0, minWidth: 0 } : { flex: 1, minWidth: 0 }}>
            <B3PhotoBox photo={B3_PHOTOS.dinner} height={mobile ? 260 : 420} />
          </View>
        </View>

        <View style={{ gap: 16 }}>
          <B3H2>What's inside Rhome</B3H2>
          <B3Grid cols={3}>
            {FEATURES.map((f) => (
              <B3Card key={f.n} style={{ flexGrow: 1 }}>
                <B3Pill label={f.n} tone="tint" />
                <B3H3>{f.title}</B3H3>
                <B3Sub>{f.body}</B3Sub>
              </B3Card>
            ))}
          </B3Grid>
        </View>
      </B3Container>
    </PublicBatch3Shell>
  );
}
