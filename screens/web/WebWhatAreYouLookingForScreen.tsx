import React, { useState } from 'react';
import { View, Text, Pressable, StyleSheet, Platform } from 'react-native';
import { useAuth } from '../../contexts/AuthContext';
import {
  BEDROOM_CHOICES,
  WHOLE_APARTMENT_GROUP_CHOICES,
  wholeApartmentIntent,
  type BedroomChoice,
  type WholeApartmentGroupChoice,
} from '../../utils/wholeApartment';
import { intentUpdatesForWebPath, saveRenterIntent } from '../../utils/renterIntent';
import { becomeLiveInHostFromLookingFor } from '../../utils/roommateForMyPlace';
import {
  D3B2,
  D3AuthShell,
  D3ChoiceCard,
  D3Chip,
  D3OnboardingProgress,
  D3PrimaryButton,
  D3_PHOTOS,
  FONT_DISPLAY,
  FONT_SANS,
} from '../../components/d3/batch2Tokens';

const PATHS = [
  {
    id: 'roommates',
    label: 'A room & roommates',
    desc: 'Find an open room or team up with NYC roommates.',
  },
  {
    // Designer, Dec 31 2026: this card is a live-in host, not the renter value solo (Find a room).
    id: 'roommate_for_my_place',
    label: 'A roommate for my place',
    desc: 'You already have a lease and want someone to fill a room.',
  },
  {
    id: 'entire_apartment',
    label: 'A whole apartment',
    desc: 'Browse entire NYC units — no roommate matching needed.',
  },
] as const;

/**
 * Rendered by RootNavigator as a sign-in gate (single-screen navigator). It must NOT use
 * useNavigation/useRoute or WebPage's sidebar. Reports back through onComplete.
 */
export default function WebWhatAreYouLookingForScreen({
  onComplete,
  isSettings,
  initialIntent,
}: {
  onComplete: (action?: 'create_group') => void;
  isSettings?: boolean;
  initialIntent?: string;
}) {
  const { user, updateUser, logout, applyLocalProfileData } = useAuth();
  const [pick, setPick] = useState<string>(initialIntent === 'entire_apartment' ? 'entire_apartment' : 'roommates');
  const [bedrooms, setBedrooms] = useState<BedroomChoice | null>(null);
  const [groupChoice, setGroupChoice] = useState<WholeApartmentGroupChoice>('on_my_own');
  const [signingOut, setSigningOut] = useState(false);

  const onSignOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    try { await logout(); } catch { /* logout clears local session */ }
    if (Platform.OS === 'web') {
      try {
        if (typeof window !== 'undefined' && window.location?.pathname && window.location.pathname !== '/') {
          window.history.replaceState(window.history.state, '', '/');
        }
      } catch { /* ignore */ }
    }
    setSigningOut(false);
  };

  const [hostError, setHostError] = useState<string | null>(null);
  const [hostBusy, setHostBusy] = useState(false);

  const onContinue = () => {
    if (pick === 'roommate_for_my_place') {
      if (!user?.id || hostBusy) return;
      setHostBusy(true);
      setHostError(null);
      void becomeLiveInHostFromLookingFor(user.id).then((settings) => {
        updateUser({
          role: 'host',
          hostType: 'individual',
          activeMode: 'host',
          privacySettings: settings,
        } as any);
      }).catch((e: any) => {
        setHostError(e?.message || 'Could not switch to hosting. Please try again.');
      }).finally(() => setHostBusy(false));
      return;
    }
    if (pick === 'entire_apartment' && bedrooms == null) return;
    const groupWhole = pick === 'entire_apartment' && groupChoice === 'with_group';
    const updates = pick === 'entire_apartment'
      ? wholeApartmentIntent(bedrooms, groupChoice)
      : intentUpdatesForWebPath(pick);
    if (user?.id) {
      updateUser({ profileData: { ...user.profileData, ...updates } });
      void applyLocalProfileData?.(updates);
      saveRenterIntent(user.id, updates).catch(() => { /* background sync; local copy kept */ });
    }
    if (groupWhole) {
      try { (onComplete as any)('create_group'); } catch { onComplete(); }
      return;
    }
    onComplete();
  };

  return (
    <D3AuthShell
      heroImage={D3_PHOTOS.brownstone}
      heroHeading="Find your NYC home & roommates."
      heroSubheading="Free to start for hosts and renters. Direct host messaging and no broker fees."
      testID="web-looking-for-screen"
    >
      <D3OnboardingProgress currentStep={1} totalSteps={6} stepName="Your goal" skippable={false} />

      <View style={s.headGroup}>
        <Text role="heading" aria-level={1} style={[s.h1, FONT_DISPLAY]}>
          What are you looking for in NYC?
        </Text>
        <Text style={[s.lead, FONT_SANS]}>
          We&apos;ll tailor your feed and matches. You can switch this anytime in Profile.
        </Text>
      </View>

      <View style={s.stack} accessibilityRole="radiogroup">
        {PATHS.map((p) => (
          <D3ChoiceCard
            key={p.id}
            title={p.label}
            subtitle={p.desc}
            selected={pick === p.id}
            onPress={() => setPick(p.id)}
            testID={`intent-path-${p.id}`}
          />
        ))}
      </View>

      {pick === 'entire_apartment' ? (
        <View style={s.followup} testID="intent-whole-followup">
          <Text style={[s.subHead, FONT_SANS]}>Bedrooms needed</Text>
          <View style={s.chips}>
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
          <Text style={[s.subHead, FONT_SANS, { marginTop: 8 }]}>Applying with a group on Rhome?</Text>
          <View style={s.chips}>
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

      {hostError ? <Text style={[s.lead, FONT_SANS, { color: D3B2.link }]} accessibilityRole="alert">{hostError}</Text> : null}

      <D3PrimaryButton
        title={hostBusy ? 'Saving…' : 'Continue →'}
        onPress={onContinue}
        disabled={hostBusy || (pick === 'entire_apartment' && bedrooms == null)}
        testID="intent-continue"
      />

      {!isSettings ? (
        <Pressable
          onPress={onSignOut}
          disabled={signingOut}
          accessibilityRole="button"
          style={s.signOut}
          testID="intent-sign-out"
        >
          <Text style={[s.signOutText, FONT_SANS]}>{signingOut ? 'Signing out…' : 'Sign out'}</Text>
        </Pressable>
      ) : null}
    </D3AuthShell>
  );
}

const s = StyleSheet.create({
  headGroup: { gap: 6 },
  h1: { fontSize: 26, fontWeight: '800', color: D3B2.ink, letterSpacing: -0.5, lineHeight: 31 },
  lead: { fontSize: 15, color: D3B2.ink2, lineHeight: 22 },
  stack: { gap: 12 },
  followup: {
    borderTopWidth: 1,
    borderTopColor: D3B2.line,
    paddingTop: 14,
    gap: 10,
  },
  subHead: { fontSize: 15, fontWeight: '700', color: D3B2.ink },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  signOut: { alignSelf: 'center', minHeight: 44, justifyContent: 'center', paddingHorizontal: 14 },
  signOutText: { fontSize: 14, fontWeight: '600', color: D3B2.link },
});
