import { WAVE2_D3 } from '../../theme/wave2D3';
import React, { useState } from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView, Platform, useWindowDimensions } from 'react-native';
import { getRhomeColors } from '../../theme/rhomeTokens';
import { Badge, Button } from './_shell';
import { useAuth } from '../../contexts/AuthContext';
import { BEDROOM_CHOICES, WHOLE_APARTMENT_GROUP_CHOICES, wholeApartmentIntent, type BedroomChoice, type WholeApartmentGroupChoice } from '../../utils/wholeApartment';
import { intentUpdatesForWebPath, saveRenterIntent } from '../../utils/renterIntent';
import { WebBrandLogo } from '../../components/WebBrandLogo';

// D3 light theme, pinned (Errol, Dec 27 2026 5:39 AM ET): this gate used the CSS-variable palette, which
// turns dark when the device prefers dark mode, hiding the logo. Light D3 tokens keep it readable.
const L = getRhomeColors('light');
const C = { bg: L.surface, bg2: L.bg, ink: L.ink, ink2: L.muted, ink3: L.muted, line: L.rule, primaryDark: L.coralText };
const PATHS = [
  { id: 'roommates', icon: '👥', label: 'Find roommates', desc: 'Match with compatible roommates and shortlist apartments together.' },
  { id: 'solo', icon: '🛏️', label: 'Find a room', desc: 'Browse private rooms and studios with direct host messaging.' },
  { id: 'entire_apartment', icon: '🏠', label: 'Find a whole apartment', desc: 'Rent an entire apartment on your own — direct host inquiries.' },
];

/**
 * Rendered by RootNavigator as a sign-in gate (single-screen navigator). It must NOT use useNavigation/useRoute or WebPage's
 * sidebar: a renter with no search type used to crash here ("Couldn't find a route object") on the first load after sign-up.
 * It reports back through onComplete; RootNavigator then moves on to the profile questionnaire.
 */
