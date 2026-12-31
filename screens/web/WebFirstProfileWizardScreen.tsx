import AsyncStorage from '@react-native-async-storage/async-storage';
import { lastChosenRenterIntent } from '../../utils/renterOnboardingFlow';
import * as ImagePicker from 'expo-image-picker';
import { WAVE2_D3 } from '../../theme/wave2D3';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, ScrollView, ActivityIndicator, Platform, useWindowDimensions } from 'react-native';
import { C, Button } from './_shell';
import { notify } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import { getMyProfile, updateProfile, updateUser, uploadProfilePhoto } from '../../services/profileService';
import { supabase } from '../../lib/supabase';
import { PrivateRNImage } from '../../components/PrivateImage';
import { normalizeSelfGender } from '../../utils/matchingCore';
import { isGenderFieldValue } from '../../constants/genderFieldCopy';
import { navigationRef } from '../../navigation/navigationRef';
import { navigateWhenReady } from '../../utils/navigateWhenReady';
import { readPendingRedirect, savePendingRedirect, isPendingGroupInviteRedirect, extractGroupInviteCode } from '../../utils/pendingRedirect';
import { nextStepAfterProfile } from '../../utils/onboardingGate';
import { nextAfterProfileWizard } from '../../utils/renterOnboardingFlow';
import { namePartsFromStored, cleanNamePart, joinNameParts } from '../../utils/signupValidation';
import { useCommuteDraft } from '../../components/TransitInputs';
import { resetMyTransitCache } from '../../hooks/useMyTransit';
import { normTrains } from '../../supabase/functions/_shared/matching/transit';
import {
  WIZARD_STEPS, PAYOFF_INDEX, EMPTY_DRAFT, MAX_PROFILE_PHOTOS, ONBOARDING_AREA_COUNTS_ENABLED,
  canContinue, stepComplete, resumeIndex, milestoneAfter, sanitizeAreas, payoffLines, parseAreaCounts, boostRouteFor, transitSavePlan,
  type WizardDraft, type WizardStepId, type AreaCounts,
} from '../../utils/firstProfileWizard';
import { FirstProfileWizardView } from './firstProfile/FirstProfileWizardView';
// Matching gaps (Dec 15 2026): required "Your move" (move-in date + budget, lease) before the payoff, behind MATCHING_GAPS_ENABLED.
// Kept outside WIZARD_STEPS so the approved wizard steps (and their tests) are unchanged; skipped when already answered.
import MoveBasicsFields from '../../components/MoveBasicsFields';
import { EMPTY_MOVE_BASICS, moveBasicsFromRow, moveBasicsMissing, moveBasicsProblem, moveBasicsToSave, type MoveBasicsForm } from '../../supabase/functions/_shared/matching/moveBasics';
import { MATCHING_GAPS_ENABLED } from '../../constants/matchingGapsFlags';
import { resetMyApartmentFitCache } from '../../hooks/useMyApartmentFit';
// onboard-fix-1215: the move-in date step is always shown (profiles.move_in_date already exists). While MATCHING_GAPS_ENABLED
// is off only the date is asked and only move_in_date is saved, so nothing touches the draft-193 columns.
import { moveInDateProblem, moveInDateToSave, moveInStepDone } from '../../utils/onboardingMoveIn';

/**
 * First-time renter profile on web (Errol, Dec 2 2026). Shown by ProfileQuestionnaireScreen while users.onboarding_step = 'profile' and role = renter,
 * after the birthday gate and the "What are you looking for?" gate. Every Continue saves that one answer (save-and-resume): closing the tab and signing
 * in again re-opens on the first unanswered must-have. Only existing columns are written:
 *   photo  -> profiles.photos (and users.avatar_url when it is empty)      name -> users first + last name columns, full name kept as "First Last"
 *   gender -> users.gender (optional; Skip stores nothing chosen)           bio  -> users.bio
 *   areas  -> profiles.preferred_neighborhoods (+ users.city 'New York' when empty; NYC beta)
 *   transit (optional) -> profiles.preferred_trains; commute/work place owner-only via renter_commute_prefs (draft 130), never sent to AI
 * Finishing marks onboarding complete. The optional boost tour is the existing roommate / place preference flow (unchanged gender-preference confirm).
 */
const isHttp = (v: unknown): v is string => typeof v === 'string' && /^https?:\/\//i.test(v);

