import { RenterGenderPrefControl } from './SharedLivingGenderPrefControl';
import React, { useState, useEffect, useCallback } from 'react';
import { VerifiedOnlyToggle } from './verification/VerifiedOnlyToggle';
import { verifiedFilterAllowedForRenter } from '../utils/verifiedFilterGate';
import { View, StyleSheet, Modal, Pressable, ScrollView, Platform, Text } from 'react-native';
import { Feather } from './VectorIcons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ThemedText } from './ThemedText';
import { Spacing, BorderRadius } from '../constants/theme';
import { dispatchInsightTrigger } from '../utils/insightRefresh';
import { STANDARD_MAX_VALUE, formatPriceDisplay } from './PricePicker';
import { BudgetRangeSlider } from './BudgetRangeSlider';
import { useTheme } from '@/hooks/useTheme';
import { useRenterAccess } from '../hooks/useRenterAccess';
import { RENTER_PAYWALL_ENABLED } from '../constants/renterPaywall';
import {
  PET_FILTER_OPTIONS, SCHEDULE_FILTER_OPTIONS, passesAdvancedFilters, toggleAdvanced, advancedFilterLabels,
  type PetFilterKey, type ScheduleFilterKey,
} from '../utils/advancedRoommateFilters';
import { palette } from '../constants/tokens';
const ACCENT = palette.coral;

const FILTERS_KEY = 'rhome_match_filters';

export interface MatchFilters {
  budgetMin: number;
  budgetMax: number;
  moveInDate: string | null;
  roomTypes: string[];
  lifestyle: string[];
  searchRadius: number | null;
  minCompatibility: number;
  /** Elite advanced filters (paid renter plans; shown only while RENTER_PAYWALL_ENABLED is ON). */
  pets?: PetFilterKey[];
  schedule?: ScheduleFilterKey[];
  /** Elite advanced filter "verified": only people with a server-trusted phone or ID check. */
  verifiedOnly?: boolean;
}

const BUDGET_MIN = 500;
const BUDGET_MAX = 10000;

export const DEFAULT_FILTERS: MatchFilters = {
  budgetMin: BUDGET_MIN,
  budgetMax: STANDARD_MAX_VALUE,
  moveInDate: null,
  roomTypes: [],
  lifestyle: [],
  searchRadius: 5,
  minCompatibility: 0,
  pets: [],
  schedule: [],
};

const MOVE_IN_OPTIONS = [
  { label: 'ASAP', value: 'asap' },
  { label: 'Within 30 days', value: '30days' },
  { label: 'Within 3 months', value: '3months' },
];

const ROOM_TYPE_OPTIONS = [
  { key: 'Private Room', label: 'Private Room', icon: 'user' as const },
  { key: 'Shared Room', label: 'Shared Room', icon: 'users' as const },
  { key: 'Entire Unit', label: 'Entire Unit', icon: 'home' as const },
  { key: 'Studio', label: 'Studio', icon: 'square' as const },
];

const LIFESTYLE_OPTIONS = ['Pet Friendly', 'Non-Smoker', 'Remote Worker', 'Students OK', 'Night Owl', 'Early Bird'];

const RADIUS_OPTIONS = [
  { label: 'Nearby', value: 2 },
  { label: '5 mi', value: 5 },
  { label: '10 mi', value: 10 },
  { label: '25 mi', value: 25 },
];

const COMPATIBILITY_OPTIONS = [
  { label: 'Any', value: 0 },
  { label: '60%+', value: 60 },
  { label: '75%+', value: 75 },
  { label: '90%+', value: 90 },
];

export const getActiveFilterCount = (filters: MatchFilters): number => {
  const { theme } = useTheme();
  const styles = createStyles(theme);
  let count = 0;
  if (filters.budgetMin > BUDGET_MIN || filters.budgetMax < STANDARD_MAX_VALUE) count++;
  if (filters.moveInDate) count++;
  if (filters.roomTypes.length > 0) count += filters.roomTypes.length;
  if (filters.lifestyle.length > 0) count += filters.lifestyle.length;
  if (filters.searchRadius && filters.searchRadius !== 5) count++;
  if (filters.minCompatibility > 0) count++;
  count += (filters.pets?.length ?? 0) + (filters.schedule?.length ?? 0);
  if (filters.verifiedOnly) count++;
  return count;
};