export default function WebWhatAreYouLookingForScreen({ onComplete, isSettings }: { onComplete: () => void; isSettings?: boolean }) {
  const { user, updateUser, logout, applyLocalProfileData } = useAuth();
  const [pick, setPick] = useState<string>('roommates');
  // CTO-159: follow-up under "Find a whole apartment": bedrooms needed + optional group choice (default: on my own).
  const [bedrooms, setBedrooms] = useState<BedroomChoice | null>(null);
  const [groupChoice, setGroupChoice] = useState<WholeApartmentGroupChoice>('on_my_own');
  const [signingOut, setSigningOut] = useState(false);
  const { width } = useWindowDimensions();
  const narrow = width < 768;

  // qa17: the onboarding gate had no way out for someone signed in with the wrong account.
  const onSignOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await logout();
    } catch { /* logout clears the local session itself */ }
    if (Platform.OS === 'web') {
      try {
        if (typeof window !== 'undefined' && window.location?.pathname && window.location.pathname !== '/') {
          window.history.replaceState(window.history.state, '', '/');
        }
      } catch { /* ignore */ }
    }
    setSigningOut(false);
  };

  const onContinue = () => {
    if (pick === 'entire_apartment' && bedrooms == null) return;
    const groupWhole = pick === 'entire_apartment' && groupChoice === 'with_group';
    const updates = pick === 'entire_apartment'
      ? wholeApartmentIntent(bedrooms, groupChoice)
      : intentUpdatesForWebPath(pick);
    if (user?.id) {
      updateUser({ profileData: { ...user.profileData, ...updates } });
      void applyLocalProfileData?.(updates);
      saveRenterIntent(user.id, updates).catch(() => { /* background sync; the local copy is kept */ });
    }
    if (groupWhole) {
      try { (onComplete as any)('create_group'); } catch { onComplete(); }
      return;
    }
    onComplete();
  };

  return (
    <View style={{ flex: 1, backgroundColor: WAVE2_D3.canvas }}>
    <ScrollView style={{ flex: 1, backgroundColor: WAVE2_D3.canvas }} contentContainerStyle={{ padding: narrow ? 16 : 32, paddingBottom: 60 }}>
      <View style={{ marginBottom: 20 }} testID="intent-brand"><WebBrandLogo height={34} tone="onLight" /></View>
      <View style={s.heroBlock}>
        <Text style={s.kicker}>Welcome to Rhome</Text>
        <Text role="heading" aria-level={2} style={{ fontSize: narrow ? 26 : 32, fontWeight: '800', color: C.ink, letterSpacing: -0.4, marginBottom: 12, marginTop: 8 }}>What are you looking for?</Text>
        <Text style={{ fontSize: 16, lineHeight: 24, maxWidth: 580, color: C.ink2 }}>
          Pick the path that fits where you are right now. You can always change this later in your profile.
        </Text>
      </View>

      <View style={[s.grid, narrow && s.gridNarrow]}>
        {PATHS.map((p) => {
          const active = pick === p.id;
          return (
            <Pressable
              key={p.id}
              onPress={() => setPick(p.id)}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              testID={`intent-path-${p.id}`}
              style={[s.pathCard, narrow ? s.pathCardNarrow : s.pathCardWide, active && s.pathCardActive]}
            >
              <View style={s.pathIcon}>
                <Text style={{ fontSize: 22 }}>{p.icon}</Text>
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                  <Text style={[s.pathLabel, { flexShrink: 1 }]}>{p.label}</Text>
                  {active ? <Badge variant="success">Selected</Badge> : null}
                </View>
                <Text style={s.pathDesc}>{p.desc}</Text>
              </View>
            </Pressable>
          );
        })}
      </View>

      {pick === 'entire_apartment' ? (
        <View style={s.householdCard} testID="intent-whole-followup">
          <Text role="heading" aria-level={3} style={{ fontSize: 17, fontWeight: '800', color: C.ink }}>Bedrooms needed</Text>
          <View style={s.householdRow}>
            {BEDROOM_CHOICES.map((h) => {
              const on = bedrooms === h.value;
              return (
                <Pressable
                  key={h.value}
                  onPress={() => setBedrooms(h.value)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  testID={'intent-bedrooms-' + h.value}
                  style={[s.householdChip, on && s.householdChipOn]}
                >
                  <Text style={{ fontSize: 14, fontWeight: '700', color: on ? '#111111' : C.ink }}>{h.label}</Text>
                </Pressable>
              );
            })}
          </View>
          <Text role="heading" aria-level={3} style={{ fontSize: 17, fontWeight: '800', color: C.ink, marginTop: 16 }}>Applying with a group on Rhome?</Text>
          <View style={s.householdRow}>
            {WHOLE_APARTMENT_GROUP_CHOICES.map((g) => {
              const on = groupChoice === g.value;
              return (
                <Pressable
                  key={g.value}
                  onPress={() => setGroupChoice(g.value)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  testID={'intent-group-choice-' + g.value}
                  style={[s.householdChip, on && s.householdChipOn]}
                >
                  <Text style={{ fontSize: 14, fontWeight: '700', color: on ? '#111111' : C.ink }}>{g.label}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : null}

      <View style={s.noteCard}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16 }}>
          <View style={{ flex: 1, minWidth: narrow ? 0 : 280 }}>
            <Text role="heading" aria-level={3} style={{ fontSize: 18, fontWeight: '800', color: C.ink }}>You're not locked in</Text>
            <Text style={{ marginTop: 4, fontSize: 14, lineHeight: 20, color: C.ink2 }}>Change your path anytime from Settings → Search preferences. We'll keep your existing matches and listings.</Text>
          </View>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            {/* No skip (Errol, Dec 2 2026): every path, including "I'm not sure yet", is a saved choice. */}
            <Button label="Continue →" size="lg" onPress={onContinue} disabled={pick === 'entire_apartment' && bedrooms == null} />
          </View>
        </View>
      </View>
      {!isSettings ? (
        <Pressable
          onPress={onSignOut}
          disabled={signingOut}
          accessibilityRole="button"
          accessibilityState={{ disabled: signingOut, busy: signingOut }}
          testID="intent-sign-out"
          style={{ marginTop: 24, alignSelf: 'center', paddingVertical: 8, paddingHorizontal: 16, opacity: signingOut ? 0.6 : 1 }}
        >
          <Text style={{ color: C.ink3, fontSize: 14, textDecorationLine: 'underline' }}>{signingOut ? 'Signing out…' : 'Sign out'}</Text>
        </Pressable>
      ) : null}
    </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  heroBlock: { marginBottom: 20, maxWidth: 720 },
  kicker: { alignSelf: 'flex-start', fontSize: 14, color: C.primaryDark, fontWeight: '700', backgroundColor: L.coralTint, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5, overflow: 'hidden' },
  grid: { flexDirection: 'row', gap: 16, flexWrap: 'wrap' },
  gridNarrow: { flexDirection: 'column', flexWrap: 'nowrap' },
  pathCard: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: '#E5E7EB', ...(Platform.OS === 'web' ? ({ boxShadow: '0 1px 4px rgba(17,17,17,0.04), 0 6px 18px rgba(17,17,17,0.05)' } as any) : {}) },
  pathCardWide: { width: 'calc(50% - 8px)' as any },
  pathCardNarrow: { width: '100%' as any, padding: 14 },
  pathCardActive: { borderColor: '#FF5A4A', borderWidth: 2 },
  noteCard: { marginTop: 20, padding: 16, backgroundColor: C.bg, borderRadius: 16, borderWidth: 1, borderColor: 'rgba(17,17,17,0.08)' },
  pathIcon: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFE9E6' },
  pathLabel: { fontSize: 17, fontWeight: '800', color: C.ink, letterSpacing: -0.2 },
  householdCard: { marginTop: 16, padding: 16, backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: '#E5E7EB' },
  householdRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  householdChip: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 14, paddingVertical: 9, borderRadius: 999, borderWidth: 1, borderColor: '#E5E7EB', backgroundColor: '#FFFFFF' },
  householdChipOn: { backgroundColor: '#FF5A4A', borderColor: '#FF5A4A' },
  pathDesc: { fontSize: 14, color: C.ink3, lineHeight: 20 },
});
