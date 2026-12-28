import { WAVE2_D3 } from '../../theme/wave2D3';
import React, { useState, useEffect } from 'react';
import {
  View,
  StyleSheet,
  Pressable,
  Text,
  ActivityIndicator,
  Platform,
} from 'react-native';
import WebWhatAreYouLookingForScreen from '../web/WebWhatAreYouLookingForScreen';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../contexts/AuthContext';
import { supabase } from '../../lib/supabase';
import { withTimeout } from '../../utils/asyncHelpers';
import { saveRenterIntent } from '../../utils/renterIntent';
import { BEDROOM_CHOICES, WHOLE_APARTMENT_GROUP_CHOICES, wholeApartmentIntent, type BedroomChoice, type WholeApartmentGroupChoice } from '../../utils/wholeApartment';
import { RhomeLogo } from '../../components/RhomeLogo';
import { useTheme } from '@/hooks/useTheme';

import { palette } from '../../constants/tokens';
type SearchType = 'solo' | 'with_partner' | 'with_roommates' | 'have_group' | 'entire_apartment';
type ListingPref = 'room' | 'entire_apartment' | 'any';

const PATHS = [
  {
    id: 'roommates',
    label: 'Find roommates',
    icon: 'users' as const,
    color: palette.coral,
    description: 'Find compatible people to share a place with',
    searchType: 'with_roommates' as SearchType,
    listingPref: 'room' as ListingPref,
  },
  {
    id: 'solo',
    label: 'Find a room',
    icon: 'home' as const,
    color: palette.coral,
    description: 'Browse private rooms and studios with direct host messaging',
    searchType: 'solo' as SearchType,
    listingPref: 'room' as ListingPref,
  },
  {
    id: 'entire_apartment',
    label: 'Find a whole apartment',
    icon: 'home' as const,
    color: palette.coral,
    description: 'Rent an entire apartment on your own or with your group',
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
}

const CHIP = (on: boolean, theme: any) => ({ minHeight: 44, justifyContent: 'center',
                      paddingHorizontal: 14, paddingVertical: 10, borderRadius: 999, borderWidth: 1,
                      borderColor: on ? palette.coral : theme.surface2,
                      backgroundColor: on ? palette.coral : theme.card,
                    } as const);

export default function WhatAreYouLookingForScreen({ onComplete, isSettings, initialIntent, initialSubIntent }: Props) {
  if (Platform.OS === 'web') return <WebWhatAreYouLookingForScreen onComplete={() => onComplete()} isSettings={isSettings} />;
  const { theme } = useTheme();
  const styles = createStyles(theme);
  const insets = useSafeAreaInsets();
  const { user, updateUser } = useAuth();
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  // CTO-159: "Find a whole apartment" asks bedrooms needed + optional group choice (default: on my own) before saving.
  const [bedrooms, setBedrooms] = useState<BedroomChoice | null>(null);
  const [groupChoice, setGroupChoice] = useState<WholeApartmentGroupChoice>('on_my_own');
  const { applyLocalProfileData } = useAuth() as any;
  const [saving, setSaving] = useState(false);
  const [confirmAction, setConfirmAction] = useState<{
    title: string;
    message: string;
    onConfirm: () => void;
  } | null>(null);

  useEffect(() => {
    if (isSettings) {
      const currentSearch = user?.profileData?.apartment_search_type;
      if (currentSearch === 'with_roommates') {
        setSelectedPath('roommates');
      } else if (currentSearch) {
        setSelectedPath('entire_apartment');
      }
    }
  }, []);

  const doSave = async (path: typeof PATHS[0]) => {
    if (!user) return;
    setSaving(true);

    const updates: { apartment_search_type: string; listing_type_preference: string; household_size?: number; desired_bedrooms?: number } =
      path.id === 'entire_apartment'
        ? wholeApartmentIntent(bedrooms, groupChoice)
        : {
            apartment_search_type: path.searchType,
            listing_type_preference: path.listingPref,
          };
    const groupWhole = path.id === 'entire_apartment' && groupChoice === 'with_group';

    updateUser({
      profileData: {
        ...user.profileData,
        ...updates,
      },
    });
    try { await applyLocalProfileData?.(updates); } catch { /* local mirror only */ }

    onComplete(groupWhole ? 'create_group' : path.searchType === 'with_roommates' ? 'find_roommates' : 'browse_listings');

    saveRenterIntent(user.id, updates).catch(err => console.warn('[Intent] Background sync failed:', err));
  };

  const handleSelect = async (path: typeof PATHS[0]) => {
    if (saving) return;
    setSelectedPath(path.id);

    // Whole apartment: reveal the household question and wait for an answer instead of saving right away.
    if (path.id === 'entire_apartment') {
      return;
    }

    const currentSearch = user?.profileData?.apartment_search_type;

    if (isSettings && currentSearch && currentSearch !== path.searchType) {
      const wasMatching = currentSearch === 'with_roommates';
      const willMatch = path.searchType === 'with_roommates';
      const wasGroup = currentSearch === 'have_group';

      if (wasMatching && !willMatch) {
        setConfirmAction({
          title: 'Leave Roommate Matching?',
          message: 'This will remove you from roommate matching and Pi auto-groups. Continue?',
          onConfirm: async () => {
            setConfirmAction(null);
            await doSave(path);
          },
        });
        setSelectedPath(null);
        return;
      } else if (wasGroup) {
        setConfirmAction({
          title: 'Leave Your Group?',
          message: 'Changing your search intent will remove you from your current group. Continue?',
          onConfirm: async () => {
            setConfirmAction(null);
            await doSave(path);
          },
        });
        setSelectedPath(null);
        return;
      } else if (!wasMatching && willMatch) {
        setConfirmAction({
          title: 'Join Roommate Matching',
          message: "You'll be added to the roommate matching pool. Pi will start looking for your ideal roommates!",
          onConfirm: async () => {
            setConfirmAction(null);
            await doSave(path);
          },
        });
        setSelectedPath(null);
        return;
      }
    }

    await doSave(path);
  };

  const confirmWholeApartment = async () => {
    if (saving || bedrooms == null) return;
    const path = PATHS.find((p) => p.id === 'entire_apartment')!;
    const effective = groupChoice === 'with_group' ? 'have_group' : 'entire_apartment';
    const currentSearch = user?.profileData?.apartment_search_type;
    if (isSettings && currentSearch && currentSearch !== effective) {
      if (currentSearch === 'with_roommates') {
        setConfirmAction({
          title: 'Leave Roommate Matching?',
          message: 'This will remove you from roommate matching and Pi auto-groups. Continue?',
          onConfirm: async () => { setConfirmAction(null); await doSave(path); },
        });
        return;
      }
      if (currentSearch === 'have_group' && effective !== 'have_group') {
        setConfirmAction({
          title: 'Leave Your Group?',
          message: 'Changing your search intent will remove you from your current group. Continue?',
          onConfirm: async () => { setConfirmAction(null); await doSave(path); },
        });
        return;
      }
    }
    await doSave(path);
  };

  const currentSearchType = user?.profileData?.apartment_search_type;
  const getCurrentPathId = () => {
    if (!currentSearchType) return null;
    if (currentSearchType === 'with_roommates') return 'roommates';
    if (currentSearchType === 'solo') return 'solo';
    return 'entire_apartment';
  };
  const currentPathId = getCurrentPathId();

  return (
    <View style={[styles.container, { paddingTop: insets.top + 20, paddingBottom: insets.bottom + 20 }]}>
      <View style={styles.header}>
        {isSettings ? (
          <Pressable onPress={() => onComplete()} style={styles.backBtn} hitSlop={12}>
            <Feather name="arrow-left" size={20} color={theme.textMuted} />
          </Pressable>
        ) : (
          <RhomeLogo variant="horizontal" size="sm" />
        )}
      </View>

      <View style={styles.content}>
        <Text style={styles.headline}>What are you looking for?</Text>
        <Text style={styles.subheadline}>This personalizes your Rhome experience</Text>

        {PATHS.map((path) => {
          const isSelected = selectedPath === path.id;
          const isCurrent = isSettings && currentPathId === path.id;
          return (
            <Pressable
              key={path.id}
              onPress={() => handleSelect(path)}
              disabled={saving}
              style={({ pressed }) => [
                styles.optionCard,
                isCurrent ? { borderColor: path.color, borderWidth: 2, backgroundColor: `${path.color}10` } : null,
                isSelected ? { borderColor: path.color, backgroundColor: `${path.color}15` } : null,
                { opacity: pressed ? 0.8 : (saving && selectedPath !== path.id ? 0.5 : 1) },
              ]}
            >
              <View style={[styles.iconWrap, { backgroundColor: `${path.color}20` }]}>
                <Feather name={path.icon} size={24} color="#C62F28" />
              </View>
              <View style={styles.textWrap}>
                <Text style={styles.optionLabel}>{path.label}</Text>
                <Text style={styles.optionDesc}>{path.description}</Text>
                {isCurrent ? <Text style={[styles.currentTag, { color: '#C62F28' }]}>Current</Text> : null}
              </View>
              {saving && selectedPath === path.id ? (
                <ActivityIndicator size="small" color={path.color} />
              ) : null}
            </Pressable>
          );
        })}
        {selectedPath === 'entire_apartment' ? (
          <View style={{ marginTop: 8 }} testID="intent-whole-followup">
            <Text style={[styles.optionLabel, { marginBottom: 8 }]}>Bedrooms needed</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {BEDROOM_CHOICES.map((h) => {
                const on = bedrooms === h.value;
                return (
                  <Pressable
                    key={h.value}
                    onPress={() => setBedrooms(h.value)}
                    disabled={saving}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                    testID={'intent-bedrooms-' + h.value}
                    style={CHIP(on, theme)}
                  >
                    <Text style={{ fontSize: 14, fontWeight: '700', color: on ? '#111111' : theme.text }}>{h.label}</Text>
                  </Pressable>
                );
              })}
            </View>
            <Text style={[styles.optionLabel, { marginTop: 16, marginBottom: 8 }]}>Applying with a group on Rhome?</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {WHOLE_APARTMENT_GROUP_CHOICES.map((g) => {
                const on = groupChoice === g.value;
                return (
                  <Pressable
                    key={g.value}
                    onPress={() => setGroupChoice(g.value)}
                    disabled={saving}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                    testID={'intent-group-choice-' + g.value}
                    style={CHIP(on, theme)}
                  >
                    <Text style={{ fontSize: 14, fontWeight: '700', color: on ? '#111111' : theme.text }}>{g.label}</Text>
                  </Pressable>
                );
              })}
            </View>
            <Pressable
              onPress={() => { void confirmWholeApartment(); }}
              disabled={saving || bedrooms == null}
              accessibilityRole="button"
              accessibilityState={{ disabled: saving || bedrooms == null }}
              testID="intent-whole-continue"
              style={{ marginTop: 16, alignSelf: 'flex-start', paddingHorizontal: 22, paddingVertical: 12, borderRadius: 999, backgroundColor: palette.coral, opacity: bedrooms == null ? 0.5 : 1 }}
            >
              <Text style={{ fontSize: 15, fontWeight: '800', color: '#111111' }}>Continue</Text>
            </Pressable>
          </View>
        ) : null}
      </View>

      {confirmAction ? (
        <View style={styles.confirmOverlay}>
          <View style={styles.confirmBox}>
            <Text style={styles.confirmTitle}>{confirmAction.title}</Text>
            <Text style={styles.confirmMessage}>{confirmAction.message}</Text>
            <View style={styles.confirmButtons}>
              <Pressable
                style={styles.confirmCancelBtn}
                onPress={() => { setConfirmAction(null); setSelectedPath(null); }}
              >
                <Text style={styles.confirmCancelText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={styles.confirmOkBtn}
                onPress={confirmAction.onConfirm}
              >
                <Text style={styles.confirmOkText}>Continue</Text>
              </Pressable>
            </View>
          </View>
        </View>
      ) : null}
    </View>
  );
}

const createStyles = (theme: any) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: WAVE2_D3.canvas,
  },
  header: {
    height: 44,
    justifyContent: 'center',
    paddingHorizontal: 24,
    marginBottom: 8,
  },
  backBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: theme.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    flex: 1,
    paddingHorizontal: 24,
  },
  headline: {
    fontSize: 28,
    fontWeight: '800',
    color: theme.text,
    marginBottom: 8,
  },
  subheadline: {
    fontSize: 15,
    color: theme.textSecondary,
    marginBottom: 32,
  },
  optionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.card,
    borderWidth: 1,
    borderColor: 'rgba(17,17,17,0.08)',
    borderRadius: 16,
    padding: 20,
    marginBottom: 16,
  },
  iconWrap: {
    width: 52,
    height: 52,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 16,
  },
  textWrap: {
    flex: 1,
  },
  optionLabel: {
    fontSize: 18,
    fontWeight: '700',
    color: theme.text,
    marginBottom: 4,
  },
  optionDesc: {
    fontSize: 14,
    color: theme.textSecondary,
    lineHeight: 18,
  },
  currentTag: {
    fontSize: 14,
    fontWeight: '600',
    marginTop: 4,
  },
  confirmOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.6)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 100,
  },
  confirmBox: {
    backgroundColor: theme.card,
    borderRadius: 16,
    padding: 24,
    marginHorizontal: 32,
    width: '85%',
    maxWidth: 340,
  },
  confirmTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: theme.text,
    marginBottom: 8,
    textAlign: 'center',
  },
  confirmMessage: {
    fontSize: 14,
    color: theme.textMuted,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 20,
  },
  confirmButtons: {
    flexDirection: 'row',
    gap: 12,
  },
  confirmCancelBtn: { minHeight: 44, justifyContent: 'center',
    flex: 1,
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: theme.surface2,
    alignItems: 'center',
  },
  confirmCancelText: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.textMuted,
  },
  confirmOkBtn: { minHeight: 44, justifyContent: 'center',
    flex: 1,
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: palette.coral,
    alignItems: 'center',
  },
  confirmOkText: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.text,
  },
});
