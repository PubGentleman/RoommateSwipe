import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, Pressable, StyleSheet, TextInput, Platform, ScrollView, ActivityIndicator } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Btn } from './host/_shell';
import { useAuth } from '../../contexts/AuthContext';
import { supabase } from '../../lib/supabase';

const C = {
  bg: '#FFFFFF', ink: '#0F172A', ink2: '#334155', ink3: '#64748B',
  primary: '#FF6B6B', primaryLight: '#FFEEEE', line: '#E2E8F0', danger: '#EF4444',
};

const TYPES = [
  { key: 'individual', emoji: 'I', title: 'Individual Landlord', sub: 'I own or manage my own property' },
  { key: 'agent', emoji: 'A', title: 'Real Estate Agent', sub: 'I list properties for clients' },
  { key: 'company', emoji: 'C', title: 'Property Management Company', sub: 'I manage properties for owners' },
] as const;

const YEARS = ['Select...', 'Less than 1 year', '1-3 years', '3-5 years', '5+ years'];

export default function WebHostOnboardingScreen() {
  const navigation = useNavigation<any>();
  const { user } = useAuth();
  const [picked, setPicked] = useState<typeof TYPES[number]['key']>('individual');
  const [license, setLicense] = useState('');
  const [years, setYears] = useState('Select...');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user) { setLoading(false); return; }
    try {
      const { data } = await supabase
        .from('users')
        .select('host_type, company_name')
        .eq('id', user.id)
        .maybeSingle();
      if (data?.host_type === 'individual' || data?.host_type === 'agent' || data?.host_type === 'company') {
        setPicked(data.host_type);
      }
      if ((data as any)?.company_name) setLicense((data as any).company_name);
    } catch {/* keep defaults */}
    finally { setLoading(false); }
  }, [user?.id]);

  useEffect(() => { load(); }, [load]);

  const back = () => { try { navigation.goBack(); } catch { /* no-op */ } };
  const cont = async () => {
    if (!user) {
      try { navigation.navigate('WebSignUp' as any); } catch {}
      return;
    }
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const updates: any = { host_type: picked, role: 'host' };
      if (license.trim() && (picked === 'company' || picked === 'agent')) {
        updates.company_name = license.trim();
      }
      const { error: upErr } = await supabase.from('users').update(updates).eq('id', user.id);
      if (upErr) throw upErr;
      try { navigation.navigate('WebHostDashboard' as any); }
      catch { /* no-op */ }
    } catch (e: any) {
      setError(e?.message || 'Could not save your details. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: '#fff' }} contentContainerStyle={{ flexGrow: 1 }}>
      <View style={s.split}>
        <View style={s.left}>
          <View style={s.form}>
            <Text style={s.logo}>Rhome<Text style={{ color: C.primary }}>.</Text></Text>

            <View style={s.steps}>
              <View style={[s.step, s.stepDone]} />
              <View style={[s.step, s.stepDone]} />
              <View style={s.step} />
              <View style={s.step} />
            </View>

            <Text style={s.h1}>List your property</Text>
            <Text style={s.lead}>Step 2 of 4: What type of host are you?</Text>

            {loading ? (
              <View style={{ padding: 40, alignItems: 'center' }}><ActivityIndicator color={C.primary} /></View>
            ) : (
              <>
                <View style={{ gap: 14, marginBottom: 28 }}>
                  {TYPES.map((t) => {
                    const sel = picked === t.key;
                    return (
                      <Pressable
                        key={t.key}
                        onPress={() => setPicked(t.key)}
                        style={[s.typeCard, sel && { borderColor: C.primary, backgroundColor: C.primaryLight, borderWidth: 2 }]}
                      >
                        <View style={s.typeBadge}><Text style={{ fontSize: 16, fontWeight: '800', color: C.primary }}>{t.emoji}</Text></View>
                        <View style={{ flex: 1 }}>
                          <Text style={s.typeTitle}>{t.title}</Text>
                          <Text style={s.typeSub}>{t.sub}</Text>
                        </View>
                      </Pressable>
                    );
                  })}
                </View>

                <View style={{ gap: 14, marginBottom: 28 }}>
                  <View>
                    <Text style={s.lbl}>{picked === 'agent' ? 'License Number' : picked === 'company' ? 'Company Name' : 'License or Company Name (optional)'}</Text>
                    <TextInput
                      value={license}
                      onChangeText={setLicense}
                      placeholder="Your license number or company"
                      placeholderTextColor={C.ink3}
                      style={s.input}
                    />
                  </View>
                  <View>
                    <Text style={s.lbl}>Years of Experience</Text>
                    {Platform.OS === 'web' ? (
                      <View style={s.input}>
                        <select
                          value={years}
                          onChange={(e: any) => setYears(e.target.value)}
                          style={{ border: 'none', backgroundColor: 'transparent', width: '100%', font: 'inherit', color: C.ink, outline: 'none' } as any}
                        >
                          {YEARS.map((y) => <option key={y} value={y}>{y}</option>)}
                        </select>
                      </View>
                    ) : (
                      <Text style={[s.input, { color: C.ink2 }]}>{years}</Text>
                    )}
                  </View>
                </View>

                {error ? <Text style={{ color: C.danger, marginBottom: 12, fontSize: 13 }}>{error}</Text> : null}

                <View style={{ flexDirection: 'row', gap: 12 }}>
                  <Btn label="Back" variant="outline" full onPress={back} style={{ flex: 1 }} />
                  <Btn label={saving ? 'Saving…' : 'Continue'} full onPress={cont} style={{ flex: 1 }} />
                </View>
              </>
            )}
          </View>
        </View>

        <View style={s.right}>
          <View style={{ alignItems: 'center', maxWidth: 320 }}>
            <View style={s.heroOrb}><Text style={{ fontSize: 56, color: '#fff', fontWeight: '900' }}>R</Text></View>
            <Text style={s.rTitle}>Share Your Space</Text>
            <Text style={s.rSub}>List your property and find responsible tenants or roommates quickly</Text>
          </View>
        </View>
      </View>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  split: { flexDirection: 'row', minHeight: '100vh' as any, backgroundColor: '#fff' },
  left: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 40, backgroundColor: '#fff' },
  form: { width: '100%' as any, maxWidth: 460 },
  logo: { fontSize: 26, fontWeight: '800', color: C.ink, marginBottom: 24 },
  steps: { flexDirection: 'row', gap: 8, marginBottom: 32 },
  step: { flex: 1, height: 4, backgroundColor: C.line, borderRadius: 2 },
  stepDone: { backgroundColor: C.primary },
  h1: { fontSize: 26, fontWeight: '800', color: C.ink, marginBottom: 8 },
  lead: { fontSize: 16, color: C.ink2, marginBottom: 28 },
  typeCard: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 18, borderRadius: 12, borderWidth: 1, borderColor: C.line, backgroundColor: '#fff' },
  typeBadge: { width: 44, height: 44, borderRadius: 22, backgroundColor: C.primaryLight, alignItems: 'center', justifyContent: 'center' },
  typeTitle: { fontSize: 15, fontWeight: '700', color: C.ink, marginBottom: 4 },
  typeSub: { fontSize: 13, color: C.ink3 },
  lbl: { fontSize: 13, fontWeight: '700', color: C.ink, marginBottom: 8 },
  input: { paddingHorizontal: 14, paddingVertical: 12, borderRadius: 10, borderWidth: 1, borderColor: C.line, backgroundColor: '#fff', fontSize: 14, color: C.ink, ...(({ outlineStyle: 'none' } as any)) },
  right: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 40, ...(Platform.OS === 'web' ? ({ backgroundImage: 'linear-gradient(135deg, #FF6B6B 0%, #FF8787 100%)' } as any) : { backgroundColor: '#FF6B6B' }) },
  heroOrb: { width: 120, height: 120, borderRadius: 60, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center', marginBottom: 24 },
  rTitle: { fontSize: 28, fontWeight: '800', color: '#fff', marginBottom: 14, textAlign: 'center' },
  rSub: { fontSize: 16, color: 'rgba(255,255,255,0.9)', lineHeight: 24, textAlign: 'center' },
});
