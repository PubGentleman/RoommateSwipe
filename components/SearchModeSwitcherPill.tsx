/**
 * One-tap Search-Mode Switcher Pill (Errol-approved, Dec 25 2026).
 *
 * Placements:
 *   - Web: top of the left sidebar directly under the Rhome logo and above nav tabs (`variant="sidebar"`)
 *   - iOS: top header of Explore beside the filters button (`variant="compact"`)
 *   - Fallback: Profile / Settings (`variant="card"`)
 *
 * Writes both users and profiles (apartment_search_type + listing_type_preference) plus local AsyncStorage,
 * updates AuthContext immediately so nav/tabs/filters refresh, and routes renters switching from
 * entire_apartment -> with_roommates to lifestyle onboarding if incomplete.
 */
import React, { useMemo, useState } from 'react';
import { View, Text, Pressable, Modal, StyleSheet, Platform, ActivityIndicator } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useAuth } from '../contexts/AuthContext';
import {
  SEARCH_CHOICES,
  currentSearchChoice,
  searchTypeUpdate,
  shortSearchModeLabel,
  needsLifestyleAfterSwitch,
  type SearchChoice,
} from '../utils/wholeApartment';
export { shortSearchModeLabel, needsLifestyleAfterSwitch };
import { saveRenterIntentStrict } from '../utils/renterIntent';

export type SwitcherVariant = 'sidebar' | 'compact' | 'card';

const SHORT_LABELS: Record<SearchChoice, string> = {
  entire_apartment: 'Whole Apartment',
  with_roommates: 'Roommates',
  have_group: 'With My Group',
};

const ICONS: Record<SearchChoice, keyof typeof Feather.glyphMap> = {
  entire_apartment: 'home',
  with_roommates: 'users',
  have_group: 'layers',
};