export const getActiveFilterChips = (filters: MatchFilters): { label: string; key: string }[] => {
  const chips: { label: string; key: string }[] = [];
  if (filters.budgetMin > BUDGET_MIN || filters.budgetMax < STANDARD_MAX_VALUE) {
    chips.push({ label: `${formatPriceDisplay(filters.budgetMin)}-${formatPriceDisplay(filters.budgetMax)}`, key: 'budget' });
  }
  if (filters.moveInDate) {
    const label = MOVE_IN_OPTIONS.find(o => o.value === filters.moveInDate)?.label || filters.moveInDate;
    chips.push({ label, key: 'moveIn' });
  }
  filters.roomTypes.forEach(rt => chips.push({ label: rt, key: `room-${rt}` }));
  filters.lifestyle.forEach(ls => chips.push({ label: ls, key: `life-${ls}` }));
  if (filters.searchRadius && filters.searchRadius !== 5) {
    const opt = RADIUS_OPTIONS.find(o => o.value === filters.searchRadius);
    chips.push({ label: opt?.label || `${filters.searchRadius}mi`, key: 'radius' });
  }
  if (filters.minCompatibility > 0) {
    chips.push({ label: `${filters.minCompatibility}%+ match`, key: 'compat' });
  }
  (filters.pets ?? []).forEach((k) => chips.push({ label: advancedFilterLabels({ pets: [k], schedule: [] })[0], key: 'pet-' + k }));
  (filters.schedule ?? []).forEach((k) => chips.push({ label: advancedFilterLabels({ pets: [], schedule: [k] })[0], key: 'sched-' + k }));
  if (filters.verifiedOnly) chips.push({ label: 'Verified only', key: 'verified' });
  return chips;
};

export const removeFilterChip = (filters: MatchFilters, key: string): MatchFilters => {
  const updated = { ...filters };
  if (key === 'budget') {
    updated.budgetMin = BUDGET_MIN;
    updated.budgetMax = STANDARD_MAX_VALUE;
  } else if (key === 'moveIn') {
    updated.moveInDate = null;
  } else if (key.startsWith('room-')) {
    updated.roomTypes = filters.roomTypes.filter(r => `room-${r}` !== key);
  } else if (key.startsWith('life-')) {
    updated.lifestyle = filters.lifestyle.filter(l => `life-${l}` !== key);
  } else if (key === 'radius') {
    updated.searchRadius = 5;
  } else if (key === 'compat') {
    updated.minCompatibility = 0;
  } else if (key.startsWith('pet-')) {
    updated.pets = (filters.pets ?? []).filter(k => 'pet-' + k !== key);
  } else if (key.startsWith('sched-')) {
    updated.schedule = (filters.schedule ?? []).filter(k => 'sched-' + k !== key);
  } else if (key === 'verified') {
    updated.verifiedOnly = false;
  }
  return updated;
};

export const loadSavedFilters = async (): Promise<MatchFilters> => {
  try {
    const saved = await AsyncStorage.getItem(FILTERS_KEY);
    if (saved) {
      const parsed = { ...DEFAULT_FILTERS, ...JSON.parse(saved) };
      // Keep saved budgets exactly as saved (no rounding to old picker steps).
      if (typeof parsed.budgetMin !== 'number' || !Number.isFinite(parsed.budgetMin)) parsed.budgetMin = DEFAULT_FILTERS.budgetMin;
      if (typeof parsed.budgetMax !== 'number' || !Number.isFinite(parsed.budgetMax)) parsed.budgetMax = DEFAULT_FILTERS.budgetMax;
      return parsed;
    }
  } catch {}
  return { ...DEFAULT_FILTERS };
};

export const saveFilters = async (filters: MatchFilters) => {
  try {
    await AsyncStorage.setItem(FILTERS_KEY, JSON.stringify(filters));
    dispatchInsightTrigger('filter_change');
  } catch {}
};

