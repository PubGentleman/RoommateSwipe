import React, { useState, useEffect } from 'react';
import {
  View,
  StyleSheet,
  Pressable,
  Text,
  Platform,
  ScrollView,
} from 'react-native';
import WebWhatAreYouLookingForScreen from '../web/WebWhatAreYouLookingForScreen';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../contexts/AuthContext';
import { saveRenterIntent } from '../../utils/renterIntent';
import { becomeLiveInHostFromLookingFor } from '../../utils/roommateForMyPlace';
import {
  BEDROOM_CHOICES,
  WHOLE_APARTMENT_GROUP_CHOICES,
  wholeApartmentIntent,
  type BedroomChoice,
  type WholeApartmentGroupChoice,
} from '../../utils/wholeApartment';
import { RhomeLogo } from '../../components/RhomeLogo';
import {
  D3B2,
  D3ChoiceCard,
  D3Chip,
  D3OnboardingProgress,
  D3OutlineButton,
  D3PrimaryButton,
  FONT_DISPLAY,
  FONT_SANS,
} from '../../components/d3/batch2Tokens';

type SearchType = 'solo' | 'with_partner' | 'with_roommates' | 'have_group' | 'entire_apartment';
type ListingPref = 'room' | 'entire_apartment' | 'any';

const PATHS = [
  {
    id: 'roommates',
    label: 'A room & roommates',
    description: 'Find an open room or team up with NYC roommates.',
    searchType: 'with_roommates' as SearchType,
    listingPref: 'room' as ListingPref,
  },
  {
    // Designer, Dec 31 2026: this card is a live-in host, not the renter value solo (Find a room).
    id: 'roommate_for_my_place',
    label: 'A roommate for my place',
    description: 'You already have a lease and want someone to fill a room.',
    searchType: 'solo' as SearchType,
    listingPref: 'room' as ListingPref,
  },
  {
    id: 'entire_apartment',
    label: 'A whole apartment',
    description: 'Browse entire NYC units — no roommate matching needed.',
    searchType: 'entire_apartment' as SearchType,
    listingPref: 'entire_apartment' as ListingPref,
  },
];

interface Props {
  onComplete: (action?: 'create_group' | 'find_roommates' | 'browse_listings') => void;
  isSettings?: boolean;
  initialIntent?: string;
  initialSubIntent?: string;
  initialListingPref?: string;
  rememberSelection?: boolean;
}

