import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, ScrollView, TextInput, Pressable, StyleSheet, ActivityIndicator } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { C, Card, Badge, Button, H2, H3, Sub, WebPage } from './_shell';
import { notify } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import { getMyProfile, updateUser, updateProfile } from '../../services/profileService';

const SECTIONS = ['Basics', 'About me', 'Lifestyle', 'Interests'] as const;
type Section = typeof SECTIONS[number];

const INTEREST_TAGS = ['Yoga', 'Running', 'Cooking', 'Coffee', 'Art', 'Music', 'Hiking', 'Travel', 'Reading', 'Gaming', 'Movies', 'Photography'];

export default function WebProfileQuestionnaireScreen() {
  const navigation = useNavigation<any>();
  const { user } = useAuth();
  const [section, setSection] = useState<Section>('Basics');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [fullName, setFullName] = useState('');
  const [age, setAge] = useState('');
  const [occupation, setOccupation] = useState('');
  const [city, setCity] = useState('');
  const [bio, setBio] = useState('');
  const [cleanliness, setCleanliness] = useState<number>(3);
  const [noise, setNoise] = useState<number>(3);
  const [sleepSchedule, setSleepSchedule] = useState('');
  const [interests, setInterests] = useState<string[]>([]);

  const load = useCallback(async () => {
    if (!user) { setLoading(false); return; }
    setLoading(true);
    try {
      const me: any = await getMyProfile(user.id);
      const u = me?.user || me || {};
      const p = me?.profile || {};
      setFullName(u.full_name || '');
      setAge(u.age != null ? String(u.age) : '');
      setOccupation(u.occupation || '');
      setCity(u.city || u.location || '');
      setBio(u.bio || '');
      setCleanliness(p.cleanliness ?? 3);
      setNoise(p.noise_tolerance ?? 3);
      setSleepSchedule(p.sleep_schedule || '');
      setInterests(p.interests || []);
    } catch (e: any) {
      notify(e?.message || 'Could not load profile');
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => { load(); }, [load]);

  const onSave = async () => {
    if (!user) { notify('Please log in'); return; }
    setSaving(true);
    try {
      const userUpdates: any = {
        full_name: fullName.trim(),
        age: age ? Number(age) : undefined,
        occupation: occupation.trim() || undefined,
        city: city.trim() || undefined,
        bio: bio.trim() || undefined,
      };
      const profileUpdates: any = {
        cleanliness,
        noise_tolerance: noise,
        sleep_schedule: sleepSchedule || undefined,
        interests,
      };
      await Promise.all([
        updateUser(user.id, userUpdates),
        updateProfile(user.id, profileUpdates),
      ]);
      notify('Profile saved');
      try { navigation.goBack(); } catch { /* no-op */ }
    } catch (e: any) {
      notify(e?.message || 'Could not save profile');
    } finally {
      setSaving(false);
    }
  };

  const toggleInterest = (t: string) =>
    setInterests((cur) => (cur.includes(t) ? cur.filter((x) => x !== t) : [...cur, t]));

  if (loading) {
    return (
      <WebPage>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 64 }}>
          <ActivityIndicator color={C.primary} />
        </View>
      </WebPage>
    );
  }

  return (
    <WebPage>
      <View style={{ flex: 1, flexDirection: 'row', backgroundColor: C.bg }}>
        <View style={s.nav}>
          <H3>Edit profile</H3>
          <Sub>{Math.round(((SECTIONS.indexOf(section) + 1) / SECTIONS.length) * 100)}% complete</Sub>
          <View style={{ marginTop: 16, gap: 4 }}>
            {SECTIONS.map((sec) => (
              <Pressable key={sec} onPress={() => setSection(sec)} style={[s.navItem, section === sec && s.navItemActive]}>
                <Text style={[s.navText, section === sec && s.navTextActive]}>{sec}</Text>
              </Pressable>
            ))}
          </View>
        </View>

        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 32, maxWidth: 720, width: '100%' }}>
          <H2>{section}</H2>
          <Sub>Update what people see on your profile</Sub>

          {section === 'Basics' ? (
            <View style={{ marginTop: 16, gap: 14 }}>
              <Field label="Full name" value={fullName} onChangeText={setFullName} placeholder="Jane Doe" />
              <Field label="Age" value={age} onChangeText={setAge} placeholder="26" keyboardType="numeric" />
              <Field label="Occupation" value={occupation} onChangeText={setOccupation} placeholder="Designer" />
              <Field label="City" value={city} onChangeText={setCity} placeholder="Brooklyn, NY" />
            </View>
          ) : null}

          {section === 'About me' ? (
            <View style={{ marginTop: 16 }}>
              <Text style={{ fontSize: 12, fontWeight: '600', color: C.ink2, marginBottom: 6 }}>Bio</Text>
              <TextInput
                value={bio}
                onChangeText={setBio}
                multiline
                numberOfLines={6}
                placeholder="Tell roommates about yourself…"
                placeholderTextColor={C.ink4}
                style={[s.input, { height: 140, textAlignVertical: 'top', paddingTop: 12 }]}
              />
            </View>
          ) : null}

          {section === 'Lifestyle' ? (
            <View style={{ marginTop: 16, gap: 16 }}>
              <RatingRow label="Cleanliness (1–5)" value={cleanliness} onChange={setCleanliness} />
              <RatingRow label="Noise tolerance (1–5)" value={noise} onChange={setNoise} />
              <Card>
                <Text style={{ fontSize: 14, fontWeight: '600', color: C.ink2, marginBottom: 8 }}>Sleep schedule</Text>
                <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                  {['Early bird', 'Night owl', 'Flexible'].map((opt) => (
                    <Pressable key={opt} onPress={() => setSleepSchedule(opt)}>
                      <Badge variant={sleepSchedule === opt ? 'primary' : 'neutral'}>{opt}</Badge>
                    </Pressable>
                  ))}
                </View>
              </Card>
            </View>
          ) : null}

          {section === 'Interests' ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 16 }}>
              {INTEREST_TAGS.map((t) => (
                <Pressable key={t} onPress={() => toggleInterest(t)}>
                  <Badge variant={interests.includes(t) ? 'primary' : 'neutral'}>{t}</Badge>
                </Pressable>
              ))}
            </View>
          ) : null}

          <View style={{ flexDirection: 'row', gap: 8, marginTop: 24 }}>
            <Button label={saving ? 'Saving…' : 'Save changes'} onPress={onSave} disabled={saving} />
            <Button label="Cancel" variant="outline" onPress={() => { try { navigation.goBack(); } catch { /* no-op */ } }} />
          </View>
        </ScrollView>
      </View>
    </WebPage>
  );
}