export const applyFiltersToProfiles = (profiles: any[], filters: MatchFilters): any[] => {
  return profiles.filter(p => {
    if (filters.budgetMin > BUDGET_MIN || filters.budgetMax < STANDARD_MAX_VALUE) {
      if (p.budget && (p.budget < filters.budgetMin || (filters.budgetMax < STANDARD_MAX_VALUE && p.budget > filters.budgetMax))) return false;
    }
    if (filters.moveInDate && p.preferences?.moveInDate) {
      const profileDate = new Date(p.preferences.moveInDate);
      const now = new Date();
      if (filters.moveInDate === 'asap') {
        const twoWeeks = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000);
        if (profileDate > twoWeeks) return false;
      } else if (filters.moveInDate === '30days') {
        const thirtyDays = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
        if (profileDate > thirtyDays) return false;
      } else if (filters.moveInDate === '3months') {
        const threeMonths = new Date(now.getTime() + 90 * 24 * 60 * 60 * 1000);
        if (profileDate > threeMonths) return false;
      }
    }
    if (filters.roomTypes.length > 0) {
      let profileType = 'Private Room';
      if (p.lookingFor === 'entire_apartment') profileType = 'Entire Unit';
      else if (p.preferences?.bedrooms === 1) profileType = 'Studio';
      else if (p.preferences?.bedrooms && p.preferences.bedrooms >= 3) profileType = 'Shared Room';
      if (!filters.roomTypes.includes(profileType)) return false;
    }
    if (filters.lifestyle.length > 0) {
      for (const pref of filters.lifestyle) {
        if (pref === 'Pet Friendly' && p.lifestyle?.pets === false) return false;
        if (pref === 'Non-Smoker' && p.lifestyle?.smoking === true) return false;
        if (pref === 'Remote Worker' && p.lifestyle?.workSchedule && !['Remote', 'Hybrid'].includes(p.lifestyle.workSchedule)) return false;
        if (pref === 'Night Owl' && p.lifestyle?.workSchedule === 'Office') continue;
        if (pref === 'Early Bird' && p.lifestyle?.workSchedule === 'Night Shift') return false;
      }
    }
    if (filters.minCompatibility > 0 && (p.compatibility || 0) < filters.minCompatibility) return false;
    // Elite pets / schedule filters read the real profile columns from the deck row (blank answers are kept).
    if (!passesAdvancedFilters(p._deckRow?.profile ?? null, { pets: filters.pets ?? [], schedule: filters.schedule ?? [] })) return false;
    return true;
  });
};

const SectionLabel = ({ icon, title }: { icon: string; title: string }) => {
  const { theme } = useTheme();
  const styles = createStyles(theme);
  return (
    <View style={styles.sectionLabelRow}>
      <Feather name={icon as any} size={13} color={ACCENT} />
      <ThemedText style={styles.sectionLabel}>{title}</ThemedText>
    </View>
  );
};

interface Props {
  visible: boolean;
  onClose: () => void;
  onApply: (filters: MatchFilters) => void;
  currentFilters: MatchFilters;
  allProfiles: any[];
  userPlan?: string;
  onUpgradePress?: () => void;
  genderPref?: string;
  onGenderPrefChange?: (next: string) => void;
  userId?: string | null;
  onSelfGenderSaved?: (gender: string | null) => void | Promise<void>;
  leadingContent?: React.ReactNode;
}

