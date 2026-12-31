import { nextAfterLifestyle } from '../../utils/renterOnboardingFlow';
import { WAVE2_D3 } from '../../theme/wave2D3';
import { D3B2, D3OnboardingProgress } from '../../components/d3/batch2Tokens';
import { isWholeRenterProfile } from '../../utils/wholeApartment';
import React, { useCallback, useEffect, useState } from 'react';
import { BudgetRangeSlider } from '../../components/BudgetRangeSlider';
import { BUDGET_NO_LIMIT } from '../../utils/money';
import { View, Text, Pressable, TextInput, ActivityIndicator } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { C, Card, Button, H1, H2, H3, Sub, WebPage } from './_shell';
import { notify } from './_actions';
import { GENDER_PREFERENCES_ENABLED } from '../../constants/featureFlags';
import { RoommateGenderOptIn, genderOptInSavedFields } from '../../components/RoommateGenderOptIn';
import { gateGenderPreferenceChange } from '../../utils/genderPreferenceConfirm';
import { genderPreferenceConfirmStore } from '../../utils/genderPreferenceConfirmStore';
import { useConfirm } from '../../contexts/ConfirmContext';
import { useAuth } from '../../contexts/AuthContext';
import { supabase } from '../../lib/supabase';
import { updateProfile, getMyProfile } from '../../services/profileService';
// onboard-fix-1215: room type is saved to profiles.room_type (it was written to users.room_preference, which does not exist),
// the wizard keeps its answers + step across a reload, and renters are asked for their move-in date.
import { roomLabelToProfileRoomType, profileRoomTypeToLabel } from '../../utils/onboardingRoomType';
import { useWizardDraft } from '../../hooks/useWizardDraft';
import { moveInDateProblem } from '../../utils/onboardingMoveIn';
import MoveBasicsFields from '../../components/MoveBasicsFields';
import { budgetAnswerOf } from '../../supabase/functions/_shared/matching/moveBasics';

const GENDER_STEP = 4; // index of 'Gender' in STEPS
const MOVE_IN_STEP = 2;
const STEPS = ['Budget', 'Room', 'Move-in', 'Roommates', 'Gender', 'Dealbreakers', 'Sleep', 'Cleanliness', 'Noise', 'Ideal roommate'];
const DRAFT_VERSION = 1;

type RoommateDraft = {
  budgetMin: string; budgetMax: string; gender: string; room: string; roommateCount: number;
  dealbreakers: string[]; sleep: string; clean: number; noise: number; idealRoommate: string; moveInDate: string;
};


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
const ROOMMATE_COUNTS = [1, 2, 3, 4];

