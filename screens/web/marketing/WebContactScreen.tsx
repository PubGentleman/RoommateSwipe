import React, { useState } from 'react';
import { View, Text, TextInput, Platform, Pressable, ActivityIndicator } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { MarketingShell, M, Section, Eyebrow, H1, H2, H4, Lead, Btn, Card, Grid, Row } from './_shell';
import { HoneypotField, HONEYPOT_FIELD } from './_turnstile';
import { invokeEdge } from '../../../lib/invokeEdge';
import { CONTACT_EMAIL } from '../../../constants/siteConfig';

const QUICK = [
  { emoji: '🔍', title: 'Looking for something?', body: 'The FAQ answers common questions about using Rhome.', cta: 'View FAQ', target: 'WebFAQ' },
  { emoji: '💰', title: 'Questions about pricing?', body: 'See the plans and what each one includes.', cta: 'View Pricing', target: 'WebPricing' },
];

const SUBJECTS = ['General Inquiry', 'Support Request', 'Partnerships', 'Press Inquiry', 'Feedback', 'Report a Bug'];

type ContactInquiryResponse = {
  success?: boolean;
  message?: string;
  inquiryId?: string;
};

export default function WebContactScreen() {
  if (Platform.OS !== 'web') return null;
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const go = (k: string) => { try { navigation.navigate(k); } catch {} };
  const initialSubject = React.useMemo(() => {
    const rawParam = route?.params?.subject;
    let raw = typeof rawParam === 'string' ? rawParam : '';
    if (!raw && Platform.OS === 'web' && typeof window !== 'undefined') {
      try { raw = new URLSearchParams(window.location.search).get('subject') || ''; } catch { raw = ''; }
    }
    const match = SUBJECTS.find((s) => s.toLowerCase() === raw.trim().toLowerCase());
    return match || '';
  }, [route?.params?.subject]);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [subject, setSubject] = useState(initialSubject);
  React.useEffect(() => { if (initialSubject) setSubject(initialSubject); }, [initialSubject]);
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [status, setStatus] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [honeypot, setHoneypot] = useState('');

  const submit = async () => {
    if (submitting) return;
    setStatus(null);
    if (honeypot) {
      // Silently pretend success for bots that filled the trap field.
      setStatus({ kind: 'success', text: 'Thanks! We received your message.' });
      setName(''); setEmail(''); setSubject(''); setMessage('');
      return;
    }
    if (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setStatus({ kind: 'error', text: 'Please enter a valid email address.' });
      return;
    }
    if (!name.trim() || !email.trim() || !subject || !message.trim()) {
      setStatus({ kind: 'error', text: 'Please fill out every field before sending.' });
      return;
    }
    setSubmitting(true);
    try {
      const data = await invokeEdge<ContactInquiryResponse>('contact-submit', {
        name: name.trim(),
        email: email.trim(),
        subject,
        message: message.trim(),
        [HONEYPOT_FIELD]: honeypot,
      });
      if (!data?.success) {
        setStatus({ kind: 'error', text: data?.message || 'We could not send your message. Please try again in a moment.' });
        return;
      }
      setStatus({ kind: 'success', text: data.message ?? 'Thanks! We received your message.' });
      setName(''); setEmail(''); setSubject(''); setMessage('');
    } catch (err: any) {
      setStatus({ kind: 'error', text: err?.message || 'We could not send your message. Please check your connection and try again.' });
    } finally {
      setSubmitting(false);
    }
  };

  const inputStyle: any = {
    width: '100%',
    padding: 12,
    paddingHorizontal: 16,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: M.line2,
    backgroundColor: M.bg,
    fontSize: 15,
    color: M.ink,
    ...(Platform.OS === 'web' ? { outlineWidth: 0 } : {}),
  };

  return (
    <MarketingShell active="WebContact">
      <Section bg={M.bg2} pad={60}>
        <View style={{ alignItems: 'center' }}>
          <Eyebrow>Get in Touch</Eyebrow>
          <H1 style={{ marginTop: 12, marginBottom: 16, textAlign: 'center' }}>Contact Us</H1>
          <Lead style={{ maxWidth: 600, textAlign: 'center' }}>Have a question, an idea, or ran into a problem? Send us a message.</Lead>
        </View>
      </Section>

      {/* Form + Info */}
      <Section bg={M.bg}>
        <Row>
          <View style={{ flex: 1 }}>
            <H2 style={{ marginBottom: 32 }}>Send us a Message</H2>
            <View style={{ gap: 24 }}>
              <View>
                <Text style={{ fontWeight: '600', marginBottom: 8, fontSize: 14, color: M.ink }}>Your Name</Text>
                <TextInput value={name} onChangeText={setName} accessibilityLabel="Your name" autoComplete="name" placeholder="John Doe" placeholderTextColor={M.ink3} style={inputStyle} />
              </View>
              <View>
                <Text style={{ fontWeight: '600', marginBottom: 8, fontSize: 14, color: M.ink }}>Email Address</Text>
                <TextInput value={email} onChangeText={setEmail} accessibilityLabel="Email address" autoComplete="email" placeholder="john@example.com" placeholderTextColor={M.ink3} keyboardType="email-address" style={inputStyle} />
              </View>
              <View>
                <Text style={{ fontWeight: '600', marginBottom: 8, fontSize: 14, color: M.ink }}>Subject</Text>
                <select
                  value={subject}
                  onChange={(e: any) => setSubject(e.target.value)}
                  aria-label="Subject"
                  style={{ ...(inputStyle as any), height: 46, color: subject ? M.ink : M.ink3 }}
                >
                  <option value="">Select a subject</option>
                  {SUBJECTS.map((x) => <option key={x} value={x}>{x}</option>)}
                </select>
              </View>
              <View>
                <Text style={{ fontWeight: '600', marginBottom: 8, fontSize: 14, color: M.ink }}>Message</Text>
                <TextInput value={message} onChangeText={setMessage} accessibilityLabel="Message" placeholder="Tell us what's on your mind..." placeholderTextColor={M.ink3} multiline numberOfLines={6} style={[inputStyle, { minHeight: 160, textAlignVertical: 'top' as any }]} />
              </View>
              <HoneypotField value={honeypot} onChange={setHoneypot} />
              <Btn label={submitting ? 'Sending…' : 'Send Message'} onPress={submit} style={{ width: '100%', opacity: submitting ? 0.7 : 1 }} />
              {submitting ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <ActivityIndicator size="small" color={M.primary} />
                  <Text style={{ color: M.ink2, fontSize: 13 }}>Sending your message…</Text>
                </View>
              ) : null}
              {status ? (
                <View
                  accessibilityRole="alert"
                  style={{
                    padding: 12,
                    paddingHorizontal: 16,
                    borderRadius: 8,
                    backgroundColor: status.kind === 'success' ? '#e8f7ee' : '#fdecec',
                    borderWidth: 1,
                    borderColor: status.kind === 'success' ? M.success : '#e57373',
                  }}
                >
                  <Text style={{ color: status.kind === 'success' ? '#1d6b3a' : '#a32020', fontSize: 14 }}>{status.text}</Text>
                </View>
              ) : null}
            </View>
          </View>

          <View style={{ flex: 1 }}>
            <H2 style={{ marginBottom: 24 }}>How this works</H2>
            <View style={{ padding: 20, backgroundColor: M.bg2, borderRadius: 12 }}>
              <Text style={{ fontSize: 15, color: M.ink2, lineHeight: 26 }}>
                Rhome is in private beta. Send us a message with this form and use an email address you check, since that is how we will reply. We do not promise a response time yet.
              </Text>
            </View>
            {CONTACT_EMAIL ? (
              <Text style={{ fontSize: 15, color: M.ink2, lineHeight: 26, marginTop: 16 }}>
                You can also email us at{' '}
                <Text accessibilityRole="link" {...({ href: `mailto:${CONTACT_EMAIL}` } as any)} style={{ color: M.primaryText, fontWeight: '600' }}>
                  {CONTACT_EMAIL}
                </Text>
                .
              </Text>
            ) : null}
          </View>
        </Row>
      </Section>

      <Section bg={M.bg2}>
        <H2 style={{ textAlign: 'center', marginBottom: 60 }}>Quick Help</H2>
        <Grid cols={2}>
          {QUICK.map((q) => (
            <Card key={q.title}>
              <H4 style={{ marginBottom: 12 }}>{q.emoji} {q.title}</H4>
              <Text style={{ color: M.ink2, fontSize: 14, lineHeight: 25, marginBottom: 16 }}>{q.body}</Text>
              <Btn label={q.cta} variant="outline" size="sm" onPress={() => q.target ? go(q.target) : null} />
            </Card>
          ))}
        </Grid>
      </Section>

    </MarketingShell>
  );
}
