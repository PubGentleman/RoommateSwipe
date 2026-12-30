import React, { useState, useEffect } from 'react';
import { HOST_FILTERS_ENABLED } from '../utils/placesFilters/hostFilters';
import {
  View, Text, ScrollView, Pressable, Modal, StyleSheet, Switch,
} from 'react-native';
import { Feather } from './VectorIcons';
import { useAuth } from '../contexts/AuthContext';
import { normalizeRenterPlan, getRenterPlanLimits } from '../constants/renterPlanLimits';
import { SUBWAY_LINE_COLORS } from '../constants/transitData';
import { PlanBadgeInline } from './LockedFeatureOverlay';
import { STANDARD_MAX_VALUE } from './PricePicker';
import { BudgetRangeSlider } from './BudgetRangeSlider';
import {
  ALL_AMENITIES,
  AMENITY_CATEGORIES,
  AmenityCategory,
} from '../constants/amenities';
import type { AdvancedPropertyFilter } from '../types/models';
import { LEASE_TERM_OPTIONS } from '../utils/leaseTerm';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/hooks/useTheme';
import { palette } from '../constants/tokens';
const ACCENT = palette.coral;

interface Props {
  visible: boolean;
  filters: AdvancedPropertyFilter;
  onApply: (filters: AdvancedPropertyFilter) => void;
  onClose: () => void;
  resultCount: number;
  /** Dec 29: quick filters / unit type moved here from the chip rows under the search bar. */
  extraTop?: React.ReactNode;
}

const BEDROOM_OPTIONS = [
  { label: 'Any', value: undefined as number | undefined },
  { label: 'Studio', value: 0 },
  { label: '1', value: 1 },
  { label: '2', value: 2 },
  { label: '3', value: 3 },
  { label: '4+', value: 4 },
];

const MOVE_IN_OPTIONS = [
  { label: 'Available Now', key: 'now' },
  { label: 'This Month', key: 'month' },
  { label: 'Next 3 Months', key: '3months' },
];

const SORT_OPTIONS: { label: string; value: AdvancedPropertyFilter['sortBy'] }[] = [
  { label: 'Relevance', value: 'relevance' },
  { label: 'Sorted by Fit', value: 'fit' },
  { label: 'Price Low', value: 'price_low' },
  { label: 'Price High', value: 'price_high' },
  { label: 'Newest', value: 'newest' },
  { label: 'Rating', value: 'rating' },
];

const SUBWAY_LINES = Object.keys(SUBWAY_LINE_COLORS).filter(
  l => !['PATH', 'LIRR', 'Metro-North'].includes(l)
);

