import { Batch2OnboardingLayout, Batch2Actions, Batch2Heading, b2 } from '../../components/onboarding/Batch2Layout';
import { D3_PHOTOS, FONT_SANS } from '../../components/d3/batch2Tokens';
import { BATCH2_NYC_NEIGHBORHOODS, BATCH2_MUST_HAVES } from '../../components/onboarding/ApartmentPrefsForm';
import { NYC_AREA_OPTIONS } from '../../utils/firstProfileWizard';
import { parseMoneyInput } from '../../utils/money';
import { resetMyApartmentFitCache } from '../../hooks/useMyApartmentFit';
import { ApartmentPrefsForm } from '../../components/onboarding/ApartmentPrefsForm';
import { nextAfterApartmentPrefs } from '../../utils/renterOnboardingFlow';
import { WAVE2_D3 } from '../../theme/wave2D3';
import { D3B2, D3OnboardingProgress } from '../../components/d3/batch2Tokens';
import React, { useCallback, useEffect, useState } from 'react';
import { BudgetRangeSlider } from '../../components/BudgetRangeSlider';
import { BUDGET_NO_LIMIT } from '../../utils/money';
import { View, Text, Pressable, TextInput, ActivityIndicator, ScrollView } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { C, Card, Button, H1, H2, H3, Sub, WebPage } from './_shell';
import { notify } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import { isWholeRenterProfile } from '../../utils/wholeApartment';
import { WEB_WHOLE_PALETTE } from './_wholePalette';
import { updateProfile, updateUser, getMyProfile } from '../../services/profileService';
// onboard-fix-1215: room type is saved to profiles.room_type (it was written to users.room_preference, which does not exist),
// the wizard keeps its answers + step across a reload, and the Move-in step also asks for the move-in date (profiles.move_in_date).
import { roomLabelToProfileRoomType, profileRoomTypeToLabel } from '../../utils/onboardingRoomType';
import { useWizardDraft } from '../../hooks/useWizardDraft';
import { moveInDateProblem } from '../../utils/onboardingMoveIn';
import MoveBasicsFields from '../../components/MoveBasicsFields';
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
const DRAFT_VERSION = 1;

type PlaceDraft = {
  budgetMin: string; budgetMax: string; room: string; bedrooms: number; timeline: string; moveInDate: string;
  city: string; neighborhoods: string[]; mustHaves: string[]; niceToHaves: string[];
};

const NICE_TO_HAVES = ['Gym', 'Doorman', 'Virtual Doorman', 'Roof deck', 'Outdoor space', 'Parking', 'Utilities included', 'High ceilings', 'Natural light'];

import { MUST_HAVES as WHOLE_MUST_HAVES } from '../../utils/wholeApartment';

const WHOLE_LABEL_TO_KEY: Record<string, string> = {
  'In-unit laundry': 'laundry',
  Dishwasher: 'dishwasher',
  Elevator: 'elevator',
  Doorman: 'doorman',
  'Virtual Doorman': 'virtual_doorman',
  'Outdoor space': 'outdoor',
};
const WHOLE_KEY_TO_LABEL: Record<string, string> = Object.fromEntries(
  WHOLE_MUST_HAVES.map((m) => [m.key, m.key === 'laundry' ? 'In-unit laundry' : m.label]),
);

