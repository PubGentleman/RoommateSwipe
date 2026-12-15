import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, Pressable, TextInput, ActivityIndicator, ScrollView } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { C, Card, Button, H1, H2, H3, Sub, WebPage } from './_shell';
import { notify } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import WholeApartmentPrefsForm from '../../components/wholeApartment/WholeApartmentPrefsForm';
import { isWholeRenterProfile } from '../../utils/wholeApartment';
import { WEB_WHOLE_PALETTE } from './_wholePalette';
import { updateProfile, updateUser, getMyProfile } from '../../services/profileService';
import { getNeighborhoodsByBorough } from '../../constants/neighborhoods';

const STEPS = ['Budget', 'Room type', 'Bedrooms', 'Move-in', 'Neighborhoods', 'Must-haves', 'Nice-to-haves'];
const ROOMS = ['Private room', 'Shared room', 'Studio', 'Whole apartment', 'Either'];
const BEDROOMS = [
  { v: 0, label: 'Studio' },
  { v: 1, label: '1 BR' },
  { v: 2, label: '2 BR' },
  { v: 3, label: '3 BR' },
  { v: 4, label: '4+ BR' },
];
const TIMELINES = [
  { k: 'asap', label: 'ASAP' },
  { k: '1mo', label: 'Within 1 month' },
  { k: '1_2mo', label: '1–2 months' },
  { k: '2_3mo', label: '2–3 months' },
  { k: 'flexible', label: 'Flexible' },
];
const MUST_HAVES = ['Laundry in unit', 'Dishwasher', 'Elevator', 'AC', 'Pet-friendly', 'Furnished'];
const NICE_TO_HAVES = ['Gym', 'Doorman', 'Virtual Doorman', 'Roof deck', 'Outdoor space', 'Parking', 'Utilities included', 'High ceilings', 'Natural light'];