export default function AdvancedFilterSheet({ visible, filters, onApply, onClose, resultCount, extraTop }: Props) {
  const { theme } = useTheme();
  const styles = createStyles(theme);
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const renterPlan = normalizeRenterPlan(user?.subscription?.plan);
  const renterLimits = getRenterPlanLimits(renterPlan);

  const [temp, setTemp] = useState<AdvancedPropertyFilter>({ ...filters });
  const [expanded, setExpanded] = useState<Set<string>>(new Set(['price']));
  const [expandedAmenities, setExpandedAmenities] = useState<Set<AmenityCategory>>(new Set(['unit_features']));

  useEffect(() => {
    if (visible) setTemp({ ...filters });
  }, [visible]);

  const toggleSection = (styles: string) => {
    setExpanded(prev => {
      const next = new Set(prev);
      next.has(styles) ? next.delete(styles) : next.add(styles);
      return next;
    });
  };

  const set = <K extends keyof AdvancedPropertyFilter>(key: K, value: AdvancedPropertyFilter[K]) => {
    setTemp(prev => ({ ...prev, [key]: value }));
  };

  const resetFilters = () => setTemp({});

  const activeCount = Object.entries(temp).filter(([_, v]) => {
    if (v === undefined || v === null || v === 'any') return false;
    if (Array.isArray(v) && v.length === 0) return false;
    return true;
  }).length;

  const renderSectionHeader = (id: string, title: string, locked?: boolean) => {
    const isExpanded = expanded.has(id);
    return (
      <Pressable style={styles.sectionHeader} onPress={() => toggleSection(id)}>
        <View style={styles.sectionLeft}>
          <Text style={styles.sectionTitle}>{title}</Text>
          {locked ? <PlanBadgeInline plan="Plus" locked /> : null}
        </View>
        <Feather name={isExpanded ? 'chevron-up' : 'chevron-down'} size={16} color="rgba(255,255,255,0.4)" />
      </Pressable>
    );
  };

  const renderLockedMessage = (feature: string) => (
    <View style={styles.lockedBox}>
      <Feather name="lock" size={14} color="#F39C12" />
      <Text style={styles.lockedText}>Super messages are free during beta: every renter and host can send up to 5 a day (2 a day during the first 24 hours of a new account). Planned paid options — Free during beta · Coming soon: Plus $14.99/mo (3 a week), Elite $29.99/mo (7 a week), and packs of 3 for $2.99 or 10 for $7.99.</Text>
    </View>
  );

  const renderChip = (label: string, active: boolean, onPress: () => void) => (
    <Pressable key={label} style={[styles.chip, active && styles.chipActive]} onPress={onPress}>
      <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
    </Pressable>
  );

  const handleMoveIn = (key: string) => {
    const now = new Date();
    if (key === 'now') {
      set('availableNow', !temp.availableNow);
      set('moveInDateStart', undefined);
      set('moveInDateEnd', undefined);
    } else if (key === 'month') {
      const end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
      set('availableNow', false);
      set('moveInDateStart', now.toISOString().split('T')[0]);
      set('moveInDateEnd', end.toISOString().split('T')[0]);
    } else if (key === '3months') {
      const end = new Date(now.getFullYear(), now.getMonth() + 3, 0);
      set('availableNow', false);
      set('moveInDateStart', now.toISOString().split('T')[0]);
      set('moveInDateEnd', end.toISOString().split('T')[0]);
    }
  };

  const getMoveInActive = (key: string) => {
    if (key === 'now') return !!temp.availableNow;
    if (key === 'month') return !!temp.moveInDateEnd && !temp.availableNow && !temp.moveInDateEnd?.includes(String(new Date().getMonth() + 3));
    if (key === '3months') return !!temp.moveInDateEnd && temp.moveInDateEnd?.includes(String(new Date().getMonth() + 3));
    return false;
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={styles.container}>
        <View style={styles.header}>
          <Pressable onPress={onClose} hitSlop={12}>
            <Feather name="x" size={22} color="#fff" />
          </Pressable>
          <Text style={styles.headerTitle}>Filters</Text>
          <View style={styles.headerRight}>
            {activeCount > 0 ? (
              <Pressable onPress={resetFilters} hitSlop={8}>
                <Text style={styles.resetText}>Reset</Text>
              </Pressable>
            ) : <View style={{ width: 40 }} />}
          </View>
        </View>

        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 120 }}>
          {extraTop}
          {renderSectionHeader('price', 'Price Range')}
          {expanded.has('price') ? (
            <View style={styles.sectionContent}>
              <BudgetRangeSlider
                minValue={temp.minPrice || 0}
                maxValue={temp.maxPrice || STANDARD_MAX_VALUE}
                onMinChange={val => set('minPrice', val > 0 ? val : undefined)}
                onMaxChange={val => set('maxPrice', val < STANDARD_MAX_VALUE ? val : undefined)}
                height={120}
              />
              <View style={styles.chipRow}>
                {[1500, 2000, 2500, 3000, 4000].map(price =>
                  renderChip(
                    `Under $${(price / 1000).toFixed(price % 1000 === 0 ? 0 : 1)}k`,
                    temp.maxPrice === price,
                    () => set('maxPrice', temp.maxPrice === price ? undefined : price)
                  )
                )}
              </View>
            </View>
          ) : null}

          {renderSectionHeader('bedrooms', 'Bedrooms')}
          {expanded.has('bedrooms') ? (
            <View style={styles.sectionContent}>
              <View style={styles.chipRow}>
                {BEDROOM_OPTIONS.map(opt =>
                  renderChip(
                    opt.label,
                    temp.minBedrooms === opt.value,
                    () => set('minBedrooms', opt.value)
                  )
                )}
              </View>
            </View>
          ) : null}

          {/* Transit filters are free for everyone (Errol, Dec 29 2026: renter paywall off in beta). */}
          {renderSectionHeader('transit', 'Transit Lines', false)}
          {expanded.has('transit') ? (
            false ? renderLockedMessage('transit filters') : (
              <View style={styles.sectionContent}>
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  <View style={styles.transitRow}>
                    {SUBWAY_LINES.map(line => {
                      const isSelected = temp.transitLines?.includes(line);
                      const color = SUBWAY_LINE_COLORS[line] || '#999';
                      return (
                        <Pressable
                          key={line}
                          style={[
                            styles.transitBadge,
                            { backgroundColor: isSelected ? color : 'rgba(255,255,255,0.08)', borderColor: color },
                          ]}
                          onPress={() => {
                            const current = temp.transitLines || [];
                            set('transitLines',
                              isSelected ? current.filter(l => l !== line) : [...current, line]
                            );
                          }}
                        >
                          <Text style={[styles.transitText, { color: isSelected ? '#fff' : color }]}>{line}</Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </ScrollView>
                <Text style={styles.subLabel}>Max walk to transit</Text>
                <View style={styles.chipRow}>
                  {[5, 10, 15, 20].map(min =>
                    renderChip(
                      `${min} min`,
                      temp.maxWalkToTransitMin === min,
                      () => set('maxWalkToTransitMin', temp.maxWalkToTransitMin === min ? undefined : min)
                    )
                  )}
                </View>
              </View>
            )
          ) : null}

          {renderSectionHeader('moveIn', 'Move-in Date')}
          {expanded.has('moveIn') ? (
            <View style={styles.sectionContent}>
              <View style={styles.chipRow}>
                {MOVE_IN_OPTIONS.map(opt =>
                  renderChip(
                    opt.label,
                    getMoveInActive(opt.key),
                    () => handleMoveIn(opt.key)
                  )
                )}
              </View>
            </View>
          ) : null}

          {renderSectionHeader('propertyType', 'Property Type')}
          {expanded.has('propertyType') ? (
            <View style={styles.sectionContent}>
              <Text style={styles.subLabel}>Room Type</Text>
              <View style={styles.chipRow}>
                {(['any', 'room', 'entire'] as const).map(type =>
                  renderChip(
                    type === 'any' ? 'Any' : type === 'room' ? 'Room' : 'Entire',
                    temp.roomType === type,
                    () => set('roomType', type)
                  )
                )}
              </View>
              <Text style={styles.subLabel}>Lease Type</Text>
              <View style={styles.chipRow}>
                {(['any', 'lease', 'sublet'] as const).map(type =>
                  renderChip(
                    type.charAt(0).toUpperCase() + type.slice(1),
                    temp.leaseType === type,
                    () => set('leaseType', type)
                  )
                )}
              </View>
              <Text style={styles.subLabel}>Lease Length</Text>
              <View style={styles.chipRow}>
                {LEASE_TERM_OPTIONS.map(o =>
                  renderChip(
                    o.label,
                    !!temp.leaseLengths?.includes(o.value),
                    () => {
                      const cur = temp.leaseLengths ?? [];
                      set('leaseLengths', cur.includes(o.value) ? cur.filter(x => x !== o.value) : [...cur, o.value]);
                    }
                  )
                )}
              </View>
            </View>
          ) : null}

          {HOST_FILTERS_ENABLED ? (
            <>
          {renderSectionHeader('host', 'Host Preferences', !renterLimits.hasAdvancedFilters)}
          {expanded.has('host') ? (
            !renterLimits.hasAdvancedFilters ? renderLockedMessage('host filters') : (
              <View style={styles.sectionContent}>
                <View style={styles.chipRow}>
                  {(['any', 'individual', 'agent', 'company'] as const).map(type =>
                    renderChip(
                      type === 'any' ? 'Any' : type.charAt(0).toUpperCase() + type.slice(1),
                      temp.hostType === type,
                      () => set('hostType', type)
                    )
                  )}
                </View>
                <Text style={styles.subLabel}>Min host rating</Text>
                <View style={styles.chipRow}>
                  {[3, 3.5, 4, 4.5].map(rating =>
                    renderChip(
                      `${rating}+`,
                      temp.minHostRating === rating,
                      () => set('minHostRating', temp.minHostRating === rating ? undefined : rating)
                    )
                  )}
                </View>
              </View>
            )
          ) : null}
            </>
          ) : null}

          {renderSectionHeader('amenities', 'Amenities')}
          {expanded.has('amenities') ? (
            <View style={styles.sectionContent}>
              <View style={styles.chipRow}>
                {[
                  { label: 'Pet Friendly', key: 'petFriendly' as const },
                  { label: 'No Fee', key: 'noFee' as const },
                  { label: 'Furnished', key: 'furnished' as const },
                  { label: 'Utilities Incl.', key: 'utilitiesIncluded' as const },
                ].map(item =>
                  renderChip(
                    item.label,
                    !!temp[item.key],
                    () => set(item.key, !temp[item.key])
                  )
                )}
              </View>
              {AMENITY_CATEGORIES.map(category => {
                const categoryAmenities = ALL_AMENITIES.filter(a => a.category === category.key);
                const selectedInCategory = categoryAmenities.filter(a =>
                  temp.amenities?.includes(a.id)
                ).length;
                const isExpCat = expandedAmenities.has(category.key);
                return (
                  <View key={category.key} style={styles.amenityCat}>
                    <Pressable
                      style={styles.amenityCatHeader}
                      onPress={() => {
                        setExpandedAmenities(prev => {
                          const next = new Set(prev);
                          next.has(category.key) ? next.delete(category.key) : next.add(category.key);
                          return next;
                        });
                      }}
                    >
                      <View style={styles.amenityCatLeft}>
                        <Feather name={category.icon} size={14} color="rgba(255,255,255,0.5)" />
                        <Text style={styles.amenityCatLabel}>{category.label}</Text>
                        {selectedInCategory > 0 ? (
                          <View style={styles.catBadge}>
                            <Text style={styles.catBadgeText}>{selectedInCategory}</Text>
                          </View>
                        ) : null}
                      </View>
                      <Feather name={isExpCat ? 'chevron-up' : 'chevron-down'} size={14} color="rgba(255,255,255,0.4)" />
                    </Pressable>
                    {isExpCat ? (
                      <View style={styles.amenityWrap}>
                        {categoryAmenities.map(amenity => {
                          const isSelected = temp.amenities?.includes(amenity.id) || false;
                          return (
                            <Pressable
                              key={amenity.id}
                              style={[styles.amenityChip, isSelected && styles.amenityChipActive]}
                              onPress={() => {
                                const current = temp.amenities || [];
                                set('amenities',
                                  isSelected ? current.filter(a => a !== amenity.id) : [...current, amenity.id]
                                );
                              }}
                            >
                              <Feather name={amenity.icon} size={12} color={isSelected ? '#111111' : '#65676B'} style={{ marginRight: 4 }} />
                              <Text style={[styles.amenityText, isSelected && styles.amenityTextActive]}>{amenity.label}</Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    ) : null}
                  </View>
                );
              })}
            </View>
          ) : null}

          {renderSectionHeader('roommate', 'Roommate Situation', !renterLimits.hasAdvancedFilters)}
          {expanded.has('roommate') ? (
            !renterLimits.hasAdvancedFilters ? renderLockedMessage('roommate filters') : (
              <View style={styles.sectionContent}>
                <View style={styles.switchRow}>
                  <Text style={styles.switchLabel}>Host lives in unit</Text>
                  <Switch
                    value={temp.hostLivesIn === true}
                    onValueChange={(v) => set('hostLivesIn', v ? true : null)}
                    trackColor={{ false: 'rgba(255,255,255,0.1)', true: palette.amber }}
                    thumbColor="#fff"
                  />
                </View>
              </View>
            )
          ) : null}

          {renderSectionHeader('sort', 'Sort By')}
          {expanded.has('sort') ? (
            <View style={styles.sectionContent}>
              <View style={styles.chipRow}>
                {SORT_OPTIONS.map(opt =>
                  renderChip(
                    opt.label,
                    temp.sortBy === opt.value,
                    () => set('sortBy', opt.value)
                  )
                )}
              </View>
            </View>
          ) : null}
        </ScrollView>

        <View style={[styles.footer, { paddingBottom: insets.bottom + 16 }]}>
          <Text style={styles.resultCount}>
            {resultCount} listing{resultCount !== 1 ? 'styles' : ''}
            {activeCount > 0 ? ` \u00B7 ${activeCount} filter${activeCount > 1 ? 'styles' : ''}` : ''}
          </Text>
          <Pressable style={styles.applyBtn} onPress={() => { onApply(temp); onClose(); }}>
            <Text style={styles.applyText}>Apply Filters</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const AMBER_PI = palette.amber;

const createStyles = (theme: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.background },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingTop: 16, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.06)' },
  headerTitle: { flex: 1, textAlign: 'center', color: theme.text, fontSize: 17, fontWeight: '700' },
  headerRight: { width: 60, alignItems: 'flex-end' },
  resetText: { color: ACCENT, fontSize: 14, fontWeight: '600' },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.04)' },
  sectionLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sectionTitle: { color: theme.text, fontSize: 15, fontWeight: '600' },
  sectionContent: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 16 },
  lockedBox: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 12 },
  lockedText: { color: theme.textSecondary, fontSize: 14 },
  subLabel: { color: theme.textSecondary, fontSize: 14, fontWeight: '600', marginTop: 12, marginBottom: 6, textTransform: 'uppercase', letterSpacing: 0.5 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E4E6EB' },
  chipActive: { backgroundColor: palette.coral, borderColor: palette.coral },
  chipText: { color: '#111111', fontSize: 14, fontWeight: '500' },
  chipTextActive: { color: '#111111' },
  transitRow: { flexDirection: 'row', gap: 8, paddingVertical: 4 },
  transitBadge: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5 },
  transitText: { fontSize: 14, fontWeight: '800' },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 12 },
  switchLabel: { color: theme.textSecondary, fontSize: 14 },
  amenityCat: { marginTop: 8 },
  amenityCatHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8 },
  amenityCatLeft: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  amenityCatLabel: { color: theme.textSecondary, fontSize: 14, fontWeight: '600' },
  catBadge: { backgroundColor: AMBER_PI, borderRadius: 10, paddingHorizontal: 6, paddingVertical: 1, minWidth: 18, alignItems: 'center' },
  catBadgeText: { color: theme.text, fontSize: 14, fontWeight: '700' },
  amenityWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  amenityChip: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 16, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E4E6EB' },
  amenityChipActive: { backgroundColor: palette.coral, borderColor: palette.coral },
  amenityText: { color: '#111111', fontSize: 14 },
  amenityTextActive: { color: '#111111' },
  footer: { position: 'absolute', bottom: 0, left: 0, right: 0, backgroundColor: theme.background, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.06)', paddingHorizontal: 16, paddingTop: 12 },
  resultCount: { color: theme.textSecondary, fontSize: 14, textAlign: 'center', marginBottom: 8 },
  applyBtn: { backgroundColor: ACCENT, borderRadius: 12, paddingVertical: 14, alignItems: 'center' },
  applyText: { color: theme.text, fontSize: 16, fontWeight: '700' },
});