export default function WebRoommateOnboardingScreen() {
  const nav = useNavigation<any>();
  const { user, refreshSession } = useAuth();
  const { confirm } = useConfirm();
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    if (isWholeRenterProfile(user?.profileData)) {
      try { nav.navigate('WebPlaceSeekerOnboarding' as any); } catch { /* no-op */ }
    }
  }, [user?.profileData, nav]);
  const [saving, setSaving] = useState(false);
  const [step, setStep] = useState(0);

  const [budgetMin, setBudgetMin] = useState('1000');
  const [budgetMax, setBudgetMax] = useState('2500');
  const [gender, setGender] = useState<string>('any');
  // Dec 24 2026: explicit opt-in toggle, OFF by default.
  const [genderOptIn, setGenderOptIn] = useState<boolean>(false);
  const [room, setRoom] = useState<string>('Either');
  const [roommateCount, setRoommateCount] = useState<number>(1);
  const [dealbreakers, setDealbreakers] = useState<string[]>([]);
  const [sleep, setSleep] = useState<string>('normal');
  const [clean, setClean] = useState<number>(3);
  const [noise, setNoise] = useState<number>(3);
  const [idealRoommate, setIdealRoommate] = useState('');
  const [moveInDate, setMoveInDate] = useState('');
  const [savedMoveIn, setSavedMoveIn] = useState('');
  const [moveProblem, setMoveProblem] = useState<string | null>(null);
  // Answers already given in "Your move": those steps are not asked again (pre-filled, skipped).
  const [answeredBefore, setAnsweredBefore] = useState<{ budget: boolean; moveIn: boolean }>({ budget: false, moveIn: false });
  const skippedInitial = React.useRef(false);

  const load = useCallback(async () => {
    if (!user?.id) { setLoading(false); return; }
    try {
      const data: any = await getMyProfile(user.id);
      const p = data?.profile || {};
      const u = data?.user || {};
      if (p.household_gender_preference) setGender(p.household_gender_preference);
      setGenderOptIn(p.gender_filter_opt_in === true);
      if (Array.isArray(p.dealbreakers)) setDealbreakers(p.dealbreakers);
      if (p.sleep_schedule) setSleep(p.sleep_schedule);
      if (typeof p.cleanliness === 'number') setClean(p.cleanliness);
      if (typeof p.noise_tolerance === 'number') setNoise(p.noise_tolerance);
      if (typeof p.budget_min === 'number') setBudgetMin(String(p.budget_min));
      if (p.budget_no_limit === true || (typeof p.budget_max === 'number' && p.budget_max >= BUDGET_NO_LIMIT)) setBudgetMax('');
      else if (typeof p.budget_max === 'number') setBudgetMax(String(p.budget_max));
      if (typeof p.desired_roommate_count === 'number') setRoommateCount(p.desired_roommate_count);
      if (p.ideal_roommate_text) setIdealRoommate(p.ideal_roommate_text);
      const savedRoom = profileRoomTypeToLabel(p.room_type, ROOMS);
      if (savedRoom) setRoom(savedRoom);
      if (typeof p.move_in_date === 'string' && p.move_in_date) { setMoveInDate(p.move_in_date.slice(0, 10)); setSavedMoveIn(p.move_in_date.slice(0, 10)); }
      setAnsweredBefore({ budget: !!budgetAnswerOf(p), moveIn: typeof p.move_in_date === 'string' && !!p.move_in_date });
    } catch {}
    setLoading(false);
  }, [user?.id]);

  useEffect(() => { load(); }, [load]);

  const draftData: RoommateDraft = { budgetMin, budgetMax, gender, room, roommateCount, dealbreakers, sleep, clean, noise, idealRoommate, moveInDate };
  const draft = useWizardDraft<RoommateDraft>({
    name: 'roommate-prefs', userId: user?.id, version: DRAFT_VERSION, maxStep: STEPS.length - 1, ready: !loading && !!user?.id,
    step, data: draftData,
    onRestore: (d) => {
      const v = d.data;
      if (typeof v.budgetMin === 'string') setBudgetMin(v.budgetMin);
      if (typeof v.budgetMax === 'string') setBudgetMax(v.budgetMax);
      if (typeof v.gender === 'string') setGender(v.gender);
      if (typeof v.room === 'string' && ROOMS.includes(v.room)) setRoom(v.room);
      if (typeof v.roommateCount === 'number') setRoommateCount(v.roommateCount);
      if (Array.isArray(v.dealbreakers)) setDealbreakers(v.dealbreakers);
      if (typeof v.sleep === 'string') setSleep(v.sleep);
      if (typeof v.clean === 'number') setClean(v.clean);
      if (typeof v.noise === 'number') setNoise(v.noise);
      if (typeof v.idealRoommate === 'string') setIdealRoommate(v.idealRoommate);
      if (typeof v.moveInDate === 'string') setMoveInDate(v.moveInDate);
      let st = d.step;
      if (st === GENDER_STEP && !GENDER_PREFERENCES_ENABLED) st = GENDER_STEP + 1;
      setStep(st);
    },
  });

  const goNext = () => {
    if (step === MOVE_IN_STEP) {
      const problem = moveInDateProblem(moveInDate, { savedMoveIn });
      if (problem) { setMoveProblem(problem); return; }
    }
    setStep(stepForward(step));
  };

  const isAnsweredStep = (i: number) => (i === 0 && answeredBefore.budget) || (i === MOVE_IN_STEP && answeredBefore.moveIn);
  const stepForward = (from: number) => { let n = from + 1; if (n === GENDER_STEP && !GENDER_PREFERENCES_ENABLED) n += 1; while (n < STEPS.length - 1 && isAnsweredStep(n)) n += 1; return n; };
  const stepBack = (from: number) => { let n = from - 1; if (n === GENDER_STEP && !GENDER_PREFERENCES_ENABLED) n -= 1; while (n > 0 && isAnsweredStep(n)) n -= 1; return n; };
  useEffect(() => {
    if (loading || skippedInitial.current) return;
    skippedInitial.current = true;
    // Open on the first step that still needs an answer when budget / move-in were already saved.
    setStep((cur) => { let n = cur; while (n < STEPS.length - 1 && isAnsweredStep(n)) n += 1; return n; });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, answeredBefore]);

  const toggleDealbreaker = (d: string) => {
    setDealbreakers(prev => prev.includes(d) ? prev.filter(x => x !== d) : [...prev, d]);
  };

  const save = async () => {
    if (!user?.id) return;
    const moveIssue = moveInDateProblem(moveInDate, { savedMoveIn });
    if (moveIssue) { setMoveProblem(moveIssue); setStep(MOVE_IN_STEP); return; }
    const min = Number(budgetMin) || 0;
    const max = Number(budgetMax) || 0;
    if (min && max && min > max) { notify('Min budget must be less than max'); return; }
    setSaving(true);
    try {
      const roomType = roomLabelToProfileRoomType(room);
      await updateProfile(user.id, {
        ...(roomType ? { room_type: roomType } : {}),
        ...(moveInDate ? { move_in_date: moveInDate } : {}),
        ...(GENDER_PREFERENCES_ENABLED ? genderOptInSavedFields({ optedIn: genderOptIn, preference: gender }) : {}),
        dealbreakers,
        sleep_schedule: sleep,
        cleanliness: clean,
        noise_tolerance: noise,
        budget_min: min || undefined,
        budget_max: max || undefined,
        desired_roommate_count: roommateCount,
        ideal_roommate_text: idealRoommate.trim() || undefined,
      } as any);
      try {
        const { data } = await supabase.auth.getSession();
        if (data?.session) await refreshSession(data.session);
      } catch { /* non-blocking */ }
      await draft.clear();
      notify('Roommate preferences saved.');
      nav.navigate((user?.onboardingStep === 'profile' ? nextAfterLifestyle() : 'WebExplore') as any);
    } catch (e: any) {
      notify(e?.message || 'Could not save');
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

  const isLast = step === STEPS.length - 1;
  const VISIBLE_STEPS = STEPS.filter((_, i) => {
    if (i === GENDER_STEP && !GENDER_PREFERENCES_ENABLED) return false;
    if (i !== step && isAnsweredStep(i)) return false;
    return true;
  });
  const visibleIndex = Math.max(0, VISIBLE_STEPS.indexOf(STEPS[step]));

  return (
    <WebPage bg={WAVE2_D3.canvas}>
      <View style={{ maxWidth: 720, alignSelf: 'center', width: '100%', padding: 24, gap: 16 }}>
        <View>
          <D3OnboardingProgress
          currentStep={3}
          totalSteps={6}
          stepName="Lifestyle"
          skippable
          onSkip={() => { try { nav.navigate('WebPlaceSeekerOnboarding' as any); } catch { /* no-op */ } }}
          testID="batch2-step3-progress"
        />
        <H1 style={{ marginTop: 4 }}>{step === GENDER_STEP ? 'Optional: roommate gender preference' : STEPS[step]}</H1>
          {step === GENDER_STEP ? <Sub style={{ marginTop: 4 }}>Optional and off unless you turn it on. It only affects roommate matching. Leave it off to skip; change it later in Settings.</Sub> : null}
        </View>

        <View style={{ height: 6, backgroundColor: C.bg3, borderRadius: 6, overflow: 'hidden' }}>
          <View style={{ width: `${((visibleIndex + 1) / VISIBLE_STEPS.length) * 100}%`, height: 6, backgroundColor: C.primary }} />
        </View>

        <Card>
          {step === 0 && (
            <View style={{ gap: 12 }}>
              <H3>Monthly budget (USD)</H3>
              <Sub>Your share of rent each month — we'll match you with places and roommates in range.</Sub>
              <BudgetRangeSlider
                minValue={budgetMin.trim() ? Number(budgetMin.replace(/[^0-9]/g, '')) || 0 : 0}
                maxValue={budgetMax.trim() ? (Number(budgetMax.replace(/[^0-9]/g, '')) || BUDGET_NO_LIMIT) : BUDGET_NO_LIMIT}
                onMinChange={(v) => setBudgetMin(String(v))}
                onMaxChange={(v) => setBudgetMax(v >= BUDGET_NO_LIMIT ? '' : String(v))}
              />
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
          {step === MOVE_IN_STEP && (
            <View style={{ gap: 8 }}>
              <Sub>We use this to show you places and roommates that fit your timing.</Sub>
              <MoveBasicsFields
                dateOnly
                value={{ moveInDate, budgetMax: null, noLimit: false, lease: null, leaseFlexible: null }}
                onChange={(v) => { setMoveInDate(v.moveInDate); setMoveProblem(null); }}
                savedMoveIn={savedMoveIn || null}
                colors={{ ink: C.ink, muted: C.ink3, primary: C.primary, line: C.line, bg: C.bg, onPrimary: C.onPrimary, danger: C.error }}
              />
              {moveProblem ? <Text style={{ color: C.error, fontSize: 14, fontWeight: '600' }}>{moveProblem}</Text> : null}
            </View>
          )}
          {step === 3 && (
            <View style={{ gap: 8 }}>
              <H3>How many roommates do you want?</H3>
              <Sub>Not counting yourself.</Sub>
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
                {ROOMMATE_COUNTS.map(n => {
                  const on = roommateCount === n;
                  return (
                    <Pressable key={n} onPress={() => setRoommateCount(n)} style={{ flex: 1, paddingVertical: 16, borderRadius: 12, borderWidth: 1, borderColor: on ? C.primary : C.line, backgroundColor: on ? C.primaryLight : C.bg, alignItems: 'center' }}>
                      <Text style={{ fontSize: 18, fontWeight: '800', color: on ? C.primaryDark : C.ink }}>{n === 4 ? '4+' : n}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          )}
          {step === 4 && (
            <View style={{ gap: 8 }}>
              <RoommateGenderOptIn
                value={{ optedIn: genderOptIn, preference: gender }}
                onChange={(next) => { setGenderOptIn(next.optedIn); setGender(next.preference); }}
                userId={user?.id}
                ask={(o) => confirm(o)}
              />
            </View>
          )}
          {step === 5 && (
            <View style={{ gap: 8 }}>
              <H3>Dealbreakers</H3>
              <Sub>Pick anything that's a no-go for you.</Sub>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
                {DEALBREAKERS.map(d => {
                  const on = dealbreakers.includes(d);
                  return (
                    <Pressable key={d} onPress={() => toggleDealbreaker(d)} style={{ paddingHorizontal: 14, paddingVertical: 10, minHeight: 44, justifyContent: 'center', borderRadius: 999, borderWidth: 1, borderColor: on ? C.primary : C.line, backgroundColor: on ? C.primaryLight : C.bg }}>
                      <Text style={{ fontSize: 14, fontWeight: '600', color: on ? C.primaryDark : C.ink }}>{d}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          )}
          {step === 6 && (
            <View style={{ gap: 8 }}>
              <H3>Sleep schedule</H3>
              {SLEEP.map(o => (
                <ChoiceRow key={o.k} label={o.label} active={sleep === o.k} onPress={() => setSleep(o.k)} />
              ))}
            </View>
          )}
          {step === 7 && (
            <View style={{ gap: 8 }}>
              <H3>Cleanliness — {clean} of 5</H3>
              <Sub>1 = relaxed · 5 = spotless</Sub>
              <Stars value={clean} onChange={setClean} />
            </View>
          )}
          {step === 8 && (
            <View style={{ gap: 8 }}>
              <H3>Noise tolerance — {noise} of 5</H3>
              <Sub>1 = need quiet · 5 = anything goes</Sub>
              <Stars value={noise} onChange={setNoise} />
            </View>
          )}
          {step === 9 && (
            <View style={{ gap: 10 }}>
              <H3>Describe your ideal roommate</H3>
              <Sub>Optional — Pi uses this to surface better matches. Up to 500 characters.</Sub>
              <TextInput
                value={idealRoommate}
                onChangeText={(v) => setIdealRoommate(v.slice(0, 500))}
                multiline
                placeholder="Easygoing, respectful of quiet hours, into cooking and the occasional movie night..."
                placeholderTextColor={C.ink4}
                style={{ marginTop: 4, padding: 14, borderWidth: 1, borderColor: C.line, borderRadius: 12, fontSize: 16, color: C.ink, minHeight: 140, textAlignVertical: 'top' }}
              />
              <Text style={{ fontSize: 14, color: C.ink3, alignSelf: 'flex-end' }}>{idealRoommate.length}/500</Text>
            </View>
          )}
        </Card>

        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Button label={visibleIndex === 0 ? 'Exit' : 'Back'} variant="outline" onPress={() => {
            const b = step > 0 ? stepBack(step) : -1;
            if (b >= 0 && !isAnsweredStep(b)) setStep(b);
            else if (nav.canGoBack?.()) nav.goBack();
            else nav.navigate('WebExplore' as any);
          }} />
          {isLast
            ? <Button label={saving ? 'Saving…' : 'Finish'} icon="check" onPress={save} disabled={saving} />
            : <Button label="Next" icon="arrow-right" onPress={goNext} />}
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
          <Text style={{ fontSize: 18, fontWeight: '800', color: n <= value ? '#111111' : C.ink3 }}>{n}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const fieldStyle = { padding: 14, borderWidth: 1, borderColor: C.line, borderRadius: 12, fontSize: 16, color: C.ink, fontWeight: '700' as const };
