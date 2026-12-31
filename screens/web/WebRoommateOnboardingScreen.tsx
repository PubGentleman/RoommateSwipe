import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, ActivityIndicator } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { D3B2, D3Chip, D3OnboardingProgress, D3_PHOTOS } from '../../components/d3/batch2Tokens';
import { Batch2OnboardingLayout, Batch2Actions, Batch2Heading, b2 } from '../../components/onboarding/Batch2Layout';
import { petsFormFromRow, petsFormToSave } from '../../components/PetsFields';
import { useAuth } from '../../contexts/AuthContext';
import { supabase } from '../../lib/supabase';
import { updateProfile, getMyProfile } from '../../services/profileService';
import { isWholeRenterProfile } from '../../utils/wholeApartment';
import { nextAfterLifestyle } from '../../utils/renterOnboardingFlow';
import { WAVE2_D3 } from '../../theme/wave2D3';
import { C, Button, H2, WebPage } from './_shell';
import { notify } from './_actions';

const SLEEP = [
  { k: 'early_bird', label: 'Early riser (before 8am)' },
  { k: 'flexible', label: 'Flexible' },
  { k: 'night_owl', label: 'Night owl' },
];
// Existing scale: 1 = relaxed, 5 = spotless.
const CLEAN = [
  { v: 5, label: 'Very tidy' },
  { v: 3, label: 'Clean enough' },
  { v: 1, label: 'Relaxed' },
];

// Canonical noise mapping (supabase/functions/_shared/matching/profile.ts): Quiet = 1, Moderate = 3, Lively = 5.
const NOISE = [
  { v: 1, label: 'Quiet' },
  { v: 3, label: 'Moderate' },
  { v: 5, label: 'Lively' },
];
function noiseBucket(v: unknown): number | null {
  if (v === 'prefer_quiet') return 1;
  if (v === 'normal_noise') return 3;
  if (v === 'loud_environments') return 5;
  if (typeof v !== 'number') return null;
  if (v <= 1) return 1;
  if (v <= 3) return 3;
  return 5;
}
const DEALBREAKERS = [
  { k: 'no_smokers', label: 'No smokers' },
  { k: 'no_cats', label: 'No cats' },
  { k: 'no_dogs', label: 'No dogs' },
  { k: 'no_pets', label: 'No pets at all' },
  { k: 'private_bathroom', label: 'Private bathroom' },
  { k: 'no_overnight_guests', label: 'No overnight guests' },
  { k: 'quiet_hours', label: 'Strict quiet hours' },
  { k: 'no_wfh_all_day', label: 'WFH all day (I need privacy)' },
];
const MAX_DEALBREAKERS = 3;

function cleanBucket(v: unknown): number | null {
  if (typeof v !== 'number') return null;
  if (v >= 4) return 5;
  if (v <= 2) return 1;
  return 3;
}

