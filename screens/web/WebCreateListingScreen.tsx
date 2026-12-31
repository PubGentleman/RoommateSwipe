import React, { useEffect, useRef, useState } from 'react';
import ListingMapPreviewTiles from '../../components/web/ListingMapPreviewTiles';
import { useWindowDimensions } from 'react-native';
import { EditListingAreaSpotlight } from '../../components/listingDetail/EditListingAreaSpotlight';
import { View, Text, Pressable, StyleSheet, ScrollView, TextInput, Platform, ActivityIndicator, Linking } from 'react-native';
import { PrivateRNImage as Image } from '../../components/PrivateImage';
import { useNavigation, useRoute } from '@react-navigation/native';
import { leaveListingWizardAfterPublish } from '../../utils/leaveListingWizard';
import { a11yState } from '../../utils/a11y';
import { useMonetizationFlags } from '../../hooks/useMonetizationFlags';
import { MoneyField } from '../../components/MoneyField';
import { DepositField } from '../../components/DepositField';
import { DepositValue, checkRent, checkDeposit, depositLabel } from '../../utils/money';
import { depositFieldsForSave, readListingDeposit } from '../../utils/listingDepositStorage';
import { LEASE_TERM_OPTIONS, DEFAULT_LEASE_TERM, normalizeLeaseTerm, leaseTermForSave, friendlyListingSaveError } from '../../utils/leaseTerm';
import { Feather } from '@expo/vector-icons';
import { C, R, Card, Badge, Button, H2, H3, Sub } from './_shell';
import { B1, D3Button, D3Card } from '../../components/d3/batch1Tokens';
import { HostShell } from './host/_shell';
import { notify } from './_actions';
import { MAX_BEDROOMS, sanitizeBedroomsInput, isValidBedroomsCount } from '../../utils/exploreFilters';
import { useAuth } from '../../contexts/AuthContext';
import { geocodeAddress } from '../../utils/transitService';
import { transitInfoFromPoint } from '../../utils/transitFit';
import { applyActiveListingsToSidebarCache } from '../../services/sidebarService';
import { notifySidebarActiveListings } from '../../utils/sidebarRefresh';
import { createListing, getListing, updateListing, ListingData, uploadListingPhoto, countActiveListings, countActiveListingsWithRetry } from '../../services/listingService';
import { LiveInHostSharedHomePrefControl } from '../../components/SharedLivingGenderPrefControl';
import { LISTING_TYPE_ROOM_IN_HOST_HOME, LISTING_TYPE_ROOM_IN_HOST_HOME_LABEL, LIVE_IN_ATTESTATION_VERSION } from '../../constants/sharedLivingGenderPref';
import { FAIR_HOUSING_NOTICE, TENANT_HOST_235F_NOTICE, NOT_PUBLICLY_ASSISTED_ATTESTATION_TEXT, NOT_PUBLICLY_ASSISTED_ATTESTATION_VERSION } from '../../utils/matchingCore';
import { roomKindOf, leaseKindOf, listingTypeForRoomType } from '../../utils/listingKinds';
import { findDiscriminatoryListingPhrases } from '../../utils/matchingCore';
import { normalizePetPolicy, petPolicyToDb } from '../../supabase/functions/_shared/matching/pets';
// Matching gaps (Dec 15 2026): lease terms offered + optional ideal-renter preferences (non-live-in only). Behind MATCHING_GAPS_ENABLED.
import IdealRenterPrefsFields, { LeaseTermsOfferedField, normalizeOfferedTerms } from '../../components/IdealRenterPrefsFields';
import { sanitizeIdealRenterPrefs, type IdealRenterPrefs } from '../../supabase/functions/_shared/matching/idealRenter';
import { MATCHING_GAPS_ENABLED } from '../../constants/matchingGapsFlags';
import { listingCopyBlockedMessage } from '../../constants/listingCopyRules';
import { HOST_LIVES_IN_QUESTION, hostLivesInAnswerMissing } from '../../utils/hostLivesInAnswer';
import { placesAutocomplete, placeDetails, PlaceSuggestion } from '../../lib/placesProxy';
import { nycAddressError, NYC_BOUNDS } from '../../utils/nycAddress';
import LiveInHostAboutYou, { useLiveInAboutYou } from '../../components/LiveInHostAboutYou';
import { roomFlowSummary, roomFlowError, othersLiveHereLabel, rentLabelFor, reviewRentNote, openRoomsFor } from '../../utils/roomFlow';
import { ROOMS_FOR_RENT_ENABLED } from '../../constants/roomsForRentFlag';
import { useStateTermsGate } from '../../hooks/useStateTermsGate';
import RoomsEditor from '../../components/rooms/RoomsEditor';
import { WEB_WHOLE_PALETTE } from './_wholePalette';
import { fetchListingRooms, saveListingRooms } from '../../services/listingRoomsService';
import { SmartPricingCard } from '../../components/SmartPricingCard';
import { type RoomDraft, ROOMS_EDITOR_MAX, resizeRoomDrafts, validateRoomDrafts, listingRentFromDrafts, cheapestDraftRent, roomsRangeText, roomToDraft, roomDateToIso, isoToRoomDateInput, roomsFirstOnSave } from '../../utils/roomsForRent';

import { palette } from '../../constants/tokens';
const STEPS = ['Basics', 'Location', 'Details', 'Amenities', 'Photos', 'Availability', 'Review'];

