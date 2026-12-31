import * as ImagePicker from 'expo-image-picker';
import { WAVE2_D3 } from '../../theme/wave2D3';
import { WHAT_I_DO_MAX } from '../../utils/matchingCore';
import { withLoadTimeout } from '../../utils/authBootstrap';
import { D3B2, D3OnboardingProgress } from '../../components/d3/batch2Tokens';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, ScrollView, TextInput, Pressable, StyleSheet, ActivityIndicator, Platform, useWindowDimensions } from 'react-native';
import { PrivateRNImage as Image } from '../../components/PrivateImage';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { C, Card, Badge, Button, H2, H3, Sub, WebPage } from './_shell';
import { notify } from './_actions';
import WholeApartmentPrefsForm from '../../components/wholeApartment/WholeApartmentPrefsForm';
import { isWholeRenterProfile } from '../../utils/wholeApartment';
import { WEB_WHOLE_PALETTE } from './_wholePalette';
import { useAuth } from '../../contexts/AuthContext';
import { nextStepAfterProfile, webOnboardingProblem } from '../../utils/onboardingGate';
import { birthdayProblem, latestAdultBirthday } from '../../utils/signupValidation';
import { formatDate } from '../../utils/dateUtils';
import { notifySidebarRefresh } from '../../utils/sidebarRefresh';
import { supabase } from '../../lib/supabase';
import { profileCompleteness, petsAnsweredInRow, MAX_PROFILE_PHOTOS } from '../../utils/firstProfileWizard';
import PetsFields, { EMPTY_PETS_FORM, petsFormComplete, petsFormFromRow, petsFormToSave, petsNeedReview, type PetsFormValue } from '../../components/PetsFields';
import { getMyProfile, updateUser, updateProfile, uploadProfilePhoto } from '../../services/profileService';
// Matching gaps (Dec 15 2026): "Your move" (move-in date + budget required, lease length + flexible). Behind MATCHING_GAPS_ENABLED.
import MoveBasicsFields from '../../components/MoveBasicsFields';
import { EMPTY_MOVE_BASICS, moveBasicsFromRow, moveBasicsProblem, moveBasicsToSave, type MoveBasicsForm } from '../../supabase/functions/_shared/matching/moveBasics';
import { MATCHING_GAPS_ENABLED } from '../../constants/matchingGapsFlags';
import { resetMyApartmentFitCache } from '../../hooks/useMyApartmentFit';
import { normalizeSelfGender, MATCHING_FLAGS } from '../../utils/matchingCore';
import { GENDER_FIELD, nextGenderValue, isGenderFieldValue } from '../../constants/genderFieldCopy';
import { useGenderNonbinaryFlag } from '../../hooks/useGenderNonbinaryFlag';
import {
  MatchingExtrasOptIn, EMPTY_MATCHING_EXTRAS, matchingExtrasFromProfile, matchingExtrasToProfileUpdates, type MatchingExtrasValue,
} from '../../components/MatchingExtrasOptIn';

const ALL_SECTIONS = ['Photos', 'Basics', 'Your move', 'About me', 'Apartment', 'Lifestyle', 'House rules', 'Work', 'Interests', 'Matching extras', 'Final words'] as const;
type Section = typeof ALL_SECTIONS[number];
// Age/zodiac work is HELD: never part of first-time onboarding; shown on later edits only while the flag is on.
const sectionsFor = (onboarding: boolean): Section[] => ALL_SECTIONS.filter((sec) => sec !== 'Matching extras' || (MATCHING_FLAGS.ageZodiacOptIn && !onboarding));

const INTEREST_TAGS = ['Yoga', 'Running', 'Cooking', 'Coffee', 'Art', 'Music', 'Hiking', 'Travel', 'Reading', 'Gaming', 'Movies', 'Photography', 'Fitness', 'Foodie', 'Concerts', 'Volunteering', 'Tech', 'Fashion'];
// Optional gender field: one shared definition (constants/genderFieldCopy.ts). Canonical lowercase values; labels are display only.
const GENDERS: Array<{ k: string; label: string }> = GENDER_FIELD.options.map((o) => ({ k: o.value, label: o.label }));
// R5: schedule overlap instead of occupation.
const WORK_HOURS = [
  { k: 'day', label: 'Daytime' },
  { k: 'evening', label: 'Evenings' },
  { k: 'night', label: 'Overnight' },
  { k: 'variable', label: 'Varies' },
];
const WFH_DAYS = ['0', '1', '2', '3', '4', '5'].map((d) => ({ k: d, label: d === '0' ? 'None' : d === '5' ? '5 (all week)' : d }));
const GUEST_OPTIONS = [
  { k: 'rarely', label: 'Rarely' },
  { k: 'occasionally', label: 'Occasionally' },
  { k: 'frequently', label: 'Frequently' },
  { k: 'none', label: 'Prefer no guests' },
];
const SMOKING_OPTIONS = [
  { k: 'no', label: 'No' },
  { k: 'only_outside', label: 'Only outside' },
  { k: 'yes', label: 'Yes' },
];
const WORK_LOCATIONS = [
  { k: 'wfh', label: 'WFH full-time' },
  { k: 'hybrid', label: 'Hybrid' },
  { k: 'office', label: 'Office full-time' },
  { k: 'irregular', label: 'Irregular schedule' },
];
const SLEEP_OPTIONS = ['Early bird', 'Night owl', 'Flexible'];

