import React, { useState } from 'react';
import { View, Text, TextInput, Platform, ActivityIndicator } from 'react-native';
import { MarketingShell, M, Section, Eyebrow, H1, H2, H3, H4, Lead, Btn, Card, Grid } from './_shell';
import { HoneypotField, HONEYPOT_FIELD } from './_turnstile';
import { invokeEdge } from '../../../lib/invokeEdge';
import { useNavigation } from '@react-navigation/native';

const FEATURES = [
  { emoji: '01', title: 'Clear Matching', body: 'Match using the budget, neighborhoods, move-in date, and lifestyle answers you enter. Pi chat learning is off by default.' },
  { emoji: '02', title: 'Free Host Messaging', body: 'Message matches and hosts directly without paying per message or placement.' },
  { emoji: '03', title: 'Group Formation', body: 'Form groups with your matches and coordinate apartment searches together.' },
  { emoji: '04', title: 'Rooms & Apartments', body: 'Browse rooms in shared apartments, shared rooms, and whole units with MTA commute info.' },
  { emoji: '05', title: 'Optional ID check', body: 'Members can confirm identity with an ID check (identity only). Badges show what was checked, not that a person is safe.' },
  { emoji: '06', title: 'Budget Clarity', body: 'Compare monthly rent, move-in timing, and commute minutes in one view.' },
];

type WaitlistResponse = { success?: boolean; message?: string };

export default function WebDownloadScreen() {
  if (Platform.OS !== 'web') return null;
  const navigation = useNavigation<any>();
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
    <MarketingShell active="WebDownload">
      <Section bg={M.bg2} pad={60}>
        <View style={{ alignItems: 'center' }}>
          <Eyebrow>Private Beta</Eyebrow>
          <H1 style={{ marginTop: 12, marginBottom: 16, textAlign: 'center' }}>Rhome is in private beta</H1>
          <Lead style={{ maxWidth: 600, textAlign: 'center' }}>The iOS and Android apps are not in the App Store or Google Play yet. Join the waitlist and we will email you when invites open.</Lead>
        </View>
      </Section>

      {/* Waitlist */}
      <Section bg={M.bg}>
        <View style={{ maxWidth: 520, width: '100%', marginHorizontal: 'auto' as any }}>
          <H3 style={{ textAlign: 'center', marginBottom: 12 }}>Join the waitlist</H3>
          <Text style={{ textAlign: 'center', color: M.ink2, marginBottom: 24, fontSize: 14 }}>Leave your email. We will only use it to tell you about the beta.</Text>
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            <TextInput
              value={email}
              onChangeText={setEmail}
              placeholder="you@example.com"
              placeholderTextColor={M.ink3}
              keyboardType="email-address"
              autoCapitalize="none"
              accessibilityLabel="Email address"
              style={{ flex: 1, padding: 12, borderRadius: 8, borderWidth: 1, borderColor: M.line2, backgroundColor: M.bg, fontSize: 15, color: M.ink, ...(Platform.OS === 'web' ? ({ outlineWidth: 0 } as any) : {}) }}
            />
            <Btn label={sending ? 'Joining…' : 'Join Waitlist'} onPress={join} style={{ opacity: sending ? 0.7 : 1 }} />
          </View>
          <HoneypotField value={honeypot} onChange={setHoneypot} />
          {sending ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 12 }}>
              <ActivityIndicator size="small" color={M.primary} />
              <Text style={{ color: M.ink2, fontSize: 13 }}>Saving your email…</Text>
            </View>
          ) : null}
          {status ? (
            <View
              accessibilityRole="alert"
              style={{
                marginTop: 12,
                padding: 12,
                paddingHorizontal: 16,
                borderRadius: 8,
                backgroundColor: status.kind === 'success' ? '#e8f7ee' : '#fdecec',
                borderWidth: 1,
                borderColor: status.kind === 'success' ? M.success : '#e57373',
              }}
            >
              <Text style={{ color: status.kind === 'success' ? '#1d6b3a' : '#a32020', fontSize: 14, textAlign: 'center' }}>{status.text}</Text>
            </View>
          ) : null}
          <View style={{ alignItems: 'center', marginTop: 28 }}>
            <Text style={{ color: M.ink2, fontSize: 14, marginBottom: 12 }}>Want to try Rhome now? The web version is open.</Text>
            <Btn label="Create a free account" variant="outline" onPress={() => { try { navigation.navigate('WebSignUp'); } catch {} }} />
          </View>
        </View>
      </Section>

      {/* Features */}
      <Section bg={M.bg2}>
        <View style={{ alignItems: 'center', marginBottom: 60 }}>
          <H2>What's Inside</H2>
          <Lead style={{ marginTop: 12 }}>All the features you need to find your people</Lead>
        </View>
        <Grid cols={2}>
          {FEATURES.map((f) => (
            <Card key={f.title}>
              <Text style={{ fontSize: 12, fontWeight: '700', letterSpacing: 1, color: M.primaryText, marginBottom: 8 }}>{f.emoji}</Text>
              <H4 style={{ marginBottom: 8 }}>{f.title}</H4>
              <Text style={{ color: M.ink2, lineHeight: 27 }}>{f.body}</Text>
            </Card>
          ))}
        </Grid>
      </Section>

    </MarketingShell>
  );
}
