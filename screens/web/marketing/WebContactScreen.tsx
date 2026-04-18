import React, { useState } from 'react';
import { View, Text, TextInput, Platform, Alert, Pressable } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { MarketingShell, M, Section, Eyebrow, H1, H2, H4, Lead, Btn, Card, Grid, Row } from './_shell';

const QUICK = [
  { emoji: '🔍', title: 'Looking for something?', body: 'Check out our comprehensive FAQ for answers to common questions about using Rhome.', cta: 'View FAQ', target: 'WebFAQ' },
  { emoji: '💰', title: 'Questions about pricing?', body: 'Visit our pricing page to see all plan options and learn what\'s included in each tier.', cta: 'View Pricing', target: 'WebPricing' },
  { emoji: '🏢', title: 'Landlord inquiries?', body: 'Property managers and landlords should email our partnerships team at partnerships@rhome.com', cta: 'Email Partners' },
  { emoji: '👔', title: 'Join our team?', body: 'We\'re hiring! Check out open positions on our careers page or email us about opportunities.', cta: 'View Jobs' },
];

const OFFICES = [
  { emoji: '🌇', title: 'San Francisco HQ', body: '123 Market Street\nSan Francisco, CA 94105', sub: 'Headquarters & Engineering' },
  { emoji: '🗽', title: 'New York Office', body: '456 Broadway\nNew York, NY 10012', sub: 'Product & Operations' },
  { emoji: '🌳', title: 'Remote Friendly', body: 'We have team members across the US and accept remote applications.', sub: 'Work from anywhere' },
];

const SUBJECTS = ['General Inquiry', 'Support Request', 'Partnerships', 'Press Inquiry', 'Jobs & Careers', 'Feedback', 'Report a Bug'];

