import React, { useEffect, useMemo, useState } from 'react';
import { View, Pressable, TextInput, ActivityIndicator } from 'react-native';
import { WebPage, C, R, Card, Button, H1, H2, Sub } from './_shell';
import { useAuth } from '../../contexts/AuthContext';
import { getMyProfile, updateUser } from '../../services/profileService';

const CATEGORIES: Record<string, string[]> = {
  Tech: ['Software Engineer', 'Product Manager', 'Designer', 'Data Scientist', 'DevOps', 'IT Support'],
  Finance: ['Banker', 'Analyst', 'Accountant', 'Trader', 'Consultant', 'Auditor'],
  Healthcare: ['Doctor', 'Nurse', 'Therapist', 'Pharmacist', 'Dentist', 'Researcher'],
  Education: ['Teacher', 'Professor', 'Tutor', 'Researcher', 'Administrator'],
  Creative: ['Writer', 'Photographer', 'Filmmaker', 'Musician', 'Artist', 'Marketing'],
  Service: ['Bartender', 'Server', 'Chef', 'Retail', 'Driver', 'Hospitality'],
  Trades: ['Electrician', 'Plumber', 'Carpenter', 'Mechanic', 'Construction'],
  Other: ['Student', 'Freelancer', 'Self-Employed', 'Unemployed', 'Retired'],
};

export default function WebOccupationPickerScreen() {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState('');
  const [activeCat, setActiveCat] = useState<string>('Tech');
  const [selected, setSelected] = useState<string>('');
  const [custom, setCustom] = useState('');

  useEffect(() => {
    (async () => {
      if (!user?.id) { setLoading(false); return; }
      try {
        const data = await getMyProfile(user.id);
        if (data?.user?.occupation) setSelected(data.user.occupation);
      } catch {}
      setLoading(false);
    })();
  }, [user?.id]);

  const filtered = useMemo(() => {
    if (!search.trim()) return CATEGORIES[activeCat] || [];
    const q = search.toLowerCase();
    return Object.values(CATEGORIES).flat().filter(o => o.toLowerCase().includes(q));
  }, [search, activeCat]);

  const onSave = async () => {
    if (!user?.id) return;
    const occ = (custom.trim() || selected || '').trim();
    if (!occ) { alert('Pick an occupation or enter a custom one'); return; }
    setSaving(true);
    try { await updateUser(user.id, { occupation: occ }); setSelected(occ); setCustom(''); alert('Occupation saved'); }
    catch (e: any) { alert(e?.message); }
    setSaving(false);
  };

  const inputStyle: any = {
    borderWidth: 1, borderColor: C.line, borderRadius: 10,
    paddingHorizontal: 14, paddingVertical: 12, color: C.ink, backgroundColor: C.bg,
    fontSize: 15, outlineStyle: 'none' as any,
  };

  if (loading) return <WebPage><View style={{ padding: 32 }}><ActivityIndicator color={C.primary} /></View></WebPage>;

  return (
    <WebPage>
      <View style={{ maxWidth: 880, padding: 32, gap: 24, alignSelf: 'center' as any, width: '100%' }}>
        <View>
          <H1>What do you do?</H1>
          <Sub style={{ marginTop: 6 }}>Helps roommates find common ground</Sub>
        </View>

        <Card style={{ gap: 16 }}>
          <TextInput style={inputStyle} value={search} onChangeText={setSearch} placeholder="Search occupations…" />

          {!search.trim() ? (
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
              {Object.keys(CATEGORIES).map(cat => (
                <Pressable key={cat} onPress={() => setActiveCat(cat)} style={{
                  paddingHorizontal: 14, paddingVertical: 8, borderRadius: R.full,
                  borderWidth: 1, borderColor: activeCat === cat ? C.primary : C.line,
                  backgroundColor: activeCat === cat ? C.primaryLight : C.bg,
                }}>
                  <Sub style={{ color: activeCat === cat ? C.primaryDark : C.ink2, fontWeight: '700' }}>{cat}</Sub>
                </Pressable>
              ))}
            </View>
          ) : null}

          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            {filtered.map(o => {
              const on = selected === o;
              return (
                <Pressable key={o} onPress={() => setSelected(o)} style={{
                  paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10,
                  borderWidth: 1, borderColor: on ? C.primary : C.line,
                  backgroundColor: on ? C.primaryLight : C.bg,
                }}>
                  <Sub style={{ color: on ? C.primaryDark : C.ink, fontWeight: '600' }}>{o}</Sub>
                </Pressable>
              );
            })}
            {filtered.length === 0 ? <Sub>No matches.</Sub> : null}
          </View>
        </Card>

        <Card style={{ gap: 8 }}>
          <H2>Don't see it?</H2>
          <Sub>Type a custom occupation</Sub>
          <TextInput style={inputStyle} value={custom} onChangeText={setCustom} placeholder="Your occupation" />
        </Card>

        <Button label={saving ? 'Saving…' : 'Save occupation'} onPress={onSave} disabled={saving} />
      </View>
    </WebPage>
  );
}