const MAX_PHOTOS = MAX_PROFILE_PHOTOS;

import { TransitInputs, useCommuteDraft } from '../../components/TransitInputs';
import { normTrains } from '../../supabase/functions/_shared/matching/transit';
import { resetMyTransitCache } from '../../hooks/useMyTransit';

export default function WebProfileQuestionnaireScreen() {
  const narrow = useWindowDimensions().width < 768;
  const navigation = useNavigation<any>();
  const { user, completeOnboardingStep, refreshSession } = useAuth();
  const isOnboarding = user?.onboardingStep === 'profile';
  // Wave 1 (CTO-55): 'Apartment' (whole-apartment form) only for whole-apartment renters editing their profile.
  const isWhole = isWholeRenterProfile(user?.profileData);
  // "Your move" is for renters only, and only once draft 193 is live (MATCHING_GAPS_ENABLED). Required whenever it is shown.
  const showMove = MATCHING_GAPS_ENABLED && user?.role === 'renter';
  const SECTIONS = sectionsFor(isOnboarding).filter((sec) => (sec !== 'Apartment' || (isWhole && !isOnboarding)) && (sec !== 'Your move' || showMove));
  const route = useRoute<any>();
  const [section, setSection] = useState<Section>(showMove && route?.params?.section === 'move' ? 'Your move' : 'Photos');
  const [moveBasics, setMoveBasics] = useState<MoveBasicsForm>(EMPTY_MOVE_BASICS);
  const [savedMoveIn, setSavedMoveIn] = useState<string>('');
  const [moveProblem, setMoveProblem] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [photos, setPhotos] = useState<string[]>([]);
  const [fullName, setFullName] = useState('');
  // Name collected at signup: shown as a summary during onboarding instead of asking again.
  const [nameFromSignup, setNameFromSignup] = useState('');
  const [editName, setEditName] = useState(false);
  const [birthday, setBirthday] = useState('');
  // Birthday already on file (set once by the birthday gate) is shown read-only and never re-sent.
  const [birthdayOnFile, setBirthdayOnFile] = useState('');
  const [gender, setGender] = useState('');
  const nonbinaryEnabled = useGenderNonbinaryFlag();
  // Was `occupation`. Now an optional line the renter writes; shown only to other renters (Legal 6:59 PM ET review §2).
  const [whatIDo, setWhatIDo] = useState('');
  const [occupation, setOccupation] = useState('');
  const [city, setCity] = useState('');
  const [bio, setBio] = useState('');
  // null = not answered yet. Nothing is written until the user picks (no silent 3s).
  const [cleanliness, setCleanliness] = useState<number | null>(null);
  const [noise, setNoise] = useState<number | null>(null);
  const [photosLoaded, setPhotosLoaded] = useState<string[]>([]);
  const [sleepSchedule, setSleepSchedule] = useState('');
  const [interests, setInterests] = useState<string[]>([]);
  const [guests, setGuests] = useState('');
  const [smoking, setSmoking] = useState('');
  const [petsForm, setPetsForm] = useState<PetsFormValue>(EMPTY_PETS_FORM);
  const [petsReview, setPetsReview] = useState(false);
  // Saved pet answer on the profile row (incl. an explicit legacy 'no_pets'), counted by the completeness checklist.
  const [petsSavedAnswered, setPetsSavedAnswered] = useState(false);
  const [savedAreas, setSavedAreas] = useState<string[]>([]);
  const [workLocation, setWorkLocation] = useState('');
  const [workHours, setWorkHours] = useState('');
  const [wfhDays, setWfhDays] = useState('');
  const [homeDuringDay, setHomeDuringDay] = useState('');
  const [genderSelfDescription, setGenderSelfDescription] = useState('');
  const [matchingExtras, setMatchingExtras] = useState<MatchingExtrasValue>(EMPTY_MATCHING_EXTRAS);
  const [trains, setTrains] = useState<string[]>([]);
  const commute = useCommuteDraft();
  const [idealRoommate, setIdealRoommate] = useState('');

  const load = useCallback(async () => {
    if (!user) { setLoading(false); return; }
    setLoading(true);
    setLoadError(null);
    try {
      const me: any = await withLoadTimeout(
        getMyProfile(user.id),
        15000,
        'Loading your profile is taking longer than expected. Please try again.',
      );
      const u = me?.user || me || {};
      const p = me?.profile || {};
      setFullName(u.full_name || '');
      setNameFromSignup((u.full_name || '').trim());
      setBirthday(u.birthday || '');
      setBirthdayOnFile(u.birthday || '');
      // Legacy rows hold 'Female'/'Male'/'Non-binary'/'other'; normalize for display + save.
      { const g = normalizeSelfGender(u.gender); setGender(isGenderFieldValue(g) ? g : ''); }
      setGenderSelfDescription(u.gender_self_description || '');
      setOccupation(u.occupation || '');
      setWhatIDo(u.what_i_do || ''); // never prefilled from occupation
      setCity(u.city || u.location || '');
      setBio(u.bio || '');
      setPhotos(Array.isArray(p.photos) ? p.photos : []);
      setPhotosLoaded(Array.isArray(p.photos) ? p.photos : []);
      setCleanliness(typeof p.cleanliness === 'number' ? p.cleanliness : null);
      setNoise(typeof p.noise_tolerance === 'number' ? p.noise_tolerance : null);
      setSleepSchedule(p.sleep_schedule || '');
      setInterests(p.interests || []);
      setGuests(p.guests || '');
      setSmoking(p.smoking === true ? 'yes' : p.smoking === false ? 'no' : (p.smoking || ''));
      setPetsForm(petsFormFromRow(p));
      setPetsSavedAnswered(petsAnsweredInRow(p));
      setSavedAreas([...(Array.isArray(p.preferred_neighborhoods) ? p.preferred_neighborhoods : []), ...(Array.isArray(u.preferred_neighborhoods) ? u.preferred_neighborhoods : []), ...(u.neighborhood ? [u.neighborhood] : [])].filter((x: any) => typeof x === 'string' && x.trim()));
      setPetsReview(petsNeedReview(p));
      setWorkLocation(p.work_location || '');
      setWorkHours(p.work_hours || '');
      setWfhDays(p.wfh_days !== undefined && p.wfh_days !== null ? String(p.wfh_days) : '');
      setHomeDuringDay(p.home_during_day === true ? 'yes' : p.home_during_day === false ? 'no' : '');
      setMatchingExtras(matchingExtrasFromProfile(p));
      setTrains(normTrains(p.preferred_trains));
      setIdealRoommate(p.ideal_roommate_text || '');
      { const mb = moveBasicsFromRow(p); setMoveBasics(mb); setSavedMoveIn(mb.moveInDate); }
    } catch (e: any) {
      const msg = e?.message || 'Could not load profile';
      setLoadError(msg);
      notify(msg);
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => { load(); }, [load]);

  const onPickFile = () => {
    if (Platform.OS !== 'web') {
      void (async () => {
        if (!user?.id) return;
        const permissionResult = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!permissionResult.granted) { notify('Photo library access is required to add photos.'); return; }
        const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ImagePicker.MediaTypeOptions.Images, quality: 0.7 });
        if (result.canceled || !result.assets[0]) return;
        setUploading(true);
        try {
          const asset = result.assets[0];
          const url = await uploadProfilePhoto(user.id, asset.uri, asset.fileName || `photo_${Date.now()}.jpg`);
          setPhotos((cur) => [...cur, url]);
        } catch (err: any) {
          notify(err?.message || 'Upload failed');
        } finally { setUploading(false); }
      })();
      return;
    }
    if (photos.length >= MAX_PHOTOS) { notify(`Up to ${MAX_PHOTOS} photos`); return; }
    fileInputRef.current?.click();
  };

  const onFileChange = async (e: any) => {
    const file: File | undefined = e?.target?.files?.[0];
    if (!file || !user) return;
    if (!file.type.startsWith('image/')) { notify('Please pick an image'); return; }
    if (file.size > 8 * 1024 * 1024) { notify('Image must be under 8 MB'); return; }
    setUploading(true);
    try {
      const objectUrl = URL.createObjectURL(file);
      const safe = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
      const url = await uploadProfilePhoto(user.id, objectUrl, `${Date.now()}_${safe}`);
      URL.revokeObjectURL(objectUrl);
      setPhotos((cur) => [...cur, url]);
      notify('Photo uploaded');
    } catch (err: any) {
      notify(err?.message || 'Upload failed');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const removePhoto = (url: string) => setPhotos((cur) => cur.filter((p) => p !== url));

  const onSave = async () => {
    if (!user) { notify('Please log in'); return; }
    // First-time profile: the basics are required before the app opens (renters were never asked before). 18+ is always checked.
    const problem = (isOnboarding ? webOnboardingProblem({ fullName, birthday, gender, bio }) : null)
      || (birthday.trim() ? birthdayProblem(birthday) : null);
    const moveErr = showMove ? moveBasicsProblem(moveBasics, { savedMoveIn }) : null;
    setMoveProblem(moveErr);
    if (!problem && moveErr) { setSection('Your move'); notify(moveErr); return; }
    if (isOnboarding && photos.length < 2) {
      setSection('Photos');
      notify('Add at least 2 clear photos of yourself.');
      return;
    }
    if (problem) {
      // Take the user to the section that needs fixing instead of failing on whatever section is open.
      setSection(/name/i.test(problem) || /date of birth|birthday|real date|18/i.test(problem) ? 'Basics' : /characters about yourself/i.test(problem) ? 'About me' : section);
      notify(problem);
      return;
    }
    setSaving(true);
    try {
      const userUpdates: any = {
        full_name: fullName.trim(),
        // Only a birthday that was never on file is sent; the gate's value is never overwritten from here.
        birthday: !birthdayOnFile && birthday.trim() ? birthday.trim() : undefined,
        gender: normalizeSelfGender(gender) || null, // optional: null clears it
        gender_self_description: null,
        what_i_do: whatIDo.trim().slice(0, WHAT_I_DO_MAX) || null,
        city: city.trim() || undefined,
        bio: bio.trim() || undefined,
      };
      const profileUpdates: any = {
        cleanliness: cleanliness ?? undefined,
        noise_tolerance: noise ?? undefined,
        sleep_schedule: sleepSchedule || undefined,
        interests,
        guests: guests || undefined,
        smoking: smoking || undefined,
        // Pets (draft 170): separate facts; the old `pets` text is kept in step only when the answer maps cleanly.
        ...petsFormToSave(petsForm),
        work_location: workLocation || undefined,
        work_hours: workHours || undefined,
        wfh_days: wfhDays !== '' ? Number(wfhDays) : undefined,
        home_during_day: homeDuringDay === '' ? undefined : homeDuringDay === 'yes',
        ...(MATCHING_FLAGS.ageZodiacOptIn ? matchingExtrasToProfileUpdates(matchingExtras) : {}),
        preferred_trains: trains,
        ideal_roommate_text: idealRoommate.trim() || undefined,
        ...(showMove ? moveBasicsToSave(moveBasics) : {}),
      };
      // One photo is enough (Errol, Dec 2 2026). Send the list whenever it changed and is not empty, so 1-2 uploads are no longer dropped.
      const photosChanged = photos.length !== photosLoaded.length || photos.some((p, i) => p !== photosLoaded[i]);
      if (photos.length >= 1 && photosChanged) profileUpdates.photos = photos;
      await Promise.all([
        updateUser(user.id, userUpdates),
        updateProfile(user.id, profileUpdates),
      ]);
      const commuteErr = await commute.saveCommute().catch(() => 'We could not save your commute right now.');
      resetMyTransitCache();
      if (showMove) { resetMyApartmentFitCache(); setSavedMoveIn(moveBasics.moveInDate); }
      if (commuteErr) notify(commuteErr);
      if (photos.length >= 1) setPhotosLoaded(photos);
      if (birthday.trim() && !birthdayOnFile) setBirthdayOnFile(birthday.trim());
      // Immediately refresh AuthContext user (avatarUrl/profilePicture/photos) and sidebar checklist
      // so host GET SET UP reflects the saved photo right away without waiting for a full reload.
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (session) await refreshSession(session);
      } catch { /* non-blocking */ }
      notifySidebarRefresh();
      notify(photos.length === 0 ? 'Saved. Add a photo so people can see who they would be living with.' : 'Profile saved');
      if (isOnboarding) await completeOnboardingStep(nextStepAfterProfile(user));
      else { try { navigation.goBack(); } catch { /* no-op */ } }
    } catch (e: any) {
      notify(e?.message || 'Could not save profile');
    } finally {
      setSaving(false);
    }
  };

  const toggleInterest = (t: string) =>
    setInterests((cur) => (cur.includes(t) ? cur.filter((x) => x !== t) : [...cur, t]));

  const completeness = profileCompleteness({
    photos, fullName, bio, city, areas: savedAreas, cleanliness, noise, sleepSchedule, interests, guests, smoking, pets: (petsFormComplete(petsForm) || petsSavedAnswered) ? 'answered' : '',
  });

  if (loading) {
    return (
      <WebPage bg={WAVE2_D3.canvas}>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 64 }}>
          <ActivityIndicator color={C.primary} />
        </View>
      </WebPage>
    );
  }

  if (loadError) {
    return (
      <WebPage bg={WAVE2_D3.canvas}>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 64, gap: 12 }}>
          <Sub>{loadError}</Sub>
          <Button label="Try again" onPress={() => load()} />
        </View>
      </WebPage>
    );
  }

  return (
    <WebPage bg={WAVE2_D3.canvas}>
      {Platform.OS === 'web' ? (
        <input ref={fileInputRef} type="file" accept="image/*" onChange={onFileChange} style={{ display: 'none' }} />
      ) : null}
      <View style={{ flex: 1, flexDirection: narrow ? 'column' : 'row', backgroundColor: WAVE2_D3.canvas }}>
        <View style={[s.nav, narrow && s.navNarrow, { display: 'none' }]}>
          <H3>Edit profile</H3>
          <Sub testID="profile-completeness">{completeness.pct}% complete</Sub>
          <ScrollView
            horizontal={narrow}
            showsHorizontalScrollIndicator={false}
            style={narrow ? { flexGrow: 0, marginTop: 8 } : { flexGrow: 0, flexShrink: 1, marginTop: 16 }}
            contentContainerStyle={{ gap: 4 }}
          >
            {SECTIONS.map((sec) => (
              <Pressable key={sec} onPress={() => setSection(sec)} style={[s.navItem, section === sec && s.navItemActive]}>
                <Text style={[s.navText, section === sec && s.navTextActive]}>{sec}</Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>

        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: narrow ? 16 : 32, maxWidth: 720, width: '100%', alignSelf: 'center' }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <Pressable onPress={() => { try { if (navigation.canGoBack()) navigation.goBack(); else navigation.navigate('WebSettings' as any); } catch { /* no-op */ } }} accessibilityRole="link" testID="edit-profile-back">
              <Text style={{ color: D3B2.link, fontWeight: '600', fontSize: 14 }}>← Profile & settings</Text>
            </Pressable>
            <Pressable onPress={() => { try { navigation.navigate('WebProfile' as any); } catch { /* no-op */ } }} accessibilityRole="link" testID="edit-profile-preview">
              <Text style={{ color: D3B2.link, fontWeight: '600', fontSize: 14 }}>Preview card</Text>
            </Pressable>
          </View>
          <H2>Edit renter profile</H2>
          

          {true ? (
            <View style={{ marginTop: 16, gap: 12 }}>
              <Sub>Add 1–{MAX_PHOTOS} photos. The first one is your main photo.</Sub>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
                {photos.map((url, i) => (
                  <View key={url} style={s.photoTile}>
                    <Image source={{ uri: url }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
                    {i === 0 ? (
                      <View style={s.photoBadge}><Text style={{ color: '#111111', fontSize: 14, fontWeight: '700' }}>MAIN</Text></View>
                    ) : null}
                    <Pressable onPress={() => removePhoto(url)} style={s.photoRemove}>
                      <Feather name="x" size={14} color="#fff" />
                    </Pressable>
                  </View>
                ))}
                {photos.length < MAX_PHOTOS ? (
                  <Pressable onPress={onPickFile} style={[s.photoTile, s.photoAdd]} disabled={uploading}>
                    {uploading ? <ActivityIndicator color={C.primary} /> : (
                      <>
                        <Feather name="plus" size={28} color={C.ink3} />
                        <Text style={{ fontSize: 14, color: C.ink3, marginTop: 4 }}>Add</Text>
                      </>
                    )}
                  </Pressable>
                ) : null}
              </View>
              <Text style={{ fontSize: 14, color: photos.length >= 1 ? C.ink3 : '#B45309' }}>
                {photos.length}/{MAX_PHOTOS} uploaded{photos.length === 0 ? ' · Add at least one photo' : ''}
              </Text>
            </View>
          ) : null}

          {true ? (
            <View style={{ marginTop: 16, gap: 14 }}>
              {isOnboarding && nameFromSignup && !editName ? (
                <View testID="onboarding-name-summary" style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <View>
                    <Text style={s.label}>Name</Text>
                    <Text style={{ fontSize: 14, color: C.ink, paddingVertical: 6 }}>{fullName || nameFromSignup} <Text style={{ color: C.ink3, fontSize: 14 }}>(from sign-up)</Text></Text>
                  </View>
                  <Pressable onPress={() => setEditName(true)} accessibilityRole="button" accessibilityLabel="Change name"><Text style={{ color: C.primaryText, fontWeight: '700', fontSize: 14 }}>Change</Text></Pressable>
                </View>
              ) : (
                <Field label="Full name" value={fullName} onChangeText={setFullName} placeholder="Jane Doe" />
              )}
              <View testID="birthday-field">
                <Text style={s.label}>Birthday</Text>
                {birthdayOnFile ? (
                  <Text style={{ fontSize: 14, color: C.ink, paddingVertical: 10 }}>{formatDate(birthdayOnFile)} <Text style={{ color: C.ink3, fontSize: 14 }}>(confirmed, can't be changed here)</Text></Text>
                ) : Platform.OS === 'web' ? (
                  React.createElement('input', {
                    type: 'date', value: birthday, max: latestAdultBirthday(), min: '1900-01-01', 'aria-label': 'Birthday', autoComplete: 'bday',
                    onChange: (e: any) => setBirthday(e.target.value),
                    style: { height: 44, padding: '0 12px', borderRadius: 8, border: '1px solid #E2E8F0', fontSize: 14, fontFamily: 'inherit', boxSizing: 'border-box', width: '100%' },
                  })
                ) : (
                  <Text style={{ fontSize: 14, color: C.ink3 }}>Set your birthday in the app.</Text>
                )}
              </View>
              <View>
                <Text style={s.label}>{GENDER_FIELD.label}</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {GENDERS.filter((g) => nonbinaryEnabled || g.k !== 'nonbinary').map((g) => (
                    <Pressable key={g.k} testID={`gender-${g.k}`} accessibilityRole="button" accessibilityState={{ selected: gender === g.k }} onPress={() => setGender(nextGenderValue(gender, g.k as any) ?? '')}>
                      <Badge variant={gender === g.k ? 'primary' : 'neutral'}>{g.label}</Badge>
                    </Pressable>
                  ))}
                </View>
                <Text style={{ color: C.ink4, fontSize: 14, marginTop: 6 }}>{GENDER_FIELD.help}</Text>
              </View>
              <Field label="What I do (optional). Shown only to other renters, never to hosts. Not used for matching, search or Pi. Leave blank to hide." value={whatIDo} onChangeText={(v: string) => setWhatIDo(v.slice(0, WHAT_I_DO_MAX))} placeholder="e.g. I bake on weekends" />
              <Field label="City" value={city} onChangeText={setCity} placeholder="Brooklyn, NY" />
            </View>
          ) : null}

          {false && section === 'Your move' && showMove ? (
            <View style={{ marginTop: 16 }}>
              <Sub>Hosts and matching use this to show you places that fit your timing and budget.</Sub>
              <View style={{ marginTop: 12 }}>
                <MoveBasicsFields value={moveBasics} onChange={(v) => { setMoveBasics(v); if (moveProblem) setMoveProblem(null); }}
                  problem={moveProblem} savedMoveIn={savedMoveIn || null}
                  colors={{ ink: C.ink, muted: C.ink3, primary: C.primary, line: C.line, bg: C.bg, onPrimary: C.onPrimary, danger: C.error }} />
              </View>
            </View>
          ) : null}

          {true ? (
            <View style={{ marginTop: 16 }}>
              <Text style={s.label}>Bio</Text>
              <TextInput
                value={bio}
                onChangeText={setBio}
                multiline
                numberOfLines={6}
                placeholder="Tell roommates about yourself…"
                placeholderTextColor={C.ink4}
                style={[s.input, { height: 140, textAlignVertical: 'top', paddingTop: 12 }]}
              />
              <Text style={{ fontSize: 14, color: bio.trim().length >= 20 ? C.ink3 : '#B45309', marginTop: 6 }}>{bio.trim().length >= 20 ? `${bio.length}/500` : `At least 20 characters (${Math.max(0, 20 - bio.trim().length)} to go)`}</Text>
            </View>
          ) : null}

          {false && section === 'Apartment' && user?.id ? (
            <View style={{ marginTop: 16 }}>
              <WholeApartmentPrefsForm userId={user!.id} p={WEB_WHOLE_PALETTE} onSaved={() => notify('Apartment preferences saved')} />
            </View>
          ) : null}

          {false && section === 'Lifestyle' ? (
            <View style={{ marginTop: 16, gap: 16 }}>
              <RatingRow label="Cleanliness (1–5)" value={cleanliness} onChange={setCleanliness} />
              <RatingRow label="Noise tolerance (1–5)" value={noise} onChange={setNoise} />
              <Card>
                <Text style={s.cardLabel}>Sleep schedule</Text>
                <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                  {SLEEP_OPTIONS.map((opt) => (
                    <Pressable key={opt} onPress={() => setSleepSchedule(opt)}>
                      <Badge variant={sleepSchedule === opt ? 'primary' : 'neutral'}>{opt}</Badge>
                    </Pressable>
                  ))}
                </View>
              </Card>
            </View>
          ) : null}

          {false && section === 'House rules' ? (
            <View style={{ marginTop: 16, gap: 16 }}>
              <ChoiceCard label="Guest policy" value={guests} onChange={setGuests} options={GUEST_OPTIONS} />
              <ChoiceCard label="Smoking" value={smoking} onChange={setSmoking} options={SMOKING_OPTIONS} />
              <Card style={{ gap: 12 }}>
                <H3>Pets</H3>
                <PetsFields value={petsForm} onChange={setPetsForm} needsReview={petsReview}
                  colors={{ ink: C.ink, muted: C.ink3, primary: C.primary, line: C.line, bg: C.bg }} />
              </Card>
            </View>
          ) : null}

          {false && section === 'Matching extras' ? (
            <View style={{ marginTop: 16 }} testID="prefs-matching-extras">
              <Sub style={{ marginBottom: 12 }}>Optional. Both are off unless you turn them on, and you can change them any time.</Sub>
              <MatchingExtrasOptIn value={matchingExtras} onChange={setMatchingExtras} />
            </View>
          ) : null}

          {false && section === 'Work' ? (
            <View style={{ marginTop: 16, gap: 16 }}>
              <ChoiceCard label="Work location" value={workLocation} onChange={setWorkLocation} options={WORK_LOCATIONS} />
              <ChoiceCard label="When do you usually work?" value={workHours} onChange={setWorkHours} options={WORK_HOURS} />
              <ChoiceCard label="Work-from-home days per week" value={wfhDays} onChange={setWfhDays} options={WFH_DAYS} />
              <ChoiceCard label="Usually home during the day?" value={homeDuringDay} onChange={setHomeDuringDay} options={[{ k: 'yes', label: 'Yes' }, { k: 'no', label: 'No' }]} />
              <TransitInputs lines={trains} onLines={setTrains} draft={commute} theme={{ ink: C.ink, ink2: C.ink2, line: C.line, primary: C.primary, primaryLight: C.primaryLight, bg: C.bg }} />
            </View>
          ) : null}

          {false && section === 'Interests' ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 16 }}>
              {INTEREST_TAGS.map((t) => (
                <Pressable key={t} onPress={() => toggleInterest(t)}>
                  <Badge variant={interests.includes(t) ? 'primary' : 'neutral'}>{t}</Badge>
                </Pressable>
              ))}
            </View>
          ) : null}

          {false && section === 'Final words' ? (
            <View style={{ marginTop: 16, gap: 12 }}>
              <Text style={s.label}>Describe your ideal roommate</Text>
              <TextInput
                value={idealRoommate}
                onChangeText={(v) => setIdealRoommate(v.slice(0, 500))}
                multiline
                placeholder="Easygoing, respectful of quiet hours, into cooking and the occasional movie night..."
                placeholderTextColor={C.ink4}
                style={[s.input, { height: 160, textAlignVertical: 'top', paddingTop: 12 }]}
              />
              <Text style={{ fontSize: 14, color: C.ink3, alignSelf: 'flex-end' }}>{idealRoommate.length}/500</Text>
              <Text style={{ fontSize: 14, color: C.ink3 }}>Pi reads this to surface better matches for you.</Text>
            </View>
          ) : null}

          <View style={{ marginTop: 20, borderTopWidth: 1, borderTopColor: D3B2.line }} testID="batch2-profile-summary-rows">
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: D3B2.line }}>
              <View style={{ flex: 1, paddingRight: 12 }}>
                <Text style={{ fontSize: 15, fontWeight: '700', color: D3B2.ink }}>Occupation</Text>
                <Text style={{ fontSize: 14, color: D3B2.ink2 }}>{(occupation || (user?.profileData as any)?.occupation || 'Not set') + ' · Hidden from hosts'}</Text>
              </View>
              <Pressable onPress={() => { try { navigation.navigate('WebOccupationPicker' as any); } catch { /* no-op */ } }} accessibilityRole="link" hitSlop={8}>
                <Text style={{ fontSize: 14, fontWeight: '600', color: D3B2.link }}>Change</Text>
              </Pressable>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: D3B2.line }}>
              <View style={{ flex: 1, paddingRight: 12 }}>
                <Text style={{ fontSize: 15, fontWeight: '700', color: D3B2.ink }}>NYC areas &amp; budget</Text>
                <Text style={{ fontSize: 14, color: D3B2.ink2 }}>Update your neighborhoods and monthly budget</Text>
              </View>
              <Pressable onPress={() => { try { navigation.navigate('WebPlaceSeekerOnboarding' as any); } catch { /* no-op */ } }} accessibilityRole="link" hitSlop={8}>
                <Text style={{ fontSize: 14, fontWeight: '600', color: D3B2.link }}>Edit</Text>
              </Pressable>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 12 }}>
              <View style={{ flex: 1, paddingRight: 12 }}>
                <Text style={{ fontSize: 15, fontWeight: '700', color: D3B2.ink }}>Lifestyle &amp; habits</Text>
                <Text style={{ fontSize: 14, color: D3B2.ink2 }}>Sleep schedule, tidiness, guests &amp; smoking</Text>
              </View>
              <Pressable onPress={() => { try { navigation.navigate('WebRoommateOnboarding' as any); } catch { /* no-op */ } }} accessibilityRole="link" hitSlop={8}>
                <Text style={{ fontSize: 14, fontWeight: '600', color: D3B2.link }}>Edit</Text>
              </Pressable>
            </View>
          </View>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 24 }}>
            <Button label={saving ? 'Saving…' : isOnboarding ? 'Save and continue' : 'Save profile'} onPress={onSave} disabled={saving} />
            {isOnboarding ? null : <Button label="Cancel" variant="outline" onPress={() => { try { navigation.goBack(); } catch { /* no-op */ } }} />}
          </View>
        </ScrollView>
      </View>
    </WebPage>
  );
}

