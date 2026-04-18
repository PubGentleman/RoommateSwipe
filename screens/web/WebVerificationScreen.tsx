import React from 'react';
import { View, Text, ScrollView, StyleSheet, TextInput, Platform } from 'react-native';
import { C, R, Card, Badge, Button, H2, H3, Sub, WebPage } from './_shell';
import { notify } from './_actions';

const SCORE = 72;
const SCORE_DEG = (SCORE / 100) * 360;

export default function WebVerificationScreen() {
  const [phone, setPhone] = React.useState('+1 (555) 123-4567');

  return (
    <WebPage>
      <ScrollView style={{ flex: 1, backgroundColor: C.bg2 }} contentContainerStyle={{ padding: 32, maxWidth: 880, alignSelf: 'center', width: '100%' }}>
        <View style={{ marginBottom: 24 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Text style={{ fontSize: 22 }}>🛡️</Text>
            <H2>Verify Your Identity</H2>
          </View>
          <Sub style={{ marginTop: 6 }}>Build trust with verified members on Rhome</Sub>
        </View>

        {/* Trust Score */}
        <Card style={{ marginBottom: 18 }}>
          <H3 style={{ marginBottom: 14 }}>Your Trust Score</H3>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 24 }}>
            <View style={[s.scoreRing, Platform.OS === 'web' ? ({ backgroundImage: `conic-gradient(${C.primary} 0deg ${SCORE_DEG}deg, ${C.bg3} ${SCORE_DEG}deg 360deg)` } as any) : { backgroundColor: C.primary }]}>
              <View style={s.scoreInner}>
                <Text style={{ fontSize: 28, fontWeight: '900', color: C.primary }}>{SCORE}</Text>
                <Text style={{ fontSize: 10, color: C.ink4, fontWeight: '700' }}>out of 100</Text>
              </View>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '700', color: C.ink, marginBottom: 8 }}>Good Standing</Text>
              <Sub style={{ marginBottom: 14, lineHeight: 20 }}>Your profile is trusted by most members. Complete more verifications to increase your score and get matched with more people.</Sub>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Badge variant="default">Email ✓</Badge>
                <Badge variant="default">Phone ✓</Badge>
              </View>
            </View>
          </View>
        </Card>

        {/* Phone */}
        <Card style={{ marginBottom: 18 }}>
          <View style={s.cardHeader}>
            <View>
              <H3>Phone Verification</H3>
              <Sub style={{ marginTop: 2 }}>Verify with a phone number</Sub>
            </View>
            <Badge variant="success">✓ Verified</Badge>
          </View>
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end', marginTop: 14 }}>
            <View style={{ flex: 1 }}>
              <Text style={s.lbl}>Phone Number</Text>
              <TextInput value={phone} onChangeText={setPhone} style={s.input} />
            </View>
            <Button label="Send Code" variant="ghost" size="sm" onPress={() => notify('Verification code sent')} />
          </View>
        </Card>

        {/* Government ID */}
        <Card style={{ marginBottom: 18 }}>
          <View style={s.cardHeader}>
            <View>
              <H3>Government ID</H3>
              <Sub style={{ marginTop: 2 }}>Verify with a government-issued ID</Sub>
            </View>
            <Badge variant="warning">⏳ Pending</Badge>
          </View>
          <Sub style={{ marginVertical: 12 }}>We use Plaid to securely verify your identity without storing your ID information.</Sub>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button label="🔗  Verify with Plaid" variant="outline" onPress={() => notify('Opening Plaid verification')} style={{ flex: 1 }} />
            <Button label="Upload" variant="ghost" onPress={() => notify('Upload ID')} />
          </View>
        </Card>

        {/* Social */}
        <Card style={{ marginBottom: 18 }}>
          <H3 style={{ marginBottom: 6 }}>Social Verification</H3>
          <Sub style={{ marginBottom: 6 }}>Connect your social media accounts to strengthen your profile.</Sub>
          <SocialRow brand="Instagram" handle="@sarah.mitchell" connected emoji="📷" gradient={['#F09433', '#BC1888']} />
          <SocialRow brand="LinkedIn" handle="Not connected" emoji="💼" solid="#0A66C2" />
          <SocialRow brand="Facebook" handle="Not connected" emoji="f" solid="#1877F2" last />
        </Card>

        {/* Background Check */}
        <Card style={{ marginBottom: 18, backgroundColor: C.primaryLight, borderColor: C.primary }}>
          <View style={{ flexDirection: 'row', gap: 16, alignItems: 'flex-start' }}>
            <View style={s.bgIcon}>
              <Text style={{ fontSize: 24, color: '#fff' }}>🛡️</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 17, fontWeight: '700', color: C.primary, marginBottom: 4 }}>Background Check</Text>
              <Sub style={{ marginBottom: 12 }}>Additional layer of security — get verified for $29</Sub>
              <Button label="Get Verified" variant="primary" onPress={() => notify('Background check checkout')} />
            </View>
          </View>
        </Card>

        {/* Benefits */}
        <Card>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 14 }}>
            <Text style={{ fontSize: 16 }}>✨</Text>
            <H3>Verified Profile Benefits</H3>
          </View>
          <BenefitRow n={1} title="3x More Matches" desc="Verified profiles appear higher in search results" />
          <BenefitRow n={2} title="Trust Badge" desc="Show your verification status to stand out" />
          <BenefitRow n={3} title="Safer Community" desc="Join a network of trusted roommates" />
        </Card>
      </ScrollView>
    </WebPage>
  );
}