function WebRoomPlaceSeekerOnboardingScreen({ whole = false }: { whole?: boolean }) {
  const nav = useNavigation<any>();
  const returnToEdit = !!(useRoute<any>()?.params?.returnToEditProfile);
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [step, setStep] = useState(0);

  const [budgetMin, setBudgetMin] = useState(whole ? '' : '1500');
  const [budgetMax, setBudgetMax] = useState(whole ? '' : '3500');
  const wholeProfile = React.useRef<Record<string, any>>({});
  const [room, setRoom] = useState<string>('Either');
  const [bedrooms, setBedrooms] = useState<number>(1);
  const [timeline, setTimeline] = useState<string>('1_2mo');
  const [moveInDate, setMoveInDate] = useState('');
  const [savedMoveIn, setSavedMoveIn] = useState('');
  const [moveProblem, setMoveProblem] = useState<string | null>(null);
  const [city, setCity] = useState<string>('New York');
  const [neighborhoods, setNeighborhoods] = useState<string[]>([]);
  const [missingCity, setMissingCity] = useState(false);
  const [savedNoLimit, setSavedNoLimit] = useState(false);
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
      // onboard-fix-1215: these live in profiles.amenity_must_haves and users.nice_to_have_amenities (must_have_amenities / amenities do not exist).
      wholeProfile.current = p;
      if (Array.isArray(p.amenity_must_haves)) {
        setMustHaves(whole ? Array.from(new Set(p.amenity_must_haves.map((m: string) => WHOLE_KEY_TO_LABEL[m] || m))) : p.amenity_must_haves);
      }
      if (Array.isArray(u.nice_to_have_amenities)) setNiceToHaves(u.nice_to_have_amenities);
      if (!p.move_in_timeline && u.move_in_timeline) setTimeline(u.move_in_timeline);
      if (typeof p.budget_min === 'number') setBudgetMin(String(p.budget_min));
      if (p.budget_no_limit === true || (typeof p.budget_max === 'number' && p.budget_max >= BUDGET_NO_LIMIT)) setBudgetMax('');
      else if (typeof p.budget_max === 'number') setBudgetMax(String(p.budget_max));
      setSavedNoLimit(p.budget_no_limit === true || (typeof p.budget_max === 'number' && p.budget_max >= BUDGET_NO_LIMIT));
      if (typeof p.desired_bedroom_count === 'number') setBedrooms(p.desired_bedroom_count);
      if (p.move_in_timeline) setTimeline(p.move_in_timeline);
      const savedRoom = profileRoomTypeToLabel(p.room_type, ROOMS);
      if (savedRoom) setRoom(savedRoom);
      if (typeof p.move_in_date === 'string' && p.move_in_date) { setMoveInDate(p.move_in_date.slice(0, 10)); setSavedMoveIn(p.move_in_date.slice(0, 10)); }
      setMissingCity(!u.city);
      if (u.city) setCity(u.city);
      else if (typeof p.city === 'string' && p.city) setCity(p.city);
    } catch {}
    setLoading(false);
  }, [user?.id]);

  useEffect(() => { load(); }, [load]);

  const draftData: PlaceDraft = { budgetMin, budgetMax, room, bedrooms, timeline, moveInDate, city, neighborhoods, mustHaves, niceToHaves };
  const draft = useWizardDraft<PlaceDraft>({
    name: whole ? 'whole-place-prefs' : 'place-prefs', userId: user?.id, version: DRAFT_VERSION, maxStep: STEPS.length - 1, ready: !loading && !!user?.id,
    step, data: draftData,
    onRestore: (d) => {
      const v = d.data;
      if (typeof v.budgetMin === 'string') setBudgetMin(v.budgetMin);
      if (typeof v.budgetMax === 'string') setBudgetMax(v.budgetMax);
      if (typeof v.room === 'string' && ROOMS.includes(v.room)) setRoom(v.room);
      if (typeof v.bedrooms === 'number') setBedrooms(v.bedrooms);
      if (typeof v.timeline === 'string' && TIMELINES.some(t => t.k === v.timeline)) setTimeline(v.timeline);
      if (typeof v.moveInDate === 'string') setMoveInDate(v.moveInDate);
      if (typeof v.city === 'string' && v.city) setCity(v.city);
      if (Array.isArray(v.neighborhoods)) setNeighborhoods(v.neighborhoods);
      if (Array.isArray(v.mustHaves)) setMustHaves(v.mustHaves);
      if (Array.isArray(v.niceToHaves)) setNiceToHaves(v.niceToHaves);
      setStep(d.step);
    },
  });

  const goNext = () => {
    if (step === 3 && moveInDate) {
      const problem = moveInDateProblem(moveInDate, { savedMoveIn });
      if (problem) { setMoveProblem(problem); return; }
    }
    setStep(step + 1);
  };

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
    const min = parseMoneyInput(budgetMin) || 0;
    const max = parseMoneyInput(budgetMax) || 0;
    let problem: string | null = null;
    if (!max && !(savedNoLimit && !budgetMax.trim())) problem = 'Set your monthly budget';
    else if (min && max && min > max) problem = 'Min budget must be less than max';
    if (!problem) problem = moveInDateProblem(moveInDate, { savedMoveIn });
    if (!problem && neighborhoods.length === 0) problem = 'Pick at least one neighborhood.';
    if (!problem && neighborhoods.length > 5) problem = 'Pick up to 5 neighborhoods';
    setMoveProblem(problem);
    if (problem) return;
    setSaving(true);
    try {
      // onboard-fix-1215: this save used to write amenities / must_have_amenities / move_in_timeline to profiles, none of which
      // exist there, so Finish always failed with a 400 and nothing on this wizard was saved.
      await updateProfile(user.id, {
        preferred_neighborhoods: neighborhoods,
        amenity_must_haves: whole ? mustHaves.map((m) => WHOLE_LABEL_TO_KEY[m] || m) : mustHaves,
        budget_min: min || undefined,
        budget_max: max || undefined,
        ...(whole ? {
          listing_type_preference: 'entire_apartment',
          apartment_prefs_complete: !!(max > 0 && moveInDate && wholeProfile.current.desired_bedrooms != null && wholeProfile.current.household_size != null),
        } : {
          desired_bedroom_count: bedrooms,
          ...(roomLabelToProfileRoomType(room) ? { room_type: roomLabelToProfileRoomType(room) } : {}),
        }),
        ...(moveInDate ? { move_in_date: moveInDate } : {}),
      } as any);
      if (missingCity) { await updateUser(user.id, { city: 'New York' } as any); setMissingCity(false); }
      resetMyApartmentFitCache();
      try { await updateUser(user.id, { nice_to_have_amenities: niceToHaves, move_in_timeline: timeline } as any); } catch { /* nice-to-haves are optional */ }
      await draft.clear();
      notify('Place preferences saved.');
      if (returnToEdit && nav.canGoBack()) nav.goBack();
      else nav.navigate((returnToEdit ? 'WebProfileQuestionnaire' : user?.onboardingStep === 'profile' ? nextAfterApartmentPrefs() : 'WebExplore') as any);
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

  const back = () => {
    if (nav.canGoBack()) nav.goBack();
    else if (user?.onboardingStep === 'profile') nav.navigate(whole ? 'OnboardingProfile' : 'WebRoommateOnboarding');
    else nav.navigate('WebProfileQuestionnaire');
  };

  return (
    <Batch2OnboardingLayout heroImage={D3_PHOTOS.sunlitApartment} heroHeading="Your NYC neighborhoods & budget."
      heroSubheading="Pick up to 5 neighborhoods across Brooklyn, Manhattan, Queens, the Bronx, and Staten Island.">
      <D3OnboardingProgress currentStep={4} totalSteps={6} stepName="NYC & budget" skippable={false} testID="batch2-step4-progress" />
      <Batch2Heading title="Where and when are you moving?" lead="Pick up to 5 NYC neighborhoods and your monthly budget." />
      <ApartmentPrefsForm
        sections={['budget', 'areas', 'movein']}
        value={{ budgetMin, budgetMax, moveInDate, neighborhoods, mustHaves }}
        onChange={(next) => {
          setBudgetMin(next.budgetMin);
          setBudgetMax(next.budgetMax);
          setMoveInDate(next.moveInDate);
          setNeighborhoods(next.neighborhoods);
          setMustHaves(next.mustHaves);
          setMoveProblem(null);
        }}
        neighborhoodOptions={Array.from(new Set([...BATCH2_NYC_NEIGHBORHOODS, ...NYC_AREA_OPTIONS.map((n) => n.label), ...neighborhoods]))}
        mustHaveOptions={Array.from(new Set([...BATCH2_MUST_HAVES.slice(0, 4), ...mustHaves]))}
        disabled={saving}
      />
      {moveProblem ? <Text accessibilityRole="alert" testID="apt-prefs-error" style={[b2.error, FONT_SANS]}>{moveProblem}</Text> : null}
      <Batch2Actions onBack={back} onContinue={save} loading={saving} continueTestID="apt-prefs-continue" />
    </Batch2OnboardingLayout>
  );
}

const fieldStyle = { padding: 14, borderWidth: 1, borderColor: C.line, borderRadius: 12, fontSize: 16, color: C.ink, fontWeight: '700' as const };

/** Batch 2 step 4 uses the same shared apartment preferences form for every renter. */
export default function WebPlaceSeekerOnboardingScreen() {
  const { user } = useAuth();
  const whole = !!user?.id && isWholeRenterProfile(user?.profileData);
  return <WebRoomPlaceSeekerOnboardingScreen key={whole ? 'whole' : 'room'} whole={whole} />;
}
