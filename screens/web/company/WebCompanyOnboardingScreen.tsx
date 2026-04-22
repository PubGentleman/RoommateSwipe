import React from 'react';
import { View, Text, Pressable, TextInput, ScrollView, Platform } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { notify } from '../_actions';
import { C, Btn, H1, H3, H4, Sub, Small } from './_shell';

const STEPS = [
  { n: 1, label: 'Account' },
  { n: 2, label: 'Company' },
  { n: 3, label: 'Listings' },
  { n: 4, label: 'Team' },
];

const COMPANY_TYPES = [
  { v: 'pm', icon: '🏢', label: 'Property Manager', sub: 'I manage rentals on behalf of owners' },
  { v: 'owner', icon: '🏠', label: 'Owner / Landlord', sub: 'I own and rent out my own properties' },
  { v: 'agency', icon: '🪪', label: 'Brokerage / Agency', sub: 'I have licensed agents matching renters' },
];

export default function WebCompanyOnboardingScreen() {
  const nav = useNavigation<any>();
  const [step] = React.useState(2);
  const [companyName, setCompanyName] = React.useState('Brooklyn Property Group');
  const [website, setWebsite] = React.useState('');
  const [size, setSize] = React.useState<'1-5' | '6-25' | '26-100' | '100+'>('6-25');
  const [type, setType] = React.useState('pm');
  const [city, setCity] = React.useState('Brooklyn, NY');
  const [units, setUnits] = React.useState('45');
  const [bio, setBio] = React.useState('');
  const [licenseState, setLicenseState] = React.useState('NY');
  const [brokerageLicense, setBrokerageLicense] = React.useState('');
  const [stateOpen, setStateOpen] = React.useState(false);

  const cont = () => {
    if (!companyName.trim()) { notify('Add your company name'); return; }
    notify('Step saved — moving to listings setup');
    try { nav.navigate('WebCompanyDashboard' as any); } catch { /* no-op */ }
  };

  return (
    <View style={{ flex: 1, backgroundColor: C.bg2 }}>
      {/* Gradient hero band */}
      <View style={{
        paddingTop: 48, paddingBottom: 80, paddingHorizontal: 32,
        backgroundColor: C.success,
        ...(Platform.OS === 'web'
          ? ({ backgroundImage: `linear-gradient(135deg, ${C.success} 0%, ${C.secondary} 100%)` } as any)
          : {}),
      }}>
        <View style={{ maxWidth: 920, width: '100%' as any, alignSelf: 'center' }}>
          <Text style={{ fontSize: 26, fontWeight: '800', color: '#fff' }}>Rhome<Text style={{ color: '#FFE5E5' }}>.</Text></Text>
          <Text style={{ fontSize: 32, fontWeight: '800', color: '#fff', marginTop: 24, letterSpacing: -0.6 }}>Set up your company</Text>
          <Sub style={{ color: 'rgba(255,255,255,0.85)', marginTop: 6 }}>Step {step} of 4 · Tell renters who you are and what you offer</Sub>
        </View>
      </View>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 32, paddingBottom: 64 }}>
        <View style={{ maxWidth: 920, width: '100%' as any, alignSelf: 'center', marginTop: -56 }}>
          {/* Progress steps */}
          <View style={{ backgroundColor: C.bg, padding: 18, borderRadius: 16, borderWidth: 1, borderColor: C.line, marginBottom: 24, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            {STEPS.map((s, i) => {
              const done = s.n < step;
              const active = s.n === step;
              return (
                <React.Fragment key={s.n}>
                  <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <View style={{
                      width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center',
                      backgroundColor: done || active ? C.success : C.bg2, borderWidth: 1, borderColor: done || active ? C.success : C.line,
                    }}>
                      <Text style={{ color: done || active ? '#fff' : C.ink3, fontWeight: '700', fontSize: 13 }}>{done ? '✓' : s.n}</Text>
                    </View>
                    <Text style={{ fontSize: 13, fontWeight: active ? '700' : '600', color: active ? C.ink : C.ink3 }}>{s.label}</Text>
                  </View>
                  {i < STEPS.length - 1 ? <View style={{ width: 24, height: 2, backgroundColor: done ? C.success : C.line }} /> : null}
                </React.Fragment>
              );
            })}
          </View>

          <View style={{ backgroundColor: C.bg, borderRadius: 16, borderWidth: 1, borderColor: C.line, padding: 28 }}>
            <H3 style={{ marginBottom: 4 }}>Company details</H3>
            <Sub style={{ marginBottom: 20 }}>This info appears on your public listings and renter messages.</Sub>

            <View style={{ flexDirection: 'row', gap: 16, marginBottom: 16 }}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 12, fontWeight: '700', color: C.ink2, marginBottom: 6 }}>Company name *</Text>
                <TextInput value={companyName} onChangeText={setCompanyName} placeholder="e.g. Brooklyn Property Group" style={inputStyle} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 12, fontWeight: '700', color: C.ink2, marginBottom: 6 }}>Website</Text>
                <TextInput value={website} onChangeText={setWebsite} placeholder="example.com" autoCapitalize="none" style={inputStyle} />
              </View>
            </View>

            <View style={{ flexDirection: 'row', gap: 16, marginBottom: 20 }}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 12, fontWeight: '700', color: C.ink2, marginBottom: 6 }}>Primary city</Text>
                <TextInput value={city} onChangeText={setCity} style={inputStyle} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 12, fontWeight: '700', color: C.ink2, marginBottom: 6 }}>Total units managed</Text>
                <TextInput value={units} onChangeText={setUnits} keyboardType="numeric" style={inputStyle} />
              </View>
            </View>

            <Text style={{ fontSize: 12, fontWeight: '700', color: C.ink2, marginBottom: 6 }}>Company size</Text>
            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 20 }}>
              {(['1-5', '6-25', '26-100', '100+'] as const).map((s) => {
                const isActive = size === s;
                return (
                  <Pressable key={s} onPress={() => setSize(s)} style={{
                    flex: 1, paddingVertical: 12, borderRadius: 10, borderWidth: 1,
                    borderColor: isActive ? C.success : C.line, backgroundColor: isActive ? C.successLight : C.bg, alignItems: 'center',
                  }}>
                    <Text style={{ fontSize: 13, fontWeight: '700', color: isActive ? C.successDark : C.ink2 }}>{s} people</Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={{ fontSize: 12, fontWeight: '700', color: C.ink2, marginBottom: 6 }}>Company type</Text>
            <View style={{ gap: 10, marginBottom: 20 }}>
              {COMPANY_TYPES.map((t) => {
                const isActive = type === t.v;
                return (
                  <Pressable key={t.v} onPress={() => setType(t.v)} style={{
                    flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14, borderRadius: 12, borderWidth: 2,
                    borderColor: isActive ? C.success : C.line, backgroundColor: isActive ? C.successLight : C.bg,
                  }}>
                    <View style={{ width: 40, height: 40, borderRadius: 8, backgroundColor: isActive ? C.success : C.bg2, alignItems: 'center', justifyContent: 'center' }}>
                      <Text style={{ fontSize: 20 }}>{t.icon}</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <H4>{t.label}</H4>
                      <Small>{t.sub}</Small>
                    </View>
                    <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: isActive ? C.success : C.line, alignItems: 'center', justifyContent: 'center' }}>
                      {isActive ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: C.success }} /> : null}
                    </View>
                  </Pressable>
                );
              })}
            </View>

            <View style={{ flexDirection: 'row', gap: 16, marginBottom: 20 }}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 12, fontWeight: '700', color: C.ink2, marginBottom: 6 }}>Licensing state</Text>
                <Pressable onPress={() => setStateOpen((v) => !v)} style={[inputStyle, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14 }]}>
                  <Text style={{ fontSize: 14, color: C.ink }}>{licenseState}</Text>
                  <Text style={{ color: C.ink3 }}>{stateOpen ? '▲' : '▼'}</Text>
                </Pressable>
                {stateOpen ? (
                  <View style={{ marginTop: 6, maxHeight: 200, borderWidth: 1, borderColor: C.line, borderRadius: 10, backgroundColor: C.bg, overflow: 'hidden' }}>
                    <ScrollView style={{ maxHeight: 200 }} nestedScrollEnabled>
                      {['AL','AK','AZ','AR','CA','CO','CT','DE','DC','FL','GA','HI','ID','IL','IN','IA','KS','KY','LA','ME','MD','MA','MI','MN','MS','MO','MT','NE','NV','NH','NJ','NM','NY','NC','ND','OH','OK','OR','PA','RI','SC','SD','TN','TX','UT','VT','VA','WA','WV','WI','WY'].map((st) => (
                        <Pressable key={st} onPress={() => { setLicenseState(st); setStateOpen(false); }} style={{ paddingVertical: 10, paddingHorizontal: 14 }}>
                          <Text style={{ fontSize: 14, color: C.ink, fontWeight: licenseState === st ? '700' : '500' }}>{st}</Text>
                        </Pressable>
                      ))}
                    </ScrollView>
                  </View>
                ) : null}
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 12, fontWeight: '700', color: C.ink2, marginBottom: 6 }}>Brokerage license #</Text>
                <TextInput value={brokerageLicense} onChangeText={setBrokerageLicense} placeholder="e.g. 10401234567" style={inputStyle} />
              </View>
            </View>

            <Text style={{ fontSize: 12, fontWeight: '700', color: C.ink2, marginBottom: 6 }}>Short bio for renters</Text>
            <TextInput
              value={bio}
              onChangeText={setBio}
              placeholder="What makes your company a great landlord? (Pi can help write this later)"
              multiline
              style={[inputStyle, { height: 96, paddingTop: 12 }]}
            />

            <View style={{ marginTop: 24, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Btn label="Back" variant="ghost" onPress={() => notify('Returning to step 1')} />
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <Btn label="Save & Exit" variant="outline" onPress={() => notify('Progress saved')} />
                <Btn label="Continue → Listings" onPress={cont} />
              </View>
            </View>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

const inputStyle = {
  height: 42,
  paddingHorizontal: 14,
  borderRadius: 10,
  borderWidth: 1,
  borderColor: C.line,
  fontSize: 14,
  color: C.ink,
  backgroundColor: C.bg,
} as const;
