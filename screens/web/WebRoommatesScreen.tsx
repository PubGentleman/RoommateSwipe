import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, Pressable, StyleSheet, useWindowDimensions, Platform, ScrollView, Image, ActivityIndicator, TextInput } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { C, Button, Sub, WebPage } from './_shell';
import { notify, confirmAction } from './_actions';
import { reportUser } from '../../services/moderationService';
import { useAuth } from '../../contexts/AuthContext';
import { getSwipeDeck, sendLike } from '../../services/discoverService';

type RoommateCard = {
  id: string;
  name: string;
  age: number;
  occupation: string;
  neighborhood: string;
  budget: string;
  budgetMin?: number;
  budgetMax?: number;
  match: number;
  photo?: string;
  avatarGradient: [string, string];
  bio: string;
  lookingFor: string;
  sharedTrait: string;
  tags: string[];
  verified: boolean;
  moveInDate?: string;
};

const AVATAR_PALETTE: [string, string][] = [
  ['#667eea', '#764ba2'], ['#f7971e', '#ffd200'], ['#11998e', '#38ef7d'],
  ['#fc4a1a', '#f7b733'], ['#f093fb', '#f5576c'], ['#4facfe', '#00f2fe'],
  ['#a18cd1', '#fbc2eb'], ['#ff9a9e', '#fecfef'],
];
function pick<T>(arr: T[], seed: string): T {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return arr[h % arr.length];
}

const SHARED_TRAIT_POOL = [
  'Both keep a tidy home', 'Both are early risers', 'Both work from home',
  'Both enjoy cooking', 'Both are pet owners', 'Both love creative hobbies',
  'Both are non-smokers', 'Both prefer quiet evenings', 'Both enjoy nightlife',
];

function mapToCard(p: any): RoommateCard {
  const profile = p.profile || {};
  const name = (p.full_name || p.name || 'Roommate').split(' ')[0];
  const age = p.age || profile.age || 0;
  const occupation = p.occupation || profile.occupation || '';
  const hoods = profile.preferred_neighborhoods || p.preferred_neighborhoods || [];
  const neighborhood = (Array.isArray(hoods) && hoods[0]) || p.city || profile.city || '';
  const min = profile.budget_min, max = profile.budget_max;
  const budget = min && max ? `$${min} - $${max}` : max ? `Up to $${max}` : 'Budget flexible';
  const photos: string[] = profile.photos || p.photos || [];
  const first = photos[0] as any;
  const photo = typeof first === 'string' ? first : first?.uri;
  const tags = (profile.lifestyle_tags || profile.interests || []).slice(0, 6);
  const verified = !!(p.phone_verified || p.identity_verified || p.verification?.phone?.verified || p.verification?.government_id?.verified);
  const bio = (p.bio || profile.bio || '').toString();
  const lookingFor = (p.looking_for || profile.looking_for || profile.ideal_roommate || '').toString();
  const sharedTrait = pick(SHARED_TRAIT_POOL, p.id);
  return {
    id: p.id,
    name,
    age,
    occupation,
    neighborhood,
    budget,
    budgetMin: min,
    budgetMax: max,
    match: Math.round(p.compatibility_score || profile.compatibility_score || 0),
    photo,
    avatarGradient: pick(AVATAR_PALETTE, p.id),
    bio,
    lookingFor,
    sharedTrait,
    tags,
    verified,
    moveInDate: profile.move_in_date || p.move_in_date || profile.moveInDate || p.moveInDate || undefined,
  };
}

function matchTone(score: number): { bg: string; fg: string } {
  if (score >= 80) return { bg: 'rgba(34,197,94,0.95)', fg: '#fff' };
  if (score >= 65) return { bg: 'rgba(245,158,11,0.95)', fg: '#fff' };
  if (score >= 50) return { bg: 'rgba(249,115,22,0.95)', fg: '#fff' };
  return { bg: 'rgba(239,68,68,0.95)', fg: '#fff' };
}

type SortKey = 'match' | 'budget_low' | 'budget_high' | 'recent';
type MoveInWindow = 'any' | '30' | '60' | '90';
const MOVE_IN_LABELS: Record<MoveInWindow, string> = {
  any: 'Move-in',
  '30': 'Within 30 days',
  '60': 'Within 60 days',
  '90': 'Within 90 days',
};
const MOVE_IN_NEXT: Record<MoveInWindow, MoveInWindow> = { any: '30', '30': '60', '60': '90', '90': 'any' };