function formatDateInput(raw: string): string {
  const digits = (raw || '').replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}-${digits.slice(2)}`;
  return `${digits.slice(0, 2)}-${digits.slice(2, 4)}-${digits.slice(4)}`;
}

function toIsoDate(value: string): string {
  if (!value) return '';
  const v = value.trim();
  const us = v.match(/^(\d{2})-(\d{2})-(\d{4})$/);
  if (us) return `${us[3]}-${us[1]}-${us[2]}`;
  const iso = v.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (iso) return v;
  // Partial / unparsable input is not a valid <input type=date> value (browser warns about yyyy-MM-dd).
  return '';
}

const AMENITIES = [
  'In-unit laundry', 'Dishwasher', 'AC', 'Gym', 'Elevator', 'Parking',
  'Pet-friendly', 'Rooftop', 'Doorman', 'Virtual Doorman', 'Hardwood floors', 'Balcony', 'Pool',
];

type Form = {
  title: string;
  description: string;
  /** Lease kind (listings.property_type): same values as the phone form, so the Sublet filter works and edits don't overwrite it. */
  propType: 'lease' | 'sublet';
  roomType: 'entire' | 'private' | 'shared' | 'room_in_host_home';
  rent: string;
  /** Security deposit choice (price picker rework). */
  depositMode: DepositValue['mode'];
  depositAmount: number | null;
  sqft: string;
  bedrooms: string;
  bathrooms: string;
  existingRoommates: string;
  /** R1: does the host live in this unit (rooms only; agents/companies never do). */
  hostLivesIn: 'yes' | 'no' | '';
  /** Dec 24 2026: true once the host explicitly picked Yes or No (older drafts had a pre-selected 'no'). */
  hostLivesInAnswered?: boolean;
  /** R1: not-publicly-assisted attestation (live-in host renting a room). */
  attested: boolean;
  sharedHomePref: string;
  address: string;
  neighborhood: string;
  city: string;
  state: string;
  zip: string;
  amenities: string[];
  photos: string[];
  availableDate: string;
  leaseTerm: string;
  /** '' = not said (stored as NULL; renters with pets see "pet policy not listed"). */
  petPolicy: '' | 'none' | 'cats_only' | 'dogs_only' | 'cats_and_dogs' | 'allowed';
  /** Pets that live in the home: '' = not said, 'none', or 'yes' (then homePetKinds). */
  homePets: '' | 'none' | 'yes';
  homePetKinds: Array<'dog' | 'cat' | 'other'>;
  /** Every lease length offered (always includes leaseTerm). */
  leaseTermsOffered: string[];
  /** Optional, lifestyle only, used when the host does not live in. */
  idealRenterPrefs: IdealRenterPrefs;
};

/** Below this window width the host sidebar is hidden on the create wizard. */
const NARROW_SIDEBAR_BREAKPOINT = 900;
/** Below this window width the wizard switches to a single-column, compact layout. */
const NARROW_LAYOUT_BREAKPOINT = 768;

const INITIAL: Form = {
  title: '', description: '',
  propType: 'lease', roomType: 'entire',
  rent: '', depositMode: null, depositAmount: null, sqft: '', bedrooms: '', bathrooms: '', existingRoommates: '', hostLivesIn: '', attested: false,
  sharedHomePref: 'any',
  address: '', neighborhood: '', city: '', state: '', zip: '',
  amenities: [],
  photos: [],
  availableDate: '', leaseTerm: DEFAULT_LEASE_TERM,
  petPolicy: '', homePets: '', homePetKinds: [],
  leaseTermsOffered: [], idealRenterPrefs: {},
};

/** Keep the "Pet-friendly" amenity in step with the policy: on when pets are allowed, off when the policy is none; untouched when not said. */
function syncPetAmenity(amenities: string[], policy: Form['petPolicy']): string[] {
  const rest = amenities.filter((a) => !/^pet.?friendly$/i.test(a));
  if (policy && policy !== 'none') return [...rest, 'Pet-friendly'];
  if (policy === 'none') return rest;
  return amenities;
}

const num = (s: string) => {
  const n = Number(String(s).replace(/[^0-9.]/g, ''));
  return Number.isFinite(n) ? n : 0;
};

export default function WebCreateListingScreen() {
  const navigation = useNavigation<any>();
  // Narrow web windows (phones, ~400-500px): sidebar hidden, single column, compact padding.
  const { width: windowWidth } = useWindowDimensions();
  const narrow = Platform.OS === 'web' && windowWidth < NARROW_LAYOUT_BREAKPOINT;
  const route = useRoute<any>();
  const editingId: string | undefined = route?.params?.listingId || route?.params?.id;
  const isEdit = !!editingId;
  const { user, canAddListing } = useAuth();
  const { ensureStateTerms, stateTermsModal } = useStateTermsGate(user?.role);
  const isProfessional = user?.hostType === 'agent' || user?.hostType === 'company';
  // Plan listing cap (host listings audit Wave 1 item 7): checked here, so every "Create / Add listing" entry point is covered.
  const [limitBlock, setLimitBlock] = useState<string | null>(null);
  // Pass 14 polish: while the paywall is off for beta, plan listing caps are not applied or shown.
  const monetization = useMonetizationFlags();
  const planLimitsApplyRef = useRef(true);
  planLimitsApplyRef.current = !(monetization.loaded && !monetization.paywallLive);
  const checkListingLimit = async (): Promise<string | null> => {
    if (!planLimitsApplyRef.current) return null;
    if (!user?.id || !canAddListing) return null;
    const live = await countActiveListingsWithRetry(user.id);
    if (live === null) return 'We could not check your plan limit. Please try again.';
    const r = canAddListing(live);
    return r.allowed ? null : (r.reason || 'You have reached your plan listing limit (' + r.limit + '). Upgrade or pause a listing to add more.');
  };
  const [step, setStep] = useState(0);
  // Rooms for rent (draft 195, ROOMS_FOR_RENT_ENABLED): price each open room separately.
  const [perRoom, setPerRoom] = useState(false);
  const [roomDrafts, setRoomDrafts] = useState<RoomDraft[]>([]);
  const loadedHadRoomsRef = useRef(false);
  // bugfix-batch-1222: rents of the room rows as saved on the server (for the deposit save order).
  const loadedRoomRentsRef = useRef<number[]>([]);
  const roomsSavedEarlyRef = useRef(false);
  // True when a step was opened for editing from Review: Continue becomes "Save & return to review".
  const [returnToReview, setReturnToReview] = useState(false);
  const [reviewNote, setReviewNote] = useState<string | null>(null);
  const REVIEW_STEP = STEPS.length - 1;
  const editFromReview = (i: number) => {
    if (i < 0 || i >= REVIEW_STEP) return;
    setError(null);
    setMissingFields([]);
    setReturnToReview(true);
    setReviewNote(null);
    setStep(i);
  };
  const backToReview = () => {
    setReturnToReview(false);
    setReviewNote(null);
    setError(null);
    setMissingFields([]);
    setStep(REVIEW_STEP);
  };
  /** Live state of the listing being edited (so 'Save changes' never unpublishes it). */
  const [loadedLive, setLoadedLive] = useState<{ active: boolean; paused: boolean } | null>(null);
  /** State the listing had when the edit form loaded (per-state listing terms: a state change on a live listing re-checks). */
  const loadedStateRef = useRef<string | null>(null);
  useEffect(() => {
    if (isEdit || !user?.id) return;
    let cancelled = false;
    checkListingLimit().then((msg) => { if (!cancelled) setLimitBlock(msg); }).catch(() => {});
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isEdit, user?.id, monetization.loaded, monetization.paywallLive]);
  const [form, setForm] = useState<Form>(INITIAL);
  const [publishing, setPublishing] = useState(false);
  const [editSavedToast, setEditSavedToast] = useState<{ listingId: string } | null>(null);
  const [savingDraft, setSavingDraft] = useState(false);
  // Double-tap guard + 'already published' lock (Dec 14 2026).
  const publishLockRef = useRef(false);
  const publishedRef = useRef(false);
  // Values loaded when editing, so unchanged legacy rents/deposits are kept as they are.
  const loadedRentRef = useRef<number | null>(null);
  const loadedAttestedAtRef = useRef<string | null>(null);
  const loadedAttestedVerRef = useRef<string | null>(null);
  /** Edit mode: JSON of the form as loaded, to detect unsaved changes on Cancel. */
  const editBaselineRef = useRef<string | null>(null);
  const editLoadedRef = useRef(false);
  const loadedDepositRef = useRef<DepositValue | null>(null);
  const loadedHouseRulesRef = useRef<string>('');
  const [error, setError] = useState<string | null>(null);
  const [loadingListing, setLoadingListing] = useState(isEdit);

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));
  const togglePick = (a: string) => set('amenities', form.amenities.includes(a) ? form.amenities.filter((x) => x !== a) : [...form.amenities, a]);

  const fileInputRef = useRef<any>(null);
  const addressInputRef = useRef<any>(null);
  const autocompleteRef = useRef<any>(null);
  const availableDateInputRef = useRef<any>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<{ done: number; total: number } | null>(null);
  const [missingFields, setMissingFields] = useState<string[]>([]);
  const [mapCoords, setMapCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [geocodeWarn, setGeocodeWarn] = useState<string | null>(null);

  // Server-side Google Places (places-proxy) suggestions, used only when this build has no browser Maps key.
  const [addrSuggestions, setAddrSuggestions] = useState<PlaceSuggestion[]>([]);
  const addrSeq = useRef(0);
  const geoSeq = useRef(0);
  const addrSkipNext = useRef(false);

  const clearGeoCoords = () => {
    addrSeq.current++;
    geoSeq.current++;
    setMapCoords(null);
  };

  const regeocodeAddress = (addr: string, city: string, state: string) => {
    const a = (addr || '').trim();
    const c = (city || '').trim();
    if (!a || !c) return;
    const seq = ++geoSeq.current;
    geocodeAddress(a, c, state).then((pt) => {
      if (seq !== geoSeq.current) return;
      if (pt) {
        setMapCoords(pt);
        setGeocodeWarn(null);
      } else {
        setGeocodeWarn('We could not pinpoint this NYC address automatically. Pick a suggestion from the dropdown or verify the street and ZIP.');
      }
    }).catch(() => {});
  };

  // Load Google Maps Places script once on web
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const w = window as any;
    if (w.google?.maps?.places) return;
    const key = process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY;
    if (!key) return;
    if (document.getElementById('rhome-gmaps-places')) return;
    const script = document.createElement('script');
    script.id = 'rhome-gmaps-places';
    script.src = `https://maps.googleapis.com/maps/api/js?key=${key}&libraries=places&loading=async`;
    script.async = true;
    script.defer = true;
    document.head.appendChild(script);
  }, []);

  // Attach Places Autocomplete to the address input when on the Location step
  useEffect(() => {
    if (Platform.OS !== 'web' || step !== 1) return;
    let cancelled = false;
    const tryAttach = () => {
      if (cancelled) return;
      const w = window as any;
      const node = addressInputRef.current as HTMLInputElement | null;
      if (!w.google?.maps?.places || !node) {
        setTimeout(tryAttach, 250);
        return;
      }
      if (autocompleteRef.current) return;
      try {
        const ac = new w.google.maps.places.Autocomplete(node, {
          types: ['address'],
          componentRestrictions: { country: ['us'] },
          // fixes-1215b: NYC-only suggestions.
          bounds: NYC_BOUNDS,
          strictBounds: true,
          fields: ['address_components', 'formatted_address', 'geometry', 'name'],
        });
        ac.addListener('place_changed', () => {
          const place = ac.getPlace();
          if (!place) return;
          const comps: any[] = place.address_components || [];
          const get = (type: string, short = false) => {
            const c = comps.find((x) => x.types?.includes(type));
            return c ? (short ? c.short_name : c.long_name) : '';
          };
          const streetNumber = get('street_number');
          const route = get('route');
          const street = [streetNumber, route].filter(Boolean).join(' ');
          const neighborhood = get('neighborhood') || '';
          // For NYC boroughs Google returns locality empty and the borough as
          // sublocality_level_1 (e.g. "Brooklyn"), with administrative_area_level_2
          // being the county ("Kings County") — which we never want as City.
          const city =
            get('locality') ||
            get('sublocality_level_1') ||
            get('sublocality') ||
            get('postal_town') ||
            '';
          const state = get('administrative_area_level_1', true);
          const zip = get('postal_code');
          const nycErr = nycAddressError({ city, state, zip });
          if (nycErr) { setError(nycErr); setMissingFields(['city', 'state', 'zip']); return; }
          addrSeq.current++;
          geoSeq.current++;
          setForm((prev) => ({
            ...prev,
            address: street || prev.address,
            neighborhood: neighborhood || '',
            city: city || '',
            state: state || '',
            zip: zip || '',
          }));
          const loc = place.geometry?.location;
          if (loc) {
            const lat = typeof loc.lat === 'function' ? loc.lat() : loc.lat;
            const lng = typeof loc.lng === 'function' ? loc.lng() : loc.lng;
            if (Number.isFinite(lat) && Number.isFinite(lng)) setMapCoords({ lat, lng });
          }
        });
        autocompleteRef.current = ac;
      } catch (e) {
        console.warn('[Autocomplete] failed to attach', e);
      }
    };
    tryAttach();
    return () => { cancelled = true; };
  }, [step]);

  // No browser key: ask the places-proxy Edge Function (Google key stays on the server) as the host types the street address.
  useEffect(() => {
    if (Platform.OS !== 'web' || step !== 1) return;
    if (process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY) return;
    if (addrSkipNext.current) { addrSkipNext.current = false; return; }
    const q = (form.address || '').trim();
    const seq = ++addrSeq.current;
    if (q.length < 4) { setAddrSuggestions([]); return; }
    const t = setTimeout(() => {
      placesAutocomplete(q, { region: 'nyc' }).then((r) => { if (seq === addrSeq.current) setAddrSuggestions(r); }).catch(() => {});
    }, 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.address, step]);

  const onPickAddrSuggestion = async (sug: PlaceSuggestion) => {
    addrSkipNext.current = true;
    const seq = ++addrSeq.current;
    geoSeq.current++;
    setAddrSuggestions([]);
    const d = await placeDetails(sug.placeId);
    // Ignore late responses if the host edited the address or picked another suggestion while waiting.
    if (seq !== addrSeq.current) return;
    if (!d) {
      setMapCoords(null);
      set('address', sug.mainText || sug.description);
      return;
    }
    // fixes-1215b: a non-NYC pick is refused right away (city/state/ZIP are not filled in).
    const nycErr = nycAddressError({ city: d.city, state: d.state, zip: d.zip });
    if (nycErr) {
      setMapCoords(null);
      setForm((prev) => ({ ...prev, address: d.street || sug.mainText || prev.address, neighborhood: '', city: '', zip: '' }));
      setError(`${sug.description}: ${nycErr}`);
      setMissingFields(['city', 'state', 'zip']);
      return;
    }
    setError(null);
    setMissingFields([]);
    addrSkipNext.current = true;
    setForm((prev) => ({
      ...prev,
      address: d.street || sug.mainText || prev.address,
      neighborhood: d.neighborhood || prev.neighborhood || '',
      city: d.city || '',
      state: d.state || '',
      zip: d.zip || '',
    }));
    if (d.lat !== null && d.lng !== null) { setMapCoords({ lat: d.lat, lng: d.lng }); setGeocodeWarn(null); }
    else setMapCoords(null);
  };

  // onboard-fix-1215: per host, so a shared computer never restores one host's half-finished listing for another.
  const DRAFT_KEY = 'rhome:listing:draft:v1:' + (user?.id || 'anon');
  const draftRestoredRef = useRef(false);

  useEffect(() => {
    if (Platform.OS !== 'web' || draftRestoredRef.current) return;
    if (!user?.id) return; // wait for the signed-in host so the draft key is theirs
    if (isEdit) { draftRestoredRef.current = true; return; }
    try {
      const raw = (window as any).localStorage?.getItem(DRAFT_KEY);
      if (raw) {
        const saved = JSON.parse(raw);
        if (saved && typeof saved === 'object' && saved.form) {
          const restored = { ...INITIAL, ...saved.form };
          // Older drafts stored the old pre-selected 'no'; treat them as unanswered unless the host picked an answer.
          if (saved.form.hostLivesInAnswered !== true) { restored.hostLivesIn = ''; restored.hostLivesInAnswered = false; }
          // Older drafts stored free text such as "12 months".
          restored.leaseTerm = normalizeLeaseTerm(restored.leaseTerm) ?? DEFAULT_LEASE_TERM;
          restored.leaseTermsOffered = Array.isArray(restored.leaseTermsOffered) ? restored.leaseTermsOffered : [];
          restored.idealRenterPrefs = sanitizeIdealRenterPrefs(restored.idealRenterPrefs);
          setForm(restored);
          if (ROOMS_FOR_RENT_ENABLED && Array.isArray(saved.rooms) && saved.rooms.length) { setRoomDrafts(saved.rooms); setPerRoom(!!saved.perRoom); }
          if (typeof saved.step === 'number') setStep(Math.max(0, Math.min(STEPS.length - 1, saved.step)));
        }
      }
    } catch { /* ignore */ }
    draftRestoredRef.current = true;
  }, [isEdit, user?.id]);

  useEffect(() => {
    if (Platform.OS !== 'web' || !draftRestoredRef.current || isEdit) return;
    // After publishing, never write the published form back into the draft.
    if (publishedRef.current) return;
    try {
      (window as any).localStorage?.setItem(DRAFT_KEY, JSON.stringify({ form, step, savedAt: Date.now(), ...(ROOMS_FOR_RENT_ENABLED ? { rooms: roomDrafts, perRoom } : {}) }));
    } catch { /* ignore */ }
  }, [form, step, isEdit, roomDrafts, perRoom, user?.id]);

  // Capture the loaded listing as the edit baseline (after the loaded form has been committed to state).
  useEffect(() => {
    if (!isEdit || loadingListing || !editLoadedRef.current || editBaselineRef.current != null) return;
    editBaselineRef.current = JSON.stringify(form);
  }, [isEdit, loadingListing, form]);

  // Load listing for edit mode
  useEffect(() => {
    if (!isEdit || !editingId) return;
    let cancelled = false;
    (async () => {
      try {
        const l: any = await getListing(editingId);
        if (cancelled || !l) return;
        // Phone listings use 'room' / 'shared_room': they used to load (and save) as 'Entire unit'.
        const kind = roomKindOf(l);
        const rt: Form['roomType'] = l.listing_type === LISTING_TYPE_ROOM_IN_HOST_HOME ? 'room_in_host_home' : kind === 'room' ? 'private' : kind === 'shared_room' ? 'shared' : 'entire';
        const pt: Form['propType'] = leaseKindOf(l.property_type);
        setLoadedLive({ active: l.is_active !== false, paused: !!l.is_paused });
        loadedStateRef.current = l.state ?? null;
        loadedRentRef.current = l.rent != null ? Number(l.rent) : null;
        loadedAttestedAtRef.current = typeof l.not_publicly_assisted_attested_at === 'string' && l.not_publicly_assisted_attested_at ? l.not_publicly_assisted_attested_at : null;
        loadedAttestedVerRef.current = typeof l.not_publicly_assisted_attestation_version === 'string' && l.not_publicly_assisted_attestation_version ? l.not_publicly_assisted_attestation_version : null;
        loadedDepositRef.current = readListingDeposit(l).deposit;
        loadedHouseRulesRef.current = readListingDeposit(l).houseRules;
        setForm({
          title: l.title || '',
          // Phone listings may carry deposit marker lines and "House Rules:" in the description; show only the host's text.
          description: readListingDeposit(l).description,
          depositMode: readListingDeposit(l).deposit.mode,
          depositAmount: readListingDeposit(l).deposit.amount,
          propType: pt,
          roomType: rt,
          rent: l.rent != null ? String(l.rent) : '',
          sqft: l.sqft != null ? String(l.sqft) : '',
          bedrooms: l.bedrooms != null ? String(l.bedrooms) : '',
          bathrooms: l.bathrooms != null ? String(l.bathrooms) : '',
          // Edit: hydrate saved true (explicitly answered Yes) + attestation; keep false/null unanswered (legacy rows may hold old false default).
          hostLivesIn: l.host_lives_in === true ? 'yes' : '',
          hostLivesInAnswered: l.host_lives_in === true,
          attested: !!(l.live_in_attested || l.not_publicly_assisted_attested_at || l.notPubliclyAssistedAttested),
          sharedHomePref: (l.listing_type === LISTING_TYPE_ROOM_IN_HOST_HOME || (l.listing_type === 'room' && l.host_lives_in === true)) && l.live_in_attested === true && l.preferred_tenant_gender ? String(l.preferred_tenant_gender) : 'any',
          existingRoommates: l.existing_roommates_count != null ? String(l.existing_roommates_count) : (Array.isArray(l.existing_roommates) && l.existing_roommates.length ? String(l.existing_roommates.length) : ''),
          address: l.address || '',
          neighborhood: l.neighborhood || '',
          city: l.city || '',
          state: l.state || '',
          zip: l.zip_code || '',
          amenities: Array.isArray(l.amenities) ? l.amenities : [],
          photos: Array.isArray(l.photos) ? l.photos : [],
          availableDate: l.available_date ? formatDateInput(String(l.available_date).slice(0, 10).split('-').reverse().join('').replace(/^(\d{2})(\d{2})(\d{4})$/, (_m, d, mo, y) => `${mo}/${d}/${y}`)) : '',
          leaseTerm: normalizeLeaseTerm(l.lease_term) ?? DEFAULT_LEASE_TERM,
          petPolicy: (() => { const p = normalizePetPolicy(l.pet_policy, l.amenities); return p ?? ''; })() as Form['petPolicy'],
          homePets: Array.isArray(l.home_pet_kinds) ? (l.home_pet_kinds.length ? 'yes' : 'none') : '',
          homePetKinds: Array.isArray(l.home_pet_kinds) ? l.home_pet_kinds : [],
          leaseTermsOffered: normalizeOfferedTerms(Array.isArray(l.lease_terms_offered) ? l.lease_terms_offered : [], normalizeLeaseTerm(l.lease_term) ?? DEFAULT_LEASE_TERM),
          idealRenterPrefs: sanitizeIdealRenterPrefs(l.ideal_renter_prefs),
        });
        editLoadedRef.current = true;
        if (ROOMS_FOR_RENT_ENABLED) {
          const rs = await fetchListingRooms(editingId);
          if (!cancelled && rs.length) { loadedHadRoomsRef.current = true; loadedRoomRentsRef.current = rs.map((r) => Number(r.rent)); setRoomDrafts(rs.map(roomToDraft)); setPerRoom(true); }
        }
        if (l.coordinates && typeof l.coordinates === 'object') {
          const lat = l.coordinates.lat ?? l.coordinates.latitude;
          const lng = l.coordinates.lng ?? l.coordinates.longitude;
          if (Number.isFinite(lat) && Number.isFinite(lng)) setMapCoords({ lat, lng });
        }
      } catch (e: any) {
        if (!cancelled) {
          console.warn('[CreateListing] load for edit failed', e);
          notify('Could not load this listing for editing.');
        }
      } finally {
        if (!cancelled) setLoadingListing(false);
      }
    })();
    return () => { cancelled = true; };
  }, [isEdit, editingId]);

  const clearLocalDraft = () => {
    try { (window as any).localStorage?.removeItem(DRAFT_KEY); } catch { /* ignore */ }
  };

  const onPickPhotos = () => {
    if (Platform.OS !== 'web') {
      notify('Photo upload is currently web-only here. Use the mobile app to upload from your phone.');
      return;
    }
    fileInputRef.current?.click?.();
  };

  const compressImageToBlob = async (file: File, maxDim = 1600, quality = 0.78): Promise<Blob> => {
    return new Promise((resolve) => {
      const url = URL.createObjectURL(file);
      const img = new (window as any).Image();
      // Never hang on a photo the browser can't decode (e.g. some HEIC files): fall back to the original.
      const decodeTimer = setTimeout(() => { URL.revokeObjectURL(url); resolve(file); }, 15000);
      img.onload = () => {
        clearTimeout(decodeTimer);
        try {
          const ratio = Math.min(1, maxDim / Math.max(img.width, img.height));
          const w = Math.round(img.width * ratio);
          const h = Math.round(img.height * ratio);
          const canvas = (window as any).document.createElement('canvas');
          canvas.width = w; canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
          canvas.toBlob((blob: Blob | null) => {
            URL.revokeObjectURL(url);
            resolve(blob || file);
          }, 'image/jpeg', quality);
        } catch {
          URL.revokeObjectURL(url);
          resolve(file);
        }
      };
      img.onerror = () => { clearTimeout(decodeTimer); URL.revokeObjectURL(url); resolve(file); };
      img.src = url;
    });
  };

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    if (!user) { notify('Please log in first'); return; }
    const remainingSlots = 20 - form.photos.length;
    if (remainingSlots <= 0) { notify('You can upload up to 20 photos'); return; }
    const list = Array.from(files).slice(0, remainingSlots);
    setUploading(true);
    setUploadProgress({ done: 0, total: list.length });

    const concurrency = 4;
    let cursor = 0;
    let done = 0;
    const worker = async () => {
      while (cursor < list.length) {
        const i = cursor++;
        const f = list[i];
        try {
          const blob = await compressImageToBlob(f);
          const safeName = (f.name || 'photo.jpg').replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9._-]/g, '_');
          const uniqueName = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}_${safeName}.jpg`;
          const url = await uploadListingPhoto(user.id, blob, uniqueName);
          setForm((prev) => ({ ...prev, photos: [...prev.photos, url] }));
        } catch (err: any) {
          notify(err?.message || `Could not upload ${f.name}`);
        } finally {
          done++;
          setUploadProgress({ done, total: list.length });
        }
      }
    };

    try {
      await Promise.all(Array.from({ length: Math.min(concurrency, list.length) }, () => worker()));
    } finally {
      setUploading(false);
      setUploadProgress(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  // "Who lives here now?" (room-flow wording fix). Entire units and professional hosts follow the existing save rules:
  // entire -> host_lives_in false, existing_roommates_count 0; professional -> host_lives_in false.
  const isEntireUnit = form.roomType === 'entire';
  const askWhoLives = !isEntireUnit;
  const askHostLives = !isEntireUnit && !isProfessional;
  const effHostLivesIn = askHostLives && form.hostLivesIn === 'yes';
  // Live-in host "About you" (LIVE_IN_HOST_MATCHING_ENABLED): same matching questions renters answer, saved to the host's own profile.
  const aboutYou = useLiveInAboutYou(effHostLivesIn);
  const saveAboutYou = async () => {
    if (!user || !effHostLivesIn || !aboutYou.enabled) return;
    try { await aboutYou.save(user.id); } catch (e: any) { notify('Listing saved. About you could not be saved: ' + (e?.message || 'please try again from Edit listing.')); }
  };
  const roomFlowInput = {
    bedrooms: form.bedrooms,
    hostLivesIn: effHostLivesIn,
    existingRoommates: isEntireUnit ? 0 : Math.max(0, Math.round(num(form.existingRoommates) || 0)),
  };
  const roomsSummary = askWhoLives ? roomFlowSummary(roomFlowInput) : null;
  const roomsError = askWhoLives ? roomFlowError(roomFlowInput) : null;
  const rentInfo = rentLabelFor(roomFlowInput, form.rent ? num(form.rent) : null, { entire: isEntireUnit });
  const activeRoomRents = perRoom ? roomDrafts.filter((d) => d.status !== 'rented' && d.rent && d.rent > 0).map((d) => d.rent as number) : [];
  const reviewRent = reviewRentNote(roomFlowInput, form.rent ? num(form.rent) : null, { entire: isEntireUnit, roomRents: activeRoomRents.length >= 2 ? activeRoomRents : undefined });
  const reviewRentRange = perRoom && activeRoomRents.length >= 2 ? roomsRangeText(activeRoomRents) : null;
  // Rooms for rent: only room listings with 2+ open rooms (and up to ROOMS_EDITOR_MAX) can price rooms one by one.
  const openRoomsNow = askWhoLives && form.bedrooms.trim() ? openRoomsFor(roomFlowInput) : 0;
  const roomsEligible = ROOMS_FOR_RENT_ENABLED && askWhoLives && openRoomsNow >= 2 && openRoomsNow <= ROOMS_EDITOR_MAX;
  const usePerRoom = roomsEligible && perRoom;
  const roomsCheck = usePerRoom ? validateRoomDrafts(roomDrafts, { openRooms: openRoomsNow, depositAmount: form.depositMode === 'amount' ? form.depositAmount : null, listingPhotos: form.photos }) : null;
  const [showRoomErrors, setShowRoomErrors] = useState(false);
  useEffect(() => {
    if (!usePerRoom) return;
    setRoomDrafts((cur) => resizeRoomDrafts(cur, openRoomsNow, form.availableDate));
  }, [usePerRoom, openRoomsNow]);
  // Keep listings.rent = total of the open rooms while rooms are priced one by one (what older readers expect).
  useEffect(() => {
    if (!usePerRoom) return;
    const total = listingRentFromDrafts(roomDrafts);
    const next = total ? String(total) : '';
    if (next !== form.rent) setForm((f) => ({ ...f, rent: next }));
  }, [usePerRoom, roomDrafts]);
  // Saves (or clears) the room rows after the listing itself saved. Returns a message when the rooms could not be saved.
  const persistRooms = async (listingId: string | null | undefined): Promise<string | null> => {
    if (!ROOMS_FOR_RENT_ENABLED || !listingId) return null;
    if (roomsSavedEarlyRef.current) { roomsSavedEarlyRef.current = false; return null; }
    try {
      if (usePerRoom) { const saved = await saveListingRooms(listingId, roomDrafts); setRoomDrafts(saved.map(roomToDraft)); loadedHadRoomsRef.current = saved.length > 0; loadedRoomRentsRef.current = saved.map((r) => Number(r.rent)); }
      else if (loadedHadRoomsRef.current) { await saveListingRooms(listingId, []); loadedHadRoomsRef.current = false; loadedRoomRentsRef.current = []; }
      return null;
    } catch (e: any) {
      return 'Your listing saved, but the rooms did not: ' + (e?.message || 'please try again') + ' Open the listing and save again.';
    }
  };

  /**
   * bugfix-batch-1222: when the new deposit is above the cheapest SAVED room but within the new room rents, save the
   * rooms first so the listing's deposit check sees the new rents. Throws when the rooms can't be saved.
   */
  const saveRoomsFirstIfNeeded = async (listingId: string | null | undefined): Promise<void> => {
    roomsSavedEarlyRef.current = false;
    if (!ROOMS_FOR_RENT_ENABLED || !listingId || !isEdit || !usePerRoom || !loadedRoomRentsRef.current.length) return;
    const savedDep = loadedDepositRef.current;
    const first = roomsFirstOnSave({
      nextDepositMode: form.depositMode, nextDepositAmount: form.depositAmount,
      savedDepositMode: savedDep?.mode ?? null, savedDepositAmount: savedDep?.amount ?? null,
      savedRoomRents: loadedRoomRentsRef.current,
      nextRoomRents: roomDrafts.map((d) => Number(d.rent) || 0),
    });
    if (!first) return;
    const saved = await saveListingRooms(listingId, roomDrafts);
    setRoomDrafts(saved.map(roomToDraft));
    loadedHadRoomsRef.current = saved.length > 0;
    loadedRoomRentsRef.current = saved.map((r) => Number(r.rent));
    roomsSavedEarlyRef.current = true;
  };

  const validateStep = (s: number): { error: string | null; missing: string[] } => {
    // On Review, still catch a no-open-room setup (e.g. loaded from an older listing) before publishing.
    if (s === 6 && roomsError) return { error: roomsError, missing: ['roomsOpen'] };
    const missing: string[] = [];
    if (s === 0) {
      if (!form.title.trim()) missing.push('title');
    } else if (s === 2 /* Details */) {
      if (usePerRoom) {
        // Each room has its own rent (checked per room); the deposit cap is the cheapest room's rent (NY: one month's rent).
        if (roomsCheck && !roomsCheck.ok) missing.push('rooms');
        else if (!checkDeposit({ mode: form.depositMode, amount: form.depositAmount }, cheapestDraftRent(roomDrafts), loadedDepositRef.current).ok) missing.push('deposit');
      } else {
        if (num(form.rent) <= 0) missing.push('rent');
        else if (!checkRent(num(form.rent), loadedRentRef.current).ok) missing.push('rentRange');
        if (!checkDeposit({ mode: form.depositMode, amount: form.depositAmount }, num(form.rent), loadedDepositRef.current).ok) missing.push('deposit');
      }
      if (!form.bedrooms.trim() || !isValidBedroomsCount(form.bedrooms)) missing.push('bedrooms');
      if (!form.bathrooms.trim() || num(form.bathrooms) <= 0) missing.push('bathrooms');
      // "Who lives here now?": block when no room would be open (same formula as listings.rooms_available).
      if (roomsError) missing.push('roomsOpen');
      // Dec 24 2026: "Do you live here?" is a required Yes / No choice (no default).
      if (hostLivesInAnswerMissing({ asksQuestion: askHostLives, choice: form.hostLivesInAnswered === true ? form.hostLivesIn : '' })) missing.push('hostLivesIn');
    } else if (s === 1 /* Location */) {
      if (!form.address.trim()) missing.push('address');
      if (!form.neighborhood.trim()) missing.push('neighborhood');
      if (!form.city.trim()) missing.push('city');
      if (!form.state.trim()) missing.push('state');
      if (!form.zip.trim()) missing.push('zip');
      // fixes-1215b: NYC only (the server refuses other places too; see utils/nycAddress).
      const nycErr = missing.length === 0 ? nycAddressError({ city: form.city, state: form.state, zip: form.zip }) : null;
      if (nycErr) return { error: nycErr, missing: ['city', 'state', 'zip'] };
    } else if (s === 4) {
      if (form.photos.length === 0) missing.push('photos');
    } else if (s === 5) {
      if (!form.availableDate.trim()) missing.push('availableDate');
    }
    if (missing.length === 0) return { error: null, missing };
    if (missing.length === 1 && missing[0] === 'rooms' && roomsCheck?.message) { setShowRoomErrors(true); return { error: roomsCheck.message, missing }; }
    if (missing.includes('rooms')) setShowRoomErrors(true);
    const labels: Record<string, string> = {
      title: 'listing title', rent: 'monthly rent', rentRange: 'a monthly rent between $200 and $50,000', deposit: 'a security deposit of at most one month of rent', bedrooms: `bedrooms (0–${MAX_BEDROOMS})`, bathrooms: 'bathrooms', roomsOpen: 'at least one open room (see "Who lives here now?")', hostLivesIn: 'your answer to "Do you live here?" (Yes or No)',
      address: 'street address', neighborhood: 'neighborhood', city: 'city', state: 'state', zip: 'ZIP code',
      photos: 'at least one photo', availableDate: 'available date', rooms: 'a rent for each room (see Rooms for rent)',
    };
    const names = missing.map((k) => labels[k] || k);
    const error = `Please add ${names.join(', ')} before continuing.`;
    return { error, missing };
  };
  const isMissing = (key: string) => missingFields.includes(key);

  const buildPayload = (active: boolean): ListingData => ({
    title: form.title.trim(),
    description: form.description.trim() || undefined,
    rent: num(form.rent),
    bedrooms: form.bedrooms ? Math.min(MAX_BEDROOMS, Math.max(0, Math.round(num(form.bedrooms)))) : undefined,
    bathrooms: form.bathrooms ? num(form.bathrooms) : undefined,
    sqft: form.sqft ? num(form.sqft) : undefined,
    property_type: form.propType,
    // Canonical values shared with the phone (utils/listingKinds.ts); listing_type follows room_type.
    room_type: form.roomType === 'room_in_host_home' ? 'room' : form.roomType === 'private' ? 'room' : form.roomType === 'shared' ? 'shared_room' : 'entire',
    listing_type: !isProfessional && (form.roomType === 'room_in_host_home' || (form.roomType !== 'entire' && form.hostLivesIn === 'yes')) ? LISTING_TYPE_ROOM_IN_HOST_HOME : listingTypeForRoomType(form.roomType),
    // Always one of the listings_lease_term_check values (the old free-text "12 months" failed with 23514).
    lease_term: leaseTermForSave(form.leaseTerm),
    existing_roommates_count: form.roomType === 'entire' ? 0 : Math.max(0, Math.round(num(form.existingRoommates) || 0)),
    // R1 fields (the web form had none, so web live-in rooms could never meet the R1 conditions). listingService re-checks them.
    host_lives_in: !isProfessional && (form.roomType === 'room_in_host_home' || (form.roomType !== 'entire' && form.hostLivesIn === 'yes')),
    live_in_attested: !isProfessional && (form.roomType === 'room_in_host_home' || (form.roomType !== 'entire' && form.hostLivesIn === 'yes')) && form.attested,
    live_in_attested_at: !isProfessional && (form.roomType === 'room_in_host_home' || (form.roomType !== 'entire' && form.hostLivesIn === 'yes')) && form.attested ? (loadedAttestedAtRef.current || new Date().toISOString()) : null,
    live_in_attestation_version: !isProfessional && (form.roomType === 'room_in_host_home' || (form.roomType !== 'entire' && form.hostLivesIn === 'yes')) && form.attested ? (loadedAttestedVerRef.current || LIVE_IN_ATTESTATION_VERSION) : null,
    not_publicly_assisted_attested_at: !isProfessional && (form.roomType === 'room_in_host_home' || (form.roomType !== 'entire' && form.hostLivesIn === 'yes')) && form.attested ? (loadedAttestedAtRef.current || new Date().toISOString()) : null,
    not_publicly_assisted_attestation_version: !isProfessional && (form.roomType === 'room_in_host_home' || (form.roomType !== 'entire' && form.hostLivesIn === 'yes')) && form.attested ? (loadedAttestedVerRef.current || LIVE_IN_ATTESTATION_VERSION) : null,
    preferred_tenant_gender: !isProfessional && (form.roomType === 'room_in_host_home' || (form.roomType !== 'entire' && form.hostLivesIn === 'yes')) && form.attested ? (form.sharedHomePref || 'any') : 'any',
    address: form.address.trim() || undefined,
    neighborhood: form.neighborhood.trim() || undefined,
    city: form.city.trim() || 'TBD',
    state: form.state.trim() || 'TBD',
    zip_code: form.zip.trim() || undefined,
    // Pet-friendly amenity follows the pet policy (it used to be the only pet field on this form, and pet_policy fell back to 'no_pets').
    amenities: syncPetAmenity(form.amenities, form.petPolicy),
    pet_policy: form.petPolicy ? petPolicyToDb(form.petPolicy) : null,
    home_pet_kinds: form.homePets === 'none' ? [] : form.homePets === 'yes' ? form.homePetKinds : null,
    photos: form.photos,
    available_date: toIsoDate(form.availableDate) || undefined,
    // Draft-193 columns; listingService strips them while MATCHING_GAPS_ENABLED is off. Ideal-renter prefs only for non-live-in.
    ...(MATCHING_GAPS_ENABLED ? {
      lease_terms_offered: normalizeOfferedTerms(form.leaseTermsOffered, leaseTermForSave(form.leaseTerm)),
      ideal_renter_prefs: effHostLivesIn ? {} : sanitizeIdealRenterPrefs(form.idealRenterPrefs),
    } : {}),
    is_active: active,
  });

  // Editing a listing: "Save changes" keeps its live state (it used to send is_active: false and hide a live listing).
  // Publishing (or re-publishing) makes it live and clears a pause.
  const editPayload = async (publish: boolean) => {
    const payload: any = await buildPayloadWithLocation(publish);
    if (publish) payload.is_paused = false;
    else delete payload.is_active;
    return payload;
  };

  // Coordinates and transit lines for the listing. The web form used to save neither (the map position was only for the preview), so web listings had
  // no train lines on cards. Free sources only: the Places pick if there was one, else OpenStreetMap; lines come from the MTA GTFS station list.
  const buildPayloadWithLocation = async (active: boolean) => {
    const payload: any = buildPayload(active);
    // Security deposit: columns once draft 186 is applied, otherwise marker lines in the description.
    const dep = await depositFieldsForSave(form.description, loadedHouseRulesRef.current, { mode: form.depositMode, amount: form.depositAmount });
    Object.assign(payload, dep.fields);
    if (dep.usedColumns) payload.legacy_description = dep.legacyDescription;
    try {
      const pt = mapCoords || await geocodeAddress(form.address, form.city, form.state);
      if (pt) {
        payload.coordinates = { lat: pt.lat, lng: pt.lng };
        const info = transitInfoFromPoint(pt);
        if (info) payload.transit_info = info;
      }
    } catch { /* the listing still saves without them */ }
    return payload;
  };

  const onSaveDraft = async () => {
    if (!user) { notify('Please log in to save a draft'); return; }
    if (!form.title.trim()) {
      setError('Add a title before saving a draft.');
      setMissingFields(['title']);
      setStep(0);
      return;
    }
    setError(null);
    setMissingFields([]);
    setSavingDraft(true);
    try {
      if (isEdit && editingId) {
        await saveRoomsFirstIfNeeded(editingId);
        await updateListing(editingId, await editPayload(false), user.id);
        await saveAboutYou();
        const roomsMsg = await persistRooms(editingId);
        if (roomsMsg) { setError(roomsMsg); return; }
        notify(loadedLive && loadedLive.active && !loadedLive.paused ? 'Changes saved. Your listing is still live.' : 'Changes saved');
      } else {
        const created = await createListing(user.id, await buildPayloadWithLocation(false));
        await saveAboutYou();
        const roomsMsg = await persistRooms((created as any)?.id);
        if (roomsMsg) notify(roomsMsg);
        notify('Draft saved to My Listings');
        clearLocalDraft();
        if (!created?.id) return;
      }
      try { navigation.navigate('WebMyListings' as any); } catch { /* no-op */ }
    } catch (e: any) {
      console.warn('[CreateListing] draft save failed', e);
      setError(friendlyListingSaveError(e) || e?.message || 'Could not save changes. Please try again.');
    } finally {
      setSavingDraft(false);
    }
  };

  const onContinue = async () => {
    if (publishLockRef.current || publishedRef.current) return;
    publishLockRef.current = true;
    try {
      await onContinueInner();
    } finally {
      publishLockRef.current = false;
    }
  };

  const onEditSaveChanges = async () => {
    if (publishLockRef.current) return;
    publishLockRef.current = true;
    try {
      await onContinueInner(true);
    } finally {
      publishLockRef.current = false;
    }
  };

  const onContinueInner = async (saveEditNow = false) => {
    const { error: stepError, missing } = validateStep(step);
    if (stepError) {
      setError(stepError);
      setMissingFields(missing);
      return;
    }
    setError(null);
    setMissingFields([]);
    if (returnToReview && step < REVIEW_STEP) {
      for (let i = step + 1; i < REVIEW_STEP; i++) {
        const v = validateStep(i);
        if (v.error) {
          setReviewNote(`Please check "${STEPS[i]}" too. ${v.error}`);
          setError(v.error);
          setMissingFields(v.missing);
          setStep(i);
          return;
        }
      }
      backToReview();
      return;
    }
    // Edit mode: the progress-card "Save changes" saves the live listing from any step.
    if (step < STEPS.length - 1 && !(isEdit && saveEditNow)) {
      setStep(step + 1);
      return;
    }
    // Final publish — re-validate every step to be safe.
    for (let i = 0; i <= STEPS.length - 1; i++) {
      const v = validateStep(i);
      if (v.error) {
        setError(v.error);
        setMissingFields(v.missing);
        if (step === REVIEW_STEP && i < REVIEW_STEP) {
          setReturnToReview(true);
          setReviewNote(v.error);
        }
        setStep(i);
        return;
      }
    }
    if (!user) { notify('Please log in to publish'); return; }
    // R7: block discriminatory phrases (e.g. "no Section 8", "no kids") before publishing.
    // No listing form offers a tenant-gender preference and listingService never writes one (product rule).
    const phraseHits = findDiscriminatoryListingPhrases(`${form.title}\n${form.description}`);
    if (phraseHits.length) {
      setError(listingCopyBlockedMessage(phraseHits));
      setStep(0);
      return;
    }
    // Plan cap on a new listing, or on re-publishing one that is not live now.
    if (!isEdit || !(loadedLive && loadedLive.active && !loadedLive.paused)) {
      const capMsg = await checkListingLimit();
      if (capMsg) { setLimitBlock(capMsg); setError(capMsg); return; }
    }
    // Per-state listing terms (draft 197): publishing in a state whose terms this host has not accepted shows a blocking pop-up.
    // Uses the listing's state only. Editing an already-published listing is not re-checked unless its state changed.
    const stateTermsOk = await ensureStateTerms({
      listingState: form.state,
      publishing: true,
      wasPublished: isEdit && !!loadedLive?.active,
      previousState: loadedStateRef.current,
    }, () => onContinueInner());
    if (!stateTermsOk) return;
    setPublishing(true);
    try {
      const listing = isEdit && editingId
        ? await (async () => { await saveRoomsFirstIfNeeded(editingId); return updateListing(editingId, await editPayload(true), user.id); })()
        : await createListing(user.id, await buildPayloadWithLocation(true));
      // Saved on the server from here on: nothing below may show a publish error or keep Review open.
      publishedRef.current = !isEdit || publishedRef.current;
      await saveAboutYou();
      const roomsMsg = await persistRooms((listing as any)?.id || editingId || null);
      const savedId = (listing as any)?.id || editingId || '';
      if (isEdit && savedId) {
        setEditSavedToast({ listingId: savedId });
        notify(roomsMsg || 'Changes saved · View listing');
      } else {
        notify(roomsMsg || 'Listing published');
      }
      // Push the fresh active count to the sidebar right away (focus/nav refresh still runs later).
      try {
        const freshActive = await countActiveListings(user.id);
        if (freshActive != null) {
          applyActiveListingsToSidebarCache(user.id, freshActive);
          notifySidebarActiveListings(user.id, freshActive);
        }
      } catch { /* sidebar refreshes on next focus */ }
      if (!(isEdit && savedId)) {
      if (!isEdit) {
        clearLocalDraft();
        // Reset the wizard so a cached/back-forward copy of this screen starts empty, not on Review.
        setForm(INITIAL);
        setStep(0);
        setRoomDrafts([]);
        setPerRoom(false);
        loadedHadRoomsRef.current = false;
        setMapCoords(null);
        setError(null);
        setMissingFields([]);
      }
      setReturnToReview(false);
      try {
        const id = (listing as any)?.id || editingId || null;
        leaveListingWizardAfterPublish(navigation, { listingId: id });
      } catch { /* the listing is published; navigation trouble must not look like a failure */ }
      }
    } catch (e: any) {
      if (publishedRef.current) {
        console.warn('[CreateListing] post-publish step failed (listing is published)', e);
        return;
      }
      console.warn('[CreateListing] publish failed', e);
      setError(friendlyListingSaveError(e) || e?.message || (isEdit ? 'Could not update listing. Please try again.' : 'Could not publish listing. Please try again.'));
    } finally {
      setPublishing(false);
    }
  };

  return (
    <HostShell activeKey="MyListings" hideSidebarBelow={NARROW_SIDEBAR_BREAKPOINT}>
      <ScrollView style={{ flex: 1, backgroundColor: B1.canvas }} contentContainerStyle={{ padding: narrow ? 16 : 32 }} testID="host-listing-wizard">
                <View style={s.d3TopHeader}>
          <Text style={s.d3H1} accessibilityRole="header">{isEdit ? 'Edit listing' : 'Create new listing'}</Text>
          {limitBlock && !isEdit ? (
            <Text testID="listing-limit-banner" style={{ color: B1.link, fontWeight: '700', fontSize: 14, marginTop: 6, maxWidth: 560 }}>
              {limitBlock} You can still save a draft.
            </Text>
          ) : null}
        </View>

        {editSavedToast ? (
          <View style={s.savedToastBar} accessibilityLiveRegion="polite" testID="wizard-changes-saved-toast">
            <Text style={s.savedToastText}>Changes saved · </Text>
            <Pressable
              onPress={() => {
                try { navigation.navigate('WebHostListingDetail' as any, { listingId: editSavedToast.listingId }); } catch { /* no-op */ }
              }}
              accessibilityRole="link"
            >
              <Text style={s.savedToastLink}>View listing</Text>
            </Pressable>
          </View>
        ) : null}

        {/* D3 Progress bar card */}
        <D3Card style={s.progressCard} testID="wizard-progress-card">
          <View style={s.progressHeaderRow}>
            <Pressable
              onPress={() => {
                if (isEdit) {
                  const dirty = editBaselineRef.current != null && editBaselineRef.current !== JSON.stringify(form);
                  if (dirty && Platform.OS === 'web') {
                    const ok = (window as any).confirm?.('Discard your changes? Your edits to this listing have not been saved.');
                    if (!ok) return;
                  }
                  try { navigation.navigate('WebMyListings' as any); } catch { /* no-op */ }
                  return;
                }
                if (Platform.OS === 'web') {
                  const ok = (window as any).confirm?.('Discard this draft? This will clear every field — you can\u2019t undo this.');
                  if (!ok) return;
                }
                clearLocalDraft();
                setForm(INITIAL);
                setStep(0);
                setError(null);
                setMissingFields([]);
                setMapCoords(null);
                notify('Draft discarded');
                try { navigation.navigate('WebHostDashboard' as any); } catch { /* no-op */ }
              }}
              disabled={publishing || savingDraft}
              accessibilityRole="button"
              testID="wizard-discard-cancel"
              style={s.progressActionBtn}
            >
              <Text style={s.progressActionText}>{isEdit ? 'Cancel' : 'Discard'}</Text>
            </Pressable>

            <Text style={s.progressCenterLabel} testID="wizard-step-label">
              {loadingListing ? 'Loading listing…' : `Step ${step + 1} of ${STEPS.length} · ${STEPS[step]}`}
            </Text>

            <Pressable
              onPress={isEdit ? () => { void onEditSaveChanges(); } : onSaveDraft}
              disabled={publishing || savingDraft}
              accessibilityRole="button"
              testID="wizard-save-action"
              style={s.progressActionBtn}
            >
              <Text style={s.progressActionText}>
                {savingDraft ? 'Saving…' : isEdit ? 'Save changes' : 'Save draft'}
              </Text>
            </Pressable>
          </View>

          <View
            style={s.segmentedBars}
            accessibilityRole="progressbar"
            accessibilityValue={{ min: 1, max: STEPS.length, now: step + 1 }}
          >
            {STEPS.map((label, i) => (
              <Pressable
                key={label}
                onPress={() => {
                  if (i >= step) return;
                  if (step === REVIEW_STEP) { editFromReview(i); } else { setStep(i); }
                }}
                accessibilityLabel={`Step ${i + 1}: ${label}`}
                style={[
                  s.segmentBar,
                  i < step && { backgroundColor: B1.coral },
                  i === step && { backgroundColor: B1.ink },
                  i > step && { backgroundColor: B1.progressUpcoming },
                ]}
              />
            ))}
          </View>
        </D3Card>

        <View style={[s.bodyRow, narrow && { flexDirection: 'column', alignItems: 'stretch', gap: 16 }]}>
          <Card style={narrow ? { width: '100%', padding: 16 } : { flex: 1 }}>
            {step === 0 ? (
              <View style={{ gap: 18 }}>
                <H3>Basics</H3>
                <Field label="Listing title" hint="A short, catchy headline" required missing={isMissing('title')}>
                  <TextInput value={form.title} onChangeText={(v) => set('title', v)} placeholder="Sunny 2BR in Crown Heights with rooftop" placeholderTextColor={C.ink4} style={[s.input, isMissing('title') && s.inputError]} />
                </Field>
                <Field label="Description" hint="Describe the space, neighborhood, and vibe">
                  <TextInput value={form.description} onChangeText={(v) => set('description', v)} placeholder="Tell renters what makes this place special..." placeholderTextColor={C.ink4} multiline numberOfLines={5} style={[s.input, { minHeight: 120, paddingTop: 12 }]} />
                </Field>
                <Field label="Lease type">
                  <View style={s.optionRow}>
                    {([['lease', 'Lease'], ['sublet', 'Sublet']] as const).map(([t, label]) => (
                      <Pressable key={t} onPress={() => set('propType', t)} style={[s.optBtn, form.propType === t && s.optBtnActive]}>
                        <Text style={[s.optBtnText, form.propType === t && s.optBtnTextActive]}>{label}</Text>
                      </Pressable>
                    ))}
                  </View>
                </Field>
                <Field label="Room type">
                  <View style={s.optionRow}>
                    {([
                      ['entire', 'Entire unit'],
                      ['private', 'Private room'],
                      ['shared', 'Shared room'],
                      ...(!isProfessional ? [['room_in_host_home', LISTING_TYPE_ROOM_IN_HOST_HOME_LABEL] as const] : []),
                    ] as const).map(([k, l]) => (
                      <Pressable
                        key={k}
                        testID={'room-type-' + k}
                        onPress={() => {
                          set('roomType', k as Form['roomType']);
                          if (k === 'room_in_host_home') {
                            set('hostLivesIn', 'yes');
                            set('hostLivesInAnswered', true);
                          } else {
                            if (k === 'entire') {
                              set('hostLivesIn', '');
                              set('hostLivesInAnswered', false);
                            }
                            set('attested', false);
                            set('sharedHomePref', 'any');
                          }
                        }}
                        style={[s.optBtn, form.roomType === k && s.optBtnActive]}
                      >
                        <Text style={[s.optBtnText, form.roomType === k && s.optBtnTextActive]}>{l}</Text>
                      </Pressable>
                    ))}
                  </View>
                  {ROOMS_FOR_RENT_ENABLED ? (
                    <Text style={[s.hint, { marginTop: 6 }]}>Renting out individual rooms? Pick Private room or Shared room to price each open room separately on the next step.</Text>
                  ) : null}
                </Field>
              </View>
            ) : null}

            {step === 2 ? (
              <View style={{ gap: 18 }}>
                <H3>Details</H3>
                <View style={{ flexDirection: 'row', gap: 12 }}>
                  <Field label="Bedrooms" containerStyle={{ flex: 1 }} required missing={isMissing('bedrooms')}>
                    <TextInput value={form.bedrooms} onChangeText={(v) => set('bedrooms', sanitizeBedroomsInput(v))} placeholder="2" placeholderTextColor={C.ink4} style={[s.input, isMissing('bedrooms') && s.inputError]} keyboardType="numeric" maxLength={2} />
                  </Field>
                  <Field label="Bathrooms" containerStyle={{ flex: 1 }} required missing={isMissing('bathrooms')}>
                    <TextInput value={form.bathrooms} onChangeText={(v) => set('bathrooms', v)} placeholder="1" placeholderTextColor={C.ink4} style={[s.input, isMissing('bathrooms') && s.inputError]} keyboardType="numeric" />
                  </Field>
                </View>
                {askWhoLives ? (
                  <View testID="web-who-lives-here" style={{ gap: 14, padding: 14, borderRadius: 16, borderWidth: 1, borderColor: roomsError ? C.error : C.line }}>
                    <View>
                      <Text style={{ fontSize: 16, fontWeight: '800', color: C.ink }}>Who lives here now?</Text>
                      <Text style={[s.hint, { marginTop: 2, marginBottom: 0 }]}>We use this to work out how many rooms are open to rent.</Text>
                    </View>
                    {askHostLives ? (
                      <Field label={HOST_LIVES_IN_QUESTION}>
                        <View style={s.optionRow} accessibilityRole="radiogroup" accessibilityLabel={HOST_LIVES_IN_QUESTION}>
                          {([['yes', 'Yes, I live here'], ['no', "No, I don't live here"]] as const).map(([k, label]) => {
                            // Pass 14 polish: react-native-web ignores accessibilityState, so also emit aria-checked.
                            const checked = form.hostLivesInAnswered === true && form.hostLivesIn === k;
                            return (
                            <Pressable key={k} testID={'host-lives-in-' + k} accessibilityRole="radio" {...a11yState({ checked })} onPress={() => { set('hostLivesIn', k); set('hostLivesInAnswered', true); }} style={[s.optBtn, checked && s.optBtnActive]}>
                              <Text style={[s.optBtnText, checked && s.optBtnTextActive]}>{label}</Text>
                            </Pressable>
                            );
                          })}
                        </View>
                      </Field>
                    ) : null}
                    <Field label={othersLiveHereLabel(effHostLivesIn, isProfessional)} hint={effHostLivesIn ? 'Only count people other than you.' : undefined}>
                      <TextInput
                        testID="web-others-live-here"
                        value={form.existingRoommates}
                        onChangeText={(v) => set('existingRoommates', v.replace(/[^0-9]/g, ''))}
                        placeholder="0"
                        placeholderTextColor={C.ink4}
                        style={[s.input, { maxWidth: 140 }, roomsError ? s.inputError : null]}
                        keyboardType="numeric"
                        accessibilityLabel={othersLiveHereLabel(effHostLivesIn, isProfessional)}
                      />
                    </Field>
                    {!isProfessional && (form.roomType === 'room_in_host_home' || (askHostLives && form.hostLivesIn === 'yes')) ? (
                      <LiveInHostSharedHomePrefControl
                        attested={!!form.attested}
                        onToggleAttested={(next) => {
                          set('attested', next);
                          if (!next) set('sharedHomePref', 'any');
                        }}
                        value={form.sharedHomePref}
                        onChange={(next) => set('sharedHomePref', next)}
                        userId={user?.id}
                      />
                    ) : null}
                    {effHostLivesIn && aboutYou.enabled ? (
                      <LiveInHostAboutYou value={aboutYou.answers} onChange={aboutYou.setAnswers} userId={user?.id ?? null} colors={{ ink: C.ink, muted: C.ink3, line: C.line, accent: C.primaryText }} />
                    ) : null}
                    {roomsSummary ? (
                      <View testID="web-rooms-summary" accessibilityLiveRegion="polite" style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8, padding: 10, borderRadius: 16, backgroundColor: roomsError ? 'rgba(239,68,68,0.08)' : C.bg2 }}>
                        <Feather name={roomsError ? 'alert-circle' : 'users'} size={16} color={roomsError ? C.error : C.primaryText} style={{ marginTop: 1 }} />
                        <View style={{ flex: 1 }}>
                          <Text style={{ fontSize: 14, lineHeight: 19, fontWeight: '600', color: roomsError ? C.error : C.ink }}>{roomsSummary}</Text>
                          {roomsError ? <Text testID="web-rooms-error" style={{ fontSize: 14, lineHeight: 18, color: C.error, marginTop: 2 }}>{roomsError}</Text> : null}
                        </View>
                      </View>
                    ) : (
                      <Text style={{ fontSize: 14, color: C.ink3 }}>Enter the number of bedrooms to see how many rooms are open.</Text>
                    )}
                  </View>
                ) : null}
                {ROOMS_FOR_RENT_ENABLED && askWhoLives && !roomsEligible ? (
                  <Text testID="web-rooms-for-rent-hint" style={[s.hint, { marginTop: -4 }]}>
                    To price individual rooms separately, enter at least 2 open bedrooms above.
                  </Text>
                ) : null}
                {roomsEligible ? (
                  <View testID="web-rooms-for-rent" style={{ gap: 12, padding: 14, borderRadius: 16, borderWidth: 1, borderColor: isMissing('rooms') ? C.error : C.line }}>
                    <View>
                      <Text style={{ fontSize: 16, fontWeight: '800', color: C.ink }}>Rooms for rent</Text>
                      <Text style={[s.hint, { marginTop: 2, marginBottom: 0 }]}>One listing for the apartment. Give each of the {openRoomsNow} open rooms its own price and date if they differ.</Text>
                    </View>
                    <View style={s.optionRow}>
                      {([[false, 'One price for the listing'], [true, 'A price for each room']] as const).map(([k, label]) => (
                        <Pressable key={String(k)} testID={'web-rooms-mode-' + (k ? 'per-room' : 'single')} accessibilityRole="radio" accessibilityState={{ checked: perRoom === k }}
                          onPress={() => { setPerRoom(k); setShowRoomErrors(false); if (k) setRoomDrafts((cur) => resizeRoomDrafts(cur, openRoomsNow, form.availableDate)); }}
                          style={[s.optBtn, perRoom === k && s.optBtnActive]}>
                          <Text style={[s.optBtnText, perRoom === k && s.optBtnTextActive]}>{label}</Text>
                        </Pressable>
                      ))}
                    </View>
                    {perRoom ? (
                      <RoomsEditor p={WEB_WHOLE_PALETTE} drafts={roomDrafts} onChange={setRoomDrafts} openRooms={openRoomsNow} listingPhotos={form.photos}
                        errors={roomsCheck?.errors} showErrors={showRoomErrors} depositAmount={form.depositMode === 'amount' ? form.depositAmount : null} testIDPrefix="web-room" compact={narrow} />
                    ) : null}
                  </View>
                ) : null}
                <View style={{ flexDirection: 'row', gap: 12 }}>
                  <Field label={usePerRoom ? 'Total for the open rooms (from room prices)' : rentInfo.label} containerStyle={{ flex: 1 }} required={!usePerRoom} missing={isMissing('rent')}>
                    <MoneyField
                      testID="web-listing-rent"
                      editable={!usePerRoom}
                      value={form.rent ? num(form.rent) : null}
                      onChange={(n) => set('rent', n == null ? '' : String(n))}
                      placeholder="1,850"
                      suffix="/mo"
                      accessibilityLabel={rentInfo.label}
                      error={isMissing('rentRange') ? 'Monthly rent must be between $200 and $50,000.' : null}
                    />
                    {usePerRoom ? (
                      <Text style={{ fontSize: 14, color: C.ink3, marginTop: 6 }}>Worked out from the room prices above. Renters see each room's own price.</Text>
                    ) : rentInfo.perRoomHint ? (
                      <Text testID="web-rent-per-room" style={{ fontSize: 14, color: C.ink2, marginTop: 6, fontWeight: '600' }}>{rentInfo.perRoomHint}</Text>
                    ) : rentInfo.openRooms && rentInfo.openRooms > 1 ? (
                      <Text style={{ fontSize: 14, color: C.ink3, marginTop: 6 }}>Enter the total for all {rentInfo.openRooms} open rooms. Renters each pay about 1/{rentInfo.openRooms} of it.</Text>
                    ) : null}
                  </Field>
                  <Field label="Square feet" containerStyle={{ flex: 1 }}>
                    <TextInput value={form.sqft} onChangeText={(v) => set('sqft', v)} placeholder="850" placeholderTextColor={C.ink4} style={s.input} keyboardType="numeric" />
                  </Field>
                </View>
                <SmartPricingCard
                  subject={{
                    listingId: editingId ?? null,
                    neighborhood: form.neighborhood,
                    city: form.city,
                    zip: form.zip,
                    roomType: form.roomType,
                    bedrooms: form.bedrooms,
                    openRooms: !isEntireUnit && !usePerRoom && rentInfo.openRooms && rentInfo.openRooms > 1 ? rentInfo.openRooms : 1,
                    enteredPrice: !usePerRoom && form.rent ? num(form.rent) : null,
                  }}
                  rentEditable={!usePerRoom}
                  onUse={(rent) => set('rent', String(rent))}
                />
                <View testID="web-deposit-section">
                  <DepositField
                    value={{ mode: form.depositMode, amount: form.depositAmount }}
                    onChange={(d) => setForm((f) => ({ ...f, depositMode: d.mode, depositAmount: d.amount }))}
                    rent={usePerRoom ? cheapestDraftRent(roomDrafts) : form.rent ? num(form.rent) : null}
                    original={loadedDepositRef.current}
                  />
                </View>
                {form.propType === 'sublet' || form.roomType !== 'entire' ? (
                  <View testID="tenant-host-235f-notice" style={{ padding: 12, borderRadius: 16, borderWidth: 1, borderColor: C.line }}>
                    <Text style={{ color: C.ink3, fontSize: 14, lineHeight: 18 }}>{TENANT_HOST_235F_NOTICE}</Text>
                  </View>
                ) : null}
                <View testID="fair-housing-notice" style={{ padding: 12, borderRadius: 16, backgroundColor: C.bg2 }}>
                  <Text style={{ color: C.ink3, fontSize: 14, lineHeight: 18 }}>{FAIR_HOUSING_NOTICE.text}</Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 6 }}>
                    {FAIR_HOUSING_NOTICE.links.map((lk) => (
                      <Pressable key={lk.url} onPress={() => Linking.openURL(lk.url)} accessibilityRole="link">
                        <Text style={{ color: C.primaryText, fontSize: 14, textDecorationLine: 'underline' }}>{lk.label}</Text>
                      </Pressable>
                    ))}
                  </View>
                </View>
              </View>
            ) : null}

            {step === 1 ? (
              <View style={{ gap: 18 }}>
                <H3>Location</H3>
                <Field label="Street address" required missing={isMissing('address')} hint="Start typing — we'll auto-fill the rest">
                  <TextInput
                    ref={addressInputRef}
                    value={form.address}
                    onChangeText={(v) => {
                      clearGeoCoords();
                      set('address', v);
                    }}
                    placeholder="Start typing an address…"
                    placeholderTextColor={C.ink4}
                    style={[s.input, isMissing('address') && s.inputError]}
                    autoComplete="street-address"
                    onBlur={() => {
                      if (!mapCoords) regeocodeAddress(form.address, form.city, form.state);
                    }}
                  />
                </Field>
                {geocodeWarn ? (
                  <Text accessibilityRole="alert" style={{ fontSize: 14, color: '#B45309', marginTop: -8, marginBottom: 6 }}>{geocodeWarn}</Text>
                ) : null}
                {addrSuggestions.length > 0 ? (
                  <View style={{ marginTop: -10, borderWidth: 1, borderColor: C.line ?? '#E5E7EB', borderRadius: 16, backgroundColor: '#fff', overflow: 'hidden' }}>
                    {addrSuggestions.map((sug) => (
                      <Pressable key={sug.placeId} onPress={() => onPickAddrSuggestion(sug)} accessibilityRole="button" style={{ paddingHorizontal: 14, paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: '#F1F1F1' }}>
                        <Text style={{ fontSize: 14, color: C.ink }}>{sug.mainText}</Text>
                        {sug.secondaryText ? <Text style={{ fontSize: 14, color: C.ink3, marginTop: 2 }}>{sug.secondaryText}</Text> : null}
                      </Pressable>
                    ))}
                  </View>
                ) : null}
                <View style={{ flexDirection: 'row', gap: 12 }}>
                  <Field label="Neighborhood" containerStyle={{ flex: 1 }} required missing={isMissing('neighborhood')}>
                    <TextInput value={form.neighborhood} onChangeText={(v) => set('neighborhood', v)} placeholder="Crown Heights" placeholderTextColor={C.ink4} style={[s.input, isMissing('neighborhood') && s.inputError]} />
                  </Field>
                  <Field label="City" containerStyle={{ flex: 1 }} required missing={isMissing('city')}>
                    <TextInput
                      value={form.city}
                      onChangeText={(v) => { clearGeoCoords(); set('city', v); }}
                      onBlur={() => { if (!mapCoords) regeocodeAddress(form.address, form.city, form.state); }}
                      placeholder="Brooklyn"
                      placeholderTextColor={C.ink4}
                      style={[s.input, isMissing('city') && s.inputError]}
                    />
                  </Field>
                </View>
                <View style={{ flexDirection: 'row', gap: 12 }}>
                  <Field label="State" containerStyle={{ flex: 1 }} required missing={isMissing('state')}>
                    <TextInput
                      value={form.state}
                      onChangeText={(v) => { clearGeoCoords(); set('state', v); }}
                      onBlur={() => { if (!mapCoords) regeocodeAddress(form.address, form.city, form.state); }}
                      placeholder="NY"
                      placeholderTextColor={C.ink4}
                      style={[s.input, isMissing('state') && s.inputError]}
                    />
                  </Field>
                  <Field label="ZIP code" containerStyle={{ flex: 1 }} required missing={isMissing('zip')}>
                    <TextInput
                      value={form.zip}
                      onChangeText={(v) => { clearGeoCoords(); set('zip', v); }}
                      onBlur={() => { if (!mapCoords) regeocodeAddress(form.address, form.city, form.state); }}
                      placeholder="11213"
                      placeholderTextColor={C.ink4}
                      style={[s.input, isMissing('zip') && s.inputError]}
                      keyboardType="numeric"
                    />
                  </Field>
                </View>
                {(() => {
                  const key = process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY;
                  const query = mapCoords
                    ? `${mapCoords.lat},${mapCoords.lng}`
                    : [form.address, form.city, form.state, form.zip].filter(Boolean).join(', ');
                  if (Platform.OS === 'web' && key && query.length > 4) {
                    const src = `https://www.google.com/maps/embed/v1/place?key=${key}&q=${encodeURIComponent(query)}&zoom=16`;
                    return (
                      <View style={[s.mapPreview, { padding: 0, overflow: 'hidden' }]}>
                        {React.createElement('iframe' as any, {
                          src,
                          style: { width: '100%', height: '100%', border: 0 },
                          loading: 'lazy',
                          referrerPolicy: 'no-referrer-when-downgrade',
                          allowFullScreen: true,
                        })}
                      </View>
                    );
                  }
                  // No browser key: free OpenStreetMap embed, once the address pick (or geocoding) gave us coordinates.
                  if (Platform.OS === 'web' && mapCoords) {
                    const d = 0.004;
                    const osmEmbed = (() => {
                    const bbox = [mapCoords.lng - d, mapCoords.lat - d / 2, mapCoords.lng + d, mapCoords.lat + d / 2].join(',');
                    const src = `https://www.openstreetmap.org/export/embed.html?bbox=${encodeURIComponent(bbox)}&layer=mapnik&marker=${mapCoords.lat},${mapCoords.lng}`;
                    return (
                      <View style={[s.mapPreview, { padding: 0, overflow: 'hidden' }]}>
                        {React.createElement('iframe' as any, {
                          src,
                          title: 'Map preview',
                          style: { width: '100%', height: '100%', border: 0 },
                          loading: 'lazy',
                        })}
                      </View>
                    );
                    })();
                    return (
                      <View style={[s.mapPreview, { padding: 0, overflow: 'hidden' }]}>
                        <ListingMapPreviewTiles lat={mapCoords.lat} lng={mapCoords.lng} fallback={osmEmbed} />
                      </View>
                    );
                  }
                  return (
                    <View style={s.mapPreview}>
                      <Feather name="map" size={48} color={C.ink4} />
                      <Text style={{ fontSize: 14, color: C.ink3, marginTop: 8 }}>
                        Start typing the street address to see a map preview
                      </Text>
                    </View>
                  );
                })()}
              </View>
            ) : null}

            {step === 3 ? (
              <View style={{ gap: 18 }}>
                <H3>Amenities</H3>
                <Sub>Select everything that applies</Sub>
                <View style={s.amenityGrid}>
                  {AMENITIES.map((a) => {
                    const on = form.amenities.includes(a);
                    return (
                      <Pressable key={a} onPress={() => togglePick(a)} style={[s.amenityChip, on && s.amenityChipActive]}>
                        <View style={[s.checkSm, on && { backgroundColor: C.primary, borderColor: C.primary }]}>
                          {on ? <Feather name="check" size={10} color={C.onPrimary} /> : null}
                        </View>
                        <Text style={[{ fontSize: 14, color: C.ink2 }, on && { color: C.primaryDark, fontWeight: '700' }]}>{a}</Text>
                      </Pressable>
                    );
                  })}
                </View>
                <View style={{ gap: 8 }}>
                  <H3>Pets</H3>
                  <Sub>Which pets can renters bring? Leave it unset if you haven't decided; renters with pets will see "pet policy not listed".</Sub>
                  <View style={s.amenityGrid}>
                    {([['allowed', 'Pets allowed'], ['cats_and_dogs', 'Cats and dogs'], ['cats_only', 'Cats only'], ['dogs_only', 'Dogs only'], ['none', 'No pets']] as const).map(([k, label]) => (
                      <Pressable key={k} onPress={() => set('petPolicy', form.petPolicy === k ? '' : k)} style={[s.amenityChip, form.petPolicy === k && s.amenityChipActive]}>
                        <Text style={[{ fontSize: 14, color: C.ink2 }, form.petPolicy === k && { color: C.primaryDark, fontWeight: '700' }]}>{label}</Text>
                      </Pressable>
                    ))}
                  </View>
                  <Sub>Do pets already live in the home (you or existing roommates)?</Sub>
                  <View style={s.amenityGrid}>
                    {([['none', 'No pets live here'], ['yes', 'Yes']] as const).map(([k, label]) => (
                      <Pressable key={k} onPress={() => set('homePets', form.homePets === k ? '' : k)} style={[s.amenityChip, form.homePets === k && s.amenityChipActive]}>
                        <Text style={[{ fontSize: 14, color: C.ink2 }, form.homePets === k && { color: C.primaryDark, fontWeight: '700' }]}>{label}</Text>
                      </Pressable>
                    ))}
                    {form.homePets === 'yes' ? (['dog', 'cat', 'other'] as const).map((k) => {
                      const on = form.homePetKinds.includes(k);
                      return (
                        <Pressable key={k} onPress={() => set('homePetKinds', on ? form.homePetKinds.filter((x) => x !== k) : [...form.homePetKinds, k])} style={[s.amenityChip, on && s.amenityChipActive]}>
                          <Text style={[{ fontSize: 14, color: C.ink2 }, on && { color: C.primaryDark, fontWeight: '700' }]}>{k === 'dog' ? 'Dog' : k === 'cat' ? 'Cat' : 'Other'}</Text>
                        </Pressable>
                      );
                    }) : null}
                  </View>
                  <Sub>Service and support animals aren't pets under housing law. Renters' service and support animals are never counted against them.</Sub>
                </View>
              </View>
            ) : null}

            {step === 4 ? (
              <View style={{ gap: 18 }}>
                <H3>Photos</H3>
                <Sub>Upload up to 20 photos. The first photo will be your cover image.</Sub>

                {Platform.OS === 'web' ? (
                  // @ts-ignore - native web element
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    multiple
                    style={{ display: 'none' } as any}
                    onChange={(e: any) => handleFiles(e.target.files)}
                  />
                ) : null}

                <Pressable
                  onPress={onPickPhotos}
                  disabled={uploading || form.photos.length >= 20}
                  style={[s.uploadDrop, (uploading || form.photos.length >= 20) ? { opacity: 0.6 } : null, isMissing('photos') && !uploading && { borderColor: C.error }]}
                >
                  {uploading ? (
                    <>
                      <ActivityIndicator color={C.primary} />
                      <Text style={{ marginTop: 10, fontSize: 14, color: C.ink2, fontWeight: '700' }}>
                        {uploadProgress ? `Uploading ${uploadProgress.done} of ${uploadProgress.total}…` : 'Uploading…'}
                      </Text>
                      <Text style={{ marginTop: 4, fontSize: 14, color: C.ink3 }}>Photos are compressed before upload to save time.</Text>
                    </>
                  ) : (
                    <>
                      <Feather name="upload-cloud" size={36} color={C.ink3} />
                      <Text style={{ marginTop: 10, fontSize: 15, color: C.ink, fontWeight: '700' }}>
                        {form.photos.length >= 20 ? 'Photo limit reached' : 'Click to upload photos'}
                      </Text>
                      <Text style={{ marginTop: 4, fontSize: 14, color: C.ink3 }}>
                        JPG, PNG, or WebP · up to 20 photos
                      </Text>
                    </>
                  )}
                </Pressable>

                {form.photos.length > 0 ? (
                  <View style={s.thumbGrid}>
                    {form.photos.map((url, i) => (
                      <View key={`${url}-${i}`} style={s.thumbWrap}>
                        <Image source={{ uri: url }} style={s.thumb} resizeMode="cover" />
                        {i === 0 ? (
                          <View style={s.coverBadge}>
                            <Text style={{ color: C.onPrimary, fontSize: 14, fontWeight: '800' }}>COVER</Text>
                          </View>
                        ) : (
                          <Pressable
                            onPress={() => {
                              const next = [...form.photos];
                              const [moved] = next.splice(i, 1);
                              next.unshift(moved);
                              set('photos', next);
                            }}
                            style={s.makeCoverBtn}
                          >
                            <Text style={{ color: '#fff', fontSize: 14, fontWeight: '700' }}>Set cover</Text>
                          </Pressable>
                        )}
                        <Pressable
                          onPress={(e: any) => { e?.stopPropagation?.(); set('photos', form.photos.filter((_, j) => j !== i)); }}
                          hitSlop={8}
                          style={s.removeThumbBtn}
                          accessibilityRole="button"
                          accessibilityLabel="Remove photo"
                        >
                          <Feather name="x" size={14} color="#fff" />
                        </Pressable>
                      </View>
                    ))}
                  </View>
                ) : null}

                <Sub style={{ fontSize: 14 }}>
                  Tip: use a bright, well-lit cover photo that shows the space clearly.
                </Sub>
                {usePerRoom && form.photos.length > 0 ? (
                  <View testID="web-room-photos" style={{ gap: 10, marginTop: 8 }}>
                    <H3>Photos for each room (optional)</H3>
                    <RoomsEditor p={WEB_WHOLE_PALETTE} mode="photos" drafts={roomDrafts} onChange={setRoomDrafts} openRooms={openRoomsNow} listingPhotos={form.photos} testIDPrefix="web-room-photos" compact={narrow} />
                  </View>
                ) : null}
              </View>
            ) : null}

            {step === 5 ? (
              <View style={{ gap: 18 }}>
                <H3>Availability</H3>
                <View style={{ flexDirection: 'row', gap: 12 }}>
                  <Field label="Available from" containerStyle={{ flex: 1 }} hint="MM-DD-YYYY">
                    <View style={{ position: 'relative' }}>
                      <TextInput
                        value={form.availableDate}
                        onChangeText={(v) => set('availableDate', formatDateInput(v))}
                        placeholder="02-01-2026"
                        placeholderTextColor={C.ink4}
                        style={[s.input, { paddingRight: 44 }]}
                        keyboardType="numeric"
                        maxLength={10}
                      />
                      {Platform.OS === 'web' ? (
                        <>
                          {React.createElement('input', {
                            ref: (el: any) => { (availableDateInputRef as any).current = el; },
                            type: 'date',
                            value: toIsoDate(form.availableDate) || '',
                            onChange: (e: any) => {
                              const iso = e?.target?.value || '';
                              if (!iso) { set('availableDate', ''); return; }
                              const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
                              if (m) set('availableDate', `${m[2]}-${m[3]}-${m[1]}`);
                            },
                            style: { position: 'absolute', right: 36, top: 8, width: 1, height: 1, opacity: 0, pointerEvents: 'none', border: 0, padding: 0 },
                            tabIndex: -1,
                          })}
                          <Pressable
                            onPress={() => {
                              const el: any = (availableDateInputRef as any).current;
                              if (!el) return;
                              if (typeof el.showPicker === 'function') { try { el.showPicker(); return; } catch { /* fallthrough */ } }
                              el.focus?.();
                              el.click?.();
                            }}
                            style={{ position: 'absolute', right: 8, top: 0, bottom: 0, width: 32, alignItems: 'center', justifyContent: 'center' }}
                          >
                            <Feather name="calendar" size={18} color={C.ink3} />
                          </Pressable>
                        </>
                      ) : null}
                    </View>
                  </Field>
                  <Field label="Lease term" containerStyle={{ flex: 1 }}>
                    <View style={[s.optionRow, { marginTop: 2 }]} testID="web-lease-term-picker">
                      {LEASE_TERM_OPTIONS.map((opt) => {
                        const on = leaseTermForSave(form.leaseTerm) === opt.value;
                        return (
                          <Pressable key={opt.value} testID={'web-lease-term-' + opt.value} accessibilityRole="radio" accessibilityState={{ checked: on, selected: on }} onPress={() => set('leaseTerm', opt.value)} style={[s.optBtn, on && s.optBtnActive]}>
                            <Text style={{ fontSize: 14, color: on ? C.primaryDark : C.ink2, fontWeight: on ? '700' : '500' }}>{opt.label}</Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </Field>
                </View>
                {MATCHING_GAPS_ENABLED ? (
                  <View style={{ gap: 18 }} testID="web-listing-matching-gaps">
                    <LeaseTermsOfferedField mainTerm={leaseTermForSave(form.leaseTerm)} value={form.leaseTermsOffered}
                      onChange={(v) => set('leaseTermsOffered', v)}
                      colors={{ ink: C.ink, muted: C.ink3, primary: C.primary, line: C.line, bg: C.bg, onPrimary: C.onPrimary }} />
                    {!effHostLivesIn ? (
                      <IdealRenterPrefsFields value={form.idealRenterPrefs} onChange={(v) => set('idealRenterPrefs', v)}
                        colors={{ ink: C.ink, muted: C.ink3, primary: C.primary, line: C.line, bg: C.bg, onPrimary: C.onPrimary }} />
                    ) : null}
                  </View>
                ) : null}
              </View>
            ) : null}

            {step === 6 ? (
              <View style={{ gap: 18 }}>
                <H3>Review & publish</H3>
                <View style={s.reviewBlock}>
                  {form.photos.length > 0 ? (
                    <View style={s.reviewHero}>
                      <Image source={{ uri: form.photos[0] }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
                      {form.photos.length > 1 ? (
                        <View style={{ position: 'absolute', bottom: 12, right: 12, backgroundColor: 'rgba(0,0,0,0.6)', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 14 }}>
                          <Text style={{ color: '#fff', fontSize: 14, fontWeight: '600' }}>+{form.photos.length - 1} more</Text>
                        </View>
                      ) : null}
                    </View>
                  ) : (
                    <View style={[s.reviewHero, Platform.OS === 'web' ? ({ backgroundImage: 'linear-gradient(135deg, palette.coral, #FFA500)' } as any) : { backgroundColor: C.primary }]}>
                      <Feather name="home" size={56} color="#fff" />
                    </View>
                  )}
                  <View style={{ padding: 18 }}>
                    {form.title.trim() ? (
                      <Text testID="web-review-title" style={{ fontWeight: '800', color: C.ink, fontSize: 18, marginBottom: 4 }}>{form.title.trim()}</Text>
                    ) : null}
                    <Text style={{ fontWeight: '800', color: C.ink, fontSize: 20 }}>{usePerRoom && reviewRentRange ? reviewRentRange : `$${num(form.rent).toLocaleString()}/mo`}</Text>
                    {reviewRent ? <Text testID="web-review-rent-note" style={{ fontSize: 14, color: C.ink2, marginTop: 2 }}>{reviewRent}</Text> : null}
                    <Text style={{ fontSize: 14, color: C.ink3, marginTop: 4 }}>
                      {[form.address, form.neighborhood, form.city, form.state].filter(Boolean).join(' · ') || 'Address pending'}
                    </Text>
                    <Text style={{ fontSize: 14, color: C.ink3, marginTop: 6 }}>
                      {form.bedrooms || '?'}BR · {form.bathrooms || '?'}BA{form.sqft ? ` · ${form.sqft} sqft` : ''}{form.availableDate ? ` · Available ${form.availableDate}` : ''}
                    </Text>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 12 }}>
                      {form.amenities.slice(0, 6).map((a) => <Badge key={a} variant="neutral">{a}</Badge>)}
                    </View>
                  </View>
                </View>
                {askWhoLives && roomsSummary ? (
                  <View testID="web-review-rooms-summary" style={{ padding: 12, borderRadius: 16, borderWidth: 1, borderColor: roomsError ? C.error : C.line, gap: 4 }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                      <Text style={{ fontSize: 14, fontWeight: '700', color: C.ink }}>Who lives here now?</Text>
                      <Pressable onPress={() => editFromReview(2)} accessibilityRole="button" accessibilityLabel="Edit who lives here now">
                        <Text style={{ color: C.primary, fontSize: 14, fontWeight: '700' }}>Edit</Text>
                      </Pressable>
                    </View>
                    <Text style={{ fontSize: 14, color: C.ink2 }}>
                      {askHostLives ? `Do you live here? ${form.hostLivesInAnswered === true && form.hostLivesIn ? (form.hostLivesIn === 'yes' ? 'Yes' : 'No') : 'Not answered'} · ` : ''}{othersLiveHereLabel(effHostLivesIn, isProfessional)} {Math.max(0, Math.round(num(form.existingRoommates) || 0))}
                    </Text>
                    <Text style={{ fontSize: 14, fontWeight: '600', color: roomsError ? C.error : C.ink }}>{roomsSummary}</Text>
                    {roomsError ? <Text style={{ fontSize: 14, color: C.error }}>{roomsError}</Text> : null}
                  </View>
                ) : null}
                {usePerRoom ? (
                  <View testID="web-review-rooms" style={{ padding: 12, borderRadius: 16, borderWidth: 1, borderColor: C.line, gap: 4 }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                      <Text style={{ fontSize: 14, fontWeight: '700', color: C.ink }}>Rooms for rent</Text>
                      <Pressable onPress={() => editFromReview(2)} accessibilityRole="button" accessibilityLabel="Edit rooms for rent"><Text style={{ color: C.primary, fontSize: 14, fontWeight: '700' }}>Edit</Text></Pressable>
                    </View>
                    {roomDrafts.map((d, i) => (
                      <Text key={d.key} style={{ fontSize: 14, color: C.ink2 }}>
                        {d.label.trim() || 'Room ' + (i + 1)}: {d.rent ? '$' + d.rent.toLocaleString('en-US') + '/mo' : 'no rent yet'}{roomDateToIso(d.availableDate) ? ' · from ' + d.availableDate : ''}{d.privateBath ? ' · private bath' : ''}{d.status === 'rented' ? ' · rented' : ''}
                      </Text>
                    ))}
                  </View>
                ) : null}
                <View style={{ borderTopWidth: 1, borderTopColor: C.line, paddingTop: 12, gap: 8 }} testID="web-review-edit-links">
                  {STEPS.slice(0, REVIEW_STEP).map((label, i) => (
                    <Pressable
                      key={label}
                      onPress={() => editFromReview(i)}
                      accessibilityRole="button"
                      accessibilityLabel={`Edit ${label}`}
                      style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 8 }}
                    >
                      <Text style={{ color: C.ink, fontSize: 14, fontWeight: '600' }}>{label}</Text>
                      <Text style={{ color: C.primary, fontSize: 14, fontWeight: '700' }}>Edit</Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            ) : null}

            {isEdit && editingId && step === REVIEW_STEP ? <EditListingAreaSpotlight listingId={editingId} /> : null}
            {returnToReview && reviewNote && step !== REVIEW_STEP ? (
              <Text testID="web-review-return-note" style={{ color: C.ink2, marginTop: 16, fontSize: 14 }}>{reviewNote}</Text>
            ) : null}
            {error ? <Text style={{ color: C.error, marginTop: 16, fontSize: 14 }}>{error}</Text> : null}

            <View style={[s.footerRow, narrow && { flexWrap: 'wrap', gap: 10 }]}>
              <D3Button
                label="← Back"
                variant="outline"
                disabled={step === 0 && !returnToReview}
                testID="wizard-back-btn"
                onPress={() => {
                  if (returnToReview && step !== REVIEW_STEP) { backToReview(); return; }
                  setError(null);
                  setStep(Math.max(0, step - 1));
                }}
                style={step === 0 && !returnToReview ? { opacity: 0.45 } : undefined}
              />
              <D3Button
                label={
                  publishing
                    ? (isEdit ? 'Saving…' : 'Publishing…')
                    : step === STEPS.length - 1
                      ? (isEdit ? 'Save changes' : 'Publish listing')
                      : returnToReview
                        ? 'Save & return to review'
                        : 'Continue →'
                }
                onPress={onContinue}
                disabled={publishing || savingDraft}
                busy={publishing}
                testID="wizard-primary-btn"
                style={{ minHeight: 48, paddingHorizontal: 24 }}
              />
            </View>
            {publishing || savingDraft ? <View style={{ marginTop: 12, alignItems: 'center' }}><ActivityIndicator color={C.primary} /></View> : null}
          </Card>

          <View style={narrow ? { width: '100%', gap: 16 } : { width: 340, gap: 16 }}>
            <D3Card tint={narrow} testID="wizard-tips-card">
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 12 }}>
                <Feather name="info" size={14} color={C.primary} />
                <H3 style={{ marginVertical: 0 }}>Tips for this step</H3>
              </View>
              <Text style={{ fontSize: 14, color: C.ink2, lineHeight: 19 }}>
                {step === 0 ? 'Write a clear, specific title. Mention the neighborhood and a standout feature.' :
                 step === 2 ? 'Set a clear monthly rent and include whether utilities or fees are separate.' :
                 step === 1 ? 'Renters search by neighborhood. Make sure to pick the most accurate one — not just the nearest.' :
                 step === 3 ? 'List the amenities you actually have. Be honest — renters report mismatches.' :
                 step === 4 ? 'Use a bright, well-lit cover photo that shows the space clearly. A wide-angle shot helps.' :
                 step === 5 ? 'Keep your move-in date accurate so renters know when the space is actually available.' :
                 'Review every section before publishing. After publishing, you can customize Area Spotlight highlights.'}
              </Text>
            </D3Card>

            <D3Card testID="wizard-live-preview-card">
              <Text style={s.previewTitle}>Live preview</Text>
              <View style={s.previewPhotoBox}>
                {form.photos?.[0] ? (
                  <Image source={{ uri: form.photos[0] }} style={s.previewPhoto} resizeMode="cover" />
                ) : (
                  <View style={s.previewPhotoEmpty}>
                    <Feather name="image" size={24} color={B1.inkSecondary} />
                    <Text style={s.previewPhotoEmptyText}>Cover photo preview</Text>
                  </View>
                )}
              </View>
              <Text style={s.previewPrice}>
                {form.rent ? `${Number(String(form.rent).replace(/[^0-9]/g, '') || 0).toLocaleString()}/mo` : '$0/mo'}
              </Text>
              <Text style={s.previewHeading} numberOfLines={2}>
                {form.title?.trim() || 'Your listing title'}
              </Text>
              <Text style={s.previewMeta} numberOfLines={2}>
                {[form.neighborhood || form.city || 'NYC', form.roomType || 'Private room', form.availableDate ? `Available ${form.availableDate}` : null].filter(Boolean).join(' · ')}
              </Text>
            </D3Card>
          </View>
        </View>
      </ScrollView>
      {stateTermsModal}
    </HostShell>
  );
}

const Field = ({ label, hint, required, missing, children, containerStyle }: { label: string; hint?: string; required?: boolean; missing?: boolean; children: React.ReactNode; containerStyle?: any }) => (
  <View style={containerStyle}>
    <Text style={s.label}>
      {label}{required ? <Text style={{ color: C.error }}> *</Text> : null}
    </Text>
    {hint ? <Text style={s.hint}>{hint}</Text> : null}
    {children}
    {missing ? <Text style={{ color: C.error, fontSize: 14, marginTop: 4, fontWeight: '600' }}>Required</Text> : null}
  </View>
);

const s = StyleSheet.create({
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 },
  stepperRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 24, gap: 0 },
  stepItem: { flexDirection: 'row', alignItems: 'center', flex: 1 },
  stepDot: { width: 28, height: 28, borderRadius: 14, borderWidth: 2, borderColor: C.line, alignItems: 'center', justifyContent: 'center', backgroundColor: C.bg },
  stepLabel: { fontSize: 14, color: C.ink3, marginLeft: 8, fontWeight: '600' },
  stepLine: { flex: 1, height: 2, backgroundColor: C.line, marginHorizontal: 12 },
  bodyRow: { flexDirection: 'row', gap: 24, alignItems: 'flex-start' },
  label: { fontSize: 14, color: C.ink2, fontWeight: '700', marginBottom: 4 },
  hint: { fontSize: 14, color: C.ink3, marginBottom: 8 },
  input: { paddingHorizontal: 14, paddingVertical: 12, borderRadius: 10, borderWidth: 1, borderColor: C.line, backgroundColor: C.bg, fontSize: 16, color: C.ink, ...(({ outlineStyle: 'none' } as any)) },
  inputError: { borderColor: C.error, backgroundColor: 'rgba(239,68,68,0.04)' },
  optionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  optBtn: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 10, borderWidth: 1, borderColor: C.line, backgroundColor: C.bg },
  optBtnActive: { borderColor: C.primary, backgroundColor: C.primaryLight },
  optBtnText: { fontSize: 14, fontWeight: '600', color: C.ink2 },
  optBtnTextActive: { color: C.primaryDark },
  amenityGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  amenityChip: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 10, borderWidth: 1, borderColor: C.line, backgroundColor: C.bg, width: 'calc(33.333% - 7px)' as any },
  amenityChipActive: { borderColor: C.primary, backgroundColor: C.primaryLight },
  checkSm: { width: 16, height: 16, borderRadius: 4, borderWidth: 2, borderColor: C.line, alignItems: 'center', justifyContent: 'center' },
  mapPreview: { aspectRatio: 16 / 7, backgroundColor: C.bg2, borderRadius: R.md, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: C.line, borderStyle: 'dashed' as any },
  reviewBlock: { borderRadius: R.lg, overflow: 'hidden', borderWidth: 1, borderColor: C.line },
  reviewHero: { aspectRatio: 16 / 9, alignItems: 'center', justifyContent: 'center' },
  footerRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 28, paddingTop: 20, borderTopWidth: 1, borderTopColor: C.lineLight },
  uploadDrop: { borderWidth: 2, borderColor: C.line, borderStyle: 'dashed' as any, borderRadius: R.md, paddingVertical: 36, paddingHorizontal: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: C.bg2 },
  thumbGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  thumbWrap: { width: 'calc(25% - 9px)' as any, aspectRatio: 1, borderRadius: R.md, overflow: 'hidden', backgroundColor: C.bg2, position: 'relative' },
  thumb: { width: '100%', height: '100%' },
  coverBadge: { position: 'absolute', top: 8, left: 8, backgroundColor: C.primary, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6 },
  makeCoverBtn: { position: 'absolute', bottom: 8, left: 8, backgroundColor: 'rgba(0,0,0,0.65)', paddingHorizontal: 8, paddingVertical: 5, borderRadius: 6 },
  removeThumbBtn: { position: 'absolute', top: 6, right: 6, width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(17,17,17,0.76)', alignItems: 'center', justifyContent: 'center', zIndex: 10 },
  d3TopHeader: { marginBottom: 16 },
  d3H1: { fontSize: 26, lineHeight: 32, fontWeight: '800', color: B1.ink, letterSpacing: -0.4, fontFamily: B1.fontHeading },
  savedToastBar: { flexDirection: 'row', alignItems: 'center', backgroundColor: B1.ink, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 12, marginBottom: 16, alignSelf: 'flex-start' },
  savedToastText: { color: '#FFFFFF', fontSize: 14, fontWeight: '600', fontFamily: B1.fontBody },
  savedToastLink: { color: B1.coral, fontSize: 14, fontWeight: '700', fontFamily: B1.fontBody },
  progressCard: { marginBottom: 20, paddingVertical: 16, paddingHorizontal: 20, gap: 12 },
  progressHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  progressActionBtn: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 },
  progressActionText: { fontSize: 14, fontWeight: '600', color: B1.link, fontFamily: B1.fontBody },
  progressCenterLabel: { fontSize: 14, fontWeight: '700', color: B1.ink, textAlign: 'center', flex: 1, fontFamily: B1.fontBody },
  segmentedBars: { flexDirection: 'row', gap: 6 },
  segmentBar: { flex: 1, height: 4, borderRadius: 2 },
  previewTitle: { fontSize: 16, fontWeight: '700', color: B1.ink, marginBottom: 12, fontFamily: B1.fontHeading },
  previewPhotoBox: { aspectRatio: 16 / 10, borderRadius: 12, overflow: 'hidden', backgroundColor: B1.canvas, marginBottom: 12 },
  previewPhoto: { width: '100%', height: '100%' },
  previewPhotoEmpty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 6 },
  previewPhotoEmptyText: { fontSize: 14, color: B1.inkSecondary, fontFamily: B1.fontBody },
  previewPrice: { fontSize: 18, fontWeight: '800', color: B1.ink, fontFamily: B1.fontHeading },
  previewHeading: { fontSize: 15, fontWeight: '600', color: B1.ink, marginTop: 2, fontFamily: B1.fontBody },
  previewMeta: { fontSize: 14, color: B1.inkSecondary, marginTop: 4, fontFamily: B1.fontBody },
});