function Field({ label, value, onChangeText, placeholder, keyboardType }: { label: string; value: string; onChangeText: (v: string) => void; placeholder?: string; keyboardType?: 'default' | 'numeric' | 'email-address' }) {
  return (
    <View>
      <Text style={{ fontSize: 12, fontWeight: '600', color: C.ink2, marginBottom: 6 }}>{label}</Text>
      <TextInput value={value} onChangeText={onChangeText} placeholder={placeholder} placeholderTextColor={C.ink4} keyboardType={keyboardType} style={s.input} />
    </View>
  );
}

function RatingRow({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <Card>
      <Text style={{ fontSize: 14, fontWeight: '600', color: C.ink2 }}>{label}</Text>
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
        {[1, 2, 3, 4, 5].map((n) => (
          <Pressable key={n} onPress={() => onChange(n)} style={[s.ratingPip, n <= value && { backgroundColor: C.primary, borderColor: C.primary }]}>
            <Text style={{ color: n <= value ? '#fff' : C.ink2, fontWeight: '700' }}>{n}</Text>
          </Pressable>
        ))}
      </View>
    </Card>
  );
}

const s = StyleSheet.create({
  nav: { width: 220, padding: 24, borderRightWidth: 1, borderRightColor: C.lineLight, backgroundColor: C.bg },
  navItem: { paddingHorizontal: 12, paddingVertical: 10, borderRadius: 8 },
  navItemActive: { backgroundColor: C.primaryLight },
  navText: { fontSize: 14, color: C.ink2, fontWeight: '600' },
  navTextActive: { color: C.primaryDark },
  input: { height: 44, paddingHorizontal: 12, borderRadius: 8, borderWidth: 1, borderColor: C.line, backgroundColor: C.bg, fontSize: 14, color: C.ink, ...(({ outlineStyle: 'none' } as any)) },
  ratingPip: { width: 36, height: 36, borderRadius: 18, borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center', backgroundColor: C.bg },
});