export default function WebContactScreen() {
  if (Platform.OS !== 'web') return null;
  const navigation = useNavigation<any>();
  const go = (k: string) => { try { navigation.navigate(k); } catch {} };
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [subject, setSubject] = useState('');
  const [showSubj, setShowSubj] = useState(false);
  const [message, setMessage] = useState('');

  const submit = () => {
    if (!name || !email || !subject || !message) {
      Alert.alert('Missing info', 'Please fill all fields.');
      return;
    }
    Alert.alert('Message Sent', `Thank you ${name}! Your message has been sent. We typically respond within 2 hours.`);
    setName(''); setEmail(''); setSubject(''); setMessage('');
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
          <Lead style={{ maxWidth: 600, textAlign: 'center' }}>Have a question? Want to partner with us? We'd love to hear from you.</Lead>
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
                <TextInput value={name} onChangeText={setName} placeholder="John Doe" placeholderTextColor={M.ink3} style={inputStyle} />
              </View>
              <View>
                <Text style={{ fontWeight: '600', marginBottom: 8, fontSize: 14, color: M.ink }}>Email Address</Text>
                <TextInput value={email} onChangeText={setEmail} placeholder="john@example.com" placeholderTextColor={M.ink3} keyboardType="email-address" style={inputStyle} />
              </View>
              <View>
                <Text style={{ fontWeight: '600', marginBottom: 8, fontSize: 14, color: M.ink }}>Subject</Text>
                <Pressable onPress={() => setShowSubj((v) => !v)} style={[inputStyle, { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }]}>
                  <Text style={{ color: subject ? M.ink : M.ink3 }}>{subject || 'Select a subject'}</Text>
                  <Text style={{ color: M.ink2 }}>▼</Text>
                </Pressable>
                {showSubj ? (
                  <View style={{ marginTop: 4, borderWidth: 1, borderColor: M.line, borderRadius: 8, backgroundColor: M.bg, overflow: 'hidden' }}>
                    {SUBJECTS.map((s) => (
                      <Pressable key={s} onPress={() => { setSubject(s); setShowSubj(false); }} style={{ padding: 12, paddingHorizontal: 16 }}>
                        <Text style={{ color: M.ink }}>{s}</Text>
                      </Pressable>
                    ))}
                  </View>
                ) : null}
              </View>
              <View>
                <Text style={{ fontWeight: '600', marginBottom: 8, fontSize: 14, color: M.ink }}>Message</Text>
                <TextInput value={message} onChangeText={setMessage} placeholder="Tell us what's on your mind..." placeholderTextColor={M.ink3} multiline numberOfLines={6} style={[inputStyle, { minHeight: 160, textAlignVertical: 'top' as any }]} />
              </View>
              <Btn label="Send Message" onPress={submit} style={{ width: '100%' }} />
            </View>
          </View>

          <View style={{ flex: 1 }}>
            <H2 style={{ marginBottom: 40 }}>Contact Information</H2>
            <ContactBlock color={M.primary} title="General Inquiries" lines={[['Email', 'hello@rhome.com'], ['Hours', 'Monday—Friday, 9AM—6PM PST']]} />
            <ContactBlock color={M.secondary} title="Support" lines={[['Email', 'support@rhome.com'], ['Chat', 'In-app support available 24/7'], ['Response time', 'Usually within 2 hours']]} />
            <ContactBlock color={M.success} title="Partnerships & Business" lines={[['Email', 'partnerships@rhome.com']]} note="Interested in working with us? Let's talk." />
            <ContactBlock color={M.info} title="Press & Media" lines={[['Email', 'press@rhome.com']]} note="Media inquiries, interviews, and press releases" />
            <View style={{ padding: 20, backgroundColor: M.bg2, borderRadius: 12 }}>
              <H4 style={{ marginBottom: 12 }}>Office Location</H4>
              <Text style={{ fontSize: 14, color: M.ink2, lineHeight: 25 }}>
                Rhome Inc.{'\n'}123 Market Street{'\n'}San Francisco, CA 94105{'\n'}United States
              </Text>
            </View>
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

      <Section bg={M.bg}>
        <H2 style={{ textAlign: 'center', marginBottom: 60 }}>Where to Find Us</H2>
        <Grid cols={3}>
          {OFFICES.map((o) => (
            <Card key={o.title}>
              <H4 style={{ marginBottom: 16 }}>{o.emoji} {o.title}</H4>
              <Text style={{ fontSize: 14, color: M.ink2, lineHeight: 25, marginBottom: 16 }}>{o.body}</Text>
              <Text style={{ fontSize: 12, color: M.ink3 }}>{o.sub}</Text>
            </Card>
          ))}
        </Grid>
      </Section>

      <Section bg={M.bg2} pad={60}>
        <H2 style={{ textAlign: 'center', marginBottom: 40 }}>We're Here to Help</H2>
        <Grid cols={3}>
          <View style={{ alignItems: 'center' }}><H4 style={{ color: M.primary, marginBottom: 12 }}>⚡ Fast Response</H4><Text style={{ color: M.ink2, fontSize: 14 }}>Usually respond within 2 hours</Text></View>
          <View style={{ alignItems: 'center' }}><H4 style={{ color: M.secondary, marginBottom: 12 }}>🔒 Secure</H4><Text style={{ color: M.ink2, fontSize: 14 }}>Your data is encrypted and private</Text></View>
          <View style={{ alignItems: 'center' }}><H4 style={{ color: M.success, marginBottom: 12 }}>😊 Friendly</H4><Text style={{ color: M.ink2, fontSize: 14 }}>Real humans, no bots</Text></View>
        </Grid>
      </Section>
    </MarketingShell>
  );
}

function ContactBlock({ color, title, lines, note }: { color: string; title: string; lines: [string, string][]; note?: string }) {
  return (
    <View style={{ marginBottom: 40 }}>
      <H4 style={{ marginBottom: 12, color }}>{title}</H4>
      {lines.map(([k, v]) => (
        <Text key={k} style={{ fontSize: 14, color: M.ink2, marginBottom: 8 }}>
          <Text style={{ fontWeight: '700', color: M.ink }}>{k}: </Text>{v}
        </Text>
      ))}
      {note ? <Text style={{ fontSize: 14, color: M.ink2 }}>{note}</Text> : null}
    </View>
  );
}
