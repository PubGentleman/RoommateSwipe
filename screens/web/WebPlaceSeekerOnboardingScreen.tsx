import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, Pressable, TextInput, ActivityIndicator } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { C, Card, Button, H1, H2, H3, Sub, WebPage } from './_shell';
import { notify } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import { updateProfile, updateUser, getMyProfile } from '../../services/profileService';

const STEPS = ['Room type', 'Neighborhoods', 'Nice-to-haves'];
const ROOMS = ['Private room', 'Shared room', 'Studio', 'Whole apartment', 'Either'];
const AMENITIES = ['Laundry in unit', 'Dishwasher', 'Gym', 'Doorman', 'Roof deck', 'Outdoor space', 'Pet-friendly', 'Parking', 'Elevator', 'AC', 'Furnished', 'Utilities included'];

export default function WebPlaceSeekerOnboardingScreen() {
  const nav = useNavigation<any>();
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [step, setStep] = useState(0);

  const [room, setRoom] = useState<string>('Either');
  const [neighborhoodsText, setNeighborhoodsText] = useState('');
  const [amenities, setAmenities] = useState<string[]>([]);

  const load = useCallback(async () => {
    if (!user?.id) { setLoading(false); return; }
    try {
      const data = await getMyProfile(user.id);
      const p = data?.profile || {};
      if (Array.isArray(p.preferred_neighborhoods)) setNeighborhoodsText(p.preferred_neighborhoods.join(', '));
      if (Array.isArray(p.amenities)) setAmenities(p.amenities);
      if (data?.user?.room_preference) setRoom(data.user.room_preference);
    } catch {}
    setLoading(false);
  }, [user?.id]);

  useEffect(() => { load(); }, [load]);

  const toggleAmenity = (a: string) => {
    setAmenities(prev => prev.includes(a) ? prev.filter(x => x !== a) : [...prev, a]);
  };

  const save = async () => {
    if (!user?.id) return;
    setSaving(true);
    try {
      const list = neighborhoodsText.split(',').map(s => s.trim()).filter(Boolean);
      await updateProfile(user.id, {
        preferred_neighborhoods: list,
        amenities,
      } as any);
      try { await updateUser(user.id, { room_preference: room } as any); } catch {}
      notify('Place preferences saved.');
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
              <H3>What kind of space?</H3>
              {ROOMS.map(o => (
                <Pressable key={o} onPress={() => setRoom(o)} style={{ flexDirection: 'row', alignItems: 'center', padding: 14, borderRadius: 12, borderWidth: 1, borderColor: room === o ? C.primary : C.line, backgroundColor: room === o ? C.primaryLight : C.bg, gap: 12 }}>
                  <Feather name={room === o ? 'check-circle' : 'circle'} size={20} color={room === o ? C.primary : C.ink4} />
                  <Text style={{ flex: 1, fontSize: 15, fontWeight: '600', color: C.ink }}>{o}</Text>
                </Pressable>
              ))}
            </View>
          )}
          {step === 1 && (
            <View style={{ gap: 8 }}>
              <H3>Preferred neighborhoods</H3>
              <Sub>Comma-separated. e.g. "Williamsburg, Bushwick, Astoria"</Sub>
              <TextInput
                value={neighborhoodsText}
                onChangeText={setNeighborhoodsText}
                placeholder="Williamsburg, Bushwick, Astoria"
                placeholderTextColor={C.ink4}
                style={{ marginTop: 8, padding: 14, borderWidth: 1, borderColor: C.line, borderRadius: 12, fontSize: 15, color: C.ink, minHeight: 96 }}
                multiline
              />
            </View>
          )}
          {step === 2 && (
            <View style={{ gap: 8 }}>
              <H3>Nice-to-have amenities</H3>
              <Sub>Optional. We'll prioritize listings that match.</Sub>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
                {AMENITIES.map(a => {
                  const on = amenities.includes(a);
                  return (
                    <Pressable key={a} onPress={() => toggleAmenity(a)} style={{ paddingHorizontal: 14, paddingVertical: 10, borderRadius: 999, borderWidth: 1, borderColor: on ? C.secondary : C.line, backgroundColor: on ? C.secondaryLight : C.bg }}>
                      <Text style={{ fontSize: 13, fontWeight: '600', color: on ? '#0F766E' : C.ink }}>{a}</Text>
                    </Pressable>
                  );
                })}
              </View>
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
