import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView, TextInput, useWindowDimensions, Modal } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { C, R, Badge, Avatar, WebPage } from './_shell';
import { useAuth } from '../../contexts/AuthContext';
import {
  readStoredJson,
  writeStoredJson,
  useSyncedStoredJson,
  STORAGE_KEYS,
  DEFAULT_ADVANCED_FILTERS,
  type ExploreAdvancedFilters,
} from './_actions';

type Listing = {
  id: string;
  price: string;
  neighborhood: string;
  meta: string;
  emoji: string;
  grad: string[];
  badge?: string;
  hot?: boolean;
  match: number;
  save: string;
  type: string;
  beds: 'studio' | '1' | '2' | '3+';
  amenities: string[];
};

export const LISTINGS: Listing[] = [
  { id: '1', price: '$1,850/mo', neighborhood: 'Crown Heights', meta: '2BR · 1BA · 850 sqft', emoji: '🏙️', grad: ['#FF6B6B', '#FFA500'], badge: '✓ Verified', match: 94, save: '♡', type: 'Entire Unit', beds: '2', amenities: ['Pet Friendly', 'Laundry', 'Furnished'] },
  { id: '2', price: '$2,200/mo', neighborhood: 'Williamsburg', meta: '1BR · Loft · 720 sqft', emoji: '🌆', grad: ['#4ECDC4', '#5B7FFF'], badge: '🔥 Hot', hot: true, match: 89, save: '💜', type: 'Entire Unit', beds: '1', amenities: ['No Fee', 'Gym', 'Laundry'] },
  { id: '3', price: '$1,650/mo', neighborhood: 'Bed-Stuy', meta: 'Private room in 3BR · 130 sqft', emoji: '🌳', grad: ['#3ECF8E', '#4ECDC4'], badge: '✓ Verified', match: 92, save: '♡', type: 'Private Room', beds: '1', amenities: ['Pet Friendly', 'Furnished'] },
  { id: '4', price: '$2,100/mo', neighborhood: 'Park Slope', meta: '1BR · Pre-war · 680 sqft', emoji: '🏢', grad: ['#5B7FFF', '#A855F7'], match: 86, save: '♡', type: 'Entire Unit', beds: '1', amenities: ['No Fee', 'Laundry'] },
  { id: '5', price: '$1,950/mo', neighborhood: 'Prospect Hts', meta: 'Shared room · 2 beds · 220 sqft', emoji: '☀️', grad: ['#FFA500', '#FF6B6B'], badge: '✓ Verified', match: 91, save: '♡', type: 'Shared Room', beds: '1', amenities: ['Furnished', 'Gym'] },
  { id: '6', price: '$2,450/mo', neighborhood: 'DUMBO', meta: '1BR · Waterfront · 750 sqft', emoji: '🌃', grad: ['#E85555', '#A855F7'], match: 84, save: '♡', type: 'Entire Unit', beds: '1', amenities: ['Gym', 'Parking', 'Laundry'] },
  { id: '7', price: '$1,750/mo', neighborhood: 'Bushwick', meta: 'Private room in 4BR · 150 sqft', emoji: '🎨', grad: ['#A855F7', '#FF6B6B'], match: 88, save: '♡', type: 'Private Room', beds: '1', amenities: ['Pet Friendly', 'No Fee'] },
  { id: '8', price: '$2,000/mo', neighborhood: 'Greenpoint', meta: 'Studio · 520 sqft', emoji: '🏛️', grad: ['#5B7FFF', '#3ECF8E'], badge: '✓ Verified', match: 90, save: '♡', type: 'Entire Unit', beds: 'studio', amenities: ['No Fee', 'Laundry', 'Parking'] },
];

const AMENITY_OPTIONS = ['Pet Friendly', 'No Fee', 'Furnished', 'Laundry', 'Gym', 'Parking'];
const BED_OPTIONS: Array<{ value: ExploreAdvancedFilters['beds']; label: string }> = [
  { value: 'any', label: 'Any' },
  { value: 'studio', label: 'Studio' },
  { value: '1', label: '1 bed' },
  { value: '2', label: '2 beds' },
  { value: '3+', label: '3+ beds' },
];