export const RoommateFilterSheet: React.FC<Props> = ({ visible, onClose, onApply, currentFilters, allProfiles, userPlan = 'basic', onUpgradePress, genderPref = 'any', onGenderPrefChange, userId, onSelfGenderSaved, leadingContent }) => {
  const { theme } = useTheme();
  const styles = createStyles(theme);
  // CTO-65: renters are free; every filter is open. Paid renter plans (RENTER_PAYWALL_ENABLED, default OFF): the lifestyle
  // filter is an Elite "advanced filter" while the switch is ON (budget / move-in / area stay on Plus).
  const renterAccess = useRenterAccess();
  const isLifestyleLocked = renterAccess.eliteLocked('advanced_filters');
  const [filters, setFilters] = useState<MatchFilters>({ ...currentFilters });

  useEffect(() => {
    if (visible) setFilters({ ...currentFilters });
  }, [visible]);

  const activeCount = getActiveFilterCount(filters);
  const liveMatchCount = applyFiltersToProfiles(allProfiles, filters).length;

  const toggleArrayItem = (arr: string[], item: string) =>
    arr.includes(item) ? arr.filter(i => i !== item) : [...arr, item];

  const handleReset = () => {
    setFilters({ ...DEFAULT_FILTERS });
  };

  const handleApply = () => {
    if (isLifestyleLocked) {
      onApply({ ...filters, lifestyle: [], pets: [], schedule: [] });
    } else {
      onApply(filters);
    }
  };

  const handleMinChange = useCallback((val: number) => {
    setFilters(f => ({ ...f, budgetMin: val }));
  }, []);

  const handleMaxChange = useCallback((val: number) => {
    setFilters(f => ({ ...f, budgetMax: val }));
  }, []);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.overlay} onPress={onClose} />
      <View style={styles.sheet}>
        <View style={styles.handle} />
        <ScrollView showsVerticalScrollIndicator={false} style={styles.scrollContent} nestedScrollEnabled keyboardShouldPersistTaps="handled">
          <ThemedText style={styles.title}>Filters</ThemedText>
          {leadingContent}

          <View style={styles.filterCountBar}>
            <Feather name="users" size={14} color={ACCENT} />
            <ThemedText style={styles.filterCountText}>
              Showing <ThemedText style={styles.filterCountNum}>{liveMatchCount}</ThemedText> roommate{liveMatchCount !== 1 ? 'styles' : ''}
            </ThemedText>
          </View>

          <View style={styles.section}>
            <SectionLabel icon="dollar-sign" title="Budget Range" />
            <BudgetRangeSlider
              minValue={filters.budgetMin}
              maxValue={filters.budgetMax}
              onMinChange={handleMinChange}
              onMaxChange={handleMaxChange}
            />
          </View>

          <View style={styles.section}>
            <SectionLabel icon="calendar" title="Move-in Date" />
            <View style={styles.chipRow}>
              {MOVE_IN_OPTIONS.map(opt => {
                const isActive = filters.moveInDate === opt.value;
                return (
                  <Pressable
                    key={opt.value}
                    style={[styles.filterChip, isActive ? styles.filterChipActive : null]}
                    onPress={() => setFilters(f => ({ ...f, moveInDate: isActive ? null : opt.value }))}
                  >
                    <ThemedText style={[styles.filterChipText, isActive ? styles.filterChipTextActive : null]}>{opt.label}</ThemedText>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={styles.section}>
            <SectionLabel icon="home" title="Room Type" />
            <View style={styles.chipRow}>
              {ROOM_TYPE_OPTIONS.map(opt => {
                const isActive = filters.roomTypes.includes(opt.key);
                return (
                  <Pressable
                    key={opt.key}
                    style={[styles.filterChip, isActive ? styles.filterChipActive : null]}
                    onPress={() => setFilters(f => ({ ...f, roomTypes: toggleArrayItem(f.roomTypes, opt.key) }))}
                  >
                    <Feather
                      name={opt.icon}
                      size={12}
                      color={isActive ? '#fff' : 'rgba(255,255,255,0.45)'}
                      style={{ marginRight: 5 }}
                    />
                    <ThemedText style={[styles.filterChipText, isActive ? styles.filterChipTextActive : null]}>{opt.label}</ThemedText>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={styles.section}>
            <View style={styles.sectionHeaderRow}>
              <SectionLabel icon="sun" title="Lifestyle" />
              {isLifestyleLocked ? (
                <View style={styles.lockBadge}>
                  <Feather name="lock" size={10} color="#FFFFFF" />
                  <ThemedText style={styles.lockBadgeText}>Elite</ThemedText>
                </View>
              ) : null}
            </View>
            {isLifestyleLocked ? (
              <Pressable style={styles.lockedOverlay} onPress={onUpgradePress}>
                <View style={styles.lockedChipRow}>
                  {LIFESTYLE_OPTIONS.map(ls => (
                    <View key={ls} style={[styles.filterChip, { opacity: 0.35 }]}>
                      <ThemedText style={[styles.filterChipText, { opacity: 0.5 }]}>{ls}</ThemedText>
                    </View>
                  ))}
                </View>
                <View style={styles.lockedMessage}>
                  <Feather name="lock" size={16} color={ACCENT} />
                  <ThemedText style={styles.lockedMessageText}>Lifestyle filters are part of Rhome Elite. Tap to see plans.</ThemedText>
                </View>
              </Pressable>
            ) : (
              <View style={styles.chipRow}>
                {LIFESTYLE_OPTIONS.map(ls => {
                  const isActive = filters.lifestyle.includes(ls);
                  return (
                    <Pressable
                      key={ls}
                      style={[styles.filterChip, isActive ? styles.filterChipActive : null]}
                      onPress={() => setFilters(f => ({ ...f, lifestyle: toggleArrayItem(f.lifestyle, ls) }))}
                    >
                      <ThemedText style={[styles.filterChipText, isActive ? styles.filterChipTextActive : null]}>{ls}</ThemedText>
                    </Pressable>
                  );
                })}
              </View>
            )}
          </View>

          {onGenderPrefChange ? (
            <View style={styles.section}>
              <RenterGenderPrefControl
                value={genderPref}
                onChange={onGenderPrefChange}
                userId={userId}
                onSelfGenderSaved={onSelfGenderSaved}
                testIDPrefix="native-roommates-gender-pref"
              />
            </View>
          ) : null}

          {RENTER_PAYWALL_ENABLED ? (
            <>
              {([
                { title: 'Pets', icon: 'heart', options: PET_FILTER_OPTIONS, field: 'pets' as const },
                { title: 'Schedule', icon: 'clock', options: SCHEDULE_FILTER_OPTIONS, field: 'schedule' as const },
              ]).map(sec => (
                <View style={styles.section} key={sec.field} testID={'filter-' + sec.field}>
                  <View style={styles.sectionHeaderRow}>
                    <SectionLabel icon={sec.icon} title={sec.title} />
                    {isLifestyleLocked ? (
                      <View style={styles.lockBadge}>
                        <Feather name="lock" size={10} color="#FFFFFF" />
                        <ThemedText style={styles.lockBadgeText}>Elite</ThemedText>
                      </View>
                    ) : null}
                  </View>
                  {isLifestyleLocked ? (
                    <Pressable style={styles.lockedOverlay} onPress={onUpgradePress}>
                      <View style={styles.lockedChipRow}>
                        {sec.options.map(o => (
                          <View key={o.key} style={[styles.filterChip, { opacity: 0.35 }]}>
                            <ThemedText style={[styles.filterChipText, { opacity: 0.5 }]}>{o.label}</ThemedText>
                          </View>
                        ))}
                      </View>
                      <View style={styles.lockedMessage}>
                        <Feather name="lock" size={16} color={ACCENT} />
                        <ThemedText style={styles.lockedMessageText}>{sec.title} filters are part of Rhome Elite. Tap to see plans.</ThemedText>
                      </View>
                    </Pressable>
                  ) : (
                    <View style={styles.chipRow}>
                      {sec.options.map(o => {
                        const list = ((filters as any)[sec.field] ?? []) as string[];
                        const isActive = list.includes(o.key);
                        return (
                          <Pressable
                            key={o.key}
                            testID={'filter-' + sec.field + '-' + o.key}
                            style={[styles.filterChip, isActive ? styles.filterChipActive : null]}
                            onPress={() => setFilters(f => ({ ...f, [sec.field]: toggleAdvanced(((f as any)[sec.field] ?? []) as string[], o.key) }))}
                          >
                            <ThemedText style={[styles.filterChipText, isActive ? styles.filterChipTextActive : null]}>{o.label}</ThemedText>
                          </Pressable>
                        );
                      })}
                    </View>
                  )}
                </View>
              ))}
            </>
          ) : null}

          <View style={styles.section}>
            <SectionLabel icon="map-pin" title="Search Radius" />
            <View style={styles.chipRow}>
              {RADIUS_OPTIONS.map(opt => {
                const isActive = filters.searchRadius === opt.value;
                return (
                  <Pressable
                    key={opt.value}
                    style={[styles.filterChip, isActive ? styles.filterChipActive : null]}
                    onPress={() => setFilters(f => ({ ...f, searchRadius: isActive ? null : opt.value }))}
                  >
                    <ThemedText style={[styles.filterChipText, isActive ? styles.filterChipTextActive : null]}>{opt.label}</ThemedText>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={styles.section}>
            <SectionLabel icon="heart" title="Minimum Compatibility" />
            <View style={styles.compatRow}>
              {COMPATIBILITY_OPTIONS.map(opt => {
                const isActive = filters.minCompatibility === opt.value;
                return (
                  <Pressable
                    key={opt.value}
                    style={[styles.compatChip, isActive ? styles.filterChipActive : null]}
                    onPress={() => setFilters(f => ({ ...f, minCompatibility: opt.value }))}
                  >
                    <ThemedText style={[styles.filterChipText, isActive ? styles.filterChipTextActive : null]}>{opt.label}</ThemedText>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={{ marginTop: 16 }}>
            <VerifiedOnlyToggle
              label='Verified only (phone or ID checked)'
              value={!!filters.verifiedOnly}
              locked={!verifiedFilterAllowedForRenter()}
              onLockedPress={() => onUpgradePress?.()}
              onChange={(v) => setFilters(f => ({ ...f, verifiedOnly: v && verifiedFilterAllowedForRenter() }))}
            />
          </View>

          <View style={{ height: 100 }} />
        </ScrollView>

        <View style={styles.footer}>
          <Pressable style={styles.resetBtn} onPress={handleReset}>
            <ThemedText style={styles.resetBtnText}>Reset</ThemedText>
          </Pressable>
          <Pressable style={styles.applyBtn} onPress={handleApply}>
            <ThemedText style={styles.applyBtnText}>
              Apply{activeCount > 0 ? ` \u00B7 ${activeCount} filter${activeCount !== 1 ? 'styles' : ''}` : ''}
            </ThemedText>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  sheet: {
    backgroundColor: theme.card,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '82%',
    paddingBottom: Platform.OS === 'ios' ? 34 : 16,
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignSelf: 'center',
    marginTop: 12,
    marginBottom: 8,
  },
  scrollContent: {
    paddingHorizontal: 20,
  },
  title: {
    fontSize: 22,
    fontWeight: '700',
    color: theme.text,
    marginBottom: 4,
  },
  filterCountBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(255,107,91,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(255,107,91,0.2)',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginTop: 6,
    marginBottom: 20,
  },
  filterCountText: {
    fontSize: 14,
    color: theme.textSecondary,
    fontWeight: '500',
  },
  filterCountNum: {
    color: ACCENT,
    fontWeight: '800',
  },
  section: {
    marginBottom: 24,
  },
  sectionLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 12,
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: theme.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 0,
  },
  dashText: {
    fontSize: 18,
    color: theme.textSecondary,
    fontWeight: '600',
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  filterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.15)',
  },
  filterChipActive: {
    backgroundColor: ACCENT,
    borderColor: 'transparent',
  },
  filterChipText: {
    fontSize: 13,
    fontWeight: '600',
    color: theme.textSecondary,
  },
  filterChipTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  compatRow: {
    flexDirection: 'row',
    gap: 10,
  },
  compatChip: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 11,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.15)',
  },
  lockBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255,107,91,0.25)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: BorderRadius.full,
  },
  lockBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: ACCENT,
  },
  lockedOverlay: {
    borderRadius: BorderRadius.lg,
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    padding: 12,
    marginTop: 12,
  },
  lockedChipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  lockedMessage: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.08)',
  },
  lockedMessageText: {
    fontSize: 13,
    fontWeight: '600',
    color: ACCENT,
  },
  footer: {
    flexDirection: 'row',
    paddingHorizontal: 20,
    paddingTop: 12,
    gap: 12,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.08)',
  },
  resetBtn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: BorderRadius.lg,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
  },
  resetBtnText: {
    fontSize: 16,
    fontWeight: '600',
    color: theme.textSecondary,
  },
  applyBtn: {
    flex: 2,
    paddingVertical: 14,
    borderRadius: BorderRadius.lg,
    backgroundColor: ACCENT,
    alignItems: 'center',
  },
  applyBtnText: {
    fontSize: 16,
    fontWeight: '700',
    color: theme.text,
  },
});