const PAGE_SIZE = 12;

export default function WebRoommatesScreen() {
  const navigation = useNavigation<any>();
  const { user } = useAuth();
  const { width } = useWindowDimensions();
  const cols = width >= 1100 ? 3 : width >= 720 ? 2 : 1;

  const [cards, setCards] = useState<RoommateCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<SortKey>('match');
  const [neighborhood, setNeighborhood] = useState<string>('');
  const [maxBudget, setMaxBudget] = useState<number | null>(null);
  const [moveInWindow, setMoveInWindow] = useState<MoveInWindow>('any');
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [withPhotoOnly, setWithPhotoOnly] = useState(false);
  const [ageMin, setAgeMin] = useState<string>('');
  const [ageMax, setAgeMax] = useState<string>('');
  const [budgetCap, setBudgetCap] = useState<string>('');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [likedIds, setLikedIds] = useState<Set<string>>(new Set());

  const load = useCallback(async () => {
    if (!user) { setLoading(false); return; }
    setLoading(true);
    setError(null);
    try {
      const data = await Promise.race([
        getSwipeDeck(user.id),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('Loading is taking longer than expected. Please try again.')), 15000)
        ),
      ]);
      setCards((data || []).map(mapToCard));
      setVisibleCount(PAGE_SIZE);
    } catch (e: any) {
      setError(e?.message || 'Could not load roommates');
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => { load(); }, [load]);

  const neighborhoods = useMemo(() => {
    const set = new Set<string>();
    cards.forEach((c) => { if (c.neighborhood) set.add(c.neighborhood); });
    return Array.from(set).sort();
  }, [cards]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const now = Date.now();
    const windowDays = moveInWindow === 'any' ? null : parseInt(moveInWindow, 10);
    const windowMs = windowDays ? windowDays * 24 * 60 * 60 * 1000 : null;
    const aMin = parseInt(ageMin, 10);
    const aMax = parseInt(ageMax, 10);
    const cap = parseInt(budgetCap, 10);
    let list = cards.filter((c) => {
      if (q && !`${c.name} ${c.occupation} ${c.neighborhood}`.toLowerCase().includes(q)) return false;
      if (neighborhood && c.neighborhood !== neighborhood) return false;
      if (maxBudget && c.budgetMin && c.budgetMin > maxBudget) return false;
      if (verifiedOnly && !c.verified) return false;
      if (withPhotoOnly && !c.photo) return false;
      if (!isNaN(aMin) && aMin > 0 && c.age && c.age < aMin) return false;
      if (!isNaN(aMax) && aMax > 0 && c.age && c.age > aMax) return false;
      if (!isNaN(cap) && cap > 0 && c.budgetMin && c.budgetMin > cap) return false;
      if (windowMs) {
        if (!c.moveInDate) return false;
        const t = new Date(c.moveInDate).getTime();
        if (isNaN(t)) return false;
        const delta = t - now;
        if (delta < -7 * 24 * 60 * 60 * 1000 || delta > windowMs) return false;
      }
      return true;
    });
    if (sort === 'match') list = [...list].sort((a, b) => b.match - a.match);
    else if (sort === 'budget_low') list = [...list].sort((a, b) => (a.budgetMin || 0) - (b.budgetMin || 0));
    else if (sort === 'budget_high') list = [...list].sort((a, b) => (b.budgetMax || 0) - (a.budgetMax || 0));
    return list;
  }, [cards, search, neighborhood, maxBudget, moveInWindow, verifiedOnly, withPhotoOnly, ageMin, ageMax, budgetCap, sort]);

  const advancedActiveCount =
    (verifiedOnly ? 1 : 0) +
    (withPhotoOnly ? 1 : 0) +
    (ageMin ? 1 : 0) +
    (ageMax ? 1 : 0) +
    (budgetCap ? 1 : 0);

  const visible = filtered.slice(0, visibleCount);
  const hasMore = filtered.length > visibleCount;

  const clearFilters = () => {
    setSearch(''); setNeighborhood(''); setMaxBudget(null); setMoveInWindow('any');
    setVerifiedOnly(false); setWithPhotoOnly(false); setAgeMin(''); setAgeMax(''); setBudgetCap('');
    setSort('match'); setVisibleCount(PAGE_SIZE);
  };

  const onView = (c: RoommateCard) => {
    if (!c?.id) { notify('Could not open this profile'); return; }
    try {
      navigation.navigate('WebRoommateDetail' as any, { userId: c.id });
    } catch (err: any) {
      console.warn('[WebRoommates] navigate failed', err);
      notify(err?.message || 'Could not open this profile');
    }
  };
  const onLike = async (c: RoommateCard, e?: any) => {
    e?.stopPropagation?.();
    if (!user || likedIds.has(c.id)) return;
    setLikedIds((prev) => { const next = new Set(prev); next.add(c.id); return next; });
    try { await sendLike(user.id, c.id, c.match); }
    catch (err: any) {
      setLikedIds((prev) => { const next = new Set(prev); next.delete(c.id); return next; });
      notify(err?.message || 'Could not send like');
    }
  };

  if (loading) {
    return (
      <WebPage>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 48 }}>
          <ActivityIndicator color={C.primary} />
          <Sub style={{ marginTop: 12 }}>Finding your matches…</Sub>
        </View>
      </WebPage>
    );
  }

  if (error) {
    return (
      <WebPage>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 48 }}>
          <Sub style={{ marginBottom: 12 }}>{error}</Sub>
          <Button label="Try again" onPress={load} />
        </View>
      </WebPage>
    );
  }

  return (
    <WebPage>
      <ScrollView style={{ flex: 1, backgroundColor: C.bg2 }} contentContainerStyle={{ paddingBottom: 48 }}>
        {/* Hero strip */}
        <View
          style={[
            s.hero,
            Platform.OS === 'web'
              ? ({ backgroundImage: 'linear-gradient(135deg, #FF6B6B 0%, #ff8e7f 50%, #4ECDC4 100%)' } as any)
              : { backgroundColor: '#FF6B6B' },
          ]}
        >
          <Text style={s.heroTitle}>Find Your Perfect Roommate</Text>
          <Text style={s.heroSub}>Browse compatible roommates in NYC — matched by lifestyle, budget, and personality.</Text>
        </View>

        {/* Filter bar */}
        <View style={s.filterBarOuter}>
          <View style={s.filterBar}>
            <View style={s.filterChips}>
              <FilterChip label="Best Match" active={sort === 'match'} onPress={() => setSort('match')} />
              <FilterChip
                label="Budget"
                icon="dollar-sign"
                active={sort === 'budget_low' || sort === 'budget_high'}
                onPress={() => setSort(sort === 'budget_low' ? 'budget_high' : 'budget_low')}
              />
              {neighborhoods.length > 0 ? (
                <FilterChip
                  label={neighborhood || 'Neighborhood'}
                  icon="map-pin"
                  active={!!neighborhood}
                  onPress={() => {
                    if (!neighborhood) {
                      const next = neighborhoods[0];
                      if (next) setNeighborhood(next);
                    } else {
                      const i = neighborhoods.indexOf(neighborhood);
                      const next = neighborhoods[(i + 1) % neighborhoods.length];
                      if (i === neighborhoods.length - 1) setNeighborhood('');
                      else setNeighborhood(next);
                    }
                  }}
                />
              ) : null}
              <FilterChip
                label={MOVE_IN_LABELS[moveInWindow]}
                icon="calendar"
                active={moveInWindow !== 'any'}
                onPress={() => setMoveInWindow(MOVE_IN_NEXT[moveInWindow])}
              />
              <FilterChip
                label={advancedActiveCount > 0 ? `More Filters (${advancedActiveCount})` : 'More Filters'}
                icon="sliders"
                active={showAdvanced || advancedActiveCount > 0}
                onPress={() => setShowAdvanced((v) => !v)}
              />
            </View>
            <View style={s.search}>
              <Feather name="search" size={14} color={C.ink3} />
              <TextInput
                value={search}
                onChangeText={setSearch}
                placeholder="Search by name or neighborhood..."
                placeholderTextColor={C.ink3}
                style={s.searchInput as any}
              />
            </View>
          </View>

          {showAdvanced ? (
            <View style={s.advancedPanel}>
              <View style={s.advRow}>
                <Pressable style={s.toggleRow} onPress={() => setVerifiedOnly((v) => !v)}>
                  <View style={[s.checkbox, verifiedOnly && s.checkboxOn]}>
                    {verifiedOnly ? <Feather name="check" size={12} color="#fff" /> : null}
                  </View>
                  <Text style={s.toggleLabel}>Verified profiles only</Text>
                </Pressable>
                <Pressable style={s.toggleRow} onPress={() => setWithPhotoOnly((v) => !v)}>
                  <View style={[s.checkbox, withPhotoOnly && s.checkboxOn]}>
                    {withPhotoOnly ? <Feather name="check" size={12} color="#fff" /> : null}
                  </View>
                  <Text style={s.toggleLabel}>With photo</Text>
                </Pressable>
              </View>
              <View style={s.advRow}>
                <View style={s.advField}>
                  <Text style={s.advLabel}>Age min</Text>
                  <TextInput
                    value={ageMin}
                    onChangeText={(t) => setAgeMin(t.replace(/[^0-9]/g, ''))}
                    placeholder="18"
                    placeholderTextColor={C.ink3}
                    keyboardType="number-pad"
                    style={s.advInput as any}
                  />
                </View>
                <View style={s.advField}>
                  <Text style={s.advLabel}>Age max</Text>
                  <TextInput
                    value={ageMax}
                    onChangeText={(t) => setAgeMax(t.replace(/[^0-9]/g, ''))}
                    placeholder="65"
                    placeholderTextColor={C.ink3}
                    keyboardType="number-pad"
                    style={s.advInput as any}
                  />
                </View>
                <View style={s.advField}>
                  <Text style={s.advLabel}>Max budget ($)</Text>
                  <TextInput
                    value={budgetCap}
                    onChangeText={(t) => setBudgetCap(t.replace(/[^0-9]/g, ''))}
                    placeholder="2500"
                    placeholderTextColor={C.ink3}
                    keyboardType="number-pad"
                    style={s.advInput as any}
                  />
                </View>
                <View style={{ flex: 1 }} />
                <Pressable
                  onPress={() => { setVerifiedOnly(false); setWithPhotoOnly(false); setAgeMin(''); setAgeMax(''); setBudgetCap(''); }}
                  style={s.advReset}
                >
                  <Text style={{ color: C.primary, fontSize: 13, fontWeight: '600' }}>Reset</Text>
                </Pressable>
              </View>
            </View>
          ) : null}
        </View>

        <View style={{ maxWidth: 1200, alignSelf: 'center', width: '100%' as any, paddingHorizontal: 24, paddingTop: 24 }}>
          {/* Results info */}
          <View style={s.resultsInfo}>
            <Text style={s.resultsCount}>
              Showing <Text style={{ color: C.ink, fontWeight: '700' }}>{visible.length}</Text> of{' '}
              <Text style={{ color: C.ink, fontWeight: '700' }}>{filtered.length}</Text> roommates near you
            </Text>
            <View style={s.sortWrap}>
              <Text style={{ fontSize: 13, color: C.ink2 }}>Sort by:</Text>
              {Platform.OS === 'web' ? (
                <select
                  value={sort}
                  onChange={(e: any) => setSort(e.target.value as SortKey)}
                  style={{
                    border: `1px solid ${C.line}`, borderRadius: 6, padding: '6px 12px',
                    fontSize: 13, background: C.bg, color: C.ink, cursor: 'pointer',
                  } as any}
                >
                  <option value="match">Best Match</option>
                  <option value="recent">Newest</option>
                  <option value="budget_low">Budget: Low to High</option>
                  <option value="budget_high">Budget: High to Low</option>
                </select>
              ) : null}
            </View>
          </View>

          {visible.length === 0 ? (
            <View style={s.empty}>
              <Feather name="users" size={48} color={C.ink3} />
              <Text style={{ fontSize: 18, fontWeight: '700', color: C.ink, marginTop: 12, marginBottom: 4 }}>No roommates found</Text>
              <Sub style={{ textAlign: 'center', marginBottom: 16 }}>Try adjusting your filters or expanding your budget.</Sub>
              <Button label="Clear filters" onPress={clearFilters} />
            </View>
          ) : (
            <View style={[s.grid, { gap: 20 }]}>
              {visible.map((c) => {
                const cardWidth = cols === 1 ? '100%' : cols === 2 ? 'calc(50% - 10px)' : 'calc(33.333% - 14px)';
                const tone = matchTone(c.match);
                return (
                  <Pressable
                    key={c.id}
                    onPress={() => onView(c)}
                    style={({ hovered }: any) => [s.card, { width: cardWidth as any }, hovered ? s.cardHover : null]}
                  >
                    <View style={s.photoBox}>
                      {c.photo ? (
                        <Image source={{ uri: c.photo }} style={s.photoImg} resizeMode="cover" />
                      ) : (
                        <View
                          style={[
                            s.photoFallback,
                            Platform.OS === 'web'
                              ? ({ backgroundImage: `linear-gradient(135deg, ${c.avatarGradient[0]} 0%, ${c.avatarGradient[1]} 100%)` } as any)
                              : { backgroundColor: c.avatarGradient[0] },
                          ]}
                        >
                          <Text style={s.fallbackInitials}>{c.name[0]?.toUpperCase()}</Text>
                        </View>
                      )}

                      {/* Flag/report top-left */}
                      <Pressable
                        style={s.flagBtn}
                        onPress={async (e: any) => {
                          e?.stopPropagation?.();
                          if (!user?.id) { notify('Please sign in to report'); return; }
                          if (!(await confirmAction(`Report ${c.name}? Our team will review.`))) return;
                          try { await reportUser(user.id, c.id, 'inappropriate'); notify('Reported. Our team will review.'); }
                          catch (err: any) { notify(err?.message || 'Could not submit report'); }
                        }}
                        accessibilityLabel="Report"
                      >
                        <Feather name="flag" size={14} color="#fff" />
                      </Pressable>

                      {/* Save heart top-right */}
                      <Pressable
                        style={[s.heartBtn, likedIds.has(c.id) ? { backgroundColor: C.primary } : null]}
                        onPress={(e) => onLike(c, e)}
                        accessibilityLabel="Save"
                      >
                        <Feather
                          name="heart"
                          size={14}
                          color={likedIds.has(c.id) ? '#fff' : '#fff'}
                        />
                      </Pressable>

                      {/* Dark gradient overlay with all card info */}
                      {Platform.OS === 'web' ? <View pointerEvents="none" style={s.overlayGradient} /> : <View pointerEvents="none" style={s.overlayFallback} />}
                      <View pointerEvents="none" style={s.overlayContent}>
                        <Text style={s.nameText} numberOfLines={1}>
                          {c.name}{c.age ? `, ${c.age}` : ''}
                        </Text>
                        {c.occupation ? <Text style={s.occText} numberOfLines={1}>{c.occupation}</Text> : null}
                        {c.bio ? <Text style={s.bioText} numberOfLines={2}>{c.bio}</Text> : null}
                        {c.lookingFor ? (
                          <Text style={s.lookingForText} numberOfLines={1}>
                            <Text style={{ fontWeight: '700' }}>π </Text>Looking for: {c.lookingFor}
                          </Text>
                        ) : null}

                        <View style={s.chipRow}>
                          {c.neighborhood ? (
                            <View style={s.hoodChip}>
                              <Feather name="map-pin" size={10} color="#fff" />
                              <Text style={s.hoodChipText} numberOfLines={1}>{c.neighborhood}</Text>
                            </View>
                          ) : null}
                          {c.match > 0 ? (
                            <View style={[s.matchChip, { backgroundColor: tone.bg }]}>
                              <Feather name="heart" size={10} color={tone.fg} />
                              <Text style={[s.matchChipText, { color: tone.fg }]}>{c.match}% Match</Text>
                            </View>
                          ) : null}
                        </View>

                        <View style={s.actionBtns}>
                          <View style={s.btnWhy}>
                            <Text style={s.btnWhyText}>Why?</Text>
                            <Feather name="help-circle" size={11} color="#FF6B6B" />
                          </View>
                          <View style={s.btnAskAi}>
                            <Feather name="cpu" size={11} color="#a78bfa" />
                            <Text style={s.btnAskAiText}>Ask AI</Text>
                          </View>
                        </View>

                        <View style={s.sharedTrait}>
                          <Text style={s.sharedTraitSpark}>★</Text>
                          <Text style={s.sharedTraitText} numberOfLines={1}>{c.sharedTrait}</Text>
                        </View>
                      </View>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          )}

          {hasMore ? (
            <View style={{ alignItems: 'center', marginTop: 32 }}>
              <Pressable
                onPress={() => setVisibleCount((n) => n + PAGE_SIZE)}
                style={({ hovered }: any) => [s.loadMoreBtn, hovered ? { borderColor: C.primary } : null]}
              >
                <Text style={s.loadMoreText}>Load More Roommates</Text>
              </Pressable>
              <Text style={{ fontSize: 13, color: C.ink3, marginTop: 8 }}>
                Showing {visible.length} of {filtered.length} matches
              </Text>
            </View>
          ) : null}
        </View>
      </ScrollView>
    </WebPage>
  );
}

function FilterChip({
  label, icon, active, onPress,
}: { label: string; icon?: keyof typeof Feather.glyphMap; active?: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={[s.chip, active ? { backgroundColor: C.primary, borderColor: C.primary } : null]}
    >
      {icon ? <Feather name={icon} size={12} color={active ? '#fff' : C.ink2} /> : null}
      <Text style={[s.chipText, active ? { color: '#fff' } : null]}>{label}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  hero: { paddingVertical: 40, paddingHorizontal: 24, alignItems: 'center', justifyContent: 'center' },
  heroTitle: { fontSize: 32, fontWeight: '700', color: '#fff', marginBottom: 8, textAlign: 'center' },
  heroSub: { fontSize: 16, color: 'rgba(255,255,255,0.92)', textAlign: 'center', maxWidth: 520 },

  filterBarOuter: {
    backgroundColor: C.bg, borderBottomWidth: 1, borderBottomColor: C.line,
    paddingVertical: 16, paddingHorizontal: 24,
  },
  filterBar: {
    maxWidth: 1200, alignSelf: 'center', width: '100%' as any,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap',
  },
  filterChips: { flexDirection: 'row', gap: 8, flexWrap: 'wrap', flex: 1 as any },
  chip: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: 16, paddingVertical: 8, borderRadius: 999,
    backgroundColor: C.bg, borderWidth: 1, borderColor: C.line,
  },
  chipText: { fontSize: 13, fontWeight: '500', color: C.ink2 },
  search: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    paddingHorizontal: 16, paddingVertical: 8, borderRadius: 999,
    backgroundColor: C.bg, borderWidth: 1, borderColor: C.line, minWidth: 220,
  },
  searchInput: {
    flex: 1, fontSize: 13, color: C.ink, borderWidth: 0, outlineWidth: 0,
  } as any,
  advancedPanel: {
    maxWidth: 1200, alignSelf: 'center', width: '100%' as any,
    marginTop: 12, padding: 16, borderRadius: 12,
    backgroundColor: C.bg, borderWidth: 1, borderColor: C.line, gap: 12,
  },
  advRow: { flexDirection: 'row', alignItems: 'center', gap: 16, flexWrap: 'wrap' },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, cursor: 'pointer' as any },
  checkbox: {
    width: 18, height: 18, borderRadius: 4, borderWidth: 1.5, borderColor: C.line,
    alignItems: 'center', justifyContent: 'center', backgroundColor: C.bg,
  },
  checkboxOn: { backgroundColor: C.primary, borderColor: C.primary },
  toggleLabel: { fontSize: 13, color: C.ink, fontWeight: '500' },
  advField: { gap: 4, minWidth: 120 },
  advLabel: { fontSize: 12, color: C.ink2, fontWeight: '500' },
  advInput: {
    fontSize: 13, color: C.ink, paddingHorizontal: 10, paddingVertical: 8,
    borderRadius: 6, borderWidth: 1, borderColor: C.line, backgroundColor: C.bg, outlineWidth: 0,
  } as any,
  advReset: { paddingHorizontal: 12, paddingVertical: 8 },

  resultsInfo: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24, flexWrap: 'wrap', gap: 12 },
  resultsCount: { fontSize: 14, color: C.ink2 },
  sortWrap: { flexDirection: 'row', alignItems: 'center', gap: 6 },

  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  card: {
    backgroundColor: C.bg, borderRadius: 16, borderWidth: 1, borderColor: C.line, overflow: 'hidden',
    ...(Platform.OS === 'web' ? ({ transition: 'box-shadow 0.2s, transform 0.2s', cursor: 'pointer' } as any) : {}),
  },
  cardHover: Platform.OS === 'web'
    ? ({ boxShadow: '0 8px 24px rgba(15, 23, 42, 0.16)', transform: 'translateY(-2px)' } as any)
    : {},
  photoBox: { width: '100%', aspectRatio: 3 / 4, position: 'relative' as any, backgroundColor: C.bg2, overflow: 'hidden' },
  photoImg: { width: '100%', height: '100%' },
  photoFallback: { width: '100%', height: '100%', alignItems: 'center', justifyContent: 'center' },
  fallbackInitials: { color: 'rgba(255,255,255,0.7)', fontSize: 64, fontWeight: '700' },

  flagBtn: {
    position: 'absolute' as any, top: 12, left: 12,
    width: 36, height: 36, borderRadius: 18,
    backgroundColor: 'rgba(80,80,80,0.65)',
    alignItems: 'center', justifyContent: 'center',
    ...(Platform.OS === 'web' ? ({ backdropFilter: 'blur(8px)' } as any) : {}),
  },
  heartBtn: {
    position: 'absolute' as any, top: 12, right: 12,
    width: 36, height: 36, borderRadius: 18,
    backgroundColor: 'rgba(80,80,80,0.65)',
    alignItems: 'center', justifyContent: 'center',
    ...(Platform.OS === 'web' ? ({ backdropFilter: 'blur(8px)' } as any) : {}),
  },

  overlayGradient: Platform.OS === 'web'
    ? ({
      position: 'absolute' as any, left: 0, right: 0, bottom: 0, top: '35%',
      backgroundImage: 'linear-gradient(to top, rgba(20,20,20,0.96) 0%, rgba(20,20,20,0.85) 60%, rgba(20,20,20,0) 100%)',
    } as any)
    : ({} as any),
  overlayFallback: { position: 'absolute' as any, left: 0, right: 0, bottom: 0, top: '35%', backgroundColor: 'rgba(20,20,20,0.85)' },
  overlayContent: { position: 'absolute' as any, left: 0, right: 0, bottom: 0, padding: 14 },

  nameText: {
    color: '#fff', fontSize: 20, fontWeight: '700', letterSpacing: -0.3, marginBottom: 2,
    ...(Platform.OS === 'web' ? ({ textShadow: '0 1px 3px rgba(0,0,0,0.5)' } as any) : {}),
  },
  occText: { color: 'rgba(255,255,255,0.8)', fontSize: 13, marginBottom: 8 },
  bioText: { color: 'rgba(255,255,255,0.75)', fontSize: 12, lineHeight: 16, marginBottom: 8 },
  lookingForText: { color: '#FF6B6B', fontSize: 11, fontStyle: 'italic', marginBottom: 10 },

  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 },
  hoodChip: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.18)',
  },
  hoodChipText: { color: '#fff', fontSize: 11, fontWeight: '500', maxWidth: 120 },
  matchChip: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  matchChipText: { fontSize: 11, fontWeight: '700' },

  actionBtns: { flexDirection: 'row', gap: 6, marginBottom: 10 },
  btnWhy: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999,
    backgroundColor: 'rgba(255,107,107,0.22)', borderWidth: 1, borderColor: 'rgba(255,107,107,0.35)',
  },
  btnWhyText: { color: '#FF6B6B', fontSize: 11, fontWeight: '700' },
  btnAskAi: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999,
    backgroundColor: 'rgba(123,94,167,0.22)', borderWidth: 1, borderColor: 'rgba(123,94,167,0.35)',
  },
  btnAskAiText: { color: '#a78bfa', fontSize: 11, fontWeight: '700' },

  sharedTrait: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: 'rgba(91,127,255,0.18)',
    paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8,
  },
  sharedTraitSpark: { color: '#a78bfa', fontSize: 13 },
  sharedTraitText: { color: '#93c5fd', fontSize: 12, fontWeight: '500', flex: 1 },

  loadMoreBtn: {
    paddingHorizontal: 40, paddingVertical: 12, borderRadius: 8,
    borderWidth: 2, borderColor: C.line, backgroundColor: C.bg,
    ...(Platform.OS === 'web' ? ({ transition: 'border-color 0.15s, color 0.15s', cursor: 'pointer' } as any) : {}),
  },
  loadMoreText: { fontSize: 15, fontWeight: '600', color: C.ink },

  empty: {
    alignItems: 'center', justifyContent: 'center', padding: 48,
    borderRadius: 16, borderWidth: 1, borderColor: C.line, backgroundColor: C.bg,
  },
});