function sanitizeAdvanced(raw: any): ExploreAdvancedFilters {
  const base = { ...DEFAULT_ADVANCED_FILTERS };
  if (!raw || typeof raw !== 'object') return base;
  if (typeof raw.minPrice === 'number' && Number.isFinite(raw.minPrice)) base.minPrice = raw.minPrice;
  if (typeof raw.maxPrice === 'number' && Number.isFinite(raw.maxPrice)) base.maxPrice = raw.maxPrice;
  if (['any', 'studio', '1', '2', '3+'].includes(raw.beds)) base.beds = raw.beds;
  if (Array.isArray(raw.amenities)) base.amenities = raw.amenities.filter((a: any) => typeof a === 'string' && AMENITY_OPTIONS.includes(a));
  return base;
}

function countAdvanced(f: ExploreAdvancedFilters): number {
  let n = 0;
  if (f.minPrice != null || f.maxPrice != null) n += 1;
  if (f.beds !== 'any') n += 1;
  n += f.amenities.length;
  return n;
}

const QUICK_FILTERS = ['Under $2k', 'Pet Friendly', 'No Fee', 'Available Now'];
const TYPE_FILTERS = ['Entire Unit', 'Private Room', 'Shared Room'];

const PINS = [
  { x: 28, y: 38, label: '$1,850' },
  { x: 52, y: 28, label: '$2,200' },
  { x: 70, y: 52, label: '$1,650' },
  { x: 38, y: 64, label: '$2,100' },
  { x: 60, y: 70, label: '$1,950' },
  { x: 22, y: 72, label: '$2,450' },
];

