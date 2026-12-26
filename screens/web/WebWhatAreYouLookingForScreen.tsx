import React, { useState } from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView, Platform } from 'react-native';
import { C, R, Card, Badge, Button, H2, H3, Sub } from './_shell';
import { useAuth } from '../../contexts/AuthContext';
import { intentUpdatesForWebPath, saveRenterIntent } from '../../utils/renterIntent';
import { WebBrandLogo } from '../../components/WebBrandLogo';

import { palette } from '../../constants/tokens';
const PATHS = [
  { id: 'roommates', icon: '👥', emoji: '🤝', label: 'Find roommates first', desc: 'Match with compatible people, then find an apartment together.', features: ['Swipe-to-match', 'Group apartment shortlisting', 'Compatibility insights'], color: palette.coral, gradient: [palette.coral, palette.coral] },
  { id: 'have_group', icon: '👨‍👩‍👧', emoji: '🏘️', label: 'I have a group already', desc: 'You and your roommates are set — just need a place to live.', features: ['Group profile', 'Coordinated apartment search', 'Shortlist together'], color: '#4ECDC4', gradient: ['#4ECDC4', '#5B7FFF'] },
  { id: 'with_partner', icon: '💑', emoji: '💕', label: "I'm searching with my partner", desc: 'Looking for a place for two — or to add one more roommate.', features: ['Couple profile', 'Joint preferences', 'Optional 3rd roommate'], color: '#FFB000', gradient: ['#FFB000', '#FFB000'] },
  { id: 'solo', icon: '🛏️', emoji: '✨', label: 'Solo room or studio', desc: 'Just looking for a private room or a studio of your own.', features: ['Curated listings', 'No roommate matching', 'Direct host messaging'], color: '#3ECF8E', gradient: ['#3ECF8E', '#4ECDC4'] },
  { id: 'entire_apartment', icon: '🏠', emoji: '🏡', label: 'Entire apartment, just for me', desc: "I'll rent the whole place — no roommates needed.", features: ['Premium listings', 'Direct host outreach', 'Full apartments only'], color: '#FFA500', gradient: ['#FFA500', palette.coral] },
  { id: 'not_sure', icon: '🤔', emoji: '🧭', label: "I'm not sure yet", desc: 'Keep your options open. You can browse roommates and every kind of listing.', features: ['Roommate matching', 'All listing types', 'Change any time'], color: '#64748B', gradient: ['#94A3B8', '#64748B'] },
];

/**
 * Rendered by RootNavigator as a sign-in gate (single-screen navigator). It must NOT use useNavigation/useRoute or WebPage's
 * sidebar: a renter with no search type used to crash here ("Couldn't find a route object") on the first load after sign-up.
 * It reports back through onComplete; RootNavigator then moves on to the profile questionnaire.
 */
export default function WebWhatAreYouLookingForScreen({ onComplete, isSettings }: { onComplete: () => void; isSettings?: boolean }) {
  const { user, updateUser, logout } = useAuth();
  const [pick, setPick] = useState<string>('roommates');
  const [signingOut, setSigningOut] = useState(false);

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
    const updates = intentUpdatesForWebPath(pick);
    if (user?.id) {
      updateUser({ profileData: { ...user.profileData, ...updates } });
      saveRenterIntent(user.id, updates).catch(() => { /* background sync; the local copy is kept */ });
    }
    if (pick === 'have_group') {
      try { (onComplete as any)('create_group'); } catch { onComplete(); }
      return;
    }
    onComplete();
  };

  return (
    <View style={{ flex: 1, backgroundColor: C.bg2 }}>
    <ScrollView style={{ flex: 1, backgroundColor: C.bg2 }} contentContainerStyle={{ padding: 32, paddingBottom: 60 }}>
      <View style={{ marginBottom: 20 }} testID="intent-brand"><WebBrandLogo height={34} /></View>
      <View style={s.heroBlock}>
        <Text style={s.kicker}>WELCOME TO RHOME</Text>
        <H2 style={{ fontSize: 32, marginBottom: 12, marginTop: 8 }}>What are you looking for?</H2>
        <Sub style={{ fontSize: 16, lineHeight: 24, maxWidth: 580 }}>
          Pick the path that fits where you are right now. You can always change this later in your profile.
        </Sub>
      </View>

      <View style={s.grid}>
        {PATHS.map((p) => {
          const active = pick === p.id;
          return (
            <Pressable key={p.id} onPress={() => setPick(p.id)} style={[s.pathCard, active && { borderColor: p.color, borderWidth: 2 }, active && (Platform.OS === 'web' ? ({ boxShadow: `0 8px 24px ${p.color}33` } as any) : null)]}>
              <View style={[s.pathIcon, Platform.OS === 'web' ? ({ backgroundImage: `linear-gradient(135deg, ${p.gradient[0]}, ${p.gradient[1]})` } as any) : { backgroundColor: p.color }]}>
                <Text style={{ fontSize: 36 }}>{p.icon}</Text>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                <Text style={s.pathLabel}>{p.label}</Text>
                {active ? <Badge variant="success">✓ Selected</Badge> : null}
              </View>
              <Text style={s.pathDesc}>{p.desc}</Text>
              <View style={{ marginTop: 14, gap: 8 }}>
                {p.features.map((f) => (
                  <View key={f} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Text style={{ color: p.color, fontWeight: '700' }}>✓</Text>
                    <Text style={{ fontSize: 13, color: C.ink2 }}>{f}</Text>
                  </View>
                ))}
              </View>
            </Pressable>
          );
        })}
      </View>

      <Card style={{ marginTop: 32, padding: 24 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16 }}>
          <View style={{ flex: 1, minWidth: 280 }}>
            <H3>You're not locked in</H3>
            <Sub style={{ marginTop: 4 }}>Change your path anytime from Settings → Search preferences. We'll keep your existing matches and listings.</Sub>
          </View>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            {/* No skip (Errol, Dec 2 2026): every path, including "I'm not sure yet", is a saved choice. */}
            <Button label="Continue →" size="lg" onPress={onContinue} />
          </View>
        </View>
      </Card>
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
  heroBlock: { marginBottom: 32, maxWidth: 720 },
  kicker: { fontSize: 12, color: C.primaryDark, fontWeight: '800', letterSpacing: 1.4 },
  grid: { flexDirection: 'row', gap: 16, flexWrap: 'wrap' },
  pathCard: { width: 'calc(33.333% - 11px)' as any, padding: 24, backgroundColor: C.bg, borderRadius: R.lg, borderWidth: 1, borderColor: C.line },
  pathIcon: { width: 64, height: 64, borderRadius: 16, alignItems: 'center', justifyContent: 'center', marginBottom: 18 },
  pathLabel: { fontSize: 17, fontWeight: '800', color: C.ink, letterSpacing: -0.2 },
  pathDesc: { fontSize: 14, color: C.ink3, lineHeight: 20 },
});