export default function WebRoommateOnboardingScreen() {
  const nav = useNavigation<any>();
  const returnToEdit = !!(useRoute<any>()?.params?.returnToEditProfile);
  const { user, refreshSession } = useAuth();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sleep, setSleep] = useState<string | null>(null);
  const [clean, setClean] = useState<number | null>(null);
  const [guests, setGuests] = useState(false);
  const [noise, setNoise] = useState<number | null>(null);
  const [dealbreakers, setDealbreakers] = useState<string[]>([]);
  const [nonSmoker, setNonSmoker] = useState(false);
  const [pets, setPets] = useState(false);
  const initialProfile = useRef<Record<string, any>>({});
  const changed = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (isWholeRenterProfile(user?.profileData)) {
      try { nav.navigate('WebPlaceSeekerOnboarding' as any); } catch { /* no-op */ }
    }
  }, [user?.profileData, nav]);

  const load = useCallback(async () => {
    if (!user?.id) { setLoading(false); return; }
    try {
      const data: any = await getMyProfile(user.id);
      const p = data?.profile || {};
      initialProfile.current = p;
      const s = p.sleep_schedule || null;
      setSleep(s === 'normal' ? 'flexible' : s === 'Early bird' || s === 'early_sleeper' ? 'early_bird' : s === 'Night owl' || s === 'late_sleeper' ? 'night_owl' : s === 'Flexible' ? 'flexible' : s);
      setClean(cleanBucket(p.cleanliness));
      setGuests(p.guests === 'occasionally');
      setNoise(noiseBucket(p.noise_tolerance));
      setDealbreakers(Array.isArray(p.dealbreakers) ? p.dealbreakers.filter((d: unknown) => typeof d === 'string') : []);
      setNonSmoker(p.smoking === false || p.smoking === 'no');
      setPets(petsFormFromRow(p).okay === 'yes');
    } catch (e: any) {
      setError(e?.message || 'Could not load your profile. Check your connection and try again.');
    }
    setLoading(false);
  }, [user?.id]);

  useEffect(() => { load(); }, [load]);

  const destination = () => returnToEdit ? 'WebProfileQuestionnaire' : user?.onboardingStep === 'profile' ? nextAfterLifestyle() : 'WebExplore';

  const save = async () => {
    if (!user?.id || saving) return;
    setSaving(true); setError(null);
    try {
      const updates: Record<string, any> = {};
      const c = changed.current;
      if (c.has('sleep')) updates.sleep_schedule = sleep;
      if (c.has('clean')) updates.cleanliness = clean;
      if (c.has('guests')) updates.guests = guests ? 'occasionally' : null;
      if (c.has('noise')) updates.noise_tolerance = noise;
      if (c.has('dealbreakers')) updates.dealbreakers = dealbreakers;
      if (c.has('smoking')) updates.smoking = nonSmoker ? false : null;
      if (c.has('pets')) {
        const form = petsFormFromRow(initialProfile.current);
        Object.assign(updates, petsFormToSave({ ...form, okay: pets ? 'yes' : null }));
        updates.pets_okay = pets ? 'yes' : null;
        if (initialProfile.current.has_pets === false && !pets) updates.pets = null;
        if (initialProfile.current.pets_needs_review != null) updates.pets_needs_review = initialProfile.current.pets_needs_review;
      }
      if (Object.keys(updates).length) await updateProfile(user.id, updates as any);
      try {
        const { data } = await supabase.auth.getSession();
        if (data?.session) await refreshSession(data.session);
      } catch { /* non-blocking */ }
      if (returnToEdit && nav.canGoBack()) nav.goBack();
      else nav.navigate(destination() as any);
    } catch (e: any) {
      setError(e?.message || 'Could not save');
    }
    setSaving(false);
  };

  if (!user) {
    return (
      <WebPage bg={WAVE2_D3.canvas}>
        <View style={{ padding: 40, alignItems: 'center' }}>
          <H2>Sign in to continue</H2>
          <View style={{ marginTop: 16 }}>
            <Button label="Sign in" onPress={() => nav.navigate('Login' as any)} />
          </View>
        </View>
      </WebPage>
    );
  }
  if (loading) return <WebPage bg={WAVE2_D3.canvas}><View style={{ padding: 60, alignItems: 'center' }}><ActivityIndicator color={C.primary} /></View></WebPage>;

  const chips = { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: 8 };
  const third = [
    { k: 'guests', label: 'Occasional guests', on: guests, set: setGuests },
    { k: 'smoking', label: 'Non-smoker', on: nonSmoker, set: setNonSmoker },
    { k: 'pets', label: 'Pets ok', on: pets, set: setPets },
  ];

  return (
    <Batch2OnboardingLayout heroImage={D3_PHOTOS.dinner} heroHeading="Match on how you actually live."
      heroSubheading="Sleep schedules, tidiness, and guest habits — skip any question you'd rather leave open.">
      <D3OnboardingProgress currentStep={3} totalSteps={6} stepName="Lifestyle" skippable
        onSkip={() => { if (!saving) { if (returnToEdit && nav.canGoBack()) nav.goBack(); else nav.navigate((returnToEdit ? 'WebProfileQuestionnaire' : 'WebPlaceSeekerOnboarding') as any); } }} testID="batch2-step3-progress" />
      <Batch2Heading title="How do you live day to day?" lead="Answer what matters most to you — optional questions can be skipped." />
      <View style={b2.group}>
        <Text style={b2.groupTitle}>Sleep schedule</Text>
        <View style={chips}>
          {SLEEP.map((o) => <D3Chip key={o.k} label={o.label} selected={sleep === o.k} disabled={saving}
            testID={'lifestyle-sleep-' + o.k}
            onPress={() => { changed.current.add('sleep'); setSleep(sleep === o.k ? null : o.k); }} />)}
        </View>
      </View>
      <View style={b2.group}>
        <Text style={b2.groupTitle}>Kitchen & common areas</Text>
        <View style={chips}>
          {CLEAN.map((o) => <D3Chip key={o.v} label={o.label} selected={clean === o.v} disabled={saving}
            testID={'lifestyle-clean-' + o.v}
            onPress={() => { changed.current.add('clean'); setClean(clean === o.v ? null : o.v); }} />)}
        </View>
      </View>
      <View style={b2.group}>
        <Text style={b2.groupTitle}>Guests & smoking</Text>
        <View style={chips}>
          {third.map((o) => <D3Chip key={o.k} label={o.label} selected={o.on} disabled={saving}
            testID={'lifestyle-' + o.k}
            onPress={() => { changed.current.add(o.k); o.set(!o.on); }} />)}
        </View>
      </View>
      <View style={b2.group}>
        <Text style={b2.groupTitle}>Noise tolerance</Text>
        <View style={chips}>
          {NOISE.map((o) => <D3Chip key={o.v} label={o.label} selected={noise === o.v} disabled={saving}
            testID={'lifestyle-noise-' + o.v}
            onPress={() => { changed.current.add('noise'); setNoise(noise === o.v ? null : o.v); }} />)}
        </View>
      </View>
      <View style={b2.group}>
        <Text style={b2.groupTitle}>Dealbreakers (optional, up to 3)</Text>
        <View style={chips}>
          {DEALBREAKERS.map((o) => {
            const on = dealbreakers.includes(o.k);
            const capped = !on && dealbreakers.length >= MAX_DEALBREAKERS;
            return <D3Chip key={o.k} label={o.label} selected={on} disabled={saving || capped}
              testID={'lifestyle-dealbreaker-' + o.k}
              onPress={() => {
                changed.current.add('dealbreakers');
                setDealbreakers(on ? dealbreakers.filter((d) => d !== o.k) : dealbreakers.length < MAX_DEALBREAKERS ? [...dealbreakers, o.k] : dealbreakers);
              }} />;
          })}
        </View>
      </View>
      {error ? <Text accessibilityRole="alert" style={b2.error}>{error}</Text> : null}
      <Batch2Actions
        onBack={() => {
          if (nav.canGoBack?.()) nav.goBack();
          else nav.navigate((user.onboardingStep === 'profile' ? 'OnboardingProfile' : 'WebProfileQuestionnaire') as any);
        }}
        onContinue={save} loading={saving} backTestID="lifestyle-back" continueTestID="lifestyle-continue" />
    </Batch2OnboardingLayout>
  );
}