export default function WebExploreScreen() {
  const nav = useNavigation<any>();
  const { width } = useWindowDimensions();
  const showMap = width >= 1100;
  const [tab, setTab] = useState<'all' | 'saved' | 'foryou'>('all');
  // Search text intentionally does NOT persist between visits — it always
  // starts blank so renters get a fresh search each time they return.
  const [search, setSearch] = useState('');
  // Persisted between visits via localStorage.
  const [activeQuick, setActiveQuick] = useState<string[]>(() =>
    readStoredJson<string[]>(STORAGE_KEYS.exploreQuickFilters, []),
  );
  const [activeType, setActiveType] = useState<string | null>(() =>
    readStoredJson<string | null>(STORAGE_KEYS.exploreTypeFilter, null),
  );
  const [saved, setSaved] = useSyncedStoredJson<string[]>(STORAGE_KEYS.exploreSavedListings, []);
  const [advanced, setAdvanced] = useState<ExploreAdvancedFilters>(() =>
    sanitizeAdvanced(readStoredJson<any>(STORAGE_KEYS.exploreAdvancedFilters, DEFAULT_ADVANCED_FILTERS)),
  );
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [mapZoom, setMapZoom] = useState(3);
  const { user } = useAuth();
  const initials = (user?.profileData?.first_name?.[0] || 'U').toUpperCase() + (user?.profileData?.last_name?.[0] || '').toUpperCase();

  useEffect(() => { writeStoredJson(STORAGE_KEYS.exploreQuickFilters, activeQuick); }, [activeQuick]);
  useEffect(() => { writeStoredJson(STORAGE_KEYS.exploreTypeFilter, activeType); }, [activeType]);
  useEffect(() => { writeStoredJson(STORAGE_KEYS.exploreAdvancedFilters, advanced); }, [advanced]);

  // Re-read saved listings whenever Explore regains focus so removing a heart
  // from the dedicated Saved listings page (same tab) is reflected here.
  // Cross-tab sync is already handled by useSyncedStoredJson via the storage event.
  useFocusEffect(
    useCallback(() => {
      const stored = readStoredJson<string[]>(STORAGE_KEYS.exploreSavedListings, []);
      setSaved((prev) => {
        if (prev.length === stored.length && prev.every((id, i) => id === stored[i])) return prev;
        return stored;
      });
    }, [setSaved]),
  );

  const toggleQuick = (f: string) => setActiveQuick((arr) => (arr.includes(f) ? arr.filter((x) => x !== f) : [...arr, f]));
  const toggleSaved = (id: string) => setSaved((arr) => (arr.includes(id) ? arr.filter((x) => x !== id) : [...arr, id]));

  const clearAllAdvanced = () => setAdvanced(DEFAULT_ADVANCED_FILTERS);

  const activeFilterChips = useMemo(() => {
    const chips: { key: string; label: string; remove: () => void }[] = [];
    if (advanced.minPrice != null || advanced.maxPrice != null) {
      const fmt = (n: number) => `$${n.toLocaleString()}`;
      let label: string;
      if (advanced.minPrice != null && advanced.maxPrice != null) label = `${fmt(advanced.minPrice)} - ${fmt(advanced.maxPrice)}`;
      else if (advanced.minPrice != null) label = `${fmt(advanced.minPrice)}+`;
      else label = `Up to ${fmt(advanced.maxPrice!)}`;
      chips.push({ key: 'price', label, remove: () => setAdvanced((a) => ({ ...a, minPrice: null, maxPrice: null })) });
    }
    if (advanced.beds !== 'any') {
      const opt = BED_OPTIONS.find((o) => o.value === advanced.beds);
      const label = opt ? opt.label : String(advanced.beds);
      chips.push({ key: 'beds', label, remove: () => setAdvanced((a) => ({ ...a, beds: 'any' })) });
    }
    advanced.amenities.forEach((a) => {
      chips.push({
        key: `am:${a}`,
        label: a,
        remove: () => setAdvanced((cur) => ({ ...cur, amenities: cur.amenities.filter((x) => x !== a) })),
      });
    });
    return chips;
  }, [advanced]);

  const filteredListings = useMemo(() => {
    let list = LISTINGS;
    if (tab === 'saved') list = list.filter((l) => saved.includes(l.id));
    if (tab === 'foryou') list = list.filter((l) => l.match >= 90);
    const q = search.trim().toLowerCase();
    if (q) list = list.filter((l) => l.neighborhood.toLowerCase().includes(q) || l.meta.toLowerCase().includes(q) || l.price.toLowerCase().includes(q));
    if (activeQuick.includes('Under $2k')) {
      list = list.filter((l) => {
        const num = parseInt(l.price.replace(/[^0-9]/g, ''), 10);
        return !Number.isNaN(num) && num < 2000;
      });
    }
    if (activeQuick.includes('Pet Friendly')) list = list.filter((l) => l.amenities.includes('Pet Friendly'));
    if (activeQuick.includes('No Fee')) list = list.filter((l) => l.amenities.includes('No Fee'));
    if (activeType) list = list.filter((l) => l.type === activeType);
    if (advanced.minPrice != null) {
      list = list.filter((l) => {
        const n = parseInt(l.price.replace(/[^0-9]/g, ''), 10);
        return !Number.isNaN(n) && n >= advanced.minPrice!;
      });
    }
    if (advanced.maxPrice != null) {
      list = list.filter((l) => {
        const n = parseInt(l.price.replace(/[^0-9]/g, ''), 10);
        return !Number.isNaN(n) && n <= advanced.maxPrice!;
      });
    }
    if (advanced.beds !== 'any') {
      list = list.filter((l) => {
        if (advanced.beds === '3+') return l.beds === '3+';
        return l.beds === advanced.beds;
      });
    }
    if (advanced.amenities.length > 0) {
      list = list.filter((l) => advanced.amenities.every((a) => l.amenities.includes(a)));
    }
    return list;
  }, [tab, saved, search, activeQuick, activeType, advanced]);

  const advancedCount = countAdvanced(advanced);

  const onCardPress = (id: string) => {
    try { nav.navigate('WebHostListingDetail' as any, { listingId: id }); } catch {}
  };
  const openFilters = () => setFiltersOpen(true);
  const openAi = () => nav.navigate('WebAIAssistant' as any);
  const openNotifications = () => nav.navigate('WebNotifications' as any);
  const openProfile = () => nav.navigate('WebProfile' as any);

  return (
    <WebPage>
    <View style={[s.layout, !showMap && { flexDirection: 'column' }]}>
      <View style={[
        showMap
          ? { width: 480, flexGrow: 0, flexShrink: 0, flexBasis: 480, borderRightWidth: 1, borderRightColor: C.lineLight }
          : { flex: 1, width: '100%' },
      ]}>
        <View style={s.topBar}>
          <View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 2 }}>
              <Feather name="map-pin" size={12} color={C.primary} />
              <Text style={s.locText}>Brooklyn, NY</Text>
            </View>
            <Text style={s.title}>Explore</Text>
          </View>
          <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
            <Pressable style={s.iconBtn} onPress={openNotifications}><Feather name="bell" size={18} color={C.ink2} /></Pressable>
            <Pressable onPress={openProfile}><Avatar initials={initials} size={36} /></Pressable>
          </View>
        </View>

        <View style={s.search}>
          <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
            <TextInput
              placeholder="Search neighborhoods, zip codes..."
              placeholderTextColor={C.ink4}
              value={search}
              onChangeText={setSearch}
              style={s.input}
            />
            <Pressable
              style={[s.outlineBtn, advancedCount > 0 && s.outlineBtnActive]}
              onPress={openFilters}
              accessibilityLabel="Open filters"
            >
              <Feather name="sliders" size={14} color={advancedCount > 0 ? C.primary : C.ink2} />
              <Text style={[s.outlineBtnText, advancedCount > 0 && { color: C.primary }]}>Filters</Text>
              {advancedCount > 0 ? (
                <View style={s.filterCountPill}><Text style={s.filterCountPillText}>{advancedCount}</Text></View>
              ) : null}
            </Pressable>
            <Pressable style={s.primaryBtn} onPress={openAi}>
              <Feather name="cpu" size={14} color="#fff" />
              <Text style={s.primaryBtnText}>AI</Text>
            </Pressable>
          </View>
          <View style={{ flexDirection: 'row', gap: 6, marginTop: 10, flexWrap: 'wrap' }}>
            {QUICK_FILTERS.map((f) => (
              <Pressable key={f} onPress={() => toggleQuick(f)}>
                <Chip active={activeQuick.includes(f)}>{f}</Chip>
              </Pressable>
            ))}
            <Pressable onPress={openFilters}><Chip dashed>+ Add</Chip></Pressable>
          </View>
          <View style={{ flexDirection: 'row', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
            {TYPE_FILTERS.map((f) => (
              <Pressable key={f} onPress={() => setActiveType((cur) => (cur === f ? null : f))}>
                <Chip active={activeType === f}>{f}</Chip>
              </Pressable>
            ))}
          </View>
        </View>

        <View style={s.tabsRow}>
          <View style={{ flexDirection: 'row', gap: 4 }}>
            {(['all', 'saved', 'foryou'] as const).map((t) => (
              <Pressable key={t} style={[s.tab, tab === t && s.tabActive]} onPress={() => setTab(t)}>
                <Text style={[s.tabText, tab === t && s.tabTextActive]}>{t === 'all' ? 'All' : t === 'saved' ? 'Saved' : 'For you'}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={{ fontSize: 13, color: C.ink3 }}>{filteredListings.length} results</Text>
        </View>

        {activeFilterChips.length > 0 ? (
          <View style={s.activeChipsRow}>
            <Text style={s.activeChipsLabel}>Active:</Text>
            <View style={{ flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {activeFilterChips.map((c) => (
                <Pressable
                  key={c.key}
                  onPress={c.remove}
                  accessibilityLabel={`Remove ${c.label} filter`}
                  style={s.activeChip}
                >
                  <Text style={s.activeChipText}>{c.label}</Text>
                  <Feather name="x" size={12} color={C.primaryDark} />
                </Pressable>
              ))}
            </View>
            <Pressable onPress={clearAllAdvanced} accessibilityLabel="Clear all filters">
              <Text style={s.clearAllText}>Clear all</Text>
            </Pressable>
          </View>
        ) : null}

        <ScrollView contentContainerStyle={s.grid}>
          {filteredListings.length === 0 ? (
            <View style={{ padding: 24, alignItems: 'center', width: '100%' }}>
              <Text style={{ fontSize: 14, color: C.ink3 }}>No listings match those filters.</Text>
            </View>
          ) : null}
          {filteredListings.map((l) => (
            <Pressable key={l.id} style={s.card} onPress={() => onCardPress(l.id)}>
              <View style={[s.cardImg, { backgroundColor: l.grad[0], ...(({ backgroundImage: `linear-gradient(135deg, ${l.grad[0]}, ${l.grad[1]})` } as any)) }]}>
                <Text style={{ fontSize: 36 }}>{l.emoji}</Text>
                <Pressable
                  style={s.saveBtn}
                  onPress={(e) => { e.stopPropagation(); toggleSaved(l.id); }}
                  accessibilityLabel={saved.includes(l.id) ? 'Remove from saved' : 'Save listing'}
                >
                  <Feather
                    name="heart"
                    size={16}
                    color={saved.includes(l.id) ? C.primary : C.ink2}
                    style={saved.includes(l.id) ? ({ } as any) : undefined}
                  />
                </Pressable>
                {l.badge ? (
                  l.hot ? (
                    <View style={s.hotBadge}>
                      <Feather name="trending-up" size={10} color="#fff" />
                      <Text style={s.hotBadgeText}>HOT</Text>
                    </View>
                  ) : (
                    <View style={s.verifiedBadge}>
                      <Feather name="check" size={9} color="#3ECF8E" />
                      <Text style={s.verifiedBadgeText}>VERIFIED</Text>
                    </View>
                  )
                ) : null}
              </View>
              <View style={{ padding: 12 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={s.cardPrice}>{l.price}</Text>
                  <View style={s.matchPill}>
                    <Feather name="heart" size={11} color="#ff8070" />
                    <Text style={s.matchPillText}>{l.match}% match</Text>
                  </View>
                </View>
                <Text style={s.cardLoc}>{l.neighborhood}</Text>
                <Text style={s.cardMeta}>{l.meta}</Text>
              </View>
            </Pressable>
          ))}
        </ScrollView>
      </View>

      {showMap ? (
        <View style={s.mapPane}>
          <View style={s.mapInner}>
            <Text style={[s.mapNeighborhood, { left: '20%', top: '20%' }]}>WILLIAMSBURG</Text>
            <Text style={[s.mapNeighborhood, { left: '60%', top: '30%' }]}>BUSHWICK</Text>
            <Text style={[s.mapNeighborhood, { left: '25%', top: '55%' }]}>CROWN HTS</Text>
            <Text style={[s.mapNeighborhood, { left: '60%', top: '65%' }]}>BED-STUY</Text>
            <Text style={[s.mapNeighborhood, { left: '40%', top: '80%' }]}>PROSPECT</Text>

            {PINS.map((p, i) => (
              <View key={i} style={[s.pin, { left: `${p.x}%` as any, top: `${p.y}%` as any }]}>
                <View style={s.pinLabel}><Text style={s.pinLabelText}>{p.label}</Text></View>
              </View>
            ))}

            <View style={s.mapControls}>
              <Pressable style={s.mapCtrl} onPress={() => setMapZoom((z) => Math.min(z + 1, 8))}><Text style={{ fontSize: 18 }}>+</Text></Pressable>
              <Pressable style={[s.mapCtrl, { borderTopWidth: 0 }]} onPress={() => setMapZoom((z) => Math.max(z - 1, 1))}><Text style={{ fontSize: 18 }}>−</Text></Pressable>
            </View>
            <Pressable style={s.searchAreaBtn} onPress={() => setSearch('')}>
              <Feather name="search" size={13} color={C.ink2} />
              <Text style={{ fontSize: 13, fontWeight: '600', color: C.ink2 }}>Search this area (zoom {mapZoom})</Text>
            </Pressable>
          </View>
        </View>
      ) : null}
    </View>
    <FiltersModal
      visible={filtersOpen}
      initial={advanced}
      onClose={() => setFiltersOpen(false)}
      onApply={(next) => { setAdvanced(next); setFiltersOpen(false); }}
    />
    </WebPage>
  );
}

function FiltersModal({
  visible,
  initial,
  onClose,
  onApply,
}: {
  visible: boolean;
  initial: ExploreAdvancedFilters;
  onClose: () => void;
  onApply: (next: ExploreAdvancedFilters) => void;
}) {
  const [draft, setDraft] = useState<ExploreAdvancedFilters>(initial);
  const [minStr, setMinStr] = useState<string>(initial.minPrice != null ? String(initial.minPrice) : '');
  const [maxStr, setMaxStr] = useState<string>(initial.maxPrice != null ? String(initial.maxPrice) : '');

  useEffect(() => {
    if (visible) {
      setDraft(initial);
      setMinStr(initial.minPrice != null ? String(initial.minPrice) : '');
      setMaxStr(initial.maxPrice != null ? String(initial.maxPrice) : '');
    }
  }, [visible, initial]);

  const toggleAmenity = (a: string) =>
    setDraft((d) => ({ ...d, amenities: d.amenities.includes(a) ? d.amenities.filter((x) => x !== a) : [...d.amenities, a] }));

  const handleApply = () => {
    const minNum = minStr.trim() === '' ? null : parseInt(minStr.replace(/[^0-9]/g, ''), 10);
    const maxNum = maxStr.trim() === '' ? null : parseInt(maxStr.replace(/[^0-9]/g, ''), 10);
    let minPrice = Number.isFinite(minNum as number) ? (minNum as number) : null;
    let maxPrice = Number.isFinite(maxNum as number) ? (maxNum as number) : null;
    if (minPrice != null && maxPrice != null && minPrice > maxPrice) {
      const t = minPrice; minPrice = maxPrice; maxPrice = t;
    }
    onApply({ ...draft, minPrice, maxPrice });
  };

  const handleReset = () => {
    setDraft(DEFAULT_ADVANCED_FILTERS);
    setMinStr('');
    setMaxStr('');
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={fs.backdrop} onPress={onClose}>
        <Pressable style={fs.panel} onPress={(e) => e.stopPropagation()}>
          <View style={fs.header}>
            <Text style={fs.title}>Filters</Text>
            <Pressable onPress={onClose} accessibilityLabel="Close filters" style={fs.closeBtn}>
              <Feather name="x" size={18} color={C.ink2} />
            </Pressable>
          </View>

          <ScrollView style={{ maxHeight: 460 }} contentContainerStyle={{ padding: 20, gap: 22 }}>
            <View>
              <Text style={fs.sectionLabel}>Price range</Text>
              <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
                <View style={fs.priceField}>
                  <Text style={fs.priceFieldLabel}>Min</Text>
                  <TextInput
                    value={minStr}
                    onChangeText={(t) => setMinStr(t.replace(/[^0-9]/g, ''))}
                    keyboardType="numeric"
                    placeholder="$0"
                    placeholderTextColor={C.ink4}
                    style={fs.priceInput}
                  />
                </View>
                <Text style={{ color: C.ink3 }}>to</Text>
                <View style={fs.priceField}>
                  <Text style={fs.priceFieldLabel}>Max</Text>
                  <TextInput
                    value={maxStr}
                    onChangeText={(t) => setMaxStr(t.replace(/[^0-9]/g, ''))}
                    keyboardType="numeric"
                    placeholder="Any"
                    placeholderTextColor={C.ink4}
                    style={fs.priceInput}
                  />
                </View>
              </View>
            </View>

            <View>
              <Text style={fs.sectionLabel}>Bedrooms</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {BED_OPTIONS.map((opt) => {
                  const active = draft.beds === opt.value;
                  return (
                    <Pressable
                      key={opt.value}
                      onPress={() => setDraft((d) => ({ ...d, beds: opt.value }))}
                      style={[fs.choice, active && fs.choiceActive]}
                    >
                      <Text style={[fs.choiceText, active && fs.choiceTextActive]}>{opt.label}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View>
              <Text style={fs.sectionLabel}>Amenities</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {AMENITY_OPTIONS.map((a) => {
                  const active = draft.amenities.includes(a);
                  return (
                    <Pressable key={a} onPress={() => toggleAmenity(a)} style={[fs.choice, active && fs.choiceActive]}>
                      <Text style={[fs.choiceText, active && fs.choiceTextActive]}>{a}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          </ScrollView>

          <View style={fs.footer}>
            <Pressable onPress={handleReset} style={fs.resetBtn}>
              <Text style={fs.resetBtnText}>Reset</Text>
            </Pressable>
            <Pressable onPress={handleApply} style={fs.applyBtn}>
              <Text style={fs.applyBtnText}>Apply filters</Text>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const fs = StyleSheet.create({
  backdrop: {
    flex: 1, backgroundColor: 'rgba(15, 18, 30, 0.55)',
    alignItems: 'center', justifyContent: 'center', padding: 20,
  },
  panel: {
    width: '100%', maxWidth: 520, backgroundColor: C.bg, borderRadius: R.lg,
    borderWidth: 1, borderColor: C.lineLight, overflow: 'hidden',
  },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 20, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: C.lineLight,
  },
  title: { fontSize: 18, fontWeight: '800', color: C.ink },
  closeBtn: { width: 32, height: 32, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  sectionLabel: { fontSize: 13, fontWeight: '700', color: C.ink2, marginBottom: 10, textTransform: 'uppercase', letterSpacing: 0.5 },
  priceField: { flex: 1, borderWidth: 1, borderColor: C.line, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: C.bg },
  priceFieldLabel: { fontSize: 11, color: C.ink3, fontWeight: '600' },
  priceInput: {
    height: 28, fontSize: 15, color: C.ink, paddingVertical: 0,
    ...(({ outlineStyle: 'none' } as any)),
  },
  choice: {
    paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999,
    borderWidth: 1, borderColor: C.line, backgroundColor: C.bg2,
  },
  choiceActive: { backgroundColor: '#ff6b5b', borderColor: 'transparent' },
  choiceText: { fontSize: 13, color: C.ink2, fontWeight: '600' },
  choiceTextActive: { color: '#fff' },
  footer: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 20, paddingVertical: 14, borderTopWidth: 1, borderTopColor: C.lineLight, gap: 12,
  },
  resetBtn: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10 },
  resetBtnText: { fontSize: 14, color: C.ink2, fontWeight: '600' },
  applyBtn: { paddingHorizontal: 20, paddingVertical: 12, borderRadius: 10, backgroundColor: C.primary },
  applyBtnText: { fontSize: 14, color: '#fff', fontWeight: '700' },
});

const Chip = ({ children, dashed, active, onPress }: { children: React.ReactNode; dashed?: boolean; active?: boolean; onPress?: () => void }) => (
  <Pressable
    onPress={onPress}
    style={[
      { paddingHorizontal: 14, paddingVertical: 6, borderRadius: 20, borderWidth: 1, borderColor: C.line, backgroundColor: C.bg2 },
      dashed && { borderStyle: 'dashed', backgroundColor: 'transparent' as any, borderColor: C.line },
      active && { backgroundColor: '#ff6b5b', borderColor: 'transparent' },
    ]}
  >
    <Text style={{ fontSize: 13, color: active ? '#FFFFFF' : C.ink3, fontWeight: '600' }}>{children}</Text>
  </Pressable>
);

const s = StyleSheet.create({
  layout: { flex: 1, flexDirection: 'row', backgroundColor: C.bg },
  listings: { flex: 1 },
  topBar: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 24, paddingTop: 20, paddingBottom: 14,
    borderBottomWidth: 1, borderBottomColor: C.lineLight, backgroundColor: C.bg,
  },
  locText: { fontSize: 13, color: C.ink3, marginBottom: 2 },
  title: { fontSize: 24, fontWeight: '800', color: C.ink, letterSpacing: -0.5 },
  iconBtn: {
    width: 36, height: 36, borderRadius: 10, borderWidth: 1, borderColor: C.line,
    alignItems: 'center', justifyContent: 'center', backgroundColor: C.bg,
  },
  search: { paddingHorizontal: 24, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: C.lineLight, backgroundColor: C.bg },
  input: {
    flex: 1, height: 40, paddingHorizontal: 14, borderRadius: 10, borderWidth: 1, borderColor: C.line,
    backgroundColor: C.bg, fontSize: 14, color: C.ink,
    ...(({ outlineStyle: 'none' } as any)),
  },
  outlineBtn: { height: 40, paddingHorizontal: 14, borderRadius: 10, borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6 },
  outlineBtnActive: { borderColor: C.primary, backgroundColor: C.primaryLight },
  outlineBtnText: { fontSize: 13, fontWeight: '600', color: C.ink2 },
  filterCountPill: {
    minWidth: 18, height: 18, borderRadius: 999, backgroundColor: C.primary,
    paddingHorizontal: 5, alignItems: 'center', justifyContent: 'center',
  },
  filterCountPillText: { fontSize: 11, fontWeight: '800', color: '#fff' },
  primaryBtn: { height: 40, paddingHorizontal: 14, borderRadius: 10, backgroundColor: C.primary, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6 },
  primaryBtnText: { fontSize: 13, fontWeight: '700', color: '#fff' },
  tabsRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 24, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: C.lineLight,
  },
  tab: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 999 },
  tabActive: { backgroundColor: C.primaryLight },
  tabText: { fontSize: 13, fontWeight: '600', color: C.ink3 },
  tabTextActive: { color: C.primaryDark },
  activeChipsRow: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    paddingHorizontal: 24, paddingVertical: 10,
    borderBottomWidth: 1, borderBottomColor: C.lineLight, backgroundColor: C.bg,
  },
  activeChipsLabel: { fontSize: 12, fontWeight: '700', color: C.ink3, letterSpacing: 0.4, textTransform: 'uppercase' },
  activeChip: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999,
    backgroundColor: C.primaryLight, borderWidth: 1, borderColor: 'rgba(255,107,91,0.25)',
  },
  activeChipText: { fontSize: 12, fontWeight: '700', color: C.primaryDark },
  clearAllText: { fontSize: 12, fontWeight: '700', color: C.primary, textDecorationLine: 'underline' },
  grid: { padding: 20, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  card: {
    width: '48.5%', marginBottom: 14,
    backgroundColor: C.bg, borderRadius: R.md,
    overflow: 'hidden', borderWidth: 1, borderColor: C.lineLight,
  },
  cardImg: { width: '100%', aspectRatio: 16 / 10, alignItems: 'center', justifyContent: 'center', position: 'relative' as any },
  saveBtn: {
    position: 'absolute' as any, top: 8, right: 8, width: 32, height: 32, borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.92)', alignItems: 'center', justifyContent: 'center',
  },
  verifiedBadge: {
    position: 'absolute' as any, bottom: 8, left: 8, paddingHorizontal: 6, paddingVertical: 3,
    borderRadius: 6, backgroundColor: 'rgba(62,207,142,0.12)', borderWidth: 1, borderColor: 'rgba(62,207,142,0.25)',
    flexDirection: 'row', alignItems: 'center', gap: 3,
  },
  verifiedBadgeText: { fontSize: 9, fontWeight: '700', color: '#3ECF8E', letterSpacing: 0.4 },
  hotBadge: {
    position: 'absolute' as any, bottom: 8, left: 8, paddingHorizontal: 8, paddingVertical: 3,
    borderRadius: 6, backgroundColor: '#FF6B5B',
    flexDirection: 'row', alignItems: 'center', gap: 4,
  },
  hotBadgeText: { fontSize: 10, fontWeight: '800', color: '#fff', letterSpacing: 0.5 },
  cardPrice: { fontSize: 17, fontWeight: '800', color: C.ink },
  cardLoc: { fontSize: 13, color: C.ink2, fontWeight: '600', marginTop: 4 },
  cardMeta: { fontSize: 12, color: C.ink3, marginTop: 2 },
  matchPill: {
    backgroundColor: 'rgba(255,107,91,0.15)', borderWidth: 1, borderColor: 'rgba(255,107,91,0.3)',
    paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999,
    flexDirection: 'row', alignItems: 'center', gap: 4,
  },
  matchPillText: { fontSize: 11, fontWeight: '700', color: '#ff8070' },

  mapPane: { flex: 1, backgroundColor: C.bg2, position: 'relative' as any },
  mapInner: {
    flex: 1, position: 'relative' as any,
    ...(({
      background: `radial-gradient(circle at 30% 60%, rgba(78, 205, 196, 0.12) 0%, transparent 50%), radial-gradient(circle at 70% 30%, rgba(91, 127, 255, 0.10) 0%, transparent 40%), #F7F8FA`,
    } as any)),
  },
  mapNeighborhood: {
    position: 'absolute' as any, fontSize: 11, fontWeight: '700', letterSpacing: 1.5, color: C.ink3, opacity: 0.45,
  },
  pin: { position: 'absolute' as any, transform: [{ translateX: -30 }, { translateY: -100 }] },
  pinLabel: { backgroundColor: C.ink, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999 },
  pinLabelText: { color: '#fff', fontSize: 13, fontWeight: '700' },
  mapControls: { position: 'absolute' as any, top: 16, right: 16 },
  mapCtrl: {
    width: 36, height: 36, backgroundColor: C.bg, borderWidth: 1, borderColor: C.line,
    alignItems: 'center', justifyContent: 'center',
  },
  searchAreaBtn: {
    position: 'absolute' as any, top: 16, left: '50%' as any, transform: [{ translateX: -90 }],
    backgroundColor: C.bg, borderWidth: 1, borderColor: C.line, borderRadius: 999,
    paddingHorizontal: 16, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', gap: 6,
  },
});
