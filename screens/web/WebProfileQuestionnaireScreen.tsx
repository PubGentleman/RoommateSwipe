import { Batch2OnboardingLayout, Batch2Heading, Batch2PhotoGrid, b2 } from '../../components/onboarding/Batch2Layout';
import {
  EditProfileCard, EditProfileSheet, EditProfileHeader, SummaryGrid, EditChip, EditField, EditInput, ChipRow, ep,
  type EditSectionId, type SummaryItem,
} from '../../components/onboarding/EditProfileCards';
import { ApartmentPrefsForm } from '../../components/onboarding/ApartmentPrefsForm';
import { parseMoneyInput } from '../../utils/money';
import { LEASE_WANT_OPTIONS } from '../../supabase/functions/_shared/matching/moveBasics';
import { profileRoomTypeToLabel, roomLabelToProfileRoomType } from '../../utils/onboardingRoomType';
import { D3PrimaryButton, FONT_SANS, st } from '../../components/d3/batch2Tokens';
import { namePartsFromStored, cleanNamePart, joinNameParts, nameFieldErrors, NAME_PART_MAX_CHARS, type NameFieldErrors, type NameParts } from '../../utils/signupValidation';
import { BUDGET_NO_LIMIT, formatMoney } from '../../utils/money';

import * as ImagePicker from 'expo-image-picker';
import { WAVE2_D3 } from '../../theme/wave2D3';
import { WHAT_I_DO_MAX } from '../../utils/matchingCore';
import { withLoadTimeout } from '../../utils/authBootstrap';
import { D3B2, D3OnboardingProgress } from '../../components/d3/batch2Tokens';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, ScrollView, TextInput, Pressable, StyleSheet, ActivityIndicator, Platform, useWindowDimensions, Modal } from 'react-native';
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
import { EMPTY_MOVE_BASICS, moveBasicsFromRow, moveBasicsProblem, moveBasicsToSave, normalizeLeaseWant, type MoveBasicsForm } from '../../supabase/functions/_shared/matching/moveBasics';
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

const GENDER_CHOICES = [
  { k: 'woman', label: 'Woman' },
  { k: 'man', label: 'Man' },
  { k: 'nonbinary', label: 'Non-binary' },
  { k: 'self_describe', label: 'Self-describe' },
  { k: 'prefer_not_to_say', label: 'Prefer not to say' },
];
const DEALBREAKER_CHOICES = [
  { k: 'no_smokers', label: 'No smokers' },
  { k: 'no_cats', label: 'No cats' },
  { k: 'no_dogs', label: 'No dogs' },
  { k: 'no_pets', label: 'No pets at all' },
  { k: 'private_bathroom', label: 'Private bathroom' },
  { k: 'no_overnight_guests', label: 'No overnight guests' },
  { k: 'quiet_hours', label: 'Strict quiet hours' },
  { k: 'no_wfh_all_day', label: 'WFH all day (I need privacy)' },
];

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


function linkedProfileFields(p: Record<string, any>) {
  return {
    cleanliness: typeof p.cleanliness === 'number' ? p.cleanliness as number : null,
    noise: typeof p.noise_tolerance === 'number' ? p.noise_tolerance as number : null,
    sleepSchedule: (p.sleep_schedule || '') as string,
    guests: (p.guests || '') as string,
    smoking: (p.smoking === true ? 'yes' : p.smoking === false ? 'no' : (p.smoking || '')) as string,
    petsForm: petsFormFromRow(p),
    moveBasics: moveBasicsFromRow(p),
  };
}

function profileAreas(u: Record<string, any>, p: Record<string, any>): string[] {
  return [...(Array.isArray(p.preferred_neighborhoods) ? p.preferred_neighborhoods : []), ...(Array.isArray(u.preferred_neighborhoods) ? u.preferred_neighborhoods : []), ...(u.neighborhood ? [u.neighborhood] : [])].filter((x: any) => typeof x === 'string' && x.trim()).filter((x: string, i: number, a: string[]) => a.indexOf(x) === i);
}

