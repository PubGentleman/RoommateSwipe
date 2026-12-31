import { nextAfterOccupation } from '../../utils/renterOnboardingFlow';
import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, TextInput, ActivityIndicator, StyleSheet, useWindowDimensions } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useAuth } from '../../contexts/AuthContext';
import { getMyProfile, updateUser } from '../../services/profileService';
import { OCCUPATION_CATEGORIES as CATEGORIES, classifySavedOccupation } from '../../utils/occupationHelpers';
import {
  D3B2,
  D3AuthShell,
  D3Chip,
  D3NoticeBanner,
  D3OnboardingProgress,
  D3OutlineButton,
  D3PrimaryButton,
  D3_PHOTOS,
  FONT_DISPLAY,
  FONT_SANS,
} from '../../components/d3/batch2Tokens';

/**
 * Screen 9 — Occupation picker (O08 · Step 5 of 6, Skippable).
 * Helper explicitly states: "Optional — shown to other renters to help spark matches. Never shown to hosts."
 */
export default function WebOccupationPickerScreen() {
  const navigation = useNavigation<any>();
  const returnToEdit = !!(useRoute<any>()?.params?.returnToEditProfile);
  const { user } = useAuth();
  const { width } = useWindowDimensions();
  const stackButtons = width <= 340;

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<string>('');
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      if (!user?.id) { setLoading(false); return; }
      try {
        const data = await getMyProfile(user.id);
        if (data?.user?.occupation) {
          const next = classifySavedOccupation(data.user.occupation);
          setSelected(next.selected || next.custom || '');
          if (next.custom && !next.selected) setSearch(next.custom);
        }
      } catch { /* non-blocking */ }
      setLoading(false);
    })();
  }, [user?.id]);

  const categoryEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return Object.entries(CATEGORIES)
      .map(([cat, items]) => [
        cat,
        q ? items.filter((item) => item.toLowerCase().includes(q)) : items,
      ] as [string, string[]])
      .filter(([, items]) => items.length > 0);
  }, [search]);

  const goBack = () => {
    try {
      if (returnToEdit) {
        if (navigation.canGoBack()) navigation.goBack();
        else navigation.navigate('WebProfileQuestionnaire' as any);
        return;
      }
      if (user?.onboardingStep === 'profile') { navigation.navigate(nextAfterOccupation() as any); return; }
      if (navigation.canGoBack()) navigation.goBack();
      else navigation.navigate('WebProfile' as any);
    } catch { /* no-op */ }
  };

  const onSkip = () => {
    goBack();
  };

  const onContinue = async () => {
    const occ = (selected || search).trim();
    if (!occ) {
      onSkip();
      return;
    }
    if (!user?.id) return;
    setSaving(true);
    setErrorMsg(null);
    setSavedMsg(null);
    try {
      await updateUser(user.id, { occupation: occ });
      setSavedMsg('Occupation saved.');
      goBack();
    } catch (e: any) {
      setErrorMsg(e?.message || 'Could not save occupation. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <D3AuthShell
      heroImage={D3_PHOTOS.livingRoom}
      heroHeading="Find your NYC home & roommates."
      heroSubheading="Optional details help renters find common ground. Your occupation is never shown to hosts."
      testID="web-occupation-picker-screen"
    >
      <D3OnboardingProgress
        currentStep={5}
        totalSteps={6}
        stepName="Occupation"
        skippable
        onSkip={onSkip}
      />

      <View style={s.headGroup}>
        <Text role="heading" aria-level={1} style={[s.h1, FONT_DISPLAY]}>What do you do?</Text>
        <Text style={[s.lead, FONT_SANS]}>
          Optional — shown to other renters to help spark matches. Never shown to hosts.
        </Text>
      </View>

      {loading ? (
        <View style={s.loadBox}>
          <ActivityIndicator color={D3B2.coral} />
        </View>
      ) : (
        <>
          <View style={s.searchWrap}>
            <View style={s.searchIcon} pointerEvents="none">
              <Feather name="search" size={18} color={D3B2.ink2} />
            </View>
            <TextInput
              value={search}
              onChangeText={(v) => { setSearch(v); if (selected && v.trim()) setSelected(''); }}
              placeholder="Search or type your role"
              placeholderTextColor={D3B2.ink2}
              accessibilityLabel="Search or type your role"
              style={[s.searchInput, FONT_SANS]}
              testID="occupation-search-input"
            />
          </View>

          {categoryEntries.map(([cat, items]) => (
            <View key={cat} style={s.catGroup}>
              <Text style={[s.catLabel, FONT_SANS]}>{cat}</Text>
              <View style={s.chips}>
                {items.map((roleName) => (
                  <D3Chip
                    key={roleName}
                    label={roleName}
                    selected={selected === roleName}
                    onPress={() => {
                      setSelected((cur) => (cur === roleName ? '' : roleName));
                      setSearch('');
                    }}
                    testID={`occupation-chip-${roleName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}
                  />
                ))}
              </View>
            </View>
          ))}

          {categoryEntries.length === 0 && search.trim() ? (
            <Text style={[s.sub, FONT_SANS]}>
              Custom role: &ldquo;{search.trim()}&rdquo; — tap Continue to save it.
            </Text>
          ) : null}

          {errorMsg ? <D3NoticeBanner message={errorMsg} tone="tint" onDismiss={() => setErrorMsg(null)} /> : null}
          {savedMsg ? <D3NoticeBanner message={savedMsg} tone="success" /> : null}

          <View style={[s.btnRow, stackButtons ? s.btnCol : null]}>
            <View style={{ flex: 1 }}>
              <D3OutlineButton title="← Back" onPress={goBack} disabled={saving} testID="occupation-back" />
            </View>
            <View style={{ flex: 1 }}>
              <D3PrimaryButton
                title="Continue →"
                loadingTitle="Saving…"
                loading={saving}
                disabled={saving}
                onPress={onContinue}
                testID="occupation-continue"
              />
            </View>
          </View>
        </>
      )}
    </D3AuthShell>
  );
}

const s = StyleSheet.create({
  headGroup: { gap: 6 },
  h1: { fontSize: 26, fontWeight: '800', color: D3B2.ink, letterSpacing: -0.5, lineHeight: 31 },
  lead: { fontSize: 15, color: D3B2.ink2, lineHeight: 22 },
  loadBox: { paddingVertical: 32, alignItems: 'center' },
  searchWrap: { position: 'relative', justifyContent: 'center' },
  searchIcon: { position: 'absolute', left: 14, zIndex: 1 },
  searchInput: {
    width: '100%',
    minHeight: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: D3B2.lineInput,
    backgroundColor: D3B2.surface,
    color: D3B2.ink,
    fontSize: 16,
    paddingLeft: 42,
    paddingRight: 14,
  },
  catGroup: { gap: 8 },
  catLabel: { fontSize: 14, fontWeight: '700', color: D3B2.ink2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  sub: { fontSize: 14, color: D3B2.ink2, lineHeight: 20 },
  btnRow: { flexDirection: 'row', gap: 10 },
  btnCol: { flexDirection: 'column' },
});
