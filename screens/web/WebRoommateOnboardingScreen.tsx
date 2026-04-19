import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, Pressable, ActivityIndicator } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { C, Card, Badge, Button, H1, H2, H3, Sub, WebPage } from './_shell';
import { notify } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import { updateProfile, updateUser, getMyProfile } from '../../services/profileService';

const STEPS = ['Gender', 'Room', 'Dealbreakers', 'Sleep', 'Cleanliness', 'Noise'];

const GENDER_PREF: Array<{ k: string; label: string }> = [
  { k: 'any', label: 'Any gender' },
  { k: 'same_gender', label: 'Same gender as me' },
  { k: 'female_only', label: 'Female only' },
  { k: 'male_only', label: 'Male only' },
];
const ROOMS = ['Private room', 'Shared room', 'Either'];
const DEALBREAKERS = ['No smoking', 'No pets', 'No overnight guests', 'No loud parties', 'No drugs', 'No drinking'];
const SLEEP = [
  { k: 'early_bird', label: 'Early bird (before 10pm)' },
  { k: 'normal', label: 'Normal (10pm – midnight)' },
  { k: 'night_owl', label: 'Night owl (after midnight)' },
];

export default function WebRoommateOnboardingScreen() {
  const nav = useNavigation<any>();
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [step, setStep] = useState(0);

  const [gender, setGender] = useState<string>('any');
  const [room, setRoom] = useState<string>('Either');
  const [dealbreakers, setDealbreakers] = useState<string[]>([]);
  const [sleep, setSleep] = useState<string>('normal');
  const [clean, setClean] = useState<number>(3);
  const [noise, setNoise] = useState<number>(3);

  const load = useCallback(async () => {
    if (!user?.id) { setLoading(false); return; }
    try {
      const data = await getMyProfile(user.id);
      const p = data?.profile || {};
      if (p.household_gender_preference) setGender(p.household_gender_preference);
      if (Array.isArray(p.dealbreakers)) setDealbreakers(p.dealbreakers);
      if (p.sleep_schedule) setSleep(p.sleep_schedule);
      if (typeof p.cleanliness === 'number') setClean(p.cleanliness);
      if (typeof p.noise_tolerance === 'number') setNoise(p.noise_tolerance);
      if (data?.user?.room_preference) setRoom(data.user.room_preference);
    } catch {}
    setLoading(false);
  }, [user?.id]);

  useEffect(() => { load(); }, [load]);

  const toggleDealbreaker = (d: string) => {
    setDealbreakers(prev => prev.includes(d) ? prev.filter(x => x !== d) : [...prev, d]);
  };

  const save = async () => {
    if (!user?.id) return;
    setSaving(true);
    try {
      await updateProfile(user.id, {
        household_gender_preference: gender as any,
        dealbreakers,
        sleep_schedule: sleep,
        cleanliness: clean,
        noise_tolerance: noise,
      } as any);
      try { await updateUser(user.id, { room_preference: room } as any); } catch {}
      notify('Roommate preferences saved.');
      nav.navigate('WebExplore' as any);
    } catch (e: any) {
      notify(e?.message || 'Could not save');
    }
    setSaving(false);
  };

  if (!user) {
    return (
      <WebPage>
        <View style={{ padding: 40, alignItems: 'center' }}>
          <H2>Sign in to continue</H2>
          <View style={{ marginTop: 16 }}>
            <Button label="Sign in" onPress={() => nav.navigate('WebLogin' as any)} />
          </View>
        </View>
      </WebPage>
    );
  }
  if (loading) return <WebPage><View style={{ padding: 60, alignItems: 'center' }}><ActivityIndicator color={C.primary} /></View></WebPage>;

  const isLast = step === STEPS.length - 1;

  return (
    <WebPage>
      <View style={{ maxWidth: 720, alignSelf: 'center', width: '100%', padding: 24, gap: 16 }}>
        <View>
          <Sub>Step {step + 1} of {STEPS.length}</Sub>
          <H1 style={{ marginTop: 4 }}>{STEPS[step]}</H1>
        </View>

        <View style={{ height: 6, backgroundColor: C.bg3, borderRadius: 6, overflow: 'hidden' }}>
          <View style={{ width: `${((step + 1) / STEPS.length) * 100}%`, height: 6, backgroundColor: C.primary }} />
        </View>

        <Card>
          {step === 0 && (
            <View style={{ gap: 8 }}>
              <H3>Roommate gender preference</H3>
              {GENDER_PREF.map(o => (
                <ChoiceRow key={o.k} label={o.label} active={gender === o.k} onPress={() => setGender(o.k)} />
              ))}
            </View>
          )}
          {step === 1 && (
            <View style={{ gap: 8 }}>
              <H3>Room type</H3>
              {ROOMS.map(o => (
                <ChoiceRow key={o} label={o} active={room === o} onPress={() => setRoom(o)} />
              ))}
            </View>
          )}
          {step === 2 && (
            <View style={{ gap: 8 }}>
              <H3>Dealbreakers</H3>
              <Sub>Pick anything that's a no-go for you.</Sub>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
                {DEALBREAKERS.map(d => {
                  const on = dealbreakers.includes(d);
                  return (
                    <Pressable key={d} onPress={() => toggleDealbreaker(d)} style={{ paddingHorizontal: 14, paddingVertical: 10, borderRadius: 999, borderWidth: 1, borderColor: on ? C.primary : C.line, backgroundColor: on ? C.primaryLight : C.bg }}>
                      <Text style={{ fontSize: 13, fontWeight: '600', color: on ? C.primaryDark : C.ink }}>{d}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          )}
          {step === 3 && (
            <View style={{ gap: 8 }}>
              <H3>Sleep schedule</H3>
              {SLEEP.map(o => (
                <ChoiceRow key={o.k} label={o.label} active={sleep === o.k} onPress={() => setSleep(o.k)} />
              ))}
            </View>
          )}
          {step === 4 && (
            <View style={{ gap: 8 }}>
              <H3>Cleanliness — {clean} of 5</H3>
              <Sub>1 = relaxed · 5 = spotless</Sub>
              <Stars value={clean} onChange={setClean} />
            </View>
          )}
          {step === 5 && (
            <View style={{ gap: 8 }}>
              <H3>Noise tolerance — {noise} of 5</H3>
              <Sub>1 = need quiet · 5 = anything goes</Sub>
              <Stars value={noise} onChange={setNoise} />
            </View>
          )}
        </Card>

        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Button label="Back" variant="outline" onPress={() => step > 0 ? setStep(step - 1) : nav.goBack()} />
          {isLast
            ? <Button label={saving ? 'Saving…' : 'Finish'} icon="check" onPress={save} disabled={saving} />
            : <Button label="Next" icon="arrow-right" onPress={() => setStep(step + 1)} />}
        </View>
      </View>
    </WebPage>
  );
}

function ChoiceRow({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={{ flexDirection: 'row', alignItems: 'center', padding: 14, borderRadius: 12, borderWidth: 1, borderColor: active ? C.primary : C.line, backgroundColor: active ? C.primaryLight : C.bg, gap: 12 }}>
      <Feather name={active ? 'check-circle' : 'circle'} size={20} color={active ? C.primary : C.ink4} />
      <Text style={{ flex: 1, fontSize: 15, fontWeight: '600', color: C.ink }}>{label}</Text>
    </Pressable>
  );
}

function Stars({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  return (
    <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
      {[1, 2, 3, 4, 5].map(n => (
        <Pressable key={n} onPress={() => onChange(n)} style={{ width: 56, height: 56, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: n <= value ? C.primary : C.bg2, borderWidth: 1, borderColor: n <= value ? C.primary : C.line }}>
          <Text style={{ fontSize: 18, fontWeight: '800', color: n <= value ? '#fff' : C.ink3 }}>{n}</Text>
        </Pressable>
      ))}
    </View>
  );
}