function WebRoomPlaceSeekerOnboardingScreen() {
  const nav = useNavigation<any>();
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [step, setStep] = useState(0);

  const [budgetMin, setBudgetMin] = useState('1500');
  const [budgetMax, setBudgetMax] = useState('3500');
  const [room, setRoom] = useState<string>('Either');
  const [bedrooms, setBedrooms] = useState<number>(1);
  const [timeline, setTimeline] = useState<string>('1_2mo');
  const [city, setCity] = useState<string>('New York');
  const [neighborhoods, setNeighborhoods] = useState<string[]>([]);
  const [customNbhd, setCustomNbhd] = useState('');
  const [mustHaves, setMustHaves] = useState<string[]>([]);
  const [niceToHaves, setNiceToHaves] = useState<string[]>([]);

  const load = useCallback(async () => {
    if (!user?.id) { setLoading(false); return; }
    try {
      const data: any = await getMyProfile(user.id);
      const p = data?.profile || {};
      const u = data?.user || {};
      if (Array.isArray(p.preferred_neighborhoods)) setNeighborhoods(p.preferred_neighborhoods);
      if (Array.isArray(p.must_have_amenities)) setMustHaves(p.must_have_amenities);
      if (Array.isArray(p.amenities)) setNiceToHaves(p.amenities);
      if (typeof p.budget_min === 'number') setBudgetMin(String(p.budget_min));
      if (typeof p.budget_max === 'number') setBudgetMax(String(p.budget_max));
      if (typeof p.desired_bedroom_count === 'number') setBedrooms(p.desired_bedroom_count);
      if (p.move_in_timeline) setTimeline(p.move_in_timeline);
      if (u.room_preference) setRoom(u.room_preference);
      if (u.city) setCity(u.city);
    } catch {}
    setLoading(false);
  }, [user?.id]);

  useEffect(() => { load(); }, [load]);

  const toggleNbhd = (id: string) => setNeighborhoods(prev => {
    if (prev.includes(id)) return prev.filter(x => x !== id);
    if (prev.length >= 5) { notify('Pick up to 5 neighborhoods'); return prev; }
    return [...prev, id];
  });
  const toggleMust = (a: string) => setMustHaves(prev => prev.includes(a) ? prev.filter(x => x !== a) : [...prev, a]);
  const toggleNice = (a: string) => setNiceToHaves(prev => prev.includes(a) ? prev.filter(x => x !== a) : [...prev, a]);

  const addCustomNbhd = () => {
    const v = customNbhd.trim();
    if (!v) return;
    if (neighborhoods.length >= 5) { notify('Pick up to 5 neighborhoods'); return; }
    if (neighborhoods.includes(v)) return;
    setNeighborhoods([...neighborhoods, v]);
    setCustomNbhd('');
  };

  const save = async () => {
    if (!user?.id) return;
    const min = Number(budgetMin) || 0;
    const max = Number(budgetMax) || 0;
    if (min && max && min > max) { notify('Min budget must be less than max'); return; }
    setSaving(true);
    try {
      await updateProfile(user.id, {
        preferred_neighborhoods: neighborhoods,
        amenities: niceToHaves,
        must_have_amenities: mustHaves,
        budget_min: min || undefined,
        budget_max: max || undefined,
        desired_bedroom_count: bedrooms,
        move_in_timeline: timeline,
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
            <Button label="Sign in" onPress={() => nav.navigate('Login' as any)} />
          </View>
        </View>
      </WebPage>
    );
  }
  if (loading) return <WebPage><View style={{ padding: 60, alignItems: 'center' }}><ActivityIndicator color={C.primary} /></View></WebPage>;

  const isLast = step === STEPS.length - 1;
  const nbhdGroups = getNeighborhoodsByBorough(city);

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
            <View style={{ gap: 12 }}>
              <H3>Monthly budget (USD)</H3>
              <Sub>Total monthly rent you can afford for the whole place.</Sub>
              <View style={{ flexDirection: 'row', gap: 12, marginTop: 8 }}>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 12, fontWeight: '600', color: C.ink2, marginBottom: 6 }}>Min</Text>
                  <TextInput value={budgetMin} onChangeText={setBudgetMin} keyboardType="numeric" placeholder="1500" style={fieldStyle} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 12, fontWeight: '600', color: C.ink2, marginBottom: 6 }}>Max</Text>
                  <TextInput value={budgetMax} onChangeText={setBudgetMax} keyboardType="numeric" placeholder="3500" style={fieldStyle} />
                </View>
              </View>
            </View>
          )}
          {step === 1 && (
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
          {step === 2 && (
            <View style={{ gap: 8 }}>
              <H3>Bedrooms</H3>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
                {BEDROOMS.map(b => {
                  const on = bedrooms === b.v;
                  return (
                    <Pressable key={b.v} onPress={() => setBedrooms(b.v)} style={{ paddingHorizontal: 18, paddingVertical: 14, borderRadius: 12, borderWidth: 1, borderColor: on ? C.primary : C.line, backgroundColor: on ? C.primaryLight : C.bg }}>
                      <Text style={{ fontSize: 15, fontWeight: '700', color: on ? C.primaryDark : C.ink }}>{b.label}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          )}
          {step === 3 && (
            <View style={{ gap: 8 }}>
              <H3>When do you want to move in?</H3>
              {TIMELINES.map(o => {
                const on = timeline === o.k;
                return (
                  <Pressable key={o.k} onPress={() => setTimeline(o.k)} style={{ flexDirection: 'row', alignItems: 'center', padding: 14, borderRadius: 12, borderWidth: 1, borderColor: on ? C.primary : C.line, backgroundColor: on ? C.primaryLight : C.bg, gap: 12 }}>
                    <Feather name={on ? 'check-circle' : 'circle'} size={20} color={on ? C.primary : C.ink4} />
                    <Text style={{ flex: 1, fontSize: 15, fontWeight: '600', color: C.ink }}>{o.label}</Text>
                  </Pressable>
                );
              })}
            </View>
          )}
          {step === 4 && (
            <View style={{ gap: 12 }}>
              <H3>Preferred neighborhoods</H3>
              <Sub>Pick up to 5. {neighborhoods.length}/5 selected.</Sub>
              {nbhdGroups.size > 0 ? (
                <ScrollView style={{ maxHeight: 360 }} nestedScrollEnabled>
                  {Array.from(nbhdGroups.entries()).map(([borough, list]) => (
                    <View key={borough} style={{ marginTop: 8 }}>
                      <Text style={{ fontSize: 12, fontWeight: '700', color: C.ink3, marginBottom: 6, textTransform: 'uppercase' }}>{borough}</Text>
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                        {list.map(n => {
                          const on = neighborhoods.includes(n.label) || neighborhoods.includes(n.id);
                          return (
                            <Pressable key={n.id} onPress={() => toggleNbhd(n.label)} style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: on ? C.primary : C.line, backgroundColor: on ? C.primaryLight : C.bg }}>
                              <Text style={{ fontSize: 13, fontWeight: '600', color: on ? C.primaryDark : C.ink }}>{n.label}</Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    </View>
                  ))}
                </ScrollView>
              ) : (
                <Sub>No preset list for "{city}". Add neighborhoods below.</Sub>
              )}
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
                <TextInput value={customNbhd} onChangeText={setCustomNbhd} placeholder="Add another neighborhood" placeholderTextColor={C.ink4} style={[fieldStyle, { flex: 1, fontWeight: '500' as any }]} onSubmitEditing={addCustomNbhd} />
                <Button label="Add" variant="outline" onPress={addCustomNbhd} />
              </View>
              {neighborhoods.length > 0 ? (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>
                  {neighborhoods.map(n => (
                    <Pressable key={n} onPress={() => setNeighborhoods(neighborhoods.filter(x => x !== n))} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: C.primary }}>
                      <Text style={{ fontSize: 12, fontWeight: '700', color: '#fff' }}>{n}</Text>
                      <Feather name="x" size={12} color="#fff" />
                    </Pressable>
                  ))}
                </View>
              ) : null}
            </View>
          )}
          {step === 5 && (
            <View style={{ gap: 8 }}>
              <H3>Must-have amenities</H3>
              <Sub>We'll only show listings that have all of these.</Sub>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
                {MUST_HAVES.map(a => {
                  const on = mustHaves.includes(a);
                  return (
                    <Pressable key={a} onPress={() => toggleMust(a)} style={{ paddingHorizontal: 14, paddingVertical: 10, borderRadius: 999, borderWidth: 1, borderColor: on ? C.primary : C.line, backgroundColor: on ? C.primaryLight : C.bg }}>
                      <Text style={{ fontSize: 13, fontWeight: '600', color: on ? C.primaryDark : C.ink }}>{a}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          )}
          {step === 6 && (
            <View style={{ gap: 8 }}>
              <H3>Nice-to-have amenities</H3>
              <Sub>Optional. We'll prioritize listings that match.</Sub>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
                {NICE_TO_HAVES.map(a => {
                  const on = niceToHaves.includes(a);
                  return (
                    <Pressable key={a} onPress={() => toggleNice(a)} style={{ paddingHorizontal: 14, paddingVertical: 10, borderRadius: 999, borderWidth: 1, borderColor: on ? C.secondary : C.line, backgroundColor: on ? C.secondaryLight : C.bg }}>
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

const fieldStyle = { padding: 14, borderWidth: 1, borderColor: C.line, borderRadius: 12, fontSize: 16, color: C.ink, fontWeight: '700' as const };

/** Wave 1 (CTO-55): the whole-apartment onboarding step on web is the stepped whole-apartment form. */
export default function WebPlaceSeekerOnboardingScreen() {
  const nav = useNavigation<any>();
  const { user } = useAuth();
  if (user?.id && isWholeRenterProfile(user?.profileData)) {
    const done = () => nav.navigate('WebExplore' as any);
    return (
      <WebPage>
        <ScrollView contentContainerStyle={{ padding: 24, maxWidth: 640, width: '100%', alignSelf: 'center' }}>
          <H1>Your apartment search</H1>
          <Sub style={{ marginTop: 6, marginBottom: 16 }}>A few quick answers so we can show the apartments that fit</Sub>
          <WholeApartmentPrefsForm userId={user.id} p={WEB_WHOLE_PALETTE} stepped onSaved={done} onSkip={done} />
        </ScrollView>
      </WebPage>
    );
  }
  return <WebRoomPlaceSeekerOnboardingScreen />;
}