export default function WebProfileQuestionnaireScreen() {
  const width = useWindowDimensions().width;
  const narrow = width < 768;
  const navigation = useNavigation<any>();
  const { user, completeOnboardingStep, refreshSession } = useAuth();
  const isOnboarding = user?.onboardingStep === 'profile';
  // Wave 1 (CTO-55): 'Apartment' (whole-apartment form) only for whole-apartment renters editing their profile.
  const isWhole = isWholeRenterProfile(user?.profileData);
  // "Your move" is for renters only, and only once draft 193 is live (MATCHING_GAPS_ENABLED). Required whenever it is shown.
  const showMove = MATCHING_GAPS_ENABLED && user?.role === 'renter';
  const SECTIONS = sectionsFor(isOnboarding).filter((sec) => (sec !== 'Apartment' || isWhole) && (sec !== 'Your move' || showMove));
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
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [nameErrors, setNameErrors] = useState<NameFieldErrors>({});
  const originalNames = useRef<NameParts>({ firstName: '', lastName: '' });
  const [savedBudget, setSavedBudget] = useState<{ min: number | null; max: number | null; noLimit: boolean }>({ min: null, max: null, noLimit: false });
  const linkedBaseline = useRef<ReturnType<typeof linkedProfileFields> | null>(null);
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
  const [profileNote, setProfileNote] = useState('');
  const [social, setSocial] = useState<number | null>(null);
  const [dealbreakers, setDealbreakers] = useState<string[]>([]);
  const [roomType, setRoomType] = useState<string>('');
  const [roommateCount, setRoommateCount] = useState<number | null>(null);
  const [lease, setLease] = useState<string | null>(null);
  const [leaseFlexible, setLeaseFlexible] = useState<boolean | null>(null);
  const [budgetMinEdit, setBudgetMinEdit] = useState('');
  const [budgetMaxEdit, setBudgetMaxEdit] = useState('');
  const [budgetNoLimit, setBudgetNoLimit] = useState(false);
  const [areasEdit, setAreasEdit] = useState<string[]>([]);
  const [moveInEdit, setMoveInEdit] = useState('');
  const [mustHavesEdit, setMustHavesEdit] = useState<string[]>([]);
  const [bedrooms, setBedrooms] = useState<number | null>(null);
  const [baths, setBaths] = useState<number | null>(null);
  const [household, setHousehold] = useState<number | null>(null);
  const loadedProfile = useRef<Record<string, any>>({});
  const [editing, setEditing] = useState<EditSectionId | null>(null);
  const [sectionError, setSectionError] = useState<string | null>(null);
  const [sectionSaving, setSectionSaving] = useState(false);
  const snapshot = useRef<Record<string, any> | null>(null);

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
      const names = namePartsFromStored({ first: u.first_name, last: u.last_name, full: u.full_name });
      originalNames.current = names;
      setFirstName(names.firstName);
      setLastName(names.lastName);
      setFullName(joinNameParts(names.firstName, names.lastName) || u.full_name || '');
      setSavedBudget({
        min: typeof p.budget_min === 'number' ? p.budget_min : null,
        max: typeof p.budget_max === 'number' ? p.budget_max : null,
        noLimit: p.budget_no_limit === true || (typeof p.budget_max === 'number' && p.budget_max >= BUDGET_NO_LIMIT),
      });
      linkedBaseline.current = linkedProfileFields(p);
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
      setSavedAreas(profileAreas(u, p));
      setPetsReview(petsNeedReview(p));
      setWorkLocation(p.work_location || '');
      setWorkHours(p.work_hours || '');
      setWfhDays(p.wfh_days !== undefined && p.wfh_days !== null ? String(p.wfh_days) : '');
      setHomeDuringDay(p.home_during_day === true ? 'yes' : p.home_during_day === false ? 'no' : '');
      setMatchingExtras(matchingExtrasFromProfile(p));
      setTrains(normTrains(p.preferred_trains));
      setIdealRoommate(p.ideal_roommate_text || '');
      loadedProfile.current = p;
      setProfileNote(u.profile_note || '');
      setSocial(typeof p.social_level === 'number' ? p.social_level : null);
      setDealbreakers(Array.isArray(p.dealbreakers) ? p.dealbreakers.filter((d: unknown) => typeof d === 'string') : []);
      setRoomType(typeof p.room_type === 'string' ? p.room_type : '');
      setRoommateCount(typeof p.desired_roommate_count === 'number' ? p.desired_roommate_count : null);
      setLease(normalizeLeaseWant(p.lease_duration));
      setLeaseFlexible(typeof p.lease_flexible === 'boolean' ? p.lease_flexible : null);
      setBudgetMinEdit(typeof p.budget_min === 'number' && p.budget_min > 0 ? String(p.budget_min) : '');
      { const nl = p.budget_no_limit === true || (typeof p.budget_max === 'number' && p.budget_max >= BUDGET_NO_LIMIT);
        setBudgetNoLimit(nl);
        setBudgetMaxEdit(!nl && typeof p.budget_max === 'number' && p.budget_max > 0 ? String(p.budget_max) : ''); }
      setAreasEdit(profileAreas(u, p));
      setMoveInEdit(typeof p.move_in_date === 'string' ? p.move_in_date.slice(0, 10) : '');
      setMustHavesEdit(Array.isArray(p.amenity_must_haves) ? p.amenity_must_haves : []);
      setBedrooms(typeof p.desired_bedrooms === 'number' ? p.desired_bedrooms : null);
      setBaths(typeof p.desired_bathrooms === 'number' ? p.desired_bathrooms : null);
      setHousehold(typeof p.household_size === 'number' ? p.household_size : null);
      { const g = normalizeSelfGender(u.gender); if (g === 'self_describe') setGender('self_describe'); }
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

  const linkedNow = { cleanliness, noise, sleepSchedule, guests, smoking, petsForm, moveBasics };
  const linkedNowRef = useRef(linkedNow);
  linkedNowRef.current = linkedNow;
  useEffect(() => {
    if (!user?.id || typeof navigation.addListener !== 'function') return;
    return navigation.addListener('focus', () => {
      void (async () => {
        const base = linkedBaseline.current;
        if (!base) return;
        try {
          const me: any = await getMyProfile(user.id);
          const u = me?.user || {};
          const p = me?.profile || {};
          const fresh = linkedProfileFields(p);
          const now = linkedNowRef.current;
          const nextBase = { ...base };
          const setters: Record<string, (v: any) => void> = {
            cleanliness: setCleanliness, noise: setNoise, sleepSchedule: setSleepSchedule,
            guests: setGuests, smoking: setSmoking, petsForm: setPetsForm, moveBasics: setMoveBasics,
          };
          for (const key of Object.keys(setters) as Array<keyof typeof fresh>) {
            if (JSON.stringify(now[key]) === JSON.stringify(base[key])) {
              setters[key](fresh[key]);
              (nextBase as any)[key] = fresh[key];
            }
          }
          linkedBaseline.current = nextBase;
          setOccupation(u.occupation || '');
          setSavedAreas(profileAreas(u, p));
          setSavedBudget({
            min: typeof p.budget_min === 'number' ? p.budget_min : null,
            max: typeof p.budget_max === 'number' ? p.budget_max : null,
            noLimit: p.budget_no_limit === true || (typeof p.budget_max === 'number' && p.budget_max >= BUDGET_NO_LIMIT),
          });
        } catch { /* keep the current form if refreshing fails */ }
      })();
    });
  }, [navigation, user?.id]);

  const onSave = async () => {
    if (!user) { notify('Please log in'); return; }
    // First-time profile: the basics are required before the app opens (renters were never asked before). 18+ is always checked.
    const namesChanged = cleanNamePart(firstName) !== originalNames.current.firstName || cleanNamePart(lastName) !== originalNames.current.lastName;
    const nameIssue = isOnboarding || namesChanged ? nameFieldErrors(firstName, lastName) : {};
    setNameErrors(nameIssue);
    const problem = (nameIssue.firstName || nameIssue.lastName || null)
      || (isOnboarding ? webOnboardingProblem({ fullName, birthday, gender, bio }) : null)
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
        full_name: namesChanged ? joinNameParts(firstName, lastName) : fullName.trim(),
        ...(namesChanged || (isOnboarding && !nameIssue.firstName && !nameIssue.lastName) ? {
          first_name: cleanNamePart(firstName),
          last_name: cleanNamePart(lastName),
        } : {}),
        // Only a birthday that was never on file is sent; the gate's value is never overwritten from here.
        birthday: !birthdayOnFile && birthday.trim() ? birthday.trim() : undefined,
        gender: normalizeSelfGender(gender) || null, // optional: null clears it
        gender_self_description: gender === 'self_describe' ? genderSelfDescription.trim() || null : null,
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
      // Preserve anything changed in the linked editors since this form loaded.
      const base = linkedBaseline.current;
      if (base) {
        const now = linkedNowRef.current;
        const same = (k: keyof typeof base) => JSON.stringify(now[k]) === JSON.stringify(base[k]);
        if (same('cleanliness')) delete profileUpdates.cleanliness;
        if (same('noise')) delete profileUpdates.noise_tolerance;
        if (same('sleepSchedule')) delete profileUpdates.sleep_schedule;
        if (same('guests')) delete profileUpdates.guests;
        if (same('smoking')) delete profileUpdates.smoking;
        if (same('petsForm')) {
          for (const k of Object.keys(petsFormToSave(petsForm))) delete profileUpdates[k];
        }
        if (showMove && same('moveBasics')) {
          for (const k of Object.keys(moveBasicsToSave(moveBasics))) delete profileUpdates[k];
        }
      }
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
      linkedBaseline.current = linkedNowRef.current;
      originalNames.current = { firstName: cleanNamePart(firstName), lastName: cleanNamePart(lastName) };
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

  const desktop = width >= 1024;
  const twoCol = desktop;

  const currentSnapshot = () => ({
    photos: [...photos], fullName, firstName, lastName, birthday, gender, genderSelfDescription, whatIDo, city,
    bio, idealRoommate, interests: [...interests], profileNote,
    moveInEdit, budgetMinEdit, budgetMaxEdit, budgetNoLimit, areasEdit: [...areasEdit], roomType, roommateCount, lease, leaseFlexible,
    mustHavesEdit: [...mustHavesEdit], bedrooms, baths, household,
    cleanliness, social, noise, sleepSchedule, guests, smoking, petsForm: { ...petsForm }, dealbreakers: [...dealbreakers],
    workLocation, workHours, wfhDays, homeDuringDay, trains: [...trains],
    matchingExtras: { ...matchingExtras },
  });
  const restoreSnapshot = (s: Record<string, any>) => {
    setPhotos(s.photos); setFullName(s.fullName); setFirstName(s.firstName); setLastName(s.lastName); setBirthday(s.birthday);
    setGender(s.gender); setGenderSelfDescription(s.genderSelfDescription); setWhatIDo(s.whatIDo); setCity(s.city);
    setBio(s.bio); setIdealRoommate(s.idealRoommate); setInterests(s.interests); setProfileNote(s.profileNote);
    setMoveInEdit(s.moveInEdit); setBudgetMinEdit(s.budgetMinEdit); setBudgetMaxEdit(s.budgetMaxEdit); setBudgetNoLimit(s.budgetNoLimit);
    setAreasEdit(s.areasEdit); setRoomType(s.roomType); setRoommateCount(s.roommateCount); setLease(s.lease); setLeaseFlexible(s.leaseFlexible);
    setMustHavesEdit(s.mustHavesEdit); setBedrooms(s.bedrooms); setBaths(s.baths); setHousehold(s.household);
    setCleanliness(s.cleanliness); setSocial(s.social); setNoise(s.noise); setSleepSchedule(s.sleepSchedule); setGuests(s.guests); setSmoking(s.smoking);
    setPetsForm(s.petsForm); setDealbreakers(s.dealbreakers);
    setWorkLocation(s.workLocation); setWorkHours(s.workHours); setWfhDays(s.wfhDays); setHomeDuringDay(s.homeDuringDay); setTrains(s.trains);
    setMatchingExtras(s.matchingExtras);
  };
  const openSection = (id: EditSectionId) => {
    if (editing && editing !== id) return; // finish or cancel the open card first
    if (editing === id) return;
    snapshot.current = currentSnapshot();
    setSectionError(null);
    setEditing(id);
  };
  const cancelSection = () => {
    if (snapshot.current) restoreSnapshot(snapshot.current);
    snapshot.current = null;
    setSectionError(null);
    setEditing(null);
  };

  const saveSection = async (id: EditSectionId) => {
    if (!user?.id || sectionSaving) return;
    let problem: string | null = null;
    const userUpdates: Record<string, any> = {};
    const profileUpdates: Record<string, any> = {};
    if (id === 'photos') {
      if (photos.length < 2) problem = 'Add at least 2 photos.';
      else profileUpdates.photos = photos;
    } else if (id === 'basics') {
      const parts = namePartsFromStored({ full: fullName });
      const errs = nameFieldErrors(parts.firstName, parts.lastName);
      if (errs.firstName || errs.lastName) problem = errs.firstName || errs.lastName || 'Enter your name';
      if (!problem && birthday.trim() && !birthdayOnFile) problem = birthdayProblem(birthday);
      if (!problem && isOnboarding && !birthday.trim()) problem = 'Enter your date of birth';
      userUpdates.full_name = fullName.trim();
      userUpdates.first_name = cleanNamePart(parts.firstName);
      userUpdates.last_name = cleanNamePart(parts.lastName);
      if (!birthdayOnFile && birthday.trim()) userUpdates.birthday = birthday.trim();
      userUpdates.gender = normalizeSelfGender(gender) || null;
      userUpdates.gender_self_description = gender === 'self_describe' ? genderSelfDescription.trim() || null : null;
      userUpdates.what_i_do = whatIDo.trim().slice(0, WHAT_I_DO_MAX) || null;
      if (city.trim()) userUpdates.city = city.trim();
    } else if (id === 'about') {
      userUpdates.bio = bio.trim();
      userUpdates.profile_note = profileNote.trim().slice(0, 500) || null;
      profileUpdates.ideal_roommate_text = idealRoommate.trim().slice(0, 500) || null;
      profileUpdates.interests = interests;
    } else if (id === 'move') {
      const min = parseMoneyInput(budgetMinEdit) || 0;
      const max = parseMoneyInput(budgetMaxEdit) || 0;
      if (!max && !budgetNoLimit) problem = 'Set your monthly budget';
      else if (min && max && !budgetNoLimit && min > max) problem = 'Min budget must be less than max';
      if (!problem && areasEdit.length === 0) problem = 'Pick at least one neighborhood.';
      if (!problem && areasEdit.length > 5 && areasEdit.length > savedAreas.length) problem = 'Pick up to 5 neighborhoods';
      if (!problem && isWhole && areasEdit.length > 5) problem = 'You have more than 5 areas. Remove the extras before saving.';
      profileUpdates.preferred_neighborhoods = areasEdit;
      profileUpdates.budget_min = min || null;
      profileUpdates.budget_max = budgetNoLimit ? BUDGET_NO_LIMIT : (max || null);
      profileUpdates.budget_no_limit = budgetNoLimit;
      profileUpdates.move_in_date = moveInEdit || null;
      profileUpdates.lease_duration = lease;
      if (leaseFlexible !== null) profileUpdates.lease_flexible = leaseFlexible;
      if (isWhole) {
        profileUpdates.desired_bedrooms = bedrooms;
        profileUpdates.desired_bathrooms = baths;
        profileUpdates.household_size = household;
        profileUpdates.amenity_must_haves = mustHavesEdit;
      } else {
        profileUpdates.room_type = roomType || null;
        profileUpdates.desired_roommate_count = roommateCount;
      }
    } else if (id === 'lifestyle') {
      profileUpdates.cleanliness = cleanliness;
      profileUpdates.social_level = social;
      profileUpdates.noise_tolerance = noise;
      profileUpdates.sleep_schedule = sleepSchedule || null;
      profileUpdates.guests = guests || null;
      profileUpdates.smoking = smoking || null;
      Object.assign(profileUpdates, petsFormToSave(petsForm));
      profileUpdates.dealbreakers = dealbreakers;
    } else if (id === 'work') {
      profileUpdates.work_location = workLocation || null;
      profileUpdates.work_hours = workHours || null;
      profileUpdates.wfh_days = wfhDays !== '' ? Number(wfhDays) : null;
      profileUpdates.home_during_day = homeDuringDay === '' ? null : homeDuringDay === 'yes';
      profileUpdates.preferred_trains = trains;
    } else if (id === 'extras') {
      Object.assign(profileUpdates, matchingExtrasToProfileUpdates(matchingExtras));
    }
    if (problem) { setSectionError(problem); return; }
    setSectionSaving(true); setSectionError(null);
    try {
      if (Object.keys(userUpdates).length) await updateUser(user.id, userUpdates as any);
      if (Object.keys(profileUpdates).length) await updateProfile(user.id, profileUpdates as any);
      if (id === 'work') {
        const commuteErr = await commute.saveCommute().catch(() => 'We could not save your commute right now.');
        resetMyTransitCache();
        if (commuteErr) setSectionError(commuteErr);
      }
      if (id === 'photos') setPhotosLoaded(photos);
      if (id === 'move') {
        setSavedAreas(areasEdit);
        setSavedBudget({ min: parseMoneyInput(budgetMinEdit) || null, max: parseMoneyInput(budgetMaxEdit) || null, noLimit: budgetNoLimit });
        resetMyApartmentFitCache();
      }
      if (id === 'basics' && birthday.trim() && !birthdayOnFile) setBirthdayOnFile(birthday.trim());
      linkedBaseline.current = linkedNowRef.current;
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (session) await refreshSession(session);
      } catch { /* non-blocking */ }
      notifySidebarRefresh();
      snapshot.current = null;
      setEditing(null);
      notify('Saved');
    } catch (e: any) {
      setSectionError(e?.message || 'Could not save. Try again.');
    }
    setSectionSaving(false);
  };

  const genderLabel = gender === 'woman' ? 'Woman' : gender === 'man' ? 'Man' : gender === 'nonbinary' ? 'Non-binary'
    : gender === 'self_describe' ? (genderSelfDescription.trim() || 'Self-describe') : gender === 'prefer_not_to_say' ? 'Prefer not to say' : '';
  const roomLabel = profileRoomTypeToLabel(roomType, ['Private room', 'Shared room', 'Either', 'Studio', 'Whole apartment']) || '';
  const leaseLabel = LEASE_WANT_OPTIONS.find((o) => o.value === lease)?.label || '';
  const roommateLabel = roommateCount == null ? '' : roommateCount === 0 ? 'No preference' : roommateCount >= 4 ? '4+ roommates' : roommateCount + (roommateCount === 1 ? ' roommate' : ' roommates');
  const budgetText = (() => {
    if (budgetNoLimit) return budgetMinEdit ? formatMoney(parseMoneyInput(budgetMinEdit)) + '+ / month · No limit' : 'No limit';
    const min = parseMoneyInput(budgetMinEdit); const max = parseMoneyInput(budgetMaxEdit);
    if (min && max) return formatMoney(min) + '–' + formatMoney(max) + ' / month';
    if (max) return 'Up to ' + formatMoney(max) + ' / month';
    if (min) return formatMoney(min) + '+ / month';
    return '';
  })();
  const noiseLabel = noise == null ? '' : noise <= 1 ? 'Quiet' : noise <= 3 ? 'Moderate' : 'Lively';
  const sleepLabel = sleepSchedule === 'early_bird' || sleepSchedule === 'Early bird' || sleepSchedule === 'early_sleeper' ? 'Early bird'
    : sleepSchedule === 'night_owl' || sleepSchedule === 'Night owl' || sleepSchedule === 'late_sleeper' ? 'Night owl'
    : sleepSchedule === 'flexible' || sleepSchedule === 'Flexible' || sleepSchedule === 'normal' ? 'Flexible' : sleepSchedule;
  const cleanLabel = cleanliness == null ? '' : cleanliness + ' / 5 · ' + (cleanliness >= 4 ? 'Clean' : cleanliness <= 2 ? 'Relaxed' : 'Moderate');
  const socialLabel = social == null ? '' : social + ' / 5 · ' + (social >= 4 ? 'Social' : social <= 2 ? 'Quiet' : 'Moderate');
  const guestLabel = GUEST_OPTIONS.find((o) => o.k === guests)?.label || '';
  const smokingLabel = smoking === 'no' ? 'No smoking' : smoking === 'only_outside' ? 'Smoking only outside' : smoking === 'yes' ? 'Smoking' : '';
  const petsSummary = (() => {
    const bits: string[] = [];
    if (petsForm.has === true) bits.push('Has pets');
    if (petsForm.has === false) bits.push('No pets of my own');
    if (petsForm.okay === 'yes') bits.push('Okay living with pets');
    if (petsForm.okay === 'no') bits.push('Prefers no pets');
    if (petsForm.allergy === true) bits.push('Pet allergies');
    if (petsForm.allergy === false) bits.push('No pet allergies');
    return bits.join(' · ');
  })();
  const dealbreakerLabel = (k: string) => DEALBREAKER_CHOICES.find((o) => o.k === k)?.label || k.replace(/_/g, ' ');

  const text = (label: string, value: string, add: string, reason: string, note?: string, field?: string): SummaryItem =>
    value ? { kind: 'text', label, value, note } : { kind: 'add', label: add, reason, field };

  const basicsItems: SummaryItem[] = [
    text('Name', fullName.trim(), 'Add your name', 'Your name shows on your profile.'),
    text('Birthday', birthday ? formatDate(birthday) : '', 'Add your birthday', 'Private. Hosts never see this.', 'Private. Hosts never see this.'),
    text('Gender', genderLabel, 'Add your gender', "Optional. Live-in hosts can see this. Other hosts can't.", "Live-in hosts can see this. Other hosts can't."),
    text('What I do', whatIDo.trim(), 'Add what you do', 'Roommates like knowing your schedule.', 'Shown only to other renters, never to hosts.'),
    text('City', city.trim(), 'Add your city', 'Roommates like knowing where you are based.'),
  ];
  const aboutItems: SummaryItem[] = [
    text('Bio (optional)', bio.trim(), 'Add a bio', 'A short bio helps roommates get to know you.'),
    text('Ideal roommate', idealRoommate.trim(), 'Add your ideal roommate', 'Pi reads this to surface better matches for you.'),
    interests.length ? { kind: 'chips', label: 'Interests', values: interests } : { kind: 'add', label: 'Add your interests', reason: 'Shared interests make it easier to start a conversation.' },
    text('Final words', profileNote.trim(), 'Add your final words', 'Add anything else you want people to know.'),
  ];
  const moveItems: SummaryItem[] = isWhole ? [
    text('Move-in', moveInEdit ? formatDate(moveInEdit) : '', 'Add your move-in date', 'See places that fit your timing.'),
    text('Monthly budget', budgetText, 'Add your monthly budget', 'See places that fit your budget.'),
    areasEdit.length ? { kind: 'chips', label: 'Areas (up to 5)', values: areasEdit, note: areasEdit.length + ' of 5 areas' } : { kind: 'add', label: 'Add your areas', reason: 'See places in the neighborhoods you want.' },
    text('Bedrooms', bedrooms == null ? '' : bedrooms === 0 ? 'Studio' : bedrooms + (bedrooms === 1 ? ' bedroom' : ' bedrooms'), 'Add bedrooms', 'See places with the space you need.'),
    text('Bathrooms', baths == null ? '' : baths + (baths === 1 ? ' bathroom' : ' bathrooms'), 'Add bathrooms', 'See places with the bathrooms you need.'),
    text('People moving in (including you)', household == null ? '' : household === 1 ? 'Just me' : household + ' people', 'Add people moving in', 'Only you can see this.', 'Only you can see this.'),
    text('Lease length', leaseLabel ? leaseLabel + (leaseFlexible ? ' · flexible' : '') : '', 'Add your lease length', 'See places that match the time you plan to stay.'),
    mustHavesEdit.length ? { kind: 'chips', label: 'Must-haves (optional)', values: mustHavesEdit } : { kind: 'add', label: 'Add must-haves', reason: 'See places with the features you need.' },
  ] : [
    text('Move-in', moveInEdit ? formatDate(moveInEdit) : '', 'Add your move-in date', 'See places that fit your timing.'),
    text('Monthly budget', budgetText, 'Add your monthly budget', 'See places that fit your budget.'),
    areasEdit.length ? { kind: 'chips', label: 'Areas (up to 5)', values: areasEdit, note: areasEdit.length + ' of 5 areas' } : { kind: 'add', label: 'Add your areas', reason: 'See places in the neighborhoods you want.' },
    text('Room type', roomLabel, 'Add your room type', 'See rooms that match what you want.'),
    text('Number of roommates', roommateLabel, 'Add number of roommates', 'See homes with the household size you want.'),
    text('Lease length', leaseLabel ? leaseLabel + (leaseFlexible ? ' · flexible' : '') : '', 'Add your lease length', 'See places that match the time you plan to stay.'),
  ];
  const lifestyleItems: SummaryItem[] = [
    text('Cleanliness', cleanLabel, 'Add your cleanliness rating', 'Roommates like knowing how tidy you are.'),
    text('Social life at home', socialLabel, 'Add your social rating', 'Show how much time you like spending with others.'),
    text('Sleep schedule', sleepLabel, 'Add your sleep schedule', 'Roommates like knowing your schedule.'),
    text('Noise tolerance', noiseLabel, 'Add your noise tolerance', 'Roommates like knowing how quiet you like the home.'),
    guestLabel || smokingLabel ? { kind: 'text', label: 'House rules', value: [guestLabel ? 'Guests ' + guestLabel.toLowerCase() : '', smokingLabel].filter(Boolean).join(' · ') } : { kind: 'add', label: 'Add house rules', reason: 'Roommates like knowing your guest and smoking preferences.' },
    text('Pets', petsSummary, 'Add your pet preferences', 'Roommates like knowing how you feel about pets.'),
    dealbreakers.length ? { kind: 'chips', label: 'Dealbreakers (up to 3)', values: dealbreakers.map(dealbreakerLabel) } : { kind: 'add', label: 'Add dealbreakers', reason: 'Say what you will not compromise on.' },
  ];
  const workItems: SummaryItem[] = [
    text('Work location', WORK_LOCATIONS.find((o) => o.k === workLocation)?.label || '', 'Add your work location', 'Roommates like knowing your schedule.'),
    text('Work hours', WORK_HOURS.find((o) => o.k === workHours)?.label || '', 'Add your work hours', 'Roommates like knowing when you are home.'),
    text('Work-from-home days', wfhDays === '' ? '' : wfhDays + (wfhDays === '1' ? ' day per week' : ' days per week'), 'Add work-from-home days', 'Roommates like knowing when you are home.'),
    text('Usually home during the day?', homeDuringDay === 'yes' ? 'Yes' : homeDuringDay === 'no' ? 'No' : '', 'Add if you are usually home during the day', 'Roommates like knowing when you are home.'),
    trains.length ? { kind: 'chips', label: 'Train lines', values: trains } : { kind: 'add', label: 'Add train lines', reason: 'See places near the trains you use.' },
  ];
  const extrasItems: SummaryItem[] = [
    { kind: 'text', label: 'Preferred roommate age range', value: (matchingExtras as any).ageRangeOptIn || (matchingExtras as any).age_range_opt_in ? 'On' : 'Off', note: 'Only for roommate matching. Never shown to hosts.' },
    { kind: 'text', label: 'Zodiac', value: (matchingExtras as any).zodiacSign || (matchingExtras as any).zodiac_sign_selected || 'Off', note: 'Not used in matching.' },
  ];

  const cardEmpty = (items: SummaryItem[]) => items.every((it) => it.kind === 'add');

  const toggleIn = (list: string[], v: string, max?: number) => list.includes(v) ? list.filter((x) => x !== v) : (max && list.length >= max ? list : [...list, v]);

  const photosEditor = (
    <View style={{ gap: 8 }}>
      <Batch2PhotoGrid photos={photos} onPick={onPickFile} onRemove={(url) => removePhoto(url)} addLabel="+ Add photo" max={MAX_PHOTOS} uploading={uploading} Img={Image} />
      <Text style={[ep.helper, FONT_SANS]}>{photos.length} of 6 photos · minimum 2</Text>
      <Text style={[ep.helper, FONT_SANS]}>Keep at least 2 photos and add up to 6. If you remove your main photo, the next photo becomes your main photo.</Text>
      {photos.length < 2 ? <Text style={b2.error}>Add at least 2 photos.</Text> : null}
    </View>
  );
  const basicsEditor = (
    <View style={{ gap: 16 }}>
      <EditField label="Name">
        <EditInput value={fullName} onChangeText={(v) => { setFullName(v); const p = namePartsFromStored({ full: v }); setFirstName(p.firstName); setLastName(p.lastName); }} accessibilityLabel="Name" testID="edit-profile-name" />
      </EditField>
      <EditField label="Birthday" hint="Private. Hosts never see this.">
        {birthdayOnFile ? (
          <View style={[b2.input, { justifyContent: 'center', backgroundColor: '#F7F8FA' }]}><Text style={[{ fontSize: 16, color: D3B2.ink }, FONT_SANS]}>{formatDate(birthdayOnFile)}</Text></View>
        ) : Platform.OS === 'web' ? (
          React.createElement('input', {
            type: 'date', value: birthday, max: latestAdultBirthday(), min: '1900-01-01', 'aria-label': 'Birthday',
            onChange: (e: any) => setBirthday(e.target.value),
            style: { height: 48, padding: '0 14px', borderRadius: 12, border: '1px solid #CBD0D6', fontSize: 16, width: '100%', boxSizing: 'border-box' },
          })
        ) : (
          <EditInput value={birthday} onChangeText={setBirthday} placeholder="YYYY-MM-DD" accessibilityLabel="Birthday" />
        )}
      </EditField>
      <EditField label="Gender (optional)" hint="Live-in hosts can see this. Other hosts can't.">
        <ChipRow>
          {GENDER_CHOICES.filter((g) => nonbinaryEnabled || g.k !== 'nonbinary').map((g) => (
            <EditChip key={g.k} label={g.label} selected={gender === g.k} testID={'edit-gender-' + g.k} onPress={() => setGender(gender === g.k ? '' : g.k)} />
          ))}
        </ChipRow>
        {gender === 'self_describe' ? (
          <EditInput value={genderSelfDescription} onChangeText={(v) => setGenderSelfDescription(v.slice(0, 60))} placeholder="How you describe your gender" accessibilityLabel="How you describe your gender" testID="edit-gender-self-describe" />
        ) : null}
      </EditField>
      <EditField label="What I do (optional)" hint="Shown only to other renters, never to hosts.">
        <EditInput value={whatIDo} onChangeText={(v) => setWhatIDo(v.slice(0, WHAT_I_DO_MAX))} accessibilityLabel="What I do" />
      </EditField>
      <EditField label="City">
        <EditInput value={city} onChangeText={setCity} accessibilityLabel="City" />
      </EditField>
    </View>
  );
  const aboutEditor = (
    <View style={{ gap: 16 }}>
      <EditField label="Bio (optional)">
        <EditInput value={bio} onChangeText={setBio} multiline accessibilityLabel="Bio" testID="edit-profile-about" />
      </EditField>
      <EditField label="Ideal roommate">
        <EditInput value={idealRoommate} onChangeText={(v) => setIdealRoommate(v.slice(0, 500))} multiline accessibilityLabel="Ideal roommate" />
        <Text style={[ep.helper, FONT_SANS]}>{idealRoommate.length}/500</Text>
      </EditField>
      <EditField label="Interests">
        <ChipRow>
          {INTEREST_TAGS.map((t) => <EditChip key={t} label={t} selected={interests.includes(t)} onPress={() => toggleInterest(t)} />)}
        </ChipRow>
      </EditField>
      <EditField label="Final words">
        <EditInput value={profileNote} onChangeText={(v) => setProfileNote(v.slice(0, 500))} multiline accessibilityLabel="Final words" />
        <Text style={[ep.helper, FONT_SANS]}>{profileNote.length}/500</Text>
      </EditField>
    </View>
  );
  const moveEditor = (
    <View style={{ gap: 16 }}>
      <ApartmentPrefsForm
        sections={['movein', 'budget', 'areas']}
        value={{ budgetMin: budgetMinEdit, budgetMax: budgetMaxEdit, budgetNoLimit, moveInDate: moveInEdit, neighborhoods: areasEdit, mustHaves: mustHavesEdit }}
        onChange={(next) => {
          setBudgetMinEdit(next.budgetMin); setBudgetMaxEdit(next.budgetMax); setBudgetNoLimit(!!next.budgetNoLimit);
          setMoveInEdit(next.moveInDate); setAreasEdit(next.neighborhoods); setMustHavesEdit(next.mustHaves);
        }}
        showMustHaves={isWhole}
        neighborhoodOptions={Array.from(new Set(['Williamsburg', 'Astoria', 'Bushwick', 'Crown Heights', 'East Village', 'Harlem', 'Bed-Stuy', 'Lower East Side', ...areasEdit]))}
      />
      {isWhole ? (
        <>
          <EditField label="Bedrooms"><ChipRow>{[{ v: 0, l: 'Studio' }, { v: 1, l: '1' }, { v: 2, l: '2' }, { v: 3, l: '3' }, { v: 4, l: '4+' }].map((o) => <EditChip key={o.v} label={o.l} selected={bedrooms === o.v} onPress={() => setBedrooms(bedrooms === o.v ? null : o.v)} />)}</ChipRow></EditField>
          <EditField label="Bathrooms"><ChipRow>{[{ v: 1, l: '1' }, { v: 2, l: '2' }, { v: 3, l: '3+' }].map((o) => <EditChip key={o.v} label={o.l} selected={baths === o.v} onPress={() => setBaths(baths === o.v ? null : o.v)} />)}</ChipRow></EditField>
          <EditField label="People moving in (including you)" hint="Only you can see this."><ChipRow>{[{ v: 1, l: 'Just me' }, { v: 2, l: '2' }, { v: 3, l: '3' }, { v: 4, l: '4' }, { v: 5, l: '5' }, { v: 6, l: '6+' }].map((o) => <EditChip key={o.v} label={o.l} selected={household === o.v} onPress={() => setHousehold(household === o.v ? null : o.v)} />)}</ChipRow></EditField>
        </>
      ) : (
        <>
          <EditField label="Room type"><ChipRow>{['Private room', 'Shared room', 'Either'].map((label) => {
            const stored = roomLabelToProfileRoomType(label) || '';
            const on = roomLabel === label;
            return <EditChip key={label} label={label} selected={on} onPress={() => setRoomType(on ? '' : stored)} />;
          })}</ChipRow></EditField>
          <EditField label="Number of roommates"><ChipRow>{[{ v: 0, l: 'No preference' }, { v: 1, l: '1' }, { v: 2, l: '2' }, { v: 3, l: '3' }, { v: 4, l: '4+' }].map((o) => <EditChip key={o.v} label={o.l} selected={roommateCount === o.v} onPress={() => setRoommateCount(roommateCount === o.v ? null : o.v)} />)}</ChipRow></EditField>
        </>
      )}
      <EditField label="Lease length"><ChipRow>{LEASE_WANT_OPTIONS.map((o) => <EditChip key={o.value} label={o.label} selected={lease === o.value} onPress={() => setLease(lease === o.value ? null : o.value)} />)}</ChipRow></EditField>
      {MATCHING_GAPS_ENABLED ? (
        <EditField label="Flexible on lease length?"><ChipRow>{[{ v: true, l: 'Yes' }, { v: false, l: 'No' }].map((o) => <EditChip key={o.l} label={o.l} selected={leaseFlexible === o.v} onPress={() => setLeaseFlexible(leaseFlexible === o.v ? null : o.v)} />)}</ChipRow></EditField>
      ) : null}
    </View>
  );
  const rating = (label: string, value: number | null, set: (v: number | null) => void, low: string, high: string) => (
    <EditField label={label}>
      <ChipRow>{[1, 2, 3, 4, 5].map((n) => <EditChip key={n} label={String(n)} selected={value === n} onPress={() => set(value === n ? null : n)} />)}</ChipRow>
      <View style={st.rowBetween}><Text style={[ep.helper, FONT_SANS]}>{low}</Text><Text style={[ep.helper, FONT_SANS]}>{high}</Text></View>
    </EditField>
  );
  const lifestyleEditor = (
    <View style={{ gap: 16 }}>
      {rating('Cleanliness', cleanliness, setCleanliness, '1 · Very relaxed', '5 · Very clean')}
      {rating('Social life at home', social, setSocial, '1 · Very quiet', '5 · Very social')}
      <EditField label="Sleep schedule"><ChipRow>{[{ k: 'early_bird', l: 'Early bird' }, { k: 'night_owl', l: 'Night owl' }, { k: 'flexible', l: 'Flexible' }].map((o) => <EditChip key={o.k} label={o.l} selected={sleepLabel === o.l} onPress={() => setSleepSchedule(sleepLabel === o.l ? '' : o.k)} />)}</ChipRow></EditField>
      <EditField label="Noise tolerance"><ChipRow>{[{ v: 1, l: 'Quiet' }, { v: 3, l: 'Moderate' }, { v: 5, l: 'Lively' }].map((o) => <EditChip key={o.v} label={o.l} selected={noiseLabel === o.l} onPress={() => setNoise(noiseLabel === o.l ? null : o.v)} />)}</ChipRow></EditField>
      <EditField label="Guests"><ChipRow>{GUEST_OPTIONS.map((o) => <EditChip key={o.k} label={o.label} selected={guests === o.k} onPress={() => setGuests(guests === o.k ? '' : o.k)} />)}</ChipRow></EditField>
      <EditField label="Smoking"><ChipRow>{SMOKING_OPTIONS.map((o) => <EditChip key={o.k} label={o.label} selected={smoking === o.k} onPress={() => setSmoking(smoking === o.k ? '' : o.k)} />)}</ChipRow></EditField>
      <View style={{ gap: 8 }}>
        <Text style={[b2.label, FONT_SANS]}>Pets</Text>
        <PetsFields value={petsForm} onChange={setPetsForm} needsReview={petsReview} colors={{ ink: C.ink, muted: C.ink3, primary: C.primary, line: C.line, bg: C.bg }} />
      </View>
      <EditField label="Dealbreakers" hint="What won't you compromise on?">
        <ChipRow>{DEALBREAKER_CHOICES.map((o) => {
          const on = dealbreakers.includes(o.k);
          return <EditChip key={o.k} label={o.label} selected={on} disabled={!on && dealbreakers.length >= 3} onPress={() => setDealbreakers(toggleIn(dealbreakers, o.k, 3))} />;
        })}</ChipRow>
        {dealbreakers.length >= 3 ? <Text style={[ep.helper, FONT_SANS]}>3 of 3 selected. Deselect one to choose another.</Text> : null}
      </EditField>
    </View>
  );
  const workEditor = (
    <View style={{ gap: 16 }}>
      <EditField label="Work location"><ChipRow>{WORK_LOCATIONS.map((o) => <EditChip key={o.k} label={o.label} selected={workLocation === o.k} onPress={() => setWorkLocation(workLocation === o.k ? '' : o.k)} />)}</ChipRow></EditField>
      <EditField label="Work hours"><ChipRow>{WORK_HOURS.map((o) => <EditChip key={o.k} label={o.label} selected={workHours === o.k} onPress={() => setWorkHours(workHours === o.k ? '' : o.k)} />)}</ChipRow></EditField>
      <EditField label="Work-from-home days"><ChipRow>{WFH_DAYS.map((o) => <EditChip key={o.k} label={o.label} selected={wfhDays === o.k} onPress={() => setWfhDays(wfhDays === o.k ? '' : o.k)} />)}</ChipRow></EditField>
      <EditField label="Usually home during the day?"><ChipRow>{[{ k: 'yes', label: 'Yes' }, { k: 'no', label: 'No' }].map((o) => <EditChip key={o.k} label={o.label} selected={homeDuringDay === o.k} onPress={() => setHomeDuringDay(homeDuringDay === o.k ? '' : o.k)} />)}</ChipRow></EditField>
      <TransitInputs lines={trains} onLines={setTrains} draft={commute} theme={{ ink: C.ink, ink2: C.ink2, line: C.line, primary: C.primary, primaryLight: C.primaryLight, bg: C.bg }} />
    </View>
  );
  const extrasEditor = (
    <View style={{ gap: 12 }}>
      <Text style={[ep.helper, FONT_SANS]}>Optional. Both are off unless you turn them on, and you can change them any time. Never shown to hosts.</Text>
      <MatchingExtrasOptIn value={matchingExtras} onChange={setMatchingExtras} />
    </View>
  );

  const editors: Record<EditSectionId, React.ReactNode> = {
    photos: photosEditor, basics: basicsEditor, about: aboutEditor, move: moveEditor, lifestyle: lifestyleEditor, work: workEditor, extras: extrasEditor,
  };
  const showExtras = MATCHING_FLAGS.ageZodiacOptIn && !isOnboarding;
  const cards: Array<{ id: EditSectionId; items?: SummaryItem[]; empty: boolean; tag?: string }> = [
    { id: 'photos', empty: photos.length === 0 },
    { id: 'basics', items: basicsItems, empty: cardEmpty(basicsItems) },
    { id: 'about', items: aboutItems, empty: cardEmpty(aboutItems) },
    { id: 'move', items: moveItems, empty: cardEmpty(moveItems), tag: isWhole ? 'A whole apartment' : undefined },
    { id: 'lifestyle', items: lifestyleItems, empty: cardEmpty(lifestyleItems) },
    { id: 'work', items: workItems, empty: cardEmpty(workItems) && trains.length === 0 },
    ...(showExtras ? [{ id: 'extras' as EditSectionId, items: extrasItems, empty: false }] : []),
  ];

  return (
    <ScrollView style={ep.page} contentContainerStyle={{ paddingHorizontal: width <= 340 ? 12 : desktop ? 24 : 16, paddingTop: 16, paddingBottom: 120 }} keyboardShouldPersistTaps="handled" testID="edit-profile-screen">
      {Platform.OS === 'web' ? (
        <input ref={fileInputRef} type="file" accept="image/*" onChange={onFileChange} style={{ display: 'none' }} />
      ) : null}
      <View style={{ width: '100%', maxWidth: desktop ? 1040 : 640, alignSelf: 'center', gap: desktop ? 20 : 12 }}>
        <EditProfileHeader desktop={desktop}
          onBack={() => { try { if (navigation.canGoBack()) navigation.goBack(); else navigation.navigate('WebSettings' as any); } catch { /* no-op */ } }}
          onPreview={() => { try { navigation.navigate('WebProfile' as any); } catch { /* no-op */ } }}
          onPi={() => { try { navigation.navigate('WebAIAssistant' as any); } catch { /* no-op */ } }} />
        {cards.map((c) => (
          <EditProfileCard key={c.id} id={c.id} title={c.id === 'photos' ? 'Photos' : c.id === 'basics' ? 'Basics' : c.id === 'about' ? 'About' : c.id === 'move' ? 'Move details' : c.id === 'lifestyle' ? 'Lifestyle' : c.id === 'work' ? 'Work & commute' : 'Matching extras'}
            tag={c.tag} action={c.empty ? 'Add' : 'Edit'} empty={c.empty} desktop={desktop}
            editing={editing === c.id} editor={editors[c.id]}
            onEdit={() => openSection(c.id)} onCancel={cancelSection} onSave={() => saveSection(c.id)}
            saving={sectionSaving} saveDisabled={c.id === 'photos' && photos.length < 2} error={editing === c.id ? sectionError : null}>
            {c.id === 'photos' ? (
              <View style={{ gap: 8 }}>
                <Batch2PhotoGrid photos={photos} onPick={() => openSection('photos')} addLabel="+ Add photo" max={photos.length} Img={Image} />
                <Text style={[ep.helper, FONT_SANS]}>{photos.length} of 6 photos · minimum 2</Text>
                <Text style={[ep.helper, FONT_SANS]}>First photo is your main photo.</Text>
              </View>
            ) : c.items ? <SummaryGrid items={c.items} twoCol={twoCol} onAdd={() => openSection(c.id)} /> : null}
          </EditProfileCard>
        ))}
        {isOnboarding ? (
          <Pressable onPress={onSave} disabled={saving || uploading} accessibilityRole="button" testID="edit-profile-save" style={[st.btnPrimary]}>
            <Text style={[st.btnPrimaryText, FONT_SANS]}>{saving ? 'Saving…' : 'Continue'}</Text>
          </Pressable>
        ) : null}
      </View>
      {!desktop && editing ? (
        <EditProfileSheet visible title={'Edit ' + (editing === 'move' ? 'move details' : editing === 'work' ? 'work & commute' : editing === 'extras' ? 'matching extras' : editing)}
          onCancel={cancelSection} onSave={() => saveSection(editing)} saving={sectionSaving}
          saveDisabled={editing === 'photos' && photos.length < 2} error={sectionError}>
          {editors[editing]}
        </EditProfileSheet>
      ) : null}
    </ScrollView>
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
