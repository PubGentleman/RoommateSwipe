import { LiveInHostSharedHomePrefControl } from '../../components/SharedLivingGenderPrefControl';
import { LISTING_TYPE_ROOM_IN_HOST_HOME, LIVE_IN_ATTESTATION_VERSION } from '../../constants/sharedLivingGenderPref';
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { View, Text, TextInput, StyleSheet, Pressable, ScrollView, FlatList, ActivityIndicator, Animated, Dimensions, Platform, KeyboardAvoidingView } from 'react-native';
import { PrivateRNImage as Image } from '../../components/PrivateImage';
import { a11yState } from '../../utils/a11y';
import { palette } from '../../constants/tokens';
import { Feather } from '../../components/VectorIcons';
import WebCreateListingScreen from '../web/WebCreateListingScreen';
import { MoneyField } from '../../components/MoneyField';
import { DepositField } from '../../components/DepositField';
import { DepositValue, checkRent, checkDeposit, depositLabel, formatMoney } from '../../utils/money';
import { depositFieldsForSave, readListingDeposit } from '../../utils/listingDepositStorage';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { leaveListingWizardAfterPublish } from '../../utils/leaveListingWizard';
import { leaseTermForSave, leaseTermLabel, friendlyListingSaveError } from '../../utils/leaseTerm';
// Matching gaps (Dec 15 2026): lease terms offered + optional ideal-renter preferences (non-live-in only). Behind MATCHING_GAPS_ENABLED.
import IdealRenterPrefsFields, { LeaseTermsOfferedField, normalizeOfferedTerms } from '../../components/IdealRenterPrefsFields';
import { sanitizeIdealRenterPrefs, type IdealRenterPrefs } from '../../supabase/functions/_shared/matching/idealRenter';
import { MATCHING_GAPS_ENABLED } from '../../constants/matchingGapsFlags';
import { ThemedText } from '../../components/ThemedText';
import { useTheme } from '../../hooks/useTheme';
import { useAuth } from '../../contexts/AuthContext';
import { useConfirm } from '../../contexts/ConfirmContext';
import { checkVerificationGate } from '../../utils/verificationGating';
import { supabase } from '../../lib/supabase';
import { StorageService } from '../../utils/storage';
import { Property, HostSubscriptionData } from '../../types/models';
import { ListingLimitModal, OverageModal } from '../../components/ListingLimitModal';
import { US_STATES } from '../../utils/locationData';
import { Spacing, BorderRadius } from '../../constants/theme';
import { EditListingAreaSpotlight } from '../../components/listingDetail/EditListingAreaSpotlight';
import { createListing as createListingSupa, updateListing as updateListingSupa, getListing, deleteListing as deleteListingSupa, mapListingToProperty, getCompanyAgents, countActiveListings, countActiveListingsWithRetry } from '../../services/listingService';
import { DatePickerModal } from '../../components/DatePickerModal';
import { formatDate } from '../../utils/dateUtils';
import { geocodeAddress } from '../../utils/transitService';
import { fetchAreaInfo } from '../../services/neighborhoodService';
import { NEIGHBORHOOD_TRAINS, SUBWAY_LINE_COLORS } from '../../constants/transitData';
import { AppHeader } from '../../components/AppHeader';
import * as ImagePicker from 'expo-image-picker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Linking } from 'react-native';
import {
  backgroundCheckAllowed,
  findDiscriminatoryListingPhrases,
  FAIR_HOUSING_NOTICE,
  TENANT_HOST_235F_NOTICE,
  NOT_PUBLICLY_ASSISTED_ATTESTATION_TEXT,
  NOT_PUBLICLY_ASSISTED_ATTESTATION_VERSION,
} from '../../utils/matchingCore';

interface TransitStopDisplay {
  id: string;
  name: string;
  type: string;
  walkMinutes: number;
  distanceMi: number;
  lines: string[];
}

function cleanStationName(name: string): string {
  return name
    .replace(/\s*subway\s*station\s*/i, '')
    .replace(/\s*station\s*/i, '')
    .replace(/\s*entrance\s*/i, '')
    .replace(/\s+line$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractLinesFromName(name: string): string[] {
  const ALL_LINES = ['A','C','E','B','D','F','M','G','J','Z','L','N','Q','R','W','S','1','2','3','4','5','6','7'];
  const found: string[] = [];
  const lineMatch = name.match(/\b([A-Z0-9])\s*line\b/i);
  if (lineMatch && ALL_LINES.includes(lineMatch[1].toUpperCase())) {
    found.push(lineMatch[1].toUpperCase());
  }
  const tokens = name.split(/[\s\-\/,·]+/);
  for (const token of tokens) {
    const upper = token.toUpperCase().trim();
    if (upper.length === 1 && token.length === 1 && ALL_LINES.includes(upper) && !found.includes(upper)) {
      found.push(upper);
    }
  }
  return found;
}

const SubwayLineBadge = ({ line }: { line: string }) => {
  const color = SUBWAY_LINE_COLORS[line] || '#808183';
  const isLight = ['N', 'Q', 'R', 'W'].includes(line);
  return (
    <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: color, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ fontSize: 14, fontWeight: '800', color: isLight ? '#000000' : '#FFFFFF', textAlign: 'center' }}>{line}</Text>
    </View>
  );
};

type RouteParams = {
  CreateEditListing: { propertyId?: string };
};

import {
  getHostAmenities,
  AMENITY_CATEGORIES,
  AmenityCategory,
  normalizeLegacyAmenity,
} from '../../constants/amenities';
import {
  maxExistingRoommates,
  nextExistingRoommates,
  prevExistingRoommates,
  clampExistingRoommates,
  isAtExistingRoommatesCap,
  existingRoommatesCapHint,
} from '../../utils/listingOccupancy';
import LiveInHostAboutYou, { useLiveInAboutYou } from '../../components/LiveInHostAboutYou';
import { roomFlowSummary, roomFlowError, othersLiveHereLabel, rentLabelFor, reviewRentNote, openRoomsFor } from '../../utils/roomFlow';
import { ROOMS_FOR_RENT_ENABLED } from '../../constants/roomsForRentFlag';
import RoomsEditor from '../../components/rooms/RoomsEditor';
import { LIGHT as ROOMS_LIGHT, DARK as ROOMS_DARK, Chip as RoomsChip } from '../../components/wholeApartment/ui';
import { fetchListingRooms, saveListingRooms } from '../../services/listingRoomsService';
import { nycAddressError, isNycNominatimResult } from '../../utils/nycAddress';
import { loadWizardDraft, saveWizardDraft, clearWizardDraft } from '../../utils/wizardDraft';

const PHONE_LISTING_DRAFT = 'phone-listing';
import { type RoomDraft, ROOMS_EDITOR_MAX, resizeRoomDrafts, validateRoomDrafts, listingRentFromDrafts, cheapestDraftRent, roomToDraft, isoToRoomDateInput, roomsFirstOnSave } from '../../utils/roomsForRent';
import { HOST_LIVES_IN_REQUIRED_MESSAGE } from '../../utils/hostLivesInAnswer';
import { useStateTermsGate } from '../../hooks/useStateTermsGate';
import { SmartPricingCard } from '../../components/SmartPricingCard';

const NOMINATIM_BASE = 'https://nominatim.openstreetmap.org';

const BEDROOM_OPTIONS = [1, 2, 3, 4, 5, 6];
const BATHROOM_OPTIONS = [1, 2, 3, 4];

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const PHOTO_GRID_WIDTH = SCREEN_WIDTH - 40;
const PHOTO_COL_WIDTH = (PHOTO_GRID_WIDTH - 10) / 2;