function Field({ label, value, onChangeText, placeholder, keyboardType }: { label: string; value: string; onChangeText: (v: string) => void; placeholder?: string; keyboardType?: 'default' | 'numeric' | 'email-address' }) {
  return (
    <View>
      <Text style={s.label}>{label}</Text>
      <TextInput value={value} onChangeText={onChangeText} placeholder={placeholder} placeholderTextColor={C.ink4} keyboardType={keyboardType} style={s.input} />
    </View>
  );
}

function RatingRow({ label, value, onChange }: { label: string; value: number | null; onChange: (v: number) => void }) {
  return (
    <Card>
      <Text style={s.cardLabel}>{label}</Text>
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
        {[1, 2, 3, 4, 5].map((n) => (
          <Pressable key={n} onPress={() => onChange(n)} accessibilityRole="radio" aria-checked={value === n} style={[s.ratingPip, value !== null && n <= value && { backgroundColor: C.primary, borderColor: C.primary }]}>
            <Text style={{ color: value !== null && n <= value ? '#111111' : C.ink2, fontWeight: '700' }}>{n}</Text>
          </Pressable>
        ))}
      </View>
    </Card>
  );
}

function ChoiceCard({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: Array<{ k: string; label: string }> }) {
  return (
    <Card>
      <Text style={s.cardLabel}>{label}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
        {options.map((o) => (
          <Pressable key={o.k} onPress={() => onChange(o.k)}>
            <Badge variant={value === o.k ? 'primary' : 'neutral'}>{o.label}</Badge>
          </Pressable>
        ))}
      </View>
    </Card>
  );
}