function SocialRow({ brand, handle, connected, emoji, gradient, solid, last }: { brand: string; handle: string; connected?: boolean; emoji: string; gradient?: [string, string]; solid?: string; last?: boolean }) {
  return (
    <View style={[s.row, !last && { borderBottomWidth: 1, borderBottomColor: C.lineLight }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={[
          { width: 40, height: 40, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: solid || (gradient ? gradient[0] : C.primary) },
          gradient && Platform.OS === 'web' ? ({ backgroundImage: `linear-gradient(135deg, ${gradient[0]}, ${gradient[1]})` } as any) : null,
        ]}>
          <Text style={{ color: '#fff', fontSize: 16, fontWeight: '700' }}>{emoji}</Text>
        </View>
        <View>
          <Text style={{ fontWeight: '700', color: C.ink, fontSize: 14 }}>{brand}</Text>
          <Sub style={{ fontSize: 12, marginTop: 2 }}>{handle}</Sub>
        </View>
      </View>
      {connected ? <Badge variant="success">Connected</Badge> : <Button label="Connect" variant="ghost" size="sm" onPress={() => { /* no-op */ }} />}
    </View>
  );
}

function BenefitRow({ n, title, desc }: { n: number; title: string; desc: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 12 }}>
      <View style={s.numChip}>
        <Text style={{ color: C.primary, fontWeight: '700' }}>{n}</Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ fontWeight: '700', color: C.ink, fontSize: 14 }}>{title}</Text>
        <Sub style={{ fontSize: 12, marginTop: 2 }}>{desc}</Sub>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  scoreRing: { width: 120, height: 120, borderRadius: R.full, alignItems: 'center', justifyContent: 'center' },
  scoreInner: { width: 100, height: 100, borderRadius: R.full, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  lbl: { fontSize: 12, fontWeight: '700', color: C.ink2, marginBottom: 6 },
  input: { paddingHorizontal: 12, paddingVertical: 10, borderRadius: 10, borderWidth: 1, borderColor: C.line, backgroundColor: '#fff', fontSize: 14, color: C.ink, ...(({ outlineStyle: 'none' } as any)) },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 12, borderBottomWidth: 0 },
  bgIcon: { width: 56, height: 56, borderRadius: 12, backgroundColor: C.primary, alignItems: 'center', justifyContent: 'center' },
  numChip: { width: 32, height: 32, borderRadius: R.full, backgroundColor: C.primaryLight, alignItems: 'center', justifyContent: 'center' },
});