export default function WhatAreYouLookingForScreen({ onComplete, isSettings, rememberSelection, initialIntent }: Props) {
  if (Platform.OS === 'web') {
    return <WebWhatAreYouLookingForScreen onComplete={(action) => action ? onComplete(action) : onComplete()} isSettings={isSettings} initialIntent={rememberSelection ? initialIntent : undefined} />;
  }

  const insets = useSafeAreaInsets();
  const { user, updateUser } = useAuth();
  const { applyLocalProfileData } = useAuth() as any;
  const [selectedPath, setSelectedPath] = useState<string>(rememberSelection && initialIntent === 'entire_apartment' ? 'entire_apartment' : 'roommates');
  const [bedrooms, setBedrooms] = useState<BedroomChoice | null>(null);
  const [groupChoice, setGroupChoice] = useState<WholeApartmentGroupChoice>('on_my_own');
  const [saving, setSaving] = useState(false);
  const [confirmAction, setConfirmAction] = useState<{
    title: string;
    message: string;
    onConfirm: () => void;
  } | null>(null);

  useEffect(() => {
    if (isSettings) {
      const currentSearch = user?.profileData?.apartment_search_type;
      if (currentSearch === 'with_roommates') setSelectedPath('roommates');
      else if (currentSearch === 'solo') setSelectedPath('roommates'); // solo means Find a room, so the first card
      else if (currentSearch) setSelectedPath('entire_apartment');
    }
  }, []);

  const doSave = async (path: typeof PATHS[0]) => {
    if (!user) return;
    setSaving(true);
    const updates: {
      apartment_search_type: string;
      listing_type_preference: string;
      household_size?: number;
      desired_bedrooms?: number;
    } =
      path.id === 'entire_apartment'
        ? wholeApartmentIntent(bedrooms, groupChoice)
        : {
            apartment_search_type: path.searchType,
            listing_type_preference: path.listingPref,
          };
    const groupWhole = path.id === 'entire_apartment' && groupChoice === 'with_group';

    updateUser({ profileData: { ...user.profileData, ...updates } });
    try { await applyLocalProfileData?.(updates); } catch { /* local mirror */ }

    onComplete(
      groupWhole
        ? 'create_group'
        : path.searchType === 'with_roommates'
          ? 'find_roommates'
          : 'browse_listings',
    );
    saveRenterIntent(user.id, updates).catch((err) => console.warn('[Intent] Background sync failed:', err));
    setSaving(false);
  };

  const onContinue = async () => {
    if (saving) return;
    if (selectedPath === 'roommate_for_my_place') {
      if (!user?.id) return;
      setSaving(true);
      try {
        const settings = await becomeLiveInHostFromLookingFor(user.id);
        await updateUser({
          role: 'host',
          hostType: 'individual',
          activeMode: 'host',
          privacySettings: settings,
        } as any);
      } catch (e: any) {
        setConfirmAction({
          title: 'Could not switch to hosting',
          message: e?.message || 'Please try again.',
          onConfirm: () => setConfirmAction(null),
        });
      } finally {
        setSaving(false);
      }
      return;
    }
    const path = PATHS.find((p) => p.id === selectedPath);
    if (!path) return;
    if (path.id === 'entire_apartment' && bedrooms == null) return;

    const currentSearch = user?.profileData?.apartment_search_type;
    if (isSettings && currentSearch && currentSearch !== path.searchType) {
      const wasMatching = currentSearch === 'with_roommates';
      const willMatch = path.searchType === 'with_roommates';
      const wasGroup = currentSearch === 'have_group';
      if (wasMatching && !willMatch) {
        setConfirmAction({
          title: 'Leave Roommate Matching?',
          message: 'This will remove you from roommate matching and Pi auto-groups. Continue?',
          onConfirm: () => { setConfirmAction(null); void doSave(path); },
        });
        return;
      }
      if (wasGroup) {
        setConfirmAction({
          title: 'Leave Your Group?',
          message: 'Changing your search intent will remove you from your current group. Continue?',
          onConfirm: () => { setConfirmAction(null); void doSave(path); },
        });
        return;
      }
      if (!wasMatching && willMatch) {
        setConfirmAction({
          title: 'Join Roommate Matching',
          message: "You'll be added to the roommate matching pool.",
          onConfirm: () => { setConfirmAction(null); void doSave(path); },
        });
        return;
      }
    }
    await doSave(path);
  };

  return (
    <ScrollView
      style={st.screen}
      contentContainerStyle={[
        st.scroll,
        { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 28 },
      ]}
      testID="native-looking-for-screen"
    >
      <View style={st.wrap}>
        <View style={st.brandTop}>
          <View style={st.logoWrap}>
            <View style={{ transform: [{ scale: 28 / 48 }] }}>
              <RhomeLogo size="md" />
            </View>
          </View>
          <Text style={[st.topBadge, FONT_SANS]}>NYC only · 18+</Text>
        </View>

        <View style={st.card}>
          <D3OnboardingProgress currentStep={1} totalSteps={6} stepName="Your goal" skippable={false} />

          <View style={st.headGroup}>
            <Text style={[st.h1, FONT_DISPLAY]} accessibilityRole="header">
              What are you looking for in NYC?
            </Text>
            <Text style={[st.lead, FONT_SANS]}>
              We&apos;ll tailor your feed and matches. You can switch this anytime in Profile.
            </Text>
          </View>

          <View style={st.stack} accessibilityRole="radiogroup">
            {PATHS.map((p) => (
              <D3ChoiceCard
                key={p.id}
                title={p.label}
                subtitle={p.description}
                selected={selectedPath === p.id}
                disabled={saving}
                onPress={() => setSelectedPath(p.id)}
                testID={`intent-path-${p.id}`}
              />
            ))}
          </View>

          {selectedPath === 'entire_apartment' ? (
            <View style={st.followup} testID="intent-whole-followup">
              <Text style={[st.subHead, FONT_SANS]}>Bedrooms needed</Text>
              <View style={st.chips}>
                {BEDROOM_CHOICES.map((h) => (
                  <D3Chip
                    key={h.value}
                    label={h.label}
                    selected={bedrooms === h.value}
                    onPress={() => setBedrooms(h.value)}
                    testID={`intent-bedrooms-${h.value}`}
                  />
                ))}
              </View>
              <Text style={[st.subHead, FONT_SANS, { marginTop: 8 }]}>Applying with a group on Rhome?</Text>
              <View style={st.chips}>
                {WHOLE_APARTMENT_GROUP_CHOICES.map((g) => (
                  <D3Chip
                    key={g.value}
                    label={g.label}
                    selected={groupChoice === g.value}
                    onPress={() => setGroupChoice(g.value)}
                    testID={`intent-group-${g.value}`}
                  />
                ))}
              </View>
            </View>
          ) : null}

          {confirmAction ? (
            <View style={st.confirmBox} accessibilityRole="alert">
              <Text style={[st.subHead, FONT_SANS]}>{confirmAction.title}</Text>
              <Text style={[st.lead, FONT_SANS]}>{confirmAction.message}</Text>
              <View style={st.confirmRow}>
                <View style={{ flex: 1 }}>
                  <D3OutlineButton title="Cancel" onPress={() => setConfirmAction(null)} />
                </View>
                <View style={{ flex: 1 }}>
                  <D3PrimaryButton title="Continue" onPress={confirmAction.onConfirm} />
                </View>
              </View>
            </View>
          ) : (
            <D3PrimaryButton
              title="Continue →"
              loading={saving}
              disabled={saving || (selectedPath === 'entire_apartment' && bedrooms == null)}
              onPress={onContinue}
              testID="intent-continue"
            />
          )}
        </View>
      </View>
    </ScrollView>
  );
}

const st = StyleSheet.create({
  screen: { flex: 1, backgroundColor: D3B2.canvas },
  scroll: { flexGrow: 1, paddingHorizontal: 16, alignItems: 'center' },
  wrap: { width: '100%', maxWidth: 520, gap: 16 },
  brandTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  logoWrap: { height: 28, justifyContent: 'center', alignItems: 'flex-start' },
  topBadge: { fontSize: 14, fontWeight: '700', color: D3B2.ink },
  card: {
    backgroundColor: D3B2.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: D3B2.line,
    paddingVertical: 22,
    paddingHorizontal: 20,
    gap: 16,
  },
  headGroup: { gap: 6 },
  h1: { fontSize: 26, fontWeight: '800', color: D3B2.ink, letterSpacing: -0.5, lineHeight: 31 },
  lead: { fontSize: 15, color: D3B2.ink2, lineHeight: 22 },
  stack: { gap: 12 },
  followup: { borderTopWidth: 1, borderTopColor: D3B2.line, paddingTop: 14, gap: 10 },
  subHead: { fontSize: 15, fontWeight: '700', color: D3B2.ink },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  confirmBox: {
    backgroundColor: D3B2.tint,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(198,47,40,0.25)',
    padding: 14,
    gap: 10,
  },
  confirmRow: { flexDirection: 'row', gap: 10 },
});
