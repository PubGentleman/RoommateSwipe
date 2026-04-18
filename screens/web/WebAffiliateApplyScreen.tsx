import React from 'react';
import { View, Text, ScrollView, StyleSheet, TextInput, Pressable, Platform, ActivityIndicator } from 'react-native';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { C, R, Card, Button, H3, Sub, WebPage } from './_shell';
import { notify } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import { applyForAffiliate, getAffiliateForUser } from '../../services/affiliateService';

const TIERS = [
  { tier: 'Standard', refs: 'All', commission: '70%', payout: '1st & 15th' },
];

const PERKS = [
  { icon: 'dollar-sign' as const, title: 'Cash payouts', desc: 'Get paid via PayPal — payouts on the 1st and 15th' },
  { icon: 'trending-up' as const, title: '70% commission', desc: 'Earn 70% of the first month for every paid signup' },
  { icon: 'gift' as const, title: 'Recurring potential', desc: 'Bonus rewards for high-converting affiliates' },
  { icon: 'bar-chart-2' as const, title: 'Live dashboard', desc: 'Real-time clicks, conversions, and earnings' },
];

export default function WebAffiliateApplyScreen() {
  const navigation = useNavigation<any>();
  const { user } = useAuth();
  const [name, setName] = React.useState(user?.name || '');
  const [email, setEmail] = React.useState(user?.email || '');
  const [audience, setAudience] = React.useState('');
  const [agree, setAgree] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [checking, setChecking] = React.useState(true);

  useFocusEffect(
    React.useCallback(() => {
      let active = true;
      (async () => {
        if (!user) { setChecking(false); return; }
        try {
          const existing = await getAffiliateForUser(user.id);
          if (existing && active) {
            try { navigation.navigate('WebAffiliateDashboard' as any); } catch { /* no-op */ }
            return;
          }
        } finally {
          if (active) setChecking(false);
        }
      })();
      return () => { active = false; };
    }, [user, navigation]),
  );

  React.useEffect(() => {
    if (user?.name && !name) setName(user.name);
    if (user?.email && !email) setEmail(user.email);
  }, [user]); // eslint-disable-line react-hooks/exhaustive-deps

  const onSubmit = async () => {
    if (!user) { notify('Please sign in to apply'); return; }
    if (!name.trim()) { notify('Please add your name'); return; }
    if (!agree) { notify('Please accept the terms'); return; }
    setSubmitting(true);
    try {
      await applyForAffiliate(user.id, name.trim());
      notify('Application approved — welcome to the program!');
      try { navigation.navigate('WebAffiliateDashboard' as any); } catch { /* no-op */ }
    } catch (e: any) {
      notify(e?.message || 'Failed to submit application');
    } finally {
      setSubmitting(false);
    }
  };

  if (checking) {
    return (
      <WebPage>
        <View style={{ padding: 60, alignItems: 'center' }}>
          <ActivityIndicator color={C.primary} />
        </View>
      </WebPage>
    );
  }

  return (
    <WebPage>
      <ScrollView style={{ flex: 1, backgroundColor: C.bg2 }} contentContainerStyle={{ padding: 32, maxWidth: 880, alignSelf: 'center', width: '100%' }}>
        <View style={s.hero}>
          <View style={{ alignSelf: 'flex-start', backgroundColor: 'rgba(255,255,255,0.25)', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 }}>
            <Text style={{ color: '#fff', fontWeight: '700', fontSize: 12, letterSpacing: 0.4 }}>AFFILIATE PROGRAM</Text>
          </View>
          <Text style={{ marginTop: 12, color: '#fff', fontSize: 30, fontWeight: '800', letterSpacing: -0.4, lineHeight: 36 }}>Earn 70% on every paid signup you refer</Text>
          <Text style={{ color: 'rgba(255,255,255,0.95)', fontSize: 15, marginTop: 10, lineHeight: 22 }}>
            Influencers, agents, and community leaders — share Rhome and get paid for every paid subscription.
          </Text>
        </View>

        <View style={s.perksGrid}>
          {PERKS.map((p) => (
            <View key={p.title} style={s.perk}>
              <View style={s.perkIcon}><Feather name={p.icon} size={20} color={C.primary} /></View>
              <Text style={{ fontWeight: '800', color: C.ink, marginTop: 10 }}>{p.title}</Text>
              <Sub style={{ marginTop: 4, fontSize: 13 }}>{p.desc}</Sub>
            </View>
          ))}
        </View>

        <Card style={{ marginTop: 22 }}>
          <H3>Commission</H3>
          <Sub style={{ marginTop: 4, marginBottom: 14 }}>Every paid signup pays you 70% of the first month.</Sub>
          <View style={s.tableHead}>
            <Text style={s.th}>Tier</Text>
            <Text style={s.th}>Eligible referrals</Text>
            <Text style={s.th}>Commission</Text>
            <Text style={s.th}>Payout</Text>
          </View>
          {TIERS.map((row, i) => (
            <View key={row.tier} style={[s.tr, i === TIERS.length - 1 && { borderBottomWidth: 0 }]}>
              <Text style={[s.td, { fontWeight: '700' }]}>{row.tier}</Text>
              <Text style={s.td}>{row.refs}</Text>
              <Text style={[s.td, { color: C.success, fontWeight: '700' }]}>{row.commission}</Text>
              <Text style={s.td}>{row.payout}</Text>
            </View>
          ))}
        </Card>

        <Card style={{ marginTop: 22 }}>
          <H3>Apply now</H3>
          <Sub style={{ marginTop: 4, marginBottom: 16 }}>Approval is instant — your unique referral code is generated on the spot.</Sub>
          <View style={{ gap: 14 }}>
            <Field label="Full name"><TextInput value={name} onChangeText={setName} placeholder="Jane Doe" placeholderTextColor={C.ink4} style={s.input} /></Field>
            <Field label="Email"><TextInput value={email} onChangeText={setEmail} placeholder="you@example.com" placeholderTextColor={C.ink4} style={s.input} keyboardType="email-address" /></Field>
            <Field label="How will you promote Rhome?">
              <TextInput value={audience} onChangeText={setAudience} multiline placeholder="Tell us about your audience, channels, and approach…" placeholderTextColor={C.ink4} style={[s.input, { minHeight: 110, textAlignVertical: 'top' as any }]} />
            </Field>
            <Pressable onPress={() => setAgree((v) => !v)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={[s.check, agree && { backgroundColor: C.primary, borderColor: C.primary }]}>
                {agree ? <Feather name="check" size={14} color="#fff" /> : null}
              </View>
              <Sub style={{ flex: 1, fontSize: 13 }}>I agree to the affiliate terms, FTC disclosure rules, and Rhome's brand guidelines.</Sub>
            </Pressable>
            <Button label={submitting ? 'Submitting…' : 'Submit application'} full onPress={onSubmit} />
          </View>
        </Card>
      </ScrollView>
    </WebPage>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View>
      <Text style={{ fontSize: 12, fontWeight: '700', color: C.ink2, marginBottom: 6, letterSpacing: 0.4, textTransform: 'uppercase' }}>{label}</Text>
      {children}
    </View>
  );
}

const s = StyleSheet.create({
  hero: { padding: 32, borderRadius: R.lg, backgroundColor: '#f59e0b',
    ...(Platform.OS === 'web' ? ({ backgroundImage: `linear-gradient(135deg, #f59e0b, ${C.primary})` } as any) : null),
  },
  perksGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 14, marginTop: 18 },
  perk: { width: 'calc(50% - 7px)' as any, backgroundColor: C.bg, borderRadius: R.md, borderWidth: 1, borderColor: C.line, padding: 16 },
  perkIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: C.primaryLight, alignItems: 'center', justifyContent: 'center' },
  tableHead: { flexDirection: 'row', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: C.line },
  th: { flex: 1, fontSize: 12, fontWeight: '700', color: C.ink3, textTransform: 'uppercase', letterSpacing: 0.4 },
  tr: { flexDirection: 'row', paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: C.lineLight },
  td: { flex: 1, fontSize: 14, color: C.ink2 },
  input: { paddingHorizontal: 14, paddingVertical: 12, borderRadius: 10, borderWidth: 1, borderColor: C.line, backgroundColor: '#fff', fontSize: 14, color: C.ink, ...(({ outlineStyle: 'none' } as any)) },
  check: { width: 22, height: 22, borderRadius: 5, borderWidth: 2, borderColor: C.line, alignItems: 'center', justifyContent: 'center' },
});