const s = StyleSheet.create({
  nav: { width: 220, padding: 24, borderRightWidth: 1, borderRightColor: C.lineLight, backgroundColor: C.bg },
  navNarrow: { width: '100%', paddingHorizontal: 16, paddingVertical: 12, borderRightWidth: 0, borderBottomWidth: 1, borderBottomColor: 'rgba(17,17,17,0.08)' },
  navItem: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 12, paddingVertical: 10, borderRadius: 8 },
  navItemActive: { backgroundColor: C.primaryLight },
  navText: { fontSize: 14, color: C.ink2, fontWeight: '600' },
  navTextActive: { color: C.primaryDark },
  label: { fontSize: 14, fontWeight: '600', color: C.ink2, marginBottom: 6 },
  cardLabel: { fontSize: 14, fontWeight: '600', color: C.ink2, marginBottom: 8 },
  input: { height: 44, paddingHorizontal: 12, borderRadius: 8, borderWidth: 1, borderColor: C.line, backgroundColor: C.bg, fontSize: 16, color: C.ink, ...(({ outlineStyle: 'none' } as any)) },
  ratingPip: { width: 36, height: 36, borderRadius: 18, borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center', backgroundColor: C.bg },
  photoTile: { width: 140, height: 140, borderRadius: 16, overflow: 'hidden', backgroundColor: C.bg2, position: 'relative' },
  photoAdd: { borderWidth: 2, borderStyle: 'dashed', borderColor: C.line, alignItems: 'center', justifyContent: 'center' },
  photoBadge: { position: 'absolute', top: 6, left: 6, backgroundColor: C.primary, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 },
  photoRemove: { position: 'absolute', top: 6, right: 6, width: 22, height: 22, borderRadius: 11, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center' },
});