export default function WebFirstProfileWizardScreen() {
  const { user, completeOnboardingStep, refreshSession } = useAuth();
  const refreshAuthUser = useCallback(async () => {
    try {
      const { data } = await supabase.auth.getSession();
      if (data?.session) await refreshSession(data.session);
    } catch { /* non-blocking */ }
  }, [refreshSession]);
  const { width } = useWindowDimensions();
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState<WizardDraft>(EMPTY_DRAFT);
  const [index, setIndex] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [milestone, setMilestone] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [googlePhoto, setGooglePhoto] = useState<string | null>(null);
  const [googleImportedUrl, setGoogleImportedUrl] = useState<string | null>(null);
  const googlePrefillTried = useRef(false);
  const [city, setCity] = useState('');
  const [namePreFilled, setNamePreFilled] = useState(false);
  const [searchType, setSearchType] = useState<string | null>(null);
  const [counts, setCounts] = useState<AreaCounts | null>(null);
  const [showIntent, setShowIntent] = useState(false);
  const [finishing, setFinishing] = useState<'explore' | 'boost' | null>(null);
  const [nameTouched, setNameTouched] = useState({ first: false, last: false });
  const commute = useCommuteDraft();
  const [moveForm, setMoveForm] = useState<MoveBasicsForm>(EMPTY_MOVE_BASICS);
  const [moveDone, setMoveDone] = useState(false);
  const [moveProblem, setMoveProblem] = useState<string | null>(null);
  const [savedMoveIn, setSavedMoveIn] = useState('');
  const fileRef = useRef<HTMLInputElement | null>(null);
  const addedPhotoUrl = useRef<string | null>(null);
  const milestoneTimer = useRef<any>(null);
  const didResume = useRef(false);
  const reduceMotion = typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  useEffect(() => {
    let alive = true;
    (async () => {
      if (!user?.id) { setLoading(false); return; }
      try {
        const me: any = await getMyProfile(user.id);
        const u = me?.user || {};
        const p = me?.profile || {};
        const g = normalizeSelfGender(u.gender);
        // Prefill the two name boxes from the stored first/last; older rows with only a full name are split (first word / rest).
        const names = namePartsFromStored({ first: u.first_name, last: u.last_name, full: u.full_name });
        const loaded: WizardDraft = {
          photos: Array.isArray(p.photos) ? p.photos.filter(isHttp).slice(0, MAX_PROFILE_PHOTOS) : [],
          fullName: joinNameParts(names.firstName, names.lastName) || u.full_name || '',
          firstName: names.firstName,
          lastName: names.lastName,
          gender: isGenderFieldValue(g) || g === 'self_describe' ? g : undefined,
          genderSelfDescription: u.gender_self_description || '',
          bio: u.bio || '',
          areas: sanitizeAreas(p.preferred_neighborhoods),
          trains: normTrains(p.preferred_trains),
        };
        if (!alive) return;
        setDraft(loaded);
        setNamePreFilled(stepComplete('name', loaded));
        { const mb = moveBasicsFromRow(p); setMoveForm(mb); setSavedMoveIn(mb.moveInDate); if (moveInStepDone(p, MATCHING_GAPS_ENABLED)) setMoveDone(true); }
        // Final resume index waits until the private commute row has loaded (see effect below).
        setIndex(0);
        setAvatarUrl(isHttp(u.avatar_url) ? u.avatar_url : null);
        // Offer the provider photo (Google) only when it is not already one of their photos.
        setGooglePhoto(isHttp(u.avatar_url) && !loaded.photos.includes(u.avatar_url) && !loaded.photos.length ? u.avatar_url : null);
        setCity(u.city || '');
        setSearchType(p.apartment_search_type || u.apartment_search_type || (user as any)?.profileData?.apartment_search_type || null);
      } catch (e: any) {
        if (alive) setError(e?.message || 'Could not load your profile. Check your connection and refresh.');
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [user?.id]);

  // Payoff counts: server-side, bucketed, only once draft 68 is applied and the flag is flipped. Otherwise the static honest message.
  useEffect(() => {
    if (index !== PAYOFF_INDEX || !ONBOARDING_AREA_COUNTS_ENABLED || !draft.areas.length) return;
    let alive = true;
    (supabase as any).rpc('onboarding_area_counts', { p_areas: draft.areas })
      .then((r: any) => { if (alive && !r?.error) setCounts(parseAreaCounts(r?.data)); })
      .catch(() => { /* static message stays */ });
    return () => { alive = false; };
  }, [index, draft.areas]);

  useEffect(() => () => clearTimeout(milestoneTimer.current), []);

  const onChange = useCallback((patch: Partial<WizardDraft>) => { setError(null); setDraft((d) => ({ ...d, ...patch })); }, []);

  const saveStep = async (id: WizardStepId, d: WizardDraft) => {
    if (!user?.id) throw new Error('Please sign in again.');
    switch (id) {
      case 'photo':
        await updateProfile(user.id, { photos: d.photos });
        await updateUser(user.id, {
          bio: d.bio.trim(),
          gender: (d.gender ?? null) as any,
          gender_self_description: d.gender === 'self_describe' ? (d.genderSelfDescription || '').trim() || null : null,
        } as any);
        if (d.photos[0]) setAvatarUrl(d.photos[0]); // updateProfile keeps users.avatar_url in sync with photos[0]
        return;
      case 'name': {
        const first = cleanNamePart(d.firstName);
        const last = cleanNamePart(d.lastName);
        await updateUser(user.id, { first_name: first, last_name: last, full_name: joinNameParts(first, last) });
        return;
      }
      case 'gender':
        await updateUser(user.id, { gender: (d.gender ?? null) as any });
        return;
      case 'bio':
        await updateUser(user.id, { bio: d.bio.trim() });
        return;
      case 'areas':
        await updateProfile(user.id, { preferred_neighborhoods: d.areas });
        if (!city.trim()) { await updateUser(user.id, { city: 'New York' }); setCity('New York'); }
        return;
      case 'transit': {
        const plan = transitSavePlan('save', d);
        if (plan.trains) await updateProfile(user.id, { preferred_trains: plan.trains });
        if (plan.saveCommute) {
          // Same owner-only save as the questionnaire (draft 130). The typed work address is never stored; it is never sent to AI.
          const commuteErr = await commute.saveCommute().catch(() => 'We could not save your commute right now.');
          resetMyTransitCache();
          if (commuteErr) throw new Error(commuteErr);
        }
        return;
      }
    }
  };

  const onNext = async () => {
    if (!canContinue('photo', draft) || saving || uploading || finishing) return;
    setSaving(true); setError(null);
    let saved = false;
    try {
      await saveStep('photo', draft);
      void refreshAuthUser();
      saved = true;
    } catch (e: any) {
      setError(e?.message ? "Couldn't save: " + e.message : "Couldn't save. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
    if (saved) await finish('boost');
  };
  const onSkip = () => {};
  const onBack = () => { if (!saving && !uploading && !finishing) { setError(null); setShowIntent(true); } };

  const addPhotoFromUri = async (uri: string, name: string) => {
    if (!user?.id) return;
    setUploading(true); setError(null);
    try {
      const url = await uploadProfilePhoto(user.id, uri, name);
      addedPhotoUrl.current = url;
      const nextPhotos = draft.photos.length >= MAX_PROFILE_PHOTOS ? draft.photos : [...draft.photos, url];
      setDraft((d) => (d.photos.length >= MAX_PROFILE_PHOTOS ? d : { ...d, photos: [...d.photos, url] }));
      // Persist immediately so navigating away or reloading /profile never loses the uploaded Q1 photo.
      if (nextPhotos.length > draft.photos.length) {
        try {
          await updateProfile(user.id, { photos: nextPhotos });
          setAvatarUrl(nextPhotos[0]);
        } catch {
          // Will be retried when the user clicks Next.
        }
      }
      return true;
    } catch (e: any) {
      setError(e?.message || 'Upload failed. Try another photo.');
      return false;
    } finally {
      setUploading(false);
    }
  };

  const onPick = async () => {
    if (Platform.OS !== 'web') {
      const permissionResult = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permissionResult.granted) { setError('Photo library access is required to add photos.'); return; }
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ImagePicker.MediaTypeOptions.Images, quality: 0.7 });
      if (!result.canceled && result.assets[0]) {
        const asset = result.assets[0];
        await addPhotoFromUri(asset.uri, asset.fileName || `photo_${Date.now()}.jpg`);
      }
      return;
    }
    fileRef.current?.click();
  };
  const onFile = async (e: any) => {
    const file: File | undefined = e?.target?.files?.[0];
    if (fileRef.current) fileRef.current.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) { setError('Please pick an image file.'); return; }
    const objectUrl = URL.createObjectURL(file);
    try { await addPhotoFromUri(objectUrl, file.name.replace(/[^a-zA-Z0-9._-]/g, '_')); } finally { URL.revokeObjectURL(objectUrl); }
  };
  const onUseGoogle = async () => {
    if (!googlePhoto) return;
    // Copied into the user's own profile-photos folder (the Google URL itself is never stored as a gallery photo).
    const before = draft.photos.length;
    const ok = await addPhotoFromUri(googlePhoto, 'google-photo.jpg');
    if (ok) {
      setGooglePhoto(null);
      if (before < MAX_PROFILE_PHOTOS) setGoogleImportedUrl(addedPhotoUrl.current);
    } else setError("Couldn't copy your Google photo. Upload one instead.");
  };
  // Prefill the Google photo once when the renter has no photos yet. It stays removable and every field stays editable.
  useEffect(() => {
    if (loading || googlePrefillTried.current || !googlePhoto || draft.photos.length > 0) return;
    googlePrefillTried.current = true;
    void onUseGoogle();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, googlePhoto, draft.photos.length]);
  const onRemove = (url: string) => setDraft((d) => ({ ...d, photos: d.photos.filter((p) => p !== url) }));

  const finish = async (target: 'explore' | 'boost') => {
    if (finishing || !user) return;
    setFinishing(target);
    try {
      const pendingBefore = readPendingRedirect();
      const pendingCode = extractGroupInviteCode(pendingBefore);
      if (pendingCode) {
        savePendingRedirect(`/groups/accept?code=${encodeURIComponent(pendingCode)}`);
      } else if (isPendingGroupInviteRedirect(pendingBefore)) {
        savePendingRedirect(pendingBefore!);
      }
      await refreshAuthUser();
      if (pendingCode) {
        await completeOnboardingStep(nextStepAfterProfile(user));
        await navigateWhenReady(navigationRef as any, 'WebAcceptGroupInvite', { params: { code: pendingCode } });
      } else if (!isPendingGroupInviteRedirect(readPendingRedirect())) {
        const ok = await navigateWhenReady(navigationRef as any, nextAfterProfileWizard((user.id && lastChosenRenterIntent(user.id)) || searchType));
        if (!ok) notify('Your profile is saved.');
      }
    } catch (e: any) {
      setError(e?.message || "Couldn't finish. Try again.");
    } finally {
      setFinishing(null);
    }
  };

  if (loading) {
    return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: WAVE2_D3.canvas }}><ActivityIndicator color={C.primary} /></View>;
  }

  if (showIntent) {
    const LookingFor = require('../renter/WhatAreYouLookingForScreen').default;
    return <LookingFor initialIntent={searchType || 'with_roommates'} rememberSelection onComplete={(action?: string) => {
      if (action === 'create_group') void AsyncStorage.setItem('pending_group_create', 'true');
      const chosen = user?.id ? lastChosenRenterIntent(user.id) : null;
      if (chosen) setSearchType(chosen);
      setShowIntent(false);
    }} />;
  }

  const lines = payoffLines(counts, draft.areas);
  return (
    <>
      {Platform.OS === 'web' ? React.createElement('input', { ref: fileRef, type: 'file', accept: 'image/jpeg,image/png,image/webp,image/heic,image/heif', onChange: onFile, style: { display: 'none' } }) : null}
      <FirstProfileWizardView
        index={index} draft={draft} onChange={onChange} onNext={onNext} onBack={onBack} onSkip={onSkip}
        saving={saving} error={error} milestone={milestone}
        photo={{ uploading, onPick, onRemove, googlePhoto, onUseGoogle, googleImportedUrl }}
        payoff={{ ...lines, onExplore: () => finish('explore'), onBoost: () => finish('boost'), finishing,
          boostLabel: boostRouteFor(searchType) === 'WebPlaceSeekerOnboarding' ? 'Set your place preferences' : 'Improve my matches' }}
        Img={PrivateRNImage} width={width} reduceMotion={reduceMotion}
        nameTouched={nameTouched} onNameBlur={(which) => setNameTouched((t) => ({ ...t, [which]: true }))}
        transit={{ lines: draft.trains, onLines: (trains) => onChange({ trains }), draft: commute }}
        hiddenStepIds={namePreFilled ? ['name'] : []}
      />
    </>
  );
}