export function SearchModeSwitcherPill({
  variant = 'sidebar',
  onSwitched,
  d3 = false,
}: {
  variant?: SwitcherVariant;
  d3?: boolean;
  onSwitched?: (choice: SearchChoice) => void;
}) {
  const { user, applyLocalProfileData } = useAuth();
  const navigation = useNavigation<any>();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState<SearchChoice | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const pd = (user as any)?.profileData ?? {};
  const activeChoice = useMemo<SearchChoice | null>(
    () => currentSearchChoice(pd?.apartment_search_type ?? (user as any)?.apartment_search_type, pd?.listing_type_preference ?? (user as any)?.listing_type_preference),
    [pd?.apartment_search_type, pd?.listing_type_preference, (user as any)?.apartment_search_type, (user as any)?.listing_type_preference],
  );

  if (!user || user.role !== 'renter') return null;

  const pillLabel = activeChoice ? SHORT_LABELS[activeChoice] : 'Set mode';
  const pillIcon = activeChoice ? ICONS[activeChoice] : 'sliders';

  const pick = async (choice: SearchChoice) => {
    if (saving || choice === activeChoice) {
      setOpen(false);
      return;
    }
    setSaving(choice);
    setErr(null);
    const prevChoice = activeChoice;
    const prevUpdates = {
      apartment_search_type: pd?.apartment_search_type ?? (user as any)?.apartment_search_type ?? null,
      listing_type_preference: pd?.listing_type_preference ?? (user as any)?.listing_type_preference ?? 'any',
    };
    const updates = searchTypeUpdate(choice);
    // Single server write via saveRenterIntentStrict; optimistic local mirror rolls back cleanly on error.
    await applyLocalProfileData(updates);
    try {
      if (user.id) {
        await saveRenterIntentStrict(user.id, updates);
      }
      setOpen(false);
      onSwitched?.(choice);

      if (needsLifestyleAfterSwitch(prevChoice, choice, pd, { onboardingStep: (user as any)?.onboardingStep ?? null })) {
        try {
          navigation.navigate(Platform.OS === 'web' ? 'WebRoommateOnboarding' : 'ProfileQuestionnaire');
        } catch { /* ignore */ }
      } else if (choice === 'have_group' && Platform.OS === 'web') {
        try {
          if (typeof window !== 'undefined' && window.location?.search?.includes('tab=roommates')) {
            const url = new URL(window.location.href);
            url.searchParams.delete('tab');
            window.history.replaceState(null, '', url.pathname + url.search + url.hash);
          }
          navigation.navigate('WebMyGroup');
        } catch { /* ignore */ }
      } else if (choice === 'entire_apartment' && Platform.OS !== 'web') {
        // Native: drop out of the Roommates / Groups tabs onto Discover (listings).
        try {
          const state = navigation.getState?.();
          const names: string[] = (state?.routes ?? []).map((r: any) => r?.name);
          if (names.includes('Groups') || names.includes('Roommates')) {
            navigation.navigate('Discover');
          } else {
            navigation.navigate('Discover');
          }
        } catch { /* ignore */ }
      } else if (choice === 'entire_apartment' && Platform.OS === 'web') {
        try {
          const state = navigation.getState?.();
          const curRoute = state?.routes?.[state.index ?? 0];
          const curName = curRoute?.name;
          const nestedRoute = curRoute?.state?.routes?.[curRoute?.state?.index ?? 0];
          const nestedName = nestedRoute?.name;
          const curTab = curRoute?.params?.tab;
          const pathname = typeof window !== 'undefined' ? (window.location?.pathname || '') : '';
          const searchStr = typeof window !== 'undefined' ? (window.location?.search || '') : '';
          const onRoommatesOrGroups =
            curName === 'WebRoommates'
            || curName === 'Roommates'
            || curName === 'RoommatesList'
            || curName === 'WebGroups'
            || curName === 'WebMyGroup'
            || curName === 'WebOpenGroups'
            || nestedName === 'Roommates'
            || nestedName === 'RoommatesList'
            || curTab === 'roommates'
            || /^\/(roommates|groups)(\/|$)/i.test(pathname)
            || /([?&])tab=roommates(&|$)/i.test(searchStr);
          if (onRoommatesOrGroups) {
            if (typeof window !== 'undefined' && window.history?.replaceState) {
              const url = new URL(window.location.href);
              url.searchParams.delete('tab');
              window.history.replaceState(null, '', '/explore' + url.search + url.hash);
            }
            navigation.navigate('WebExplore', { tab: undefined });
          }
        } catch { /* ignore */ }
      }
    } catch {
      await applyLocalProfileData(prevUpdates);
      setErr('Could not switch right now. Please try again.');
    } finally {
      setSaving(null);
    }
  };

  return (
    <>
      {variant === 'sidebar' ? (
        <Pressable
          onPress={() => setOpen(true)}
          testID="search-mode-switcher-pill"
          accessibilityRole="button"
          accessibilityLabel={`Search mode: ${pillLabel}. Tap to switch.`}
          style={st.sidebarPill}
        >
          <View style={st.sidebarIconWrap}>
            <Feather name={pillIcon} size={13} color="#111111" />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={st.sidebarKicker}>LOOKING FOR</Text>
            <Text style={st.sidebarValue} numberOfLines={1}>{pillLabel}</Text>
          </View>
          <Feather name="chevron-down" size={14} color="#4A4F55" />
        </Pressable>
      ) : variant === 'compact' ? (
        <Pressable
          onPress={() => setOpen(true)}
          testID="explore-search-mode-pill"
          accessibilityRole="button"
          accessibilityLabel={`Search mode: ${pillLabel}. Tap to switch.`}
          style={st.compactPill}
        >
          <Feather name={pillIcon} size={13} color="#111111" />
          <Text style={st.compactText} numberOfLines={1}>{pillLabel}</Text>
          <Feather name="chevron-down" size={13} color="#111111" />
        </Pressable>
      ) : (
        <Pressable
          onPress={() => setOpen(true)}
          testID="profile-search-mode-card"
          accessibilityRole="button"
          accessibilityLabel={`What I'm looking for: ${pillLabel}. Tap to change.`}
          style={[st.cardPill, d3 && { minHeight: 44, borderRadius: 16, borderColor: 'rgba(17,17,17,0.08)' }]}
        >
          <View style={st.sidebarIconWrap}>
            <Feather name={pillIcon} size={16} color="#111111" />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={st.cardTitle}>What I'm looking for</Text>
            <Text style={[st.cardSub, d3 && { fontSize: 14, color: '#4B5563' }]}>{pillLabel}</Text>
          </View>
          <Text style={[st.switchTagText, d3 && { fontSize: 14, color: '#C62F28' }]}>Change</Text>
        </Pressable>
      )}

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={st.backdrop} onPress={() => setOpen(false)}>
          <Pressable style={st.sheet} onPress={() => { /* keep open */ }} testID="search-mode-switcher-modal">
            <View style={st.sheetHeader}>
              <Text style={st.sheetTitle}>What are you looking for?</Text>
              <Pressable onPress={() => setOpen(false)} accessibilityRole="button" accessibilityLabel="Close" hitSlop={8}>
                <Feather name="x" size={18} color="#4A4F55" />
              </Pressable>
            </View>
            <Text style={[st.sheetSub, d3 && { fontSize: 14, lineHeight: 20 }]}>Switch anytime. Your tabs and Explore results update right away.</Text>

            <View style={{ gap: 8, marginTop: 12 }}>
              {SEARCH_CHOICES.map((c) => {
                const selected = activeChoice === c.key;
                const isBusy = saving === c.key;
                return (
                  <Pressable
                    key={c.key}
                    onPress={() => { void pick(c.key); }}
                    disabled={!!saving}
                    testID={`search-mode-option-${c.key}`}
                    accessibilityRole="radio"
                    accessibilityState={{ selected, disabled: !!saving }}
                    style={[st.option, selected && st.optionOn, d3 && selected && { borderColor: '#FF5A4A', backgroundColor: '#FFE9E6' }]}
                  >
                    <View style={[st.optIcon, selected && st.optIconOn, d3 && selected && { backgroundColor: '#FF5A4A', borderColor: '#FF5A4A' }]}>
                      <Feather name={ICONS[c.key]} size={16} color={selected ? '#111111' : '#4A4F55'} />
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={st.optLabel}>{c.label}</Text>
                      <Text style={[st.optDesc, d3 && { fontSize: 14, lineHeight: 20 }]}>{c.desc}</Text>
                    </View>
                    {isBusy ? (
                      <ActivityIndicator size="small" color="#111111" />
                    ) : selected ? (
                      <Feather name="check" size={18} color="#111111" />
                    ) : null}
                  </Pressable>
                );
              })}
            </View>
            {err ? <Text style={[st.err, d3 && { fontSize: 14 }]} accessibilityRole="alert">{err}</Text> : null}
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

const st = StyleSheet.create({
  sidebarPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 8,
    paddingVertical: 8,
    marginBottom: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E4E6EB',
    backgroundColor: '#FFFFFF',
  },
  sidebarIconWrap: {
    width: 24,
    height: 24,
    borderRadius: 6,
    backgroundColor: '#FFF3D1',
    borderWidth: 1,
    borderColor: '#E4E6EB',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  sidebarKicker: {
    fontSize: 9.5,
    fontWeight: '700',
    letterSpacing: 0.5,
    color: '#4A4F55',
  },
  sidebarValue: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#111111',
  },
  switchTag: {
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: '#F2F3F5',
    borderWidth: 1,
    borderColor: '#D4D4D0',
  },
  switchTagText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#111111',
  },
  compactPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#E4E6EB',
    backgroundColor: '#FFFFFF',
    maxWidth: 155,
  },
  compactText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#111111',
    flexShrink: 1,
  },
  cardPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E4E6EB',
    backgroundColor: '#FFFFFF',
  },
  cardTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#111111',
  },
  cardSub: {
    fontSize: 13,
    color: '#4A4F55',
    marginTop: 1,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(17,17,17,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  sheet: {
    width: '100%',
    maxWidth: 400,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E4E6EB',
    backgroundColor: '#FFFFFF',
    padding: 18,
    ...(Platform.OS === 'web' ? ({ boxShadow: '0 12px 32px rgba(0,0,0,0.18)' } as any) : {}),
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  sheetTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#111111',
  },
  sheetSub: {
    fontSize: 13,
    lineHeight: 19,
    color: '#4A4F55',
    marginTop: 4,
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#D4D4D0',
    backgroundColor: '#FFFFFF',
  },
  optionOn: {
    borderColor: '#E4E6EB',
    borderWidth: 2,
    backgroundColor: '#FFF9E8',
  },
  optIcon: {
    width: 34,
    height: 34,
    borderRadius: 8,
    backgroundColor: '#F2F3F5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  optIconOn: {
    backgroundColor: '#FFB000',
    borderWidth: 1,
    borderColor: '#E4E6EB',
  },
  optLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: '#111111',
  },
  optDesc: {
    fontSize: 12,
    lineHeight: 17,
    color: '#4A4F55',
    marginTop: 2,
  },
  err: {
    fontSize: 12,
    color: '#B91C1C',
    marginTop: 10,
  },
});