export const CreateEditListingScreen = () => {
  if (Platform.OS === 'web') return <WebCreateListingScreen />;
  const navigation = useNavigation();
  const route = useRoute<RouteProp<RouteParams, 'CreateEditListing'>>();
  const { theme, isDark } = useTheme();
  const styles = createStyles(theme);
  const wiz = createWiz(theme);
  const autocompleteStyles = createAutocompleteStyles(theme);
  const { user, getHostPlan, canAddListing } = useAuth();
  const { ensureStateTerms, stateTermsModal } = useStateTermsGate(user?.role);
  const { confirm, alert: showAlert } = useConfirm();
  const insets = useSafeAreaInsets();
  const scrollRef = useRef<ScrollView>(null);
  const slideAnim = useRef(new Animated.Value(0)).current;

  const propertyId = route.params?.propertyId;
  const isEditing = !!propertyId;
  const [hostSub, setHostSub] = useState<HostSubscriptionData | null>(null);
  const [serverActiveCount, setServerActiveCount] = useState<number | null>(null);
  const [existingIsPaused, setExistingIsPaused] = useState(false);
  const [existingIsRented, setExistingIsRented] = useState(false);
  /** Per-state listing terms: was the edited listing published (is_active) and in which state when loaded. */
  const existingPublishedRef = useRef(false);
  const existingStateRef = useRef<string | null>(null);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState(2000);
  // Security deposit: No deposit / Deposit required (amount agreed later) / Set amount (max one month's rent).
  const [deposit, setDeposit] = useState<DepositValue>({ mode: null, amount: null });
  // Values loaded from the listing being edited, so unchanged legacy rents/deposits are kept as they are.
  const originalRentRef = useRef<number | null>(null);
  const originalDepositRef = useRef<DepositValue | null>(null);
  const [bedrooms, setBedrooms] = useState(1);
  const [bathrooms, setBathrooms] = useState(1);
  const [sqft, setSqft] = useState('');
  const [propertyType, setPropertyType] = useState<'lease' | 'sublet'>('lease');
  const [roomType, setRoomType] = useState<'room' | 'shared_room' | 'entire'>('entire');
  const [city, setCity] = useState('');
  const [state, setState] = useState('');
  const [neighborhood, setNeighborhood] = useState('');
  const [zipCode, setZipCode] = useState('');
  const [address, setAddress] = useState('');
  const [availableDate, setAvailableDate] = useState('');
  const [showAvailableDatePicker, setShowAvailableDatePicker] = useState(false);
  const [selectedAmenities, setSelectedAmenities] = useState<string[]>([]);
  const [expandedHostCategories, setExpandedHostCategories] = useState<Set<AmenityCategory>>(
    new Set(AMENITY_CATEGORIES.map(c => c.key))
  );
  const [houseRules, setHouseRules] = useState('');
  const [photos, setPhotos] = useState<string[]>([]);
  const [transitStops, setTransitStops] = useState<TransitStopDisplay[]>([]);
  const [transitOverrideText, setTransitOverrideText] = useState('');
  const [transitManualMode, setTransitManualMode] = useState(false);
  const [coordinates, setCoordinates] = useState<{ lat: number; lng: number } | null>(null);
  const [addressResults, setAddressResults] = useState<any[]>([]);
  const [addressLoading, setAddressLoading] = useState(false);
  const addressDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [cityResults, setCityResults] = useState<any[]>([]);
  const [cityLoading, setCityLoading] = useState(false);
  const cityDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [transitLoading, setTransitLoading] = useState(false);

  const fetchTransitForLocation = useCallback(async (lat: number, lng: number) => {
    setTransitLoading(true);
    try {
      const areaInfo = await fetchAreaInfo(lat, lng);
      if (areaInfo && areaInfo.transit && areaInfo.transit.length > 0) {
        const seen = new Map<string, typeof areaInfo.transit[0]>();
        for (const stop of areaInfo.transit) {
          const key = cleanStationName(stop.name).toLowerCase();
          if (!seen.has(key) || stop.distanceMi < (seen.get(key)?.distanceMi || Infinity)) {
            seen.set(key, stop);
          }
        }
        const uniqueStops = Array.from(seen.values())
          .sort((a, b) => a.distanceMi - b.distanceMi)
          .slice(0, 8);

        const neighborhoodLines = neighborhood ? (NEIGHBORHOOD_TRAINS[neighborhood] || []) : [];

        const displayStops: TransitStopDisplay[] = uniqueStops.map((stop, idx) => {
          const walkMin = Math.max(1, Math.round((stop.distanceMi || 0) * 20));
          let lines: string[] = [];
          if (stop.type === 'Subway' || stop.type === 'Train Station') {
            lines = extractLinesFromName(stop.name);
            if (lines.length === 0 && neighborhoodLines.length > 0) {
              lines = neighborhoodLines;
            }
          }
          return {
            id: `${idx}-${stop.name}`,
            name: cleanStationName(stop.name),
            type: stop.type,
            walkMinutes: walkMin,
            distanceMi: stop.distanceMi,
            lines,
          };
        });

        setTransitStops(displayStops);
        const textSummary = displayStops.map(s => {
          const lineStr = s.lines.length > 0 ? ` (${s.lines.join(', ')})` : '';
          return `${s.type}: ${s.name}${lineStr} — ${s.walkMinutes} min walk`;
        }).join('\n');
        setTransitOverrideText(textSummary);
      } else {
        setTransitStops([]);
        setTransitOverrideText('No major transit stations found nearby');
      }
    } catch (err) {
      console.warn('Transit auto-detect failed:', err);
    } finally {
      setTransitLoading(false);
    }
  }, [neighborhood]);

  const searchAddress = useCallback(async (text: string) => {
    if (text.length < 3) { setAddressResults([]); return; }
    setAddressLoading(true);
    try {
      const res = await fetch(
        `${NOMINATIM_BASE}/search?q=${encodeURIComponent(text)}&countrycodes=us&format=json&addressdetails=1&limit=15&zoom=18`,
        { headers: { 'User-Agent': 'RhomeApp/1.0' } }
      );
      if (res.ok) {
        const rows = await res.json();
        // rough-edges-1222: only NYC 5-borough suggestions (NJ / Long Island used to show and were refused on pick).
        setAddressResults(Array.isArray(rows) ? rows.filter(isNycNominatimResult).slice(0, 5) : []);
      }
    } catch { setAddressResults([]); }
    finally { setAddressLoading(false); }
  }, []);

  const handleAddressTextChange = useCallback((text: string) => {
    setAddress(text);
    setCoordinates(null);
    if (addressDebounceRef.current) clearTimeout(addressDebounceRef.current);
    addressDebounceRef.current = setTimeout(() => searchAddress(text), 350);
  }, [searchAddress]);

  const handleAddressSelect = useCallback((result: any) => {
    const addr = result.address || {};
    const displayParts = (result.display_name || '').split(',').map((s: string) => s.trim());
    console.log('Nominatim result:', JSON.stringify(result.address, null, 2));
    console.log('Display name:', result.display_name);

    const houseNumber = addr.house_number || '';
    const road = addr.road || '';
    const streetAddress = `${houseNumber} ${road}`.trim() || displayParts[0] || '';

    let cityName = '';
    if (addr.borough && addr.borough !== addr.city) {
      cityName = addr.borough;
    } else if (addr.suburb && addr.city && addr.suburb !== addr.city) {
      cityName = addr.suburb;
    } else if (addr.city) {
      cityName = addr.city;
    } else if (addr.town) {
      cityName = addr.town;
    } else if (addr.village) {
      cityName = addr.village;
    } else {
      cityName = displayParts[2] || displayParts[1] || '';
    }

    let neighborhoodName = '';
    if (addr.quarter) {
      neighborhoodName = addr.quarter;
    } else if (addr.neighbourhood) {
      neighborhoodName = addr.neighbourhood;
    } else if (addr.suburb && addr.suburb !== cityName) {
      neighborhoodName = addr.suburb;
    } else {
      const candidate = displayParts[1] || '';
      if (candidate && candidate !== cityName && !candidate.includes('County')) {
        neighborhoodName = candidate;
      }
    }

    const stateName = addr.state || '';
    let zip = addr.postcode || '';
    if (!zip) {
      const zipPart = displayParts.find((p: string) => /^\d{5}$/.test(p));
      if (zipPart) zip = zipPart;
    }

    if (streetAddress) setAddress(streetAddress);
    if (cityName) setCity(cityName);
    if (stateName) setState(stateName);
    if (neighborhoodName) setNeighborhood(neighborhoodName);
    if (zip) setZipCode(zip);

    if (result.lat && result.lon) {
      const lat = parseFloat(result.lat);
      const lng = parseFloat(result.lon);
      setCoordinates({ lat, lng });
      fetchTransitForLocation(lat, lng);
    }

    setAddressResults([]);
  }, [fetchTransitForLocation]);

  const searchCity = useCallback(async (text: string) => {
    if (text.length < 2) { setCityResults([]); return; }
    setCityLoading(true);
    try {
      const res = await fetch(
        `${NOMINATIM_BASE}/search?city=${encodeURIComponent(text)}&countrycodes=us&format=json&addressdetails=1&limit=5`,
        { headers: { 'User-Agent': 'RhomeApp/1.0' } }
      );
      if (res.ok) setCityResults(await res.json());
    } catch { setCityResults([]); }
    finally { setCityLoading(false); }
  }, []);

  const handleCityTextChange = useCallback((text: string) => {
    setCity(text);
    if (cityDebounceRef.current) clearTimeout(cityDebounceRef.current);
    cityDebounceRef.current = setTimeout(() => searchCity(text), 350);
  }, [searchCity]);

  const handleCitySelect = useCallback((result: any) => {
    const addr = result.address || {};
    const displayParts = (result.display_name || '').split(',').map((s: string) => s.trim());

    let cityName = '';
    if (addr.borough && addr.borough !== addr.city) {
      cityName = addr.borough;
    } else if (addr.suburb && addr.city && addr.suburb !== addr.city) {
      cityName = addr.suburb;
    } else if (addr.city) {
      cityName = addr.city;
    } else if (addr.town) {
      cityName = addr.town;
    } else {
      cityName = displayParts[0] || '';
    }

    const stateName = addr.state || '';
    const zip = addr.postcode || '';
    const neighborhoodName = addr.neighbourhood || (addr.suburb && addr.suburb !== cityName ? addr.suburb : '') || '';

    if (cityName) setCity(cityName);
    if (stateName) setState(stateName);
    if (zip) setZipCode(zip);
    if (neighborhoodName) setNeighborhood(neighborhoodName);
    if (result.lat && result.lon) setCoordinates({ lat: parseFloat(result.lat), lng: parseFloat(result.lon) });
    setCityResults([]);
  }, []);

  // Dec 24 2026: "Do you live here?" is a required Yes / No choice with no pre-selected default (null = unanswered).
  const [hostLivesInAnswer, setHostLivesIn] = useState<boolean | null>(null);
  // Entire Place never asks "Do you live here?" and is never live-in (matches web).
  const hostLivesIn = roomType !== 'entire' && hostLivesInAnswer === true;
  const [existingRoommatesCount, setExistingRoommatesCount] = useState(0);
  // Rooms for rent (draft 195, ROOMS_FOR_RENT_ENABLED): price each open room separately (same editor as the website).
  const [perRoom, setPerRoom] = useState(false);
  const [roomDrafts, setRoomDrafts] = useState<RoomDraft[]>([]);
  const [showRoomErrors, setShowRoomErrors] = useState(false);
  const loadedHadRoomsRef = useRef(false);
  // bugfix-batch-1222: rents of the room rows as saved on the server (for the deposit save order).
  const loadedRoomRentsRef = useRef<number[]>([]);
  const roomsSavedEarlyRef = useRef(false);
  const isRoomListing = roomType === 'room' || roomType === 'shared_room';
  const roomsProHost = user?.hostType === 'company' || user?.hostType === 'agent';
  const openRoomsNow = isRoomListing ? openRoomsFor({ bedrooms, hostLivesIn: roomsProHost ? false : hostLivesIn, existingRoommates: existingRoommatesCount }) : 0;
  const roomsEligible = ROOMS_FOR_RENT_ENABLED && isRoomListing && openRoomsNow >= 2 && openRoomsNow <= ROOMS_EDITOR_MAX;
  const usePerRoom = roomsEligible && perRoom;
  const roomDefaultDate = /^\d{4}-\d{2}-\d{2}/.test(availableDate) ? isoToRoomDateInput(availableDate) : '';
  const roomsCheck = usePerRoom ? validateRoomDrafts(roomDrafts, { openRooms: openRoomsNow, depositAmount: deposit.mode === 'amount' ? deposit.amount : null, listingPhotos: photos }) : null;
  useEffect(() => {
    if (!usePerRoom) return;
    setRoomDrafts((cur) => resizeRoomDrafts(cur, openRoomsNow, roomDefaultDate));
  }, [usePerRoom, openRoomsNow]);
  // listings.rent = total of the open rooms while rooms are priced one by one.
  useEffect(() => {
    if (!usePerRoom) return;
    const total = listingRentFromDrafts(roomDrafts);
    if (total && total !== price) setPrice(total);
  }, [usePerRoom, roomDrafts]);
  /** Saves (or clears) room rows after the listing saved. Returns an error message, or null. */
  const persistRooms = async (listingId: string | null | undefined): Promise<string | null> => {
    if (!ROOMS_FOR_RENT_ENABLED || !listingId) return null;
    if (roomsSavedEarlyRef.current) { roomsSavedEarlyRef.current = false; return null; }
    try {
      if (usePerRoom) { const saved = await saveListingRooms(listingId, roomDrafts); setRoomDrafts(saved.map(roomToDraft)); loadedHadRoomsRef.current = saved.length > 0; loadedRoomRentsRef.current = saved.map((r) => Number(r.rent)); }
      else if (loadedHadRoomsRef.current) { await saveListingRooms(listingId, []); loadedHadRoomsRef.current = false; loadedRoomRentsRef.current = []; }
      return null;
    } catch (e: any) {
      return 'Your listing saved, but the rooms did not: ' + (e?.message || 'please try again.') + ' Open the listing and save again.';
    }
  };
  /** bugfix-batch-1222: see roomsFirstOnSave. Saves the rooms before the listing when the deposit rises above the saved rooms. */
  const saveRoomsFirstIfNeeded = async (listingId: string | null | undefined): Promise<void> => {
    roomsSavedEarlyRef.current = false;
    if (!ROOMS_FOR_RENT_ENABLED || !listingId || !isEditing || !usePerRoom || !loadedRoomRentsRef.current.length) return;
    const savedDep = originalDepositRef.current;
    const first = roomsFirstOnSave({
      nextDepositMode: deposit.mode, nextDepositAmount: deposit.amount,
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

  /** Room checks for Next / Publish. Returns an error message, or null. */
  const roomsProblem = (): string | null => {
    if (!usePerRoom) return null;
    if (roomsCheck && !roomsCheck.ok) { setShowRoomErrors(true); return roomsCheck.message; }
    const dc = checkDeposit(deposit, cheapestDraftRent(roomDrafts), originalDepositRef.current);
    return dc.ok ? null : dc.message;
  };
  const [requiresBackgroundCheck, setRequiresBackgroundCheck] = useState(false);
  // R1: stored attestation that the unit is not publicly assisted.
  const [notPubliclyAssistedAttested, setNotPubliclyAssistedAttested] = useState(false);
  const [sharedHomePref, setSharedHomePref] = useState<string>('any');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [pendingPhotoUri, setPendingPhotoUri] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // Double-tap guard (a ref blocks a second tap before React re-renders) and 'already published' lock.
  const saveLockRef = useRef(false);
  const publishedRef = useRef(false);
  const [published, setPublished] = useState(false);
  const [assignedAgentId, setAssignedAgentId] = useState<string>('');
  const [companyAgents, setCompanyAgents] = useState<{ id: string; full_name: string }[]>([]);
  const [unitNumber, setUnitNumber] = useState('');
  const [leaseTerm, setLeaseTerm] = useState<'month_to_month' | '6_months' | '12_months' | '24_months'>('12_months');
  const [leaseTermsOffered, setLeaseTermsOffered] = useState<string[]>([]);
  const [idealRenterPrefs, setIdealRenterPrefs] = useState<IdealRenterPrefs>({});
  const [petPolicy, setPetPolicy] = useState<'no_pets' | 'cats_only' | 'dogs_only' | 'cats_and_dogs' | 'all_pets'>('no_pets');
  const [parkingType, setParkingType] = useState<'none' | 'street' | 'lot' | 'garage' | 'covered'>('none');
  const [mlsNumber, setMlsNumber] = useState('');
  const isCompanyHost = user?.hostType === 'company';
  const isAgent = user?.hostType === 'agent';
  const isProfessionalHost = isCompanyHost || isAgent;
  // Live-in host "About you" (LIVE_IN_HOST_MATCHING_ENABLED): a room in a unit the host lives in, individual hosts only.
  const liveInHost = hostLivesIn && !isProfessionalHost && (roomType === 'room' || roomType === 'shared_room');
  const aboutYou = useLiveInAboutYou(liveInHost);
  const [showLimitModal, setShowLimitModal] = useState(false);
  const [showOverageModal, setShowOverageModal] = useState(false);
  const [limitMessage, setLimitMessage] = useState('');
  const [overageMessage, setOverageMessage] = useState('');
  const [overageResolve, setOverageResolve] = useState<((v: boolean) => void) | null>(null);

  const [currentStep, setCurrentStep] = useState(0);
  // Set when a step is opened for editing from the Review step. While set, Next reads
  // "Save & return to review" and Back returns to Review.
  const [returnToReview, setReturnToReview] = useState(false);
  const [reviewReturnNote, setReviewReturnNote] = useState<string | null>(null);

  const steps = useMemo(() => {
    const base: { key: string; title: string; subtitle: string }[] = [
      { key: 'type', title: 'What type of listing is this?', subtitle: 'Tell us about the property type' },
      { key: 'location', title: 'Where is your property?', subtitle: 'This helps match you with nearby renters' },
      {
        key: 'details',
        title: 'Describe your place',
        subtitle: isProfessionalHost
          ? (isAgent ? 'Provide property details for prospective tenants' : 'Add property details to your portfolio listing')
          : 'Help renters understand what makes your place special',
      },
      { key: 'pricing', title: 'Set your price', subtitle: 'Price competitively to attract renters faster' },
    ];

    if (!isProfessionalHost) {
      base.push({ key: 'living', title: 'Who lives here now?', subtitle: 'This tells us how many rooms are open to rent' });
    }

    base.push(
      { key: 'photos', title: 'Add photos', subtitle: 'Clear photos help renters see the place. First photo is your cover.' },
      {
        key: 'amenities',
        title: 'Amenities & house rules',
        subtitle: isProfessionalHost ? 'Select property amenities and set policies' : 'Select what your place offers',
      },
    );

    if (isCompanyHost) {
      base.push({ key: 'agent', title: 'Assign an agent', subtitle: 'Select a team member to manage this listing' });
    }

    base.push({ key: 'review', title: 'Review your listing', subtitle: 'Make sure everything looks good before publishing' });

    return base;
  }, [isProfessionalHost, isCompanyHost, isAgent]);

  useEffect(() => {
    if (isEditing) {
      loadProperty();
    }
    if (user) {
      StorageService.getHostSubscription(user.id).then(sub => setHostSub(sub));
      // Real live-listing count from the server (the device counter in hostSub was never updated, so the cap never triggered).
      countActiveListings(user.id).then(setServerActiveCount);
      if (user.hostType === 'company') {
        getCompanyAgents(user.id).then(agents => setCompanyAgents(agents));
      }
    }
  }, [propertyId, user]);

  useEffect(() => {
    if (isProfessionalHost && !isEditing) {
      setHostLivesIn(false);
      setExistingRoommatesCount(0);
    }
  }, [isProfessionalHost, isEditing]);

  // rough-edges-1222: per-host draft for a NEW listing on the phone (same idea as the web listing draft, onboard-fix-1215).
  // Keyed by user id, so another account on the same phone never sees it. Not used when editing an existing listing.
  const phoneDraftRestoredRef = useRef(false);
  const phoneDraftSnapshot = () => ({
    title, description, price, deposit, bedrooms, bathrooms, sqft, propertyType, roomType,
    city, state, neighborhood, zipCode, address, availableDate, selectedAmenities, houseRules, photos,
    transitStops, transitOverrideText, transitManualMode, coordinates, hostLivesIn: hostLivesInAnswer, hostLivesInAnswered: hostLivesInAnswer !== null, existingRoommatesCount,
    requiresBackgroundCheck, notPubliclyAssistedAttested, assignedAgentId, unitNumber, leaseTerm,
    leaseTermsOffered, idealRenterPrefs, petPolicy, parkingType, mlsNumber,
    ...(ROOMS_FOR_RENT_ENABLED ? { roomDrafts, perRoom } : {}),
  });
  useEffect(() => {
    if (phoneDraftRestoredRef.current || isEditing) return;
    if (!user?.id) return;
    let cancelled = false;
    loadWizardDraft<any>(PHONE_LISTING_DRAFT, user.id, { version: 1, maxStep: 12 }).then((d) => {
      if (cancelled) return;
      const v: any = d?.data;
      if (v && typeof v === 'object') {
        if (typeof v.title === 'string') setTitle(v.title);
        if (typeof v.description === 'string') setDescription(v.description);
        if (typeof v.price === 'number') setPrice(v.price);
        if (v.deposit && typeof v.deposit === 'object') setDeposit(v.deposit);
        if (typeof v.bedrooms === 'number') setBedrooms(v.bedrooms);
        if (typeof v.bathrooms === 'number') setBathrooms(v.bathrooms);
        if (typeof v.sqft === 'string') setSqft(v.sqft);
        if (v.propertyType === 'lease' || v.propertyType === 'sublet') setPropertyType(v.propertyType);
        if (['room', 'shared_room', 'entire'].includes(v.roomType)) setRoomType(v.roomType);
        if (typeof v.city === 'string') setCity(v.city);
        if (typeof v.state === 'string') setState(v.state);
        if (typeof v.neighborhood === 'string') setNeighborhood(v.neighborhood);
        if (typeof v.zipCode === 'string') setZipCode(v.zipCode);
        if (typeof v.address === 'string') setAddress(v.address);
        if (typeof v.availableDate === 'string') setAvailableDate(v.availableDate);
        if (Array.isArray(v.selectedAmenities)) setSelectedAmenities(v.selectedAmenities);
        if (typeof v.houseRules === 'string') setHouseRules(v.houseRules);
        if (Array.isArray(v.photos)) setPhotos(v.photos.filter((p: any) => typeof p === 'string' && /^https?:/.test(p)));
        if (Array.isArray(v.transitStops)) setTransitStops(v.transitStops);
        if (typeof v.transitOverrideText === 'string') setTransitOverrideText(v.transitOverrideText);
        if (typeof v.transitManualMode === 'boolean') setTransitManualMode(v.transitManualMode);
        if (v.coordinates && typeof v.coordinates.lat === 'number') setCoordinates(v.coordinates);
        if (typeof v.hostLivesIn === 'boolean' && !isProfessionalHost && (v as any).hostLivesInAnswered === true) setHostLivesIn(v.hostLivesIn);
        if (typeof v.existingRoommatesCount === 'number' && !isProfessionalHost) setExistingRoommatesCount(v.existingRoommatesCount);
        if (typeof v.requiresBackgroundCheck === 'boolean') setRequiresBackgroundCheck(v.requiresBackgroundCheck);
        if (typeof v.notPubliclyAssistedAttested === 'boolean') setNotPubliclyAssistedAttested(v.notPubliclyAssistedAttested);
        if (typeof v.assignedAgentId === 'string') setAssignedAgentId(v.assignedAgentId);
        if (typeof v.unitNumber === 'string') setUnitNumber(v.unitNumber);
        if (typeof v.leaseTerm === 'string') setLeaseTerm(v.leaseTerm);
        if (Array.isArray(v.leaseTermsOffered)) setLeaseTermsOffered(v.leaseTermsOffered);
        if (v.idealRenterPrefs && typeof v.idealRenterPrefs === 'object') setIdealRenterPrefs(v.idealRenterPrefs);
        if (typeof v.petPolicy === 'string') setPetPolicy(v.petPolicy);
        if (typeof v.parkingType === 'string') setParkingType(v.parkingType);
        if (typeof v.mlsNumber === 'string') setMlsNumber(v.mlsNumber);
        if (ROOMS_FOR_RENT_ENABLED && Array.isArray(v.roomDrafts) && v.roomDrafts.length) { setRoomDrafts(v.roomDrafts); setPerRoom(!!v.perRoom); }
        if (d && typeof d.step === 'number') setCurrentStep(Math.max(0, d.step));
      }
      phoneDraftRestoredRef.current = true;
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isEditing, user?.id]);

  useEffect(() => {
    if (isEditing || !phoneDraftRestoredRef.current || !user?.id || publishedRef.current) return;
    const snap: any = phoneDraftSnapshot();
    // Nothing typed yet: don't store an empty draft.
    const touched = currentStep > 0 || !!title.trim() || !!address.trim() || !!description.trim() || photos.length > 0;
    const t = setTimeout(() => {
      if (publishedRef.current) return;
      if (touched) saveWizardDraft(PHONE_LISTING_DRAFT, user.id, currentStep, snap, 1);
    }, 400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentStep, title, description, price, deposit, bedrooms, bathrooms, sqft, propertyType, roomType, city, state, neighborhood, zipCode, address, availableDate, selectedAmenities, houseRules, photos, hostLivesIn, existingRoommatesCount, unitNumber, leaseTerm, petPolicy, parkingType, mlsNumber, isEditing, user?.id]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [currentStep]);

  const loadProperty = async () => {
    if (!propertyId) return;
    let prop: any = null;
    try {
      const supaListing = await getListing(propertyId);
      if (supaListing) {
        prop = mapListingToProperty(supaListing, user?.name);
      }
    } catch {
      const properties = await StorageService.getProperties();
      const found = properties.find(p => p.id === propertyId);
      if (found) {
        prop = found;
      }
    }
    if (!prop) return;

    if (prop.is_paused || prop.isPaused) setExistingIsPaused(true);
    if (prop.is_rented || prop.isRented || prop.rentedDate) setExistingIsRented(true);
    existingPublishedRef.current = (prop.is_active ?? prop.isActive) !== false && !(prop.is_archived || prop.isArchived);
    existingStateRef.current = prop.state ?? null;

    setTitle(prop.title);
    setDescription(prop.description);
    setPrice(prop.price || 2000); // keep the saved rent exactly (no rounding to old picker steps)
    if (ROOMS_FOR_RENT_ENABLED) {
      fetchListingRooms(propertyId).then((rs) => { if (rs.length) { loadedHadRoomsRef.current = true; loadedRoomRentsRef.current = rs.map((r) => Number(r.rent)); setRoomDrafts(rs.map(roomToDraft)); setPerRoom(true); } }).catch(() => {});
    }
    originalRentRef.current = prop.price || null;
    setBedrooms(prop.bedrooms);
    setBathrooms(prop.bathrooms);
    setSqft(prop.sqft.toString());
    setPropertyType(prop.propertyType);
    setRoomType(prop.roomType);
    setCity(prop.city);
    setState(prop.state);
    setNeighborhood(prop.neighborhood || '');
    setZipCode((prop as any).zip_code || '');
    setAddress(prop.address);
    setAvailableDate(prop.availableDate ? new Date(prop.availableDate).toISOString().split('T')[0] : '');
    setSelectedAmenities(
      (Array.isArray(prop.amenities) ? prop.amenities : [])
        .map((a: string) => normalizeLegacyAmenity(a))
        .filter(Boolean)
    );
    setPhotos(prop.photos);
    // Edit: load the saved answer. listings.host_lives_in is NOT NULL DEFAULT false, so a stored false
    // (saved "No" or a legacy default) loads as "No"; only a missing value (null/undefined) stays unanswered.
    {
      const savedLivesIn = (prop as any).hostLivesIn ?? (prop as any).host_lives_in;
      if (typeof savedLivesIn === 'boolean') setHostLivesIn(savedLivesIn);
    }
    if (prop.existing_roommates_count !== undefined) setExistingRoommatesCount(prop.existing_roommates_count);
    if (prop.existingRoommatesCount !== undefined) setExistingRoommatesCount(prop.existingRoommatesCount);
    if (prop.requires_background_check !== undefined) setRequiresBackgroundCheck(!!prop.requires_background_check);
    if ((prop as any).notPubliclyAssistedAttested !== undefined) setNotPubliclyAssistedAttested(!!(prop as any).notPubliclyAssistedAttested);
    setSharedHomePref(typeof (prop as any).sharedHomeGenderPref === 'string' && (prop as any).sharedHomeGenderPref ? (prop as any).sharedHomeGenderPref : 'any');
    if (prop.transitInfo?.stops && prop.transitInfo.stops.length > 0) {
      const stops: TransitStopDisplay[] = prop.transitInfo.stops.map((s: any, i: number) => ({
        id: `${i}-${s.name}`,
        name: s.name || '',
        type: s.type || 'Subway',
        walkMinutes: s.walkMinutes || 0,
        distanceMi: s.distanceMi || 0,
        lines: s.lines || [],
      }));
      setTransitStops(stops);
    }
    if (prop.transitInfo?.manualOverride) {
      setTransitOverrideText(prop.transitInfo.manualOverride);
      setTransitManualMode(true);
    }
    if (prop.coordinates) {
      setCoordinates(prop.coordinates);
    }
    if (prop.assigned_agent_id) {
      setAssignedAgentId(prop.assigned_agent_id);
    }
    if (prop.unit_number) setUnitNumber(prop.unit_number);
    // Legacy/free-text values are mapped to an allowed listings_lease_term_check value.
    if (prop.lease_term) setLeaseTerm(leaseTermForSave(prop.lease_term) as any);
    else if (prop.lease_term === null) setLeaseTerm('12_months');
    if (prop.pet_policy) setPetPolicy(prop.pet_policy);
    { const offered = prop.lease_terms_offered ?? prop.leaseTermsOffered; if (Array.isArray(offered)) setLeaseTermsOffered(offered); }
    { const prefs = prop.ideal_renter_prefs ?? prop.idealRenterPrefs; if (prefs) setIdealRenterPrefs(sanitizeIdealRenterPrefs(prefs)); }
    if (prop.parking_type) setParkingType(prop.parking_type);
    if (prop.mls_number) setMlsNumber(prop.mls_number);

    // Deposit: draft 186 columns when set, otherwise the legacy description lines. House rules split off too.
    const parts = readListingDeposit({ ...(prop as any), description: prop.description || '' });
    setDescription(parts.description);
    if (parts.houseRules) setHouseRules(parts.houseRules);
    setDeposit(parts.deposit);
    originalDepositRef.current = parts.deposit;
  };

  const toggleAmenity = (amenity: string) => {
    setSelectedAmenities(prev =>
      prev.includes(amenity)
        ? prev.filter(a => a !== amenity)
        : [...prev, amenity]
    );
  };

  const handleAddPhoto = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      await showAlert({ title: 'Permission Required', message: 'Please allow access to your photo library to upload listing photos.', variant: 'warning' });
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [4, 3],
      quality: 0.8,
    });

    if (result.canceled || !result.assets?.length) return;

    const asset = result.assets[0];
    if (!asset?.uri) return;
    setPendingPhotoUri(asset.uri);
    setUploadingPhoto(true);

    try {
      const { uploadListingPhoto } = await import('../../services/listingService');
      const uploadedUrl = await uploadListingPhoto(user!.id, asset.uri, asset.fileName || `photo_${Date.now()}.jpg`);
      setPhotos(prev => [...prev, uploadedUrl]);
    } catch (err: any) {
      // Phone check Dec 7 2026: a phone-only file:// path used to be saved into the listing, which nobody else can load.
      console.warn('Photo upload failed:', err);
      await showAlert({ title: 'Photo not uploaded', message: err?.message ? String(err.message) : 'Please try that photo again.', variant: 'warning' });
    } finally {
      setPendingPhotoUri(null);
      setUploadingPhoto(false);
    }
  };

  const handleRemovePhoto = (index: number) => {
    setPhotos(prev => prev.filter((_, i) => i !== index));
  };

  const handleSetCover = (index: number) => {
    if (index === 0) return;
    setPhotos(prev => {
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.unshift(moved);
      return next;
    });
  };

  const handleSave = async () => {
    // Ignore repeat taps while a publish is running, and any tap after it already published.
    if (saveLockRef.current || publishedRef.current) return;
    saveLockRef.current = true;
    try {
      await handleSaveInner();
    } finally {
      saveLockRef.current = false;
    }
  };

  const handleSaveInner = async () => {
    const verificationCheck = checkVerificationGate(user, 'create_listing');
    if (!verificationCheck.allowed) {
      await showAlert({
        title: 'Email Verification Required',
        message: 'Please verify your email to publish listings. This helps renters trust your listings.',
        variant: 'warning',
        confirmText: 'Resend Email',
        onConfirm: async () => {
          try {
            await supabase.auth.resend({ type: 'signup', email: user?.email ?? '' });
            await showAlert({ title: 'Sent', message: 'Verification email sent! Check your inbox.', variant: 'info' });
          } catch {}
        },
      });
      return;
    }
    if (!title.trim()) {
      await showAlert({ title: 'Required', message: 'Please enter a title', variant: 'warning' });
      return;
    }
    if (usePerRoom) {
      const rp = roomsProblem();
      if (rp) { await showAlert({ title: 'Rooms for rent', message: rp, variant: 'warning' }); return; }
    } else {
      const rc = checkRent(price, originalRentRef.current);
      if (!rc.ok) {
        await showAlert({ title: 'Required', message: rc.message || 'Please enter a valid price', variant: 'warning' });
        return;
      }
      const dc = checkDeposit(deposit, price, originalDepositRef.current);
      if (!dc.ok) {
        await showAlert({ title: 'Security deposit', message: dc.message || 'Please check the security deposit', variant: 'warning' });
        return;
      }
    }
    if (!city.trim()) {
      await showAlert({ title: 'Required', message: 'Please select a city', variant: 'warning' });
      return;
    }
    if (isCompanyHost && !assignedAgentId) {
      await showAlert({ title: 'Agent Required', message: 'Please assign an agent to this listing before publishing.', variant: 'warning' });
      return;
    }

    if (!isProfessionalHost && roomType !== 'entire' && hostLivesInAnswer === null) {
      await showAlert({ title: 'Required', message: HOST_LIVES_IN_REQUIRED_MESSAGE, variant: 'warning' });
      return;
    }

    const roomsAvailableCheck = bedrooms - (hostLivesIn ? 1 : 0) - existingRoommatesCount;
    if (roomsAvailableCheck < 1) {
      await showAlert({ title: 'No room to rent', message: roomFlowError({ bedrooms, hostLivesIn: isProfessionalHost ? false : hostLivesIn, existingRoommates: existingRoommatesCount }) || 'Your listing must have at least 1 room open for renters.', variant: 'warning' });
      return;
    }

    if (!isEditing) {
      // publish-plan-check: hostSub only says the locally stored plan finished loading (it always resolves to at
      // least the free plan), and the cap itself comes from canAddListing. So a missing hostSub no longer blocks;
      // the live count is retried before giving up.
      if (!hostSub && user?.id) {
        try { setHostSub(await StorageService.getHostSubscription(user.id)); }
        catch (e: any) { console.warn('[Publish] host plan reload failed, using free plan:', e?.message || e); }
      }
      const liveCount = user?.id ? await countActiveListingsWithRetry(user.id) : null;
      if (liveCount === null) {
        console.warn('[Publish] live listing count unavailable after retries; user', user?.id || '(none)');
        await showAlert({ title: 'Unable to verify plan', message: 'Please check your connection and try again in a moment.', variant: 'warning' });
        return;
      }
      setServerActiveCount(liveCount);
      const capResult = canAddListing(liveCount);
      if (!capResult.allowed) {
        setLimitMessage(capResult.reason || 'You have reached your listing limit.');
        setShowLimitModal(true);
        return;
      }
    }

    // R7: block protected-class phrases ("no Section 8", "no kids", "women only"…) in listing text.
    const flaggedPhrases = findDiscriminatoryListingPhrases(`${title}\n${description}\n${houseRules}`);
    if (flaggedPhrases.length > 0) {
      await showAlert({
        title: 'Please edit your listing',
        message: `Listings can't include phrases that limit who can apply based on a protected characteristic or source of income: ${flaggedPhrases.map(p => `"${p}"`).join(', ')}. Describe the space and house rules instead.`,
        variant: 'warning',
      });
      return;
    }

    // Per-state listing terms (draft 197). This screen publishes new listings, and saving an edited draft makes it active
    // (is_active: !(paused || rented)). Editing a listing that is already published is re-checked only if its state changed.
    {
      const willBeActive = isEditing ? !(existingIsPaused || existingIsRented) : true;
      const stateTermsOk = await ensureStateTerms({
        listingState: state,
        publishing: willBeActive,
        wasPublished: isEditing && existingPublishedRef.current,
        previousState: existingStateRef.current,
      }, () => handleSaveInner());
      if (!stateTermsOk) return;
    }
    setSaving(true);
    try {
      // Deposit goes to listings.deposit_mode/security_deposit once draft 186 is applied; until then it is
      // stored as marker lines in the description. legacy_description is the retry copy if the columns are missing.
      const depSave = await depositFieldsForSave(description, houseRules, deposit);
      const fullDescription = depSave.fields.description as string;

      let savedCoords: any = coordinates;
      if (!savedCoords) {
        try {
          savedCoords = await geocodeAddress(address.trim(), city.trim(), state.trim());
        } catch {}
      }

      let transitInfo: any;
      if (transitStops.length > 0) {
        transitInfo = {
          stops: transitStops.map(s => ({
            name: s.name,
            type: s.type,
            walkMinutes: s.walkMinutes,
            distanceMi: s.distanceMi,
            lines: s.lines,
          })),
          noTransitNearby: false,
          manualOverride: transitManualMode ? transitOverrideText.trim() : undefined,
          fetchedAt: new Date().toISOString(),
        };
      } else {
        transitInfo = {
          stops: [],
          noTransitNearby: !transitOverrideText.trim() || transitOverrideText === 'No major transit stations found nearby',
          manualOverride: transitOverrideText.trim() || undefined,
          fetchedAt: new Date().toISOString(),
        };
      }

      const today = new Date().toISOString().split('T')[0];
      const resolvedAvailableDate = availableDate && availableDate !== 'flexible'
        ? new Date(availableDate).toISOString()
        : new Date(today).toISOString();

      const supaData: any = {
        title: title.trim(),
        description: fullDescription,
        ...(depSave.usedColumns ? { deposit_mode: depSave.fields.deposit_mode, security_deposit: depSave.fields.security_deposit, legacy_description: depSave.legacyDescription } : {}),
        rent: price,
        bedrooms,
        bathrooms,
        host_lives_in: roomType !== 'entire' && hostLivesIn === true,
        existing_roommates_count: existingRoommatesCount,
        // R12: off for NYC until the Fair Chance (§8-107(5)(o)) process exists.
        requires_background_check: requiresBackgroundCheck && backgroundCheckAllowed({ city, state }),
        sqft: Number(sqft) || 0,
        property_type: propertyType,
        address: address.trim(),
        city: city.trim(),
        state: state.trim(),
        neighborhood: neighborhood.trim() || undefined,
        zip_code: zipCode.trim() || undefined,
        room_type: roomType,
        // The DB CHECK allows only 'room' | 'entire_apartment' ('shared_room' failed the save). listingService also derives it from room_type.
        listing_type: !isProfessionalHost && roomType !== 'entire' && hostLivesIn === true ? LISTING_TYPE_ROOM_IN_HOST_HOME : (roomType === 'entire' ? 'entire_apartment' : 'room'),
        live_in_attested: !isProfessionalHost && roomType !== 'entire' && hostLivesIn === true && notPubliclyAssistedAttested,
        live_in_attested_at: !isProfessionalHost && roomType !== 'entire' && hostLivesIn === true && notPubliclyAssistedAttested ? new Date().toISOString() : null,
        live_in_attestation_version: !isProfessionalHost && roomType !== 'entire' && hostLivesIn === true && notPubliclyAssistedAttested ? LIVE_IN_ATTESTATION_VERSION : null,
        not_publicly_assisted_attested_at: !isProfessionalHost && roomType !== 'entire' && hostLivesIn === true && notPubliclyAssistedAttested ? new Date().toISOString() : null,
        not_publicly_assisted_attestation_version: !isProfessionalHost && roomType !== 'entire' && hostLivesIn === true && notPubliclyAssistedAttested ? LIVE_IN_ATTESTATION_VERSION : null,
        preferred_tenant_gender: !isProfessionalHost && roomType !== 'entire' && hostLivesIn === true && notPubliclyAssistedAttested ? (sharedHomePref || 'any') : 'any',
        amenities: selectedAmenities,
        photos: photos,
        available_date: resolvedAvailableDate,
        is_active: isEditing ? !(existingIsPaused || existingIsRented) : true,
        is_paused: isEditing ? existingIsPaused : false,
        is_rented: isEditing ? existingIsRented : false,
        host_name: user?.name || '',
        host_profile_id: user?.id || '',
      };
      // Every host type saves the lease term (individual hosts pick it in the Living step).
      supaData.lease_term = leaseTermForSave(leaseTerm);
      if (isProfessionalHost) {
        supaData.host_lives_in = false;
        if (unitNumber.trim()) supaData.unit_number = unitNumber.trim();
        supaData.pet_policy = petPolicy;
        supaData.parking_type = parkingType;
      }
      if (isAgent && mlsNumber.trim()) {
        supaData.mls_number = mlsNumber.trim();
      }
      // Draft-193 columns (listingService strips them while MATCHING_GAPS_ENABLED is off).
      if (MATCHING_GAPS_ENABLED) {
        supaData.lease_terms_offered = normalizeOfferedTerms(leaseTermsOffered, leaseTermForSave(leaseTerm));
        supaData.ideal_renter_prefs = supaData.host_lives_in ? {} : sanitizeIdealRenterPrefs(idealRenterPrefs);
      }
      if (savedCoords) supaData.coordinates = savedCoords;
      if (transitInfo) supaData.transit_info = transitInfo;
      if (isCompanyHost && assignedAgentId) supaData.assigned_agent_id = assignedAgentId;

      let createdListingId: string | null = null;
      try {
        if (isEditing && propertyId) {
          await saveRoomsFirstIfNeeded(propertyId);
          await updateListingSupa(propertyId, supaData);
        } else {
          const created = await createListingSupa(user!.id, supaData);
          createdListingId = created?.id || null;
        }
        const roomsMsg = await persistRooms(isEditing ? propertyId : createdListingId);
        if (roomsMsg) await showAlert({ title: 'Rooms not saved', message: roomsMsg, variant: 'warning' });
      } catch (saveErr: any) {
        // Phone check Dec 7 2026: a failed server save used to be stored on this phone only and still said
        // "Listing Posted!", so renters never saw it. Tell the host the real reason and keep the form open.
        const reason = friendlyListingSaveError(saveErr) || (saveErr?.message ? String(saveErr.message) : 'The server did not accept the listing.');
        await showAlert({ title: isEditing ? 'Not saved' : 'Not posted', message: `${reason} Please check the details and try again.`, variant: 'warning' });
        return;
      }
      // The listing saved: now the live-in host's About you answers (their own profile). A failure here never undoes the listing.
      if (liveInHost && aboutYou.enabled && user?.id) {
        try { await aboutYou.save(user.id); } catch (e: any) {
          showAlert({ title: 'About you not saved', message: (e?.message || 'Please try again.') + ' Your listing was saved; you can update About you from Edit listing.', variant: 'warning' }).catch(() => {});
        }
      }
      if (!isEditing) {
        // The listing is live from here on. Nothing after the insert (navigation, the confirmation)
        // may turn this into an error or leave the host on Review.
        publishedRef.current = true;
        if (user?.id) clearWizardDraft(PHONE_LISTING_DRAFT, user.id);
        setPublished(true);
        setReturnToReview(false);
        setReviewReturnNote(null);
        if (existingRoommatesCount > 0 && createdListingId) {
          try {
            // replace: Back from the roommate setup must not return to the published Review step.
            (navigation as any).replace('InviteExistingRoommates', {
              listingId: createdListingId,
              count: existingRoommatesCount,
              listingAddress: address.trim(),
            });
          } catch {
            leaveListingWizardAfterPublish(navigation, { listingId: createdListingId });
          }
          showAlert({ title: 'Listing Posted!', message: 'Now let\'s set up profile links for your existing roommates.', variant: 'success' }).catch(() => {});
        } else {
          leaveListingWizardAfterPublish(navigation, { listingId: createdListingId });
          showAlert({ title: 'Listing Posted!', message: 'Your listing is now live. You can manage it from the Listings tab.', variant: 'success' }).catch(() => {});
        }
      } else {
        if (propertyId) {
          await StorageService.notifyPropertyEvent(
            propertyId,
            'property_update',
            'Listing Updated',
            `${title.trim()} has been updated with new details`,
          );
        }
        await showAlert({ title: 'Changes saved', message: 'Changes saved · View listing', variant: 'success' });
        navigation.goBack();
      }
    } catch (error) {
      if (publishedRef.current) {
        // Saved already; just make sure the host leaves Review.
        leaveListingWizardAfterPublish(navigation, {});
        return;
      }
      await showAlert({ title: 'Error', message: 'Failed to save listing', variant: 'warning' });
    } finally {
      setSaving(false);
    }
  };

  const executeDelete = async () => {
    if (!propertyId) return;
    // Delete on the server first; on failure tell the host and stay here (it used to swallow the error and go back).
    try {
      await deleteListingSupa(propertyId);
    } catch (e: any) {
      await showAlert({ title: 'Could not delete listing', message: e?.message || 'Please check your connection and try again.', variant: 'warning' });
      return;
    }
    await StorageService.notifyPropertyEvent(
      propertyId,
      'property_update',
      'Listing Removed',
      `${title.trim() || 'A listing'} is no longer available`,
    );
    await StorageService.deleteProperty(propertyId);
    navigation.goBack();
  };

  const handleDelete = async () => {
    const confirmed = await confirm({
      title: 'Delete Listing',
      message: 'Are you sure you want to delete this listing? This cannot be undone.',
      confirmText: 'Delete',
      variant: 'danger',
    });
    if (confirmed) {
      executeDelete();
    }
  };

  const goToStep = (stepKey: string) => {
    const idx = steps.findIndex(s => s.key === stepKey);
    if (idx !== -1) animateStep(idx);
  };

  const reviewIndex = () => steps.findIndex(s => s.key === 'review');

  /** Review step "Edit" links: open that step in return-to-review mode. */
  const editFromReview = (stepKey: string) => {
    const idx = steps.findIndex(s => s.key === stepKey);
    if (idx === -1 || idx === reviewIndex()) return;
    setReturnToReview(true);
    setReviewReturnNote(null);
    animateStep(idx);
  };

  const goBackToReview = () => {
    const ri = reviewIndex();
    setReturnToReview(false);
    setReviewReturnNote(null);
    if (ri !== -1) animateStep(ri);
  };

  /** First step after `fromIdx` (before Review) that fails validation, if any. */
  const firstInvalidLaterStep = async (fromIdx: number): Promise<number> => {
    const ri = reviewIndex();
    for (let i = fromIdx + 1; i < ri; i++) {
      const key = steps[i]?.key;
      if (!key) continue;
      if (key === 'location' && (!city.trim() || !address.trim())) return i;
      if (key === 'details' && !title.trim()) return i;
      if (key === 'pricing') {
        if (!checkRent(price, originalRentRef.current).ok || !checkDeposit(deposit, price, originalDepositRef.current).ok) return i;
        if (isProfessionalHost && (roomType === 'room' || roomType === 'shared_room') && bedrooms - existingRoommatesCount < 1) return i;
      }
      if (key === 'living' && bedrooms - (hostLivesIn ? 1 : 0) - existingRoommatesCount < 1) return i;
      if (key === 'agent' && !assignedAgentId) return i;
    }
    return -1;
  };

  const animateStep = (nextStep: number) => {
    const dir = nextStep > currentStep ? 1 : -1;
    slideAnim.setValue(dir * SCREEN_WIDTH * 0.25);
    setCurrentStep(nextStep);
    Animated.timing(slideAnim, {
      toValue: 0,
      duration: 200,
      useNativeDriver: true,
    }).start();
  };

  const validateStep = async (stepKey: string): Promise<boolean> => {
    switch (stepKey) {
      case 'type':
        return true;
      case 'location':
        if (!city.trim()) {
          await showAlert({ title: 'Required', message: 'Please enter a city', variant: 'warning' });
          return false;
        }
        if (!address.trim()) {
          await showAlert({ title: 'Required', message: 'Please enter an address', variant: 'warning' });
          return false;
        }
        {
          // fixes-1215b: NYC only (the server refuses other places too).
          const nycErr = nycAddressError({ city, state, zip: zipCode });
          if (nycErr) { await showAlert({ title: 'NYC only', message: nycErr, variant: 'warning' }); return false; }
        }
        return true;
      case 'details':
        if (!title.trim()) {
          await showAlert({ title: 'Required', message: 'Please enter a listing title', variant: 'warning' });
          return false;
        }
        return true;
      case 'pricing': {
        if (isProfessionalHost && usePerRoom) {
          const rp = roomsProblem();
          if (rp) { await showAlert({ title: 'Rooms for rent', message: rp, variant: 'warning' }); return false; }
        } else if (!usePerRoom) {
          const rc = checkRent(price, originalRentRef.current);
          const dc = checkDeposit(deposit, price, originalDepositRef.current);
          if (!rc.ok || !dc.ok) {
            await showAlert({ title: 'Required', message: (!rc.ok ? rc.message : dc.message) || 'Please set a valid rent price', variant: 'warning' });
            return false;
          }
        }
        if (isProfessionalHost && (roomType === 'room' || roomType === 'shared_room')) {
          const ra = bedrooms - existingRoommatesCount;
          if (ra < 1) {
            await showAlert({ title: 'No room to rent', message: roomFlowError({ bedrooms, hostLivesIn: false, existingRoommates: existingRoommatesCount }) || 'Must have at least 1 room open', variant: 'warning' });
            return false;
          }
        }
        return true;
      }
      case 'living': {
        if (roomType !== 'entire' && hostLivesInAnswer === null) {
          await showAlert({ title: 'Required', message: HOST_LIVES_IN_REQUIRED_MESSAGE, variant: 'warning' });
          return false;
        }
        const ra = bedrooms - (hostLivesIn ? 1 : 0) - existingRoommatesCount;
        if (ra < 1) {
          await showAlert({ title: 'No room to rent', message: roomFlowError({ bedrooms, hostLivesIn, existingRoommates: existingRoommatesCount }) || 'Must have at least 1 room open for renters', variant: 'warning' });
          return false;
        }
        {
          const rp = roomsProblem();
          if (rp) { await showAlert({ title: 'Rooms for rent', message: rp, variant: 'warning' }); return false; }
        }
        return true;
      }
      case 'agent':
        if (!assignedAgentId) {
          await showAlert({ title: 'Agent Required', message: 'Please select a team member to manage this listing', variant: 'warning' });
          return false;
        }
        return true;
      default:
        return true;
    }
  };

  const handleNext = async () => {
    const stepData = steps[currentStep];
    if (!stepData) return;

    if (stepData.key === 'review') {
      const result = validateAllForPublish();
      if (result.failedStep) {
        await showAlert({ title: 'Missing Info', message: result.message || 'Please complete all required fields', variant: 'warning' });
        // Fixing it from Review should bring the host straight back to Review.
        if (steps.some(st => st.key === result.failedStep)) {
          setReturnToReview(true);
          setReviewReturnNote(result.message || null);
        }
        goToStep(result.failedStep);
        return;
      }
      if (result.showLimit) return;
      handleSave();
      return;
    }

    const valid = await validateStep(stepData.key);
    if (!valid) return;

    if (stepData.key === 'photos' && photos.length === 0) {
      const wantToAdd = await confirm({
        title: 'No Photos Added',
        message: 'Photos help renters see the place. Add at least one?',
        confirmText: 'Add Photos',
      });
      if (wantToAdd) return;
    }

    if (returnToReview) {
      const bad = await firstInvalidLaterStep(currentStep);
      if (bad !== -1) {
        setReviewReturnNote(`Please check "${steps[bad].title}" too. Your earlier change affects it.`);
        animateStep(bad);
        return;
      }
      goBackToReview();
      return;
    }

    if (currentStep < steps.length - 1) {
      animateStep(currentStep + 1);
    }
  };

  const handleBack = () => {
    if (returnToReview && steps[currentStep]?.key !== 'review') {
      goBackToReview();
      return;
    }
    if (currentStep === 0) {
      navigation.goBack();
    } else {
      animateStep(currentStep - 1);
    }
  };

  const validateAllForPublish = (): { failedStep?: string; message?: string; showLimit?: boolean } => {
    if (!title.trim()) return { failedStep: 'details', message: 'Please enter a listing title' };
    {
      const rc = checkRent(price, originalRentRef.current);
      if (!rc.ok) return { failedStep: 'pricing', message: rc.message || 'Please set a valid rent price' };
      const dc = checkDeposit(deposit, price, originalDepositRef.current);
      if (!dc.ok) return { failedStep: 'pricing', message: dc.message || 'Please check the security deposit' };
    }
    if (!city.trim()) return { failedStep: 'location', message: 'Please enter a city' };
    { const nycErr = nycAddressError({ city, state, zip: zipCode }); if (nycErr) return { failedStep: 'location', message: nycErr }; }
    if (isCompanyHost && !assignedAgentId) return { failedStep: 'agent', message: 'Please assign an agent' };
    if (!isProfessionalHost && roomType !== 'entire' && hostLivesInAnswer === null) return { failedStep: 'living', message: HOST_LIVES_IN_REQUIRED_MESSAGE };
    const roomsAvail = bedrooms - (hostLivesIn ? 1 : 0) - existingRoommatesCount;
    if (roomsAvail < 1) return { failedStep: isProfessionalHost ? 'pricing' : 'living', message: roomFlowError({ bedrooms, hostLivesIn: isProfessionalHost ? false : hostLivesIn, existingRoommates: existingRoommatesCount }) || 'Must have at least 1 room open' };
    if (!isEditing) {
      // publish-plan-check: if the count has not loaded yet, let handleSaveInner re-check it with retries.
      if (serverActiveCount !== null) {
      const capResult = canAddListing(serverActiveCount);
      if (!capResult.allowed) {
        setLimitMessage(capResult.reason || 'You have reached your listing limit.');
        setShowLimitModal(true);
        return { showLimit: true };
      }
      }
    }
    return {};
  };

  const renderNumberSelector = (
    label: string,
    options: number[],
    value: number,
    onChange: (n: number) => void,
  ) => (
    <View style={styles.fieldContainer}>
      <Text style={styles.label}>{label}</Text>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {options.map(n => {
          const selected = n === value;
          return (
            <Pressable
              key={n}
              style={[
                styles.chip,
                selected ? styles.chipSelected : styles.chipUnselected,
                { width: 44, height: 44 },
              ]}
              onPress={() => onChange(n)}
            >
              <Text style={[styles.chipText, { color: selected ? '#fff' : theme.textFaint }]}>
                {n}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );

  const renderSelectionCard = (
    icon: string,
    label: string,
    description: string,
    selected: boolean,
    onPress: () => void,
  ) => (
    <Pressable
      style={[wiz.selectionCard, selected && wiz.selectionCardSelected]}
      onPress={onPress}
      accessibilityRole="radio" accessibilityLabel={label} accessibilityHint={description}
      {...a11yState({ checked: selected, selected })}
    >
      <View style={wiz.selectionCardIconWrap}>
        <Feather name={icon as any} size={24} color={selected ? palette.coral : theme.textFaint} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[wiz.selectionCardLabel, selected && { color: theme.text }]}>{label}</Text>
        <Text style={wiz.selectionCardDesc}>{description}</Text>
      </View>
      {selected ? <Feather name="check-circle" size={20} color={theme.primary} /> : null}
    </Pressable>
  );

  // Lease Term chips: professionals see them in Details, individual hosts in Living (individuals never saved lease_term before Dec 15 2026).
  const renderLeaseTermField = () => (
    <View style={styles.fieldContainer} testID="listing-lease-term">
      <Text style={styles.label}>Lease Term</Text>
      <View style={styles.chipRow}>
        {([
          { label: 'Month-to-Month', value: 'month_to_month' },
          { label: '6 Months', value: '6_months' },
          { label: '12 Months', value: '12_months' },
          { label: '24 Months', value: '24_months' },
        ] as const).map(opt => {
          const selected = leaseTerm === opt.value;
          return (
            <Pressable
              key={opt.value}
              style={[styles.chip, selected ? styles.chipSelected : styles.chipUnselected, { width: 'auto' as any, paddingHorizontal: 14, height: 38 }]}
              onPress={() => setLeaseTerm(opt.value)}
              accessibilityRole="radio" accessibilityLabel={opt.label} {...a11yState({ checked: selected, selected })} hitSlop={4}
            >
              <Text style={[styles.chipText, { color: selected ? '#fff' : theme.textSecondary, fontSize: 14 }]}>
                {opt.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );

  const renderStepper = (
    label: string,
    hint: string,
    value: number,
    onDecrement: () => void,
    onIncrement: () => void,
    limits?: { canDecrement: boolean; canIncrement: boolean; capHint?: string },
  ) => {
    const canDec = limits ? limits.canDecrement : true;
    const canInc = limits ? limits.canIncrement : true;
    return (
    <View style={styles.fieldContainer}>
      <Text style={styles.label}>{label}</Text>
      <Text style={wiz.hintText}>{hint}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 20, marginTop: 8 }}>
        <Pressable
          testID={`stepper-dec-${label}`}
          style={[styles.chip, styles.chipUnselected, { width: 44, height: 44 }, !canDec && { opacity: 0.35 }]}
          onPress={onDecrement}
          disabled={!canDec}
          accessibilityRole="button" accessibilityLabel={`Decrease ${label}`} {...a11yState({ disabled: !canDec })}
        >
          <Text style={[styles.chipText, { color: theme.textFaint }]}>-</Text>
        </Pressable>
        <Text style={{ fontSize: 22, fontWeight: '700', color: theme.text, minWidth: 30, textAlign: 'center' }}
          accessibilityLabel={`${label}: ${value}`} accessibilityLiveRegion="polite">
          {value}
        </Text>
        <Pressable
          testID={`stepper-inc-${label}`}
          style={[styles.chip, styles.chipUnselected, { width: 44, height: 44 }, !canInc && { opacity: 0.35 }]}
          onPress={onIncrement}
          disabled={!canInc}
          accessibilityRole="button" accessibilityLabel={`Increase ${label}`} {...a11yState({ disabled: !canInc })}
        >
          <Text style={[styles.chipText, { color: theme.textFaint }]}>+</Text>
        </Pressable>
      </View>
      {limits && !canInc && limits.capHint ? (
        <View testID={`stepper-cap-${label}`} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 6, marginTop: 10 }}>
          <View style={{ marginTop: 1 }}><Feather name="info" size={14} color={theme.textMuted} /></View>
          <Text style={{ flex: 1, color: theme.textMuted, fontSize: 14, lineHeight: 18 }} accessibilityLiveRegion="polite">
            {limits.capHint}
          </Text>
        </View>
      ) : null}
    </View>
  );
  };

  /** Live "who lives here" summary + inline no-open-room error (same formula as listings.rooms_available). */
  const renderRoomsAvailableIndicator = (professional = false) => {
    const input = { bedrooms, hostLivesIn: professional ? false : hostLivesIn, existingRoommates: existingRoommatesCount };
    const summary = roomFlowSummary(input);
    const err = roomFlowError(input);
    const rentNote = reviewRentNote(input, price, { entire: roomType === 'entire' });
    return (
      <View testID="rooms-summary" style={[wiz.roomsAvailPill, { alignItems: 'flex-start' }, err ? { backgroundColor: 'rgba(239,68,68,0.10)' } : null]} accessibilityLiveRegion="polite">
        <View style={{ marginTop: 1 }}><Feather name={err ? 'alert-circle' : 'users'} size={16} color={err ? '#ef4444' : theme.primary} /></View>
        <View style={{ flex: 1 }}>
          <Text style={[wiz.roomsAvailText, err ? { color: '#ef4444' } : null]}>{summary}</Text>
          {err ? <Text testID="rooms-error" style={{ fontSize: 14, lineHeight: 18, color: '#ef4444', marginTop: 2 }}>{err}</Text> : null}
          {!err && rentNote && price > 0 ? (
            <Text testID="rooms-rent-note" style={{ fontSize: 14, lineHeight: 18, color: theme.textMuted, marginTop: 2 }}>
              Rent {formatMoney(price)}/mo · {rentNote}
            </Text>
          ) : null}
        </View>
      </View>
    );
  };

  const renderTypeStep = () => (
    <View>
      <Text style={wiz.stepLabel}>Listing Type</Text>
      {renderSelectionCard('file-text', 'Lease', 'A standard lease agreement', propertyType === 'lease', () => setPropertyType('lease'))}
      {renderSelectionCard('clock', 'Sublet', 'Temporary sublease of an existing lease', propertyType === 'sublet', () => setPropertyType('sublet'))}

      <Text style={[wiz.stepLabel, { marginTop: 28 }]}>Room Type</Text>
      {renderSelectionCard('home', 'Entire Place', 'Renters get the whole apartment/house', roomType === 'entire', () => {
        setRoomType('entire');
        if (isProfessionalHost) setExistingRoommatesCount(0);
      })}
      {renderSelectionCard('user', 'Private Room', 'Renters get a private room in a shared space', roomType === 'room', () => setRoomType('room'))}
      {renderSelectionCard('users', 'Shared Room', 'Renters share a bedroom with another person', roomType === 'shared_room', () => setRoomType('shared_room'))}

    </View>
  );

  const renderLocationStep = () => (
    <View>
      <View style={[styles.fieldContainer, { zIndex: 1000, elevation: 1000 }]}>
        <Text style={styles.label}>Address</Text>
        <View>
          <TextInput
            style={styles.input}
            value={address}
            onChangeText={handleAddressTextChange}
            placeholder="Start typing your address..."
            placeholderTextColor={theme.textSecondary}
          />
          {addressLoading ? (
            <ActivityIndicator size="small" color={theme.primary} style={{ position: 'absolute', right: 16, top: 15 }} />
          ) : null}
          {addressResults.length > 0 ? (
            <View style={autocompleteStyles.dropdown}>
              <FlatList
                data={addressResults}
                keyExtractor={(item) => String(item.place_id)}
                keyboardShouldPersistTaps="handled"
                nestedScrollEnabled
                renderItem={({ item }) => (
                  <Pressable style={autocompleteStyles.row} onPress={() => handleAddressSelect(item)}>
                    <Text style={autocompleteStyles.rowText} numberOfLines={2}>{item.display_name}</Text>
                  </Pressable>
                )}
              />
            </View>
          ) : null}
        </View>
      </View>

      <View style={[styles.fieldContainer, { zIndex: 999, elevation: 999 }]}>
        <Text style={styles.label}>City</Text>
        <View>
          <TextInput
            style={styles.input}
            value={city}
            onChangeText={handleCityTextChange}
            placeholder="Type a city..."
            placeholderTextColor={theme.textSecondary}
          />
          {cityLoading ? (
            <ActivityIndicator size="small" color={theme.primary} style={{ position: 'absolute', right: 16, top: 15 }} />
          ) : null}
          {cityResults.length > 0 ? (
            <View style={autocompleteStyles.dropdown}>
              <FlatList
                data={cityResults}
                keyExtractor={(item) => String(item.place_id)}
                keyboardShouldPersistTaps="handled"
                nestedScrollEnabled
                renderItem={({ item }) => {
                  const addr = item.address || {};
                  const label = [addr.city || addr.town || addr.village || item.display_name.split(',')[0], addr.state].filter(Boolean).join(', ');
                  return (
                    <Pressable style={autocompleteStyles.row} onPress={() => handleCitySelect(item)}>
                      <Text style={autocompleteStyles.rowText} numberOfLines={1}>{label}</Text>
                    </Pressable>
                  );
                }}
              />
            </View>
          ) : null}
        </View>
      </View>

      <View style={styles.fieldContainer}>
        <Text style={styles.label}>State</Text>
        <TextInput
          style={styles.input}
          value={state}
          onChangeText={setState}
          placeholder="NY"
          placeholderTextColor={theme.textSecondary}
        />
      </View>

      <View style={styles.fieldContainer}>
        <Text style={styles.label}>Neighborhood</Text>
        <TextInput
          style={styles.input}
          value={neighborhood}
          onChangeText={setNeighborhood}
          placeholder="e.g. Williamsburg"
          placeholderTextColor={theme.textSecondary}
        />
      </View>

      <View style={styles.fieldContainer}>
        <Text style={styles.label}>Zip Code</Text>
        <TextInput
          style={styles.input}
          value={zipCode}
          onChangeText={(t) => setZipCode(t.replace(/[^0-9]/g, '').slice(0, 5))}
          placeholder="10001"
          placeholderTextColor={theme.textSecondary}
          keyboardType="numeric"
          maxLength={5}
        />
      </View>

      <View style={styles.fieldContainer}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text style={styles.label}>
            Transportation {transitLoading ? '' : '(optional)'}
          </Text>
          {transitStops.length > 0 && !transitLoading ? (
            <Pressable onPress={() => setTransitManualMode(!transitManualMode)} accessibilityRole="button" hitSlop={12}>
              <Text style={{ color: theme.primary, fontSize: 14, fontWeight: '600' }}>
                {transitManualMode ? 'Show detected' : 'Edit manually'}
              </Text>
            </Pressable>
          ) : null}
        </View>

        {transitLoading ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 }}>
            <ActivityIndicator size="small" color={theme.primary} />
            <Text style={{ color: theme.textSecondary, fontSize: 14 }}>Detecting nearby transit...</Text>
          </View>
        ) : transitManualMode ? (
          <>
            <Text style={wiz.hintText}>Type your own transit description.</Text>
            <TextInput
              style={[styles.input, styles.multilineInput, { minHeight: 80 }]}
              placeholder="e.g. Near L train at Bedford Ave, G at Nassau Ave"
              placeholderTextColor={theme.textSecondary}
              value={transitOverrideText}
              onChangeText={setTransitOverrideText}
              multiline
              numberOfLines={3}
              textAlignVertical="top"
            />
          </>
        ) : transitStops.length > 0 ? (
          <>
            <Text style={wiz.hintText}>Auto-detected from your address. Tap "Edit manually" to customize.</Text>
            <View style={{ gap: 8, marginTop: 8 }}>
              {transitStops.map((stop) => (
                <View
                  key={stop.id}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    backgroundColor: theme.card,
                    borderRadius: 12,
                    padding: 12,
                    borderWidth: 1,
                    borderColor: theme.borderSubtle,
                    gap: 10,
                  }}
                >
                  <View style={{
                    width: 32,
                    height: 32,
                    borderRadius: 8,
                    backgroundColor: stop.type === 'Subway' ? '#0039A615'
                      : stop.type === 'Bus Stop' ? '#FF631915'
                      : stop.type === 'Train Station' ? '#00933C15'
                      : '#80818315',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}>
                    <Feather
                      name={
                        stop.type === 'Subway' ? 'navigation'
                          : stop.type === 'Bus Stop' ? 'truck'
                          : stop.type === 'Train Station' ? 'navigation'
                          : 'map-pin'
                      }
                      size={14}
                      color={
                        stop.type === 'Subway' ? '#5b8cff'
                          : stop.type === 'Bus Stop' ? '#FF6319'
                          : stop.type === 'Train Station' ? '#00933C'
                          : '#808183'
                      }
                    />
                  </View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={{ color: theme.text, fontSize: 14, fontWeight: '600' }} numberOfLines={1}>
                      {stop.name}
                    </Text>
                    <Text style={{ color: theme.textFaint, fontSize: 14 }}>
                      {stop.walkMinutes} min walk · {stop.distanceMi.toFixed(2)} mi
                    </Text>
                  </View>
                  {stop.lines.length > 0 ? (
                    <View style={{ flexDirection: 'row', gap: 3, flexWrap: 'wrap', maxWidth: 110, justifyContent: 'flex-end' }}>
                      {stop.lines.slice(0, 5).map((line) => (
                        <SubwayLineBadge key={line} line={line} />
                      ))}
                      {stop.lines.length > 5 ? (
                        <Text style={{ color: theme.textFaint, fontSize: 14, alignSelf: 'center' }}>
                          +{stop.lines.length - 5}
                        </Text>
                      ) : null}
                    </View>
                  ) : null}
                </View>
              ))}
            </View>
          </>
        ) : (
          <>
            <Text style={wiz.hintText}>We auto-detect nearby transit from your address.</Text>
            <TextInput
              style={[styles.input, styles.multilineInput, { minHeight: 60 }]}
              placeholder="e.g. Near L train at Bedford Ave, 5 min walk to station"
              placeholderTextColor={theme.textSecondary}
              value={transitOverrideText}
              onChangeText={setTransitOverrideText}
              multiline
              numberOfLines={2}
              textAlignVertical="top"
            />
          </>
        )}
      </View>
    </View>
  );

  const renderDetailsStep = () => (
    <View>
      <View style={styles.fieldContainer}>
        <Text style={styles.label}>Title</Text>
        <TextInput
          style={styles.input}
          value={title}
          onChangeText={setTitle}
          placeholder={isProfessionalHost
            ? "e.g. Luxury 2BR at The Meridian, Unit 4B"
            : "e.g. Sunny 2BR in Williamsburg"
          }
          placeholderTextColor={theme.textSecondary}
        />
      </View>

      <View style={styles.fieldContainer}>
        <Text style={styles.label}>Description</Text>
        <TextInput
          style={[styles.input, styles.multilineInput]}
          value={description}
          onChangeText={setDescription}
          placeholder={isProfessionalHost
            ? "Property highlights, building amenities, recent upgrades, neighborhood features..."
            : "Describe your listing..."
          }
          placeholderTextColor={theme.textSecondary}
          multiline
          numberOfLines={4}
          textAlignVertical="top"
          maxLength={500}
        />
        <Text style={styles.charCount}>{description.length} / 500</Text>
      </View>

      <View style={styles.fieldContainer}>
        <Text style={styles.label}>Available Date</Text>
        <Pressable style={styles.datePickerButton} onPress={() => setShowAvailableDatePicker(true)} accessibilityRole="button" accessibilityLabel={availableDate ? `Available date: ${formatDate(availableDate)}. Change` : 'Select available date'}>
          <Feather name="calendar" size={18} color={theme.textFaint} style={{ marginRight: 10 }} />
          <Text style={{ color: availableDate ? '#fff' : theme.textFaint, fontSize: 15, flex: 1 }}>
            {availableDate ? formatDate(availableDate) : 'Select available date'}
          </Text>
          <Feather name="chevron-right" size={16} color={theme.textFaint} />
        </Pressable>
        <DatePickerModal
          visible={showAvailableDatePicker}
          onClose={() => setShowAvailableDatePicker(false)}
          onConfirm={(date) => setAvailableDate(date)}
          mode="availability"
          title="Select Available Date"
          showFlexible
          initialDate={availableDate || undefined}
        />
      </View>

      {isProfessionalHost ? (
        <>
          <View style={styles.fieldContainer}>
            <Text style={styles.label}>Unit / Suite #</Text>
            <TextInput
              style={styles.input}
              value={unitNumber}
              onChangeText={setUnitNumber}
              placeholder="e.g. Apt 4B, Suite 201"
              placeholderTextColor={theme.textSecondary}
            />
          </View>

          {renderLeaseTermField()}

          {MATCHING_GAPS_ENABLED ? (
            <View style={styles.fieldContainer}>
              <LeaseTermsOfferedField mainTerm={leaseTerm} value={leaseTermsOffered} onChange={setLeaseTermsOffered}
                colors={{ ink: theme.text, muted: theme.textSecondary, primary: palette.coral, onPrimary: '#FFFFFF', line: theme.surface2 ?? '#DDD', bg: 'transparent' }} />
            </View>
          ) : null}
          {MATCHING_GAPS_ENABLED ? (
            <View style={styles.fieldContainer}>
              <IdealRenterPrefsFields value={idealRenterPrefs} onChange={setIdealRenterPrefs}
                colors={{ ink: theme.text, muted: theme.textSecondary, primary: palette.coral, onPrimary: '#FFFFFF', line: theme.surface2 ?? '#DDD', bg: 'transparent' }} />
            </View>
          ) : null}

          {isAgent ? (
            <View style={styles.fieldContainer}>
              <Text style={styles.label}>MLS / Reference #</Text>
              <Text style={wiz.hintText}>Optional — for your internal tracking</Text>
              <TextInput
                style={styles.input}
                value={mlsNumber}
                onChangeText={setMlsNumber}
                placeholder="e.g. MLS-2024-12345"
                placeholderTextColor={theme.textSecondary}
              />
            </View>
          ) : null}
        </>
      ) : null}
    </View>
  );

  const renderPricingStep = () => {
    const rentCheck = checkRent(price, originalRentRef.current);
    // Rent label follows what matching does with the stored rent (total for the open rooms, split per room).
    const rentInfo = rentLabelFor(
      { bedrooms, hostLivesIn: isProfessionalHost ? false : hostLivesIn, existingRoommates: existingRoommatesCount },
      price || null,
      { entire: roomType === 'entire' },
    );
    return (
    <View>
      <View style={styles.fieldContainer}>
        <Text style={styles.label}>{rentInfo.label}</Text>
        <MoneyField
          testID="listing-rent"
          value={price || null}
          onChange={(n) => setPrice(n ?? 0)}
          editable={!usePerRoom}
          placeholder="1,850"
          suffix="/mo"
          accessibilityLabel={rentInfo.label}
          error={price && !rentCheck.ok && !usePerRoom ? rentCheck.message : null}
          hint={usePerRoom ? 'Total of the room prices you set under Rooms for rent. Renters see each room\'s own price.' : rentInfo.openRooms && rentInfo.openRooms > 1
            ? `Enter the total for all ${rentInfo.openRooms} open rooms ($200 to $50,000).`
            : rentInfo.openRooms === 1 ? 'Type the monthly rent for this room ($200 to $50,000).' : 'Type the exact monthly rent ($200 to $50,000).'}
        />
        {rentInfo.perRoomHint ? (
          <Text testID="rent-per-room" style={{ fontSize: 14, color: theme.text, fontWeight: '600', marginTop: 6 }}>{rentInfo.perRoomHint}</Text>
        ) : null}
      </View>

      <SmartPricingCard
        subject={{
          listingId: propertyId ?? null,
          neighborhood,
          city,
          zip: zipCode,
          roomType,
          bedrooms,
          openRooms: isRoomListing && !usePerRoom && rentInfo.openRooms && rentInfo.openRooms > 1 ? rentInfo.openRooms : 1,
          enteredPrice: usePerRoom ? null : price || null,
        }}
        rentEditable={!usePerRoom}
        onUse={(rent) => setPrice(rent)}
      />

      <View style={styles.fieldContainer}>
        <DepositField
          value={deposit}
          onChange={setDeposit}
          rent={usePerRoom ? cheapestDraftRent(roomDrafts) : price}
          original={originalDepositRef.current}
        />
      </View>

      <View style={styles.fieldContainer}>
        <Text style={styles.label}>Square Feet</Text>
        <TextInput
          style={styles.input}
          value={sqft}
          onChangeText={setSqft}
          placeholder="800"
          placeholderTextColor={theme.textSecondary}
          keyboardType="numeric"
        />
      </View>

      {renderNumberSelector('Bedrooms', BEDROOM_OPTIONS, bedrooms, (n) => {
        setBedrooms(n);
        setExistingRoommatesCount(prev => clampExistingRoommates(prev, n, hostLivesIn, isProfessionalHost));
      })}
      {renderNumberSelector('Bathrooms', BATHROOM_OPTIONS, bathrooms, setBathrooms)}

      {isProfessionalHost && (roomType === 'room' || roomType === 'shared_room') ? (
        <>
          <View style={wiz.divider}>
            <View style={wiz.dividerLine} />
            <Text style={wiz.dividerLabel}>Room Configuration</Text>
            <View style={wiz.dividerLine} />
          </View>
          {renderStepper(
            'People living here now',
            'How many people live here now?',
            existingRoommatesCount,
            () => setExistingRoommatesCount(prev => prevExistingRoommates(prev)),
            () => setExistingRoommatesCount(prev => nextExistingRoommates(prev, bedrooms, false, true)),
            {
              canDecrement: existingRoommatesCount > 0,
              canIncrement: !isAtExistingRoommatesCap(existingRoommatesCount, bedrooms, false, true),
              capHint: existingRoommatesCapHint(bedrooms, false, true, BEDROOM_OPTIONS[BEDROOM_OPTIONS.length - 1]),
            },
          )}
          {renderRoomsAvailableIndicator(true)}
        </>
      ) : null}
    </View>
    );
  };

  const showTenantHostNotice = propertyType === 'sublet' || roomType === 'room' || roomType === 'shared_room';
  const bgCheckAllowedHere = backgroundCheckAllowed({ city, state });

  const renderFairHousingNotice = () => (
    <View testID="fair-housing-notice" style={{ marginTop: 20, padding: 12, borderRadius: 10, backgroundColor: theme.borderSubtle }}>
      <Text style={{ color: theme.textMuted, fontSize: 14, lineHeight: 17 }}>{FAIR_HOUSING_NOTICE.text}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 6 }}>
        {FAIR_HOUSING_NOTICE.links.map(l => (
          <Pressable key={l.url} onPress={() => Linking.openURL(l.url)} accessibilityRole="link" accessibilityLabel={l.label} hitSlop={12}>
            <Text style={{ color: theme.primary, fontSize: 14, textDecorationLine: 'underline' }}>{l.label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );

  const renderLivingStep = () => (
    <View>
      {roomType !== 'entire' ? (
      <>
      <Text style={wiz.stepLabel}>Do you live here?</Text>
      <Text style={{ fontSize: 14, opacity: 0.7, marginBottom: 8 }}>Required. Choose Yes or No.</Text>
      <View accessibilityRole="radiogroup" accessibilityLabel="Do you live here?">
      {renderSelectionCard('check', 'Yes, I live here', 'I currently live in this space', hostLivesInAnswer === true, () => {
        setHostLivesIn(true);
        setExistingRoommatesCount(prev => clampExistingRoommates(prev, bedrooms, true));
      })}
      {renderSelectionCard('x', 'No, I don\'t live here', 'I don\'t live in this property', hostLivesInAnswer === false, () => {
        setHostLivesIn(false);
        setExistingRoommatesCount(prev => clampExistingRoommates(prev, bedrooms, false));
      })}
      </View>
      </>
      ) : null}

      <View style={{ height: 24 }} />
      {renderStepper(
        othersLiveHereLabel(hostLivesIn),
        hostLivesIn ? 'Only count people other than you.' : 'Count everyone who lives here now.',
        existingRoommatesCount,
        () => setExistingRoommatesCount(prev => prevExistingRoommates(prev)),
        () => setExistingRoommatesCount(prev => nextExistingRoommates(prev, bedrooms, hostLivesIn)),
        {
          canDecrement: existingRoommatesCount > 0,
          canIncrement: !isAtExistingRoommatesCap(existingRoommatesCount, bedrooms, hostLivesIn),
          capHint: existingRoommatesCapHint(bedrooms, hostLivesIn, false, BEDROOM_OPTIONS[BEDROOM_OPTIONS.length - 1]),
        },
      )}
      {renderRoomsAvailableIndicator()}

      <View style={{ height: 24 }} />
      {renderLeaseTermField()}

      {MATCHING_GAPS_ENABLED ? (
        <View style={{ marginTop: 24, gap: 20 }}>
          <LeaseTermsOfferedField mainTerm={leaseTerm} value={leaseTermsOffered} onChange={setLeaseTermsOffered}
            colors={{ ink: theme.text, muted: theme.textSecondary, primary: palette.coral, onPrimary: '#FFFFFF', line: theme.surface2 ?? '#DDD', bg: 'transparent' }} />
          {!hostLivesIn ? (
            <IdealRenterPrefsFields value={idealRenterPrefs} onChange={setIdealRenterPrefs}
              colors={{ ink: theme.text, muted: theme.textSecondary, primary: palette.coral, onPrimary: '#FFFFFF', line: theme.surface2 ?? '#DDD', bg: 'transparent' }} />
          ) : null}
        </View>
      ) : null}

      {showTenantHostNotice ? (
        <View testID="tenant-host-235f-notice" style={{ marginTop: 20, padding: 12, borderRadius: 10, borderWidth: 1, borderColor: theme.surface2 }}>
          <Text style={{ color: theme.textMuted, fontSize: 14, lineHeight: 17 }}>{TENANT_HOST_235F_NOTICE}</Text>
        </View>
      ) : null}

      {(roomType === 'room' || roomType === 'shared_room') && hostLivesIn && !isProfessionalHost ? (
        <View style={{ marginTop: 20 }}>
          <LiveInHostSharedHomePrefControl
            attested={notPubliclyAssistedAttested}
            onToggleAttested={(next) => {
              setNotPubliclyAssistedAttested(next);
              if (!next) setSharedHomePref('any');
            }}
            value={sharedHomePref}
            onChange={setSharedHomePref}
            userId={user?.id}
          />
        </View>
      ) : null}

      {liveInHost && aboutYou.enabled ? (
        <LiveInHostAboutYou value={aboutYou.answers} onChange={aboutYou.setAnswers} userId={user?.id ?? null} colors={{ ink: theme.text, muted: theme.textMuted, line: theme.surface2 }} />
      ) : null}

      {renderFairHousingNotice()}
    </View>
  );

  const renderPhotosStep = () => (
    <View>
      {photos.length > 0 || pendingPhotoUri ? (
        <View>
          <Pressable onPress={handleAddPhoto} disabled={uploadingPhoto || photos.length >= 8} style={{ marginBottom: 12 }} accessibilityRole="button" accessibilityLabel="Cover photo. Add another photo">
            <Image
              key={photos[0] || pendingPhotoUri || 'cover'}
              source={{ uri: photos[0] || pendingPhotoUri! }}
              style={[wiz.coverPhoto, { backgroundColor: theme.surface2 }]}
              resizeMode="cover"
              onError={(e) => console.warn('[CreateEditListing] cover photo failed to load:', e?.nativeEvent?.error)}
            />
            {uploadingPhoto && photos.length === 0 ? (
              <View style={[wiz.coverPhoto, { position: 'absolute', top: 0, left: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.35)' }]}>
                <ActivityIndicator size="large" color="#FFFFFF" />
              </View>
            ) : null}
            <View style={wiz.coverBadge}>
              <Text style={wiz.coverBadgeText}>Cover Photo</Text>
            </View>
            <Pressable
              style={wiz.photoRemoveBtn}
              onPress={() => handleRemovePhoto(0)}
              accessibilityRole="button" accessibilityLabel="Remove cover photo" hitSlop={15}
            >
              <Feather name="x" size={14} color={theme.text} />
            </Pressable>
          </Pressable>

          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {photos.slice(1).map((photo, idx) => {
              const actualIdx = idx + 1;
              return (
                <Pressable
                  key={actualIdx}
                  style={wiz.gridPhotoWrap}
                  onLongPress={() => handleSetCover(actualIdx)}
                >
                  <Image source={{ uri: photo }} style={wiz.gridPhoto} />
                  <Pressable
                    style={wiz.photoRemoveBtn}
                    onPress={() => handleRemovePhoto(actualIdx)}
                    accessibilityRole="button" accessibilityLabel={`Remove photo ${actualIdx + 1}`} hitSlop={15}
                  >
                    <Feather name="x" size={14} color={theme.text} />
                  </Pressable>
                </Pressable>
              );
            })}
            {photos.length < 8 ? (
              <Pressable
                style={[wiz.gridPhotoAdd, { opacity: uploadingPhoto ? 0.6 : 1 }]}
                onPress={handleAddPhoto}
                accessibilityRole="button" accessibilityLabel="Add photo"
                disabled={uploadingPhoto}
              >
                {uploadingPhoto ? (
                  <ActivityIndicator size="small" color={theme.primary} />
                ) : (
                  <>
                    <Feather name="camera" size={24} color={theme.textFaint} />
                    <Text style={{ color: theme.textFaint, fontSize: 14, marginTop: 4 }}>Add Photo</Text>
                  </>
                )}
              </Pressable>
            ) : null}
          </View>
        </View>
      ) : (
        <Pressable
          style={[wiz.emptyPhotoArea, { opacity: uploadingPhoto ? 0.6 : 1 }]}
          onPress={handleAddPhoto}
          accessibilityRole="button" accessibilityLabel="Add photos"
          disabled={uploadingPhoto}
        >
          {uploadingPhoto ? (
            <ActivityIndicator size="large" color={theme.primary} />
          ) : (
            <>
              <Feather name="camera" size={40} color={theme.textFaint} />
              <Text style={{ color: theme.textFaint, fontSize: 16, fontWeight: '600', marginTop: 12 }}>
                Add your first photo
              </Text>
              <Text style={{ color: theme.textFaint, fontSize: 14, marginTop: 4 }}>
                Tap to browse your photo library
              </Text>
            </>
          )}
        </Pressable>
      )}
      <Text style={{ color: theme.textFaint, fontSize: 14, marginTop: 12, textAlign: 'center' }}>
        Add up to 8 photos. Long-press a photo to set it as cover.
      </Text>
    </View>
  );

  const renderAmenitiesStep = () => (
    <View>
      {AMENITY_CATEGORIES.map(category => {
        const categoryAmenities = getHostAmenities().filter(a => a.category === category.key);
        if (categoryAmenities.length === 0) return null;
        const selectedCount = categoryAmenities.filter(a => selectedAmenities.includes(a.id)).length;
        const isExpanded = expandedHostCategories.has(category.key);

        return (
          <View key={category.key} style={{ marginBottom: 8 }}>
            <Pressable
              style={{
                flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
                paddingVertical: 10, paddingHorizontal: 4,
              }}
              onPress={() => {
                setExpandedHostCategories(prev => {
                  const next = new Set(prev);
                  if (next.has(category.key)) next.delete(category.key);
                  else next.add(category.key);
                  return next;
                });
              }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Feather name={category.icon} size={16} color={theme.textSecondary} />
                <Text style={{ fontSize: 14, fontWeight: '600', color: theme.text }}>{category.label}</Text>
                {selectedCount > 0 ? (
                  <View style={wiz.amenityBadge}>
                    <Text style={{ color: '#111111', fontSize: 14, fontWeight: '700' }}>{selectedCount}</Text>
                  </View>
                ) : null}
              </View>
              <Feather name={isExpanded ? 'chevron-up' : 'chevron-down'} size={16} color={theme.textSecondary} />
            </Pressable>

            {isExpanded ? (
              <View style={styles.chipRow}>
                {categoryAmenities.map(amenity => {
                  const selected = selectedAmenities.includes(amenity.id);
                  return (
                    <Pressable
                      key={amenity.id}
                      style={[styles.amenityChip, selected ? styles.amenityChipSelected : styles.amenityChipUnselected]}
                      onPress={() => toggleAmenity(amenity.id)}
                      accessibilityRole="checkbox" accessibilityLabel={amenity.label} {...a11yState({ checked: selected })}
                    >
                      <Feather name={amenity.icon} size={14} color={selected ? '#fff' : theme.textSecondary} style={{ marginRight: 4 }} />
                      <Text style={[styles.amenityChipText, { color: selected ? '#fff' : theme.textSecondary }]}>{amenity.label}</Text>
                    </Pressable>
                  );
                })}
              </View>
            ) : null}
          </View>
        );
      })}

      <View style={wiz.divider}>
        <View style={wiz.dividerLine} />
        <Text style={wiz.dividerLabel}>House Rules</Text>
        <View style={wiz.dividerLine} />
      </View>

      <View style={styles.fieldContainer}>
        <TextInput
          style={[styles.input, styles.multilineInput]}
          value={houseRules}
          onChangeText={setHouseRules}
          placeholder={isProfessionalHost
            ? "e.g. Building quiet hours 10pm-8am, no subletting, move-in deposit required..."
            : "e.g. No smoking, quiet hours after 10pm..."
          }
          placeholderTextColor={theme.textSecondary}
          multiline
          numberOfLines={3}
          textAlignVertical="top"
        />
      </View>

      {/* Legal (Nov 30 2026): "Require Background Check" removed — Rhome does not run background checks. */}
      {false ? (
      <View style={styles.fieldContainer}>
        <Text style={styles.label}>Require Background Check</Text>
        <Text style={[wiz.hintText, { marginBottom: 8 }]}>
          {bgCheckAllowedHere
            ? 'Only renters with a verified background check can apply'
            : 'Not available. Rhome only verifies identity ("ID verified (identity only)"); it does not run background checks.'}
        </Text>
        {bgCheckAllowedHere ? <View style={styles.toggleRow}>
          {[{ label: 'Yes', value: true, icon: 'shield' }, { label: 'No', value: false, icon: 'x' }].map(opt => {
            const selected = opt.value === requiresBackgroundCheck;
            return (
              <Pressable
                key={String(opt.value)}
                style={[styles.toggleButton, { backgroundColor: selected ? palette.greenText : 'transparent' }]}
                onPress={() => setRequiresBackgroundCheck(opt.value)}
                    accessibilityRole="radio" accessibilityLabel={String(opt.label)} {...a11yState({ checked: selected, selected })} hitSlop={4}
              >
                <Feather name={opt.icon as any} size={14} color={selected ? '#fff' : theme.textFaint} />
                <Text style={[styles.toggleText, { color: selected ? '#fff' : theme.textFaint, fontWeight: selected ? '700' : '500', marginLeft: 5 }]}>
                  {opt.label}
                </Text>
              </Pressable>
            );
          })}
        </View> : null}
      </View>
      ) : null}

      {isProfessionalHost ? (
        <>
          <View style={styles.fieldContainer}>
            <Text style={styles.label}>Pet Policy</Text>
            <View style={styles.chipRow}>
              {([
                { label: 'No Pets', value: 'no_pets', icon: 'x' },
                { label: 'Cats Only', value: 'cats_only', icon: 'heart' },
                { label: 'Dogs Only', value: 'dogs_only', icon: 'heart' },
                { label: 'Cats & Dogs', value: 'cats_and_dogs', icon: 'check' },
                { label: 'All Pets', value: 'all_pets', icon: 'check-circle' },
              ] as const).map(opt => {
                const selected = petPolicy === opt.value;
                return (
                  <Pressable
                    key={opt.value}
                    style={[styles.chip, selected ? styles.chipSelected : styles.chipUnselected, { width: 'auto' as any, paddingHorizontal: 14, height: 38 }]}
                    onPress={() => setPetPolicy(opt.value)}
                    accessibilityRole="radio" accessibilityLabel={opt.label} {...a11yState({ checked: selected, selected })} hitSlop={4}
                  >
                    <Feather name={opt.icon as any} size={12} color={selected ? '#fff' : theme.textFaint} style={{ marginRight: 4 }} />
                    <Text style={[styles.chipText, { color: selected ? '#fff' : theme.textSecondary, fontSize: 14 }]}>{opt.label}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={styles.fieldContainer}>
            <Text style={styles.label}>Parking</Text>
            <View style={styles.chipRow}>
              {([
                { label: 'None', value: 'none' },
                { label: 'Street', value: 'street' },
                { label: 'Lot', value: 'lot' },
                { label: 'Garage', value: 'garage' },
                { label: 'Covered', value: 'covered' },
              ] as const).map(opt => {
                const selected = parkingType === opt.value;
                return (
                  <Pressable
                    key={opt.value}
                    style={[styles.chip, selected ? styles.chipSelected : styles.chipUnselected, { width: 'auto' as any, paddingHorizontal: 14, height: 38 }]}
                    onPress={() => setParkingType(opt.value)}
                    accessibilityRole="radio" accessibilityLabel={opt.label} {...a11yState({ checked: selected, selected })} hitSlop={4}
                  >
                    <Text style={[styles.chipText, { color: selected ? '#fff' : theme.textSecondary, fontSize: 14 }]}>{opt.label}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </>
      ) : null}
    </View>
  );

  const renderAgentStep = () => (
    <View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 16 }}>
        <Feather name="users" size={18} color={theme.primary} />
        <Text style={{ color: theme.error, fontSize: 14, fontWeight: '600' }}>Required</Text>
      </View>
      {companyAgents.length === 0 ? (
        <View style={{ backgroundColor: 'rgba(245,158,11,0.1)', padding: 16, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(245,158,11,0.2)' }}>
          <Text style={{ color: '#F59E0B', fontSize: 14, lineHeight: 20 }}>
            No team members found. Add agents in Team Management first.
          </Text>
        </View>
      ) : (
        <View style={{ gap: 8 }}>
          {companyAgents.map(agent => {
            const selected = assignedAgentId === agent.id;
            return (
              <Pressable
                key={agent.id}
                style={[wiz.selectionCard, selected && wiz.selectionCardSelected, { height: 'auto' as any, minHeight: 64 }]}
                onPress={() => setAssignedAgentId(selected ? '' : agent.id)}
                accessibilityRole="radio" accessibilityLabel={`Assign agent ${agent.full_name || ''}`.trim()} {...a11yState({ checked: selected, selected })}
              >
                <View style={{
                  width: 40, height: 40, borderRadius: 20,
                  backgroundColor: selected ? '#FF5A4A' : theme.surface3,
                  alignItems: 'center', justifyContent: 'center',
                }}>
                  <Feather name={selected ? 'check' : 'user'} size={18} color={selected ? '#111111' : theme.textFaint} />
                </View>
                <Text style={{ color: selected ? '#fff' : theme.textMuted, fontSize: 15, fontWeight: selected ? '600' : '400', flex: 1 }}>
                  {agent.full_name}
                </Text>
                {selected ? <Feather name="check-circle" size={20} color={theme.info} /> : null}
              </Pressable>
            );
          })}
        </View>
      )}
    </View>
  );

  const allAmenities = getHostAmenities();
  const getAmenityLabel = (id: string) => allAmenities.find(a => a.id === id)?.label || id.replace(/_/g, ' ');

  const renderReviewSection = (sectionTitle: string, stepKey: string, lines: string[]) => (
    <View style={wiz.reviewSection}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
        <Text style={wiz.reviewSectionTitle}>{sectionTitle}</Text>
        <Pressable onPress={() => editFromReview(stepKey)} accessibilityRole="button" accessibilityLabel={`Edit ${sectionTitle}`} hitSlop={12}>
          <Text style={wiz.reviewEditLink}>Edit</Text>
        </Pressable>
      </View>
      {lines.filter((line) => !!line).map((line, i) => (
        <Text key={i} style={wiz.reviewSectionText}>{line}</Text>
      ))}
    </View>
  );

  const renderReviewStep = () => {
    return (
      <View>
        <View style={wiz.reviewCard}>
          {photos.length > 0 ? (
            <Image source={{ uri: photos[0] }} style={wiz.reviewCoverPhoto} />
          ) : (
            <View style={wiz.reviewCoverPlaceholder}>
              <Feather name="image" size={40} color={theme.textFaint} />
              <Text style={{ color: theme.textFaint, fontSize: 14, marginTop: 8 }}>No cover photo</Text>
            </View>
          )}
          <View style={{ padding: 16 }}>
            <Text style={wiz.reviewTitle}>{title || 'Untitled Listing'}</Text>
            <Text style={wiz.reviewPrice}>{formatMoney(price)}/mo</Text>
            <Text style={wiz.reviewLocation}>
              {[neighborhood, city, state].filter(Boolean).join(', ') || 'No location set'}
            </Text>
            <View style={wiz.reviewDetailsRow}>
              <Text style={wiz.reviewDetail}>{bedrooms} bd</Text>
              <Text style={wiz.reviewDot}>{'\u00B7'}</Text>
              <Text style={wiz.reviewDetail}>{bathrooms} ba</Text>
              {sqft ? (
                <>
                  <Text style={wiz.reviewDot}>{'\u00B7'}</Text>
                  <Text style={wiz.reviewDetail}>{sqft} sqft</Text>
                </>
              ) : null}
              <Text style={wiz.reviewDot}>{'\u00B7'}</Text>
              <Text style={wiz.reviewDetail}>{roomType === 'entire' ? 'Entire' : roomType === 'shared_room' ? 'Shared Room' : 'Private Room'}</Text>
            </View>
            {selectedAmenities.length > 0 ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 12 }}>
                {selectedAmenities.slice(0, 6).map(a => (
                  <View key={a} style={wiz.reviewAmenityChip}>
                    <Text style={wiz.reviewAmenityText}>{getAmenityLabel(a)}</Text>
                  </View>
                ))}
                {selectedAmenities.length > 6 ? (
                  <View style={wiz.reviewAmenityChip}>
                    <Text style={wiz.reviewAmenityText}>+{selectedAmenities.length - 6} more</Text>
                  </View>
                ) : null}
              </View>
            ) : null}
          </View>
        </View>

        {renderReviewSection('Property Type', 'type', [
          `${propertyType === 'lease' ? 'Lease' : 'Sublet'} \u00B7 ${roomType === 'entire' ? 'Entire Place' : roomType === 'shared_room' ? 'Shared Room' : 'Private Room'}`,
        ])}
        {renderReviewSection('Location', 'location', [
          address || 'No address',
          [city, state, zipCode].filter(Boolean).join(', '),
          neighborhood ? `Neighborhood: ${neighborhood}` : '',
        ].filter(Boolean))}
        {renderReviewSection('Details', 'details', [
          title || 'No title set',
          description ? (description.length > 80 ? `${description.substring(0, 80)}...` : description) : 'No description',
          availableDate ? `Available: ${formatDate(availableDate)}` : 'Available: Immediately',
        ])}
        {renderReviewSection('Pricing', 'pricing', [
          `Rent: ${formatMoney(price)}/mo`,
          reviewRentNote({ bedrooms, hostLivesIn: isProfessionalHost ? false : hostLivesIn, existingRoommates: existingRoommatesCount }, price, { entire: roomType === 'entire' }) ?? '',
          depositLabel(deposit) ?? 'Deposit: not set',
          `${bedrooms} bed \u00B7 ${bathrooms} bath${sqft ? ` \u00B7 ${sqft} sqft` : ''}`,
        ])}
        {!isProfessionalHost ? renderReviewSection('Who lives here now?', 'living', [
          ...(roomType !== 'entire' ? [`Do you live here? ${hostLivesInAnswer === null ? 'Not answered' : hostLivesIn ? 'Yes' : 'No'}`] : []),
          `${othersLiveHereLabel(hostLivesIn)} ${existingRoommatesCount}`,
          roomFlowSummary({ bedrooms, hostLivesIn, existingRoommates: existingRoommatesCount }) ?? '',
          roomFlowError({ bedrooms, hostLivesIn, existingRoommates: existingRoommatesCount }) ?? '',
          `Lease term: ${leaseTermLabel(leaseTerm)}`,
        ]) : null}
        {isProfessionalHost && (roomType === 'room' || roomType === 'shared_room') ? renderReviewSection('Who lives here now?', 'pricing', [
          `People living here now: ${existingRoommatesCount}`,
          roomFlowSummary({ bedrooms, hostLivesIn: false, existingRoommates: existingRoommatesCount }) ?? '',
          roomFlowError({ bedrooms, hostLivesIn: false, existingRoommates: existingRoommatesCount }) ?? '',
        ]) : null}
        {renderReviewSection('Photos', 'photos', [
          `${photos.length} photo${photos.length !== 1 ? 's' : ''} uploaded`,
        ])}
        {renderReviewSection('Amenities & Rules', 'amenities', [
          `${selectedAmenities.length} amenities selected`,
          houseRules ? (houseRules.length > 60 ? `Rules: ${houseRules.substring(0, 60)}...` : `Rules: ${houseRules}`) : 'No house rules set',
        ])}
        {isCompanyHost ? renderReviewSection('Assigned Agent', 'agent', [
          assignedAgentId
            ? companyAgents.find(a => a.id === assignedAgentId)?.full_name || 'Selected'
            : 'Not assigned',
        ]) : null}

        {isEditing && propertyId ? <EditListingAreaSpotlight listingId={propertyId} isDark={isDark} /> : null}

        {isEditing ? (
          <Pressable style={wiz.deleteBtn} onPress={handleDelete} accessibilityRole="button" accessibilityLabel="Delete listing">
            <Feather name="trash-2" size={14} color={theme.error} />
            <Text style={{ color: theme.error, fontSize: 14, fontWeight: '500' }}>Delete listing</Text>
          </Pressable>
        ) : null}
      </View>
    );
  };

  const roomsPalette = isDark ? ROOMS_DARK : ROOMS_LIGHT;
  const renderRoomsForRent = () => {
    if (!roomsEligible) return null;
    return (
      <View testID="rooms-for-rent" style={{ marginTop: 16, gap: 12, padding: 14, borderRadius: 12, borderWidth: 1, borderColor: theme.border }}>
        <Text style={{ fontSize: 16, fontWeight: '800', color: theme.text }}>Rooms for rent</Text>
        <Text style={{ fontSize: 14, color: theme.textSecondary }}>One listing for the apartment. Give each of the {openRoomsNow} open rooms its own price and date if they differ.</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <RoomsChip p={roomsPalette} label="One price" on={!perRoom} onPress={() => { setPerRoom(false); setShowRoomErrors(false); }} testID="rooms-mode-single" />
          <RoomsChip p={roomsPalette} label="A price for each room" on={perRoom} onPress={() => { setPerRoom(true); setRoomDrafts((cur) => resizeRoomDrafts(cur, openRoomsNow, roomDefaultDate)); }} testID="rooms-mode-per-room" />
        </View>
        {perRoom ? (
          <RoomsEditor p={roomsPalette} drafts={roomDrafts} onChange={setRoomDrafts} openRooms={openRoomsNow} listingPhotos={photos} errors={roomsCheck?.errors}
            showErrors={showRoomErrors} depositAmount={deposit.mode === 'amount' ? deposit.amount : null} testIDPrefix="room" compact />
        ) : null}
      </View>
    );
  };
  const renderRoomPhotos = () => {
    if (!usePerRoom || !photos.length) return null;
    return (
      <View testID="room-photos" style={{ marginTop: 16, gap: 10 }}>
        <Text style={{ fontSize: 16, fontWeight: '800', color: theme.text }}>Photos for each room (optional)</Text>
        <RoomsEditor p={roomsPalette} mode="photos" drafts={roomDrafts} onChange={setRoomDrafts} openRooms={openRoomsNow} listingPhotos={photos} testIDPrefix="room-photos" compact />
      </View>
    );
  };

  const renderStepContent = () => {
    const stepKey = steps[currentStep]?.key;
    switch (stepKey) {
      case 'type': return renderTypeStep();
      case 'location': return renderLocationStep();
      case 'details': return renderDetailsStep();
      case 'pricing': return <>{renderPricingStep()}{isProfessionalHost ? renderRoomsForRent() : null}</>;
      case 'living': return <>{renderLivingStep()}{renderRoomsForRent()}</>;
      case 'photos': return <>{renderPhotosStep()}{renderRoomPhotos()}</>;
      case 'amenities': return renderAmenitiesStep();
      case 'agent': return renderAgentStep();
      case 'review': return renderReviewStep();
      default: return null;
    }
  };

  const currentStepData = steps[currentStep];
  const isLastStep = currentStep === steps.length - 1;

  const headerSubtitle = useMemo(() => {
    if (isEditing) return 'Edit your listing details';
    if (isAgent) return 'Add a listing for your client';
    return 'Add a property to your portfolio';
  }, [isEditing, isAgent]);

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <AppHeader
        mode="back"
        title={currentStepData?.title || (isEditing ? 'Edit Listing' : 'New Listing')}
        subtitle={`Step ${currentStep + 1} of ${steps.length}`}
        onBack={handleBack}
        hideSeparator
      />

      <View style={wiz.progressBar}>
        {steps.map((step, i) => (
          <View
            key={step.key}
            style={[
              wiz.progressSegment,
              {
                flex: 1,
                backgroundColor: i <= currentStep ? palette.coral : theme.border,
                marginRight: i < steps.length - 1 ? 3 : 0,
              },
            ]}
          />
        ))}
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={0}
      >
        <ScrollView
          ref={scrollRef}
          style={{ flex: 1 }}
          contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 20, paddingBottom: 120 }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          nestedScrollEnabled={true}
        >
          {currentStepData?.subtitle ? (
            <Text style={wiz.stepSubtitle}>{currentStepData.subtitle}</Text>
          ) : null}
          <Animated.View style={{ transform: [{ translateX: slideAnim }] }}>
            {returnToReview && reviewReturnNote && steps[currentStep]?.key !== 'review' ? (
              <View testID="review-return-note" style={{ marginBottom: 14, padding: 12, borderRadius: 10, backgroundColor: theme.borderSubtle }}>
                <Text style={{ color: theme.text, fontSize: 14, lineHeight: 18 }}>{reviewReturnNote}</Text>
              </View>
            ) : null}
            {renderStepContent()}
          </Animated.View>
        </ScrollView>
      </KeyboardAvoidingView>

      <View style={[wiz.bottomBar, { paddingBottom: insets.bottom + 10 }]}>
        {currentStep > 0 || (returnToReview && steps[currentStep]?.key !== 'review') ? (
          <Pressable onPress={handleBack} style={wiz.backBtn} accessibilityRole="button" accessibilityLabel="Back">
            <Feather name="arrow-left" size={16} color={theme.text} />
            <Text style={wiz.backBtnText}>Back</Text>
          </Pressable>
        ) : (
          <View style={{ width: 80 }} />
        )}

        <Pressable
          style={[
            wiz.nextBtn,
            isLastStep && wiz.publishBtn,
            { opacity: saving || published ? 0.6 : 1 },
          ]}
          onPress={handleNext}
          disabled={saving || published}
          accessibilityRole="button" {...a11yState({ disabled: saving, busy: saving })}
        >
          {saving ? (
            <ActivityIndicator size="small" color={theme.text} />
          ) : isLastStep ? (
            <>
              <Feather name="check" size={18} color={theme.text} />
              <Text style={wiz.nextBtnText}>
                {isEditing ? 'Save changes' : 'Publish listing'}
              </Text>
            </>
          ) : returnToReview ? (
            <>
              <Feather name="check" size={18} color={theme.text} />
              <Text style={wiz.nextBtnText}>Save & return to review</Text>
            </>
          ) : (
            <>
              <Text style={wiz.nextBtnText}>Next</Text>
              <Feather name="arrow-right" size={16} color={theme.text} />
            </>
          )}
        </Pressable>
      </View>

      <ListingLimitModal
        visible={showLimitModal}
        message={limitMessage}
        onCancel={() => setShowLimitModal(false)}
        onUpgrade={() => {
          setShowLimitModal(false);
          const parent = navigation.getParent();
          if (parent) {
            parent.navigate('Dashboard', { screen: 'HostSubscription' });
          } else {
            navigation.navigate('HostSubscription' as any);
          }
        }}
      />

      <OverageModal
        visible={showOverageModal}
        message={overageMessage}
        onCancel={() => {
          setShowOverageModal(false);
          if (overageResolve) overageResolve(false);
        }}
        onContinue={() => {
          setShowOverageModal(false);
          if (overageResolve) overageResolve(true);
        }}
      />
      {stateTermsModal}
    </View>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  fieldContainer: {
    marginBottom: Spacing.lg,
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.textMuted,
    marginBottom: 7,
  },
  input: {
    height: 50,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 16,
    fontSize: 15,
    backgroundColor: theme.background,
    borderColor: theme.surface3,
    color: theme.text,
  },
  multilineInput: {
    height: 100,
    paddingTop: 14,
    paddingBottom: 14,
  },
  charCount: {
    fontSize: 14,
    color: theme.textFaint,
    textAlign: 'right',
    marginTop: 4,
  },
  priceDisplay: {
    fontSize: 16,
    fontWeight: '700',
    color: theme.primary,
    textAlign: 'center',
    marginBottom: 4,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  chip: {
    width: 44,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
  },
  chipSelected: {
    backgroundColor: palette.coralDeep, // M1: white text 5.47:1 (was palette.coral, 2.78:1)
    borderColor: palette.coralDeep,
    shadowColor: palette.coral,
    shadowOpacity: 0.4,
    shadowRadius: 8,
    elevation: 5,
  },
  chipUnselected: {
    backgroundColor: theme.card,
    borderColor: theme.surface2,
  },
  chipText: {
    fontSize: 15,
    fontWeight: '700',
  },
  amenityChip: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 20,
    borderWidth: 1,
    marginBottom: 4,
  },
  amenityChipSelected: {
    backgroundColor: palette.coralDeep,
    borderColor: palette.coralDeep,
  },
  amenityChipUnselected: {
    backgroundColor: theme.card,
    borderColor: theme.surface2,
  },
  amenityChipText: {
    fontSize: 14,
    fontWeight: '600',
  },
  toggleRow: {
    flexDirection: 'row',
    backgroundColor: theme.background,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.surface2,
    padding: 4,
    gap: 4,
  },
  toggleButton: {
    flex: 1,
    height: 44,
    borderRadius: 9,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  toggleText: {
    fontSize: 14,
  },
  datePickerButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.background,
    borderWidth: 1,
    borderColor: theme.surface3,
    borderRadius: 12,
    height: 50,
    paddingHorizontal: 16,
  },
});

const createAutocompleteStyles = (theme: any) => StyleSheet.create({
  dropdown: {
    backgroundColor: theme.card,
    borderWidth: 1,
    borderColor: theme.surface3,
    borderRadius: 12,
    marginTop: 4,
    maxHeight: 200,
    overflow: 'hidden',
  },
  row: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.borderLight,
  },
  rowText: {
    color: theme.textSecondary,
    fontSize: 14,
  },
});

const createWiz = (theme: any) => StyleSheet.create({
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: 12,
    backgroundColor: theme.background,
    borderBottomWidth: 1,
    borderBottomColor: theme.borderFaint,
  },
  topBarBackBtn: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topBarTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: theme.text,
    letterSpacing: -0.2,
  },
  topBarStepIndicator: {
    fontSize: 14,
    color: theme.textFaint,
    marginTop: 2,
  },
  progressBar: {
    flexDirection: 'row',
    paddingHorizontal: 20,
    paddingVertical: 8,
    gap: 0,
  },
  progressSegment: {
    height: 4,
    borderRadius: 2,
  },
  stepSubtitle: {
    fontSize: 14,
    color: theme.textFaint,
    marginBottom: 24,
    lineHeight: 20,
  },
  stepLabel: {
    fontSize: 15,
    fontWeight: '600',
    color: theme.textMuted,
    marginBottom: 12,
  },
  selectionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: theme.card,
    borderWidth: 1,
    borderColor: theme.borderSubtle,
    borderRadius: 16,
    padding: 18,
    height: 80,
    marginBottom: 10,
  },
  selectionCardSelected: {
    borderColor: palette.coral,
    borderWidth: 2,
    shadowColor: palette.coral,
    shadowOpacity: 0.2,
    shadowRadius: 12,
    elevation: 4,
  },
  selectionCardIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: theme.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectionCardLabel: {
    fontSize: 16,
    fontWeight: '700',
    color: theme.textMuted,
  },
  selectionCardDesc: {
    fontSize: 14,
    color: theme.textFaint,
    marginTop: 2,
  },
  hintText: {
    fontSize: 14,
    color: theme.textFaint,
    marginBottom: 8,
    lineHeight: 18,
  },
  heroPrice: {
    fontSize: 32,
    fontWeight: '800',
    color: theme.primary,
    textAlign: 'center',
    marginBottom: 2,
  },
  heroPriceSub: {
    fontSize: 14,
    color: theme.textFaint,
    textAlign: 'center',
    marginBottom: 8,
  },
  divider: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginVertical: 20,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: theme.surface2,
  },
  dividerLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.textFaint,
  },
  roomsAvailPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255,107,91,0.08)',
    padding: 10,
    borderRadius: 8,
    marginTop: 4,
  },
  roomsAvailText: {
    fontSize: 14,
    color: theme.primary,
    fontWeight: '600',
  },
  coverPhoto: {
    width: '100%',
    height: 200,
    borderRadius: 14,
  },
  coverBadge: {
    position: 'absolute',
    bottom: 10,
    left: 10,
    backgroundColor: 'rgba(255,107,91,0.85)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  coverBadgeText: {
    color: theme.text,
    fontSize: 14,
    fontWeight: '700',
  },
  photoRemoveBtn: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(0,0,0,0.6)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  gridPhotoWrap: {
    width: PHOTO_COL_WIDTH,
    height: PHOTO_COL_WIDTH,
    borderRadius: 12,
    overflow: 'hidden',
  },
  gridPhoto: {
    width: '100%',
    height: '100%',
    borderRadius: 12,
  },
  gridPhotoAdd: {
    width: PHOTO_COL_WIDTH,
    height: PHOTO_COL_WIDTH,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: theme.surface3,
    borderStyle: 'dashed',
    backgroundColor: theme.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyPhotoArea: {
    width: '100%',
    height: 200,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: theme.surface3,
    borderStyle: 'dashed',
    backgroundColor: theme.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  amenityBadge: {
    backgroundColor: palette.coral,
    borderRadius: 10,
    minWidth: 20,
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  bottomBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 16,
    backgroundColor: theme.background,
    borderTopWidth: 1,
    borderTopColor: theme.borderFaint,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 12,
    paddingHorizontal: 8,
  },
  backBtnText: {
    color: theme.text,
    fontSize: 16,
    fontWeight: '500',
  },
  nextBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: palette.coralDeep,
    height: 48,
    paddingHorizontal: 28,
    borderRadius: 12,
    minWidth: 120,
  },
  publishBtn: {
    flex: 1,
    marginLeft: 16,
    shadowColor: palette.coral,
    shadowOpacity: 0.45,
    shadowRadius: 14,
    elevation: 8,
  },
  nextBtnText: {
    color: theme.text,
    fontSize: 16,
    fontWeight: '700',
  },
  deleteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 16,
    marginTop: 16,
  },
  reviewCard: {
    backgroundColor: theme.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: theme.borderSubtle,
    // Wave 1 D3 P2: Android elevation shadow (overflow hidden would clip it on Android).
    ...(Platform.OS === 'android' ? { elevation: 2 } : { overflow: 'hidden' as const }),
    shadowColor: '#111111',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
    marginBottom: 20,
  },
  reviewCoverPhoto: {
    width: '100%',
    height: 180,
  },
  reviewCoverPlaceholder: {
    width: '100%',
    height: 120,
    backgroundColor: theme.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reviewTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: theme.text,
    marginBottom: 4,
  },
  reviewPrice: {
    fontSize: 16,
    fontWeight: '700',
    color: theme.primary,
    marginBottom: 4,
  },
  reviewLocation: {
    fontSize: 14,
    color: theme.textFaint,
    marginBottom: 8,
  },
  reviewDetailsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  reviewDetail: {
    fontSize: 14,
    color: theme.textMuted,
    fontWeight: '500',
  },
  reviewDot: {
    fontSize: 14,
    color: theme.textSecondary,
  },
  reviewAmenityChip: {
    backgroundColor: theme.surface2,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  reviewAmenityText: {
    fontSize: 14,
    color: theme.textMuted,
    fontWeight: '500',
  },
  reviewSection: {
    backgroundColor: theme.card,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.borderSubtle,
    padding: 16,
    marginBottom: 10,
  },
  reviewSectionTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: theme.text,
  },
  reviewEditLink: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.primary,
  },
  reviewSectionText: {
    fontSize: 14,
    color: theme.textMuted,
    lineHeight: 20,
  },
});
