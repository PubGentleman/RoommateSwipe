import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, Pressable, StyleSheet, useWindowDimensions, Platform, ScrollView, Image, ActivityIndicator, TextInput } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { C, Button, Sub, WebPage } from './_shell';
import { notify } from './_actions';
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
  tags: string[];
  verified: boolean;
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
    tags,
    verified,
  };
}

function scoreColor(score: number): string {
  if (score >= 80) return '#22c55e';
  if (score >= 65) return '#f59e0b';
  if (score >= 50) return '#f97316';
  return '#ef4444';
}

type SortKey = 'match' | 'budget_low' | 'budget_high' | 'recent';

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
    let list = cards.filter((c) => {
      if (q && !`${c.name} ${c.occupation} ${c.neighborhood}`.toLowerCase().includes(q)) return false;
      if (neighborhood && c.neighborhood !== neighborhood) return false;
      if (maxBudget && c.budgetMin && c.budgetMin > maxBudget) return false;
      return true;
    });
    if (sort === 'match') list = [...list].sort((a, b) => b.match - a.match);
    else if (sort === 'budget_low') list = [...list].sort((a, b) => (a.budgetMin || 0) - (b.budgetMin || 0));
    else if (sort === 'budget_high') list = [...list].sort((a, b) => (b.budgetMax || 0) - (a.budgetMax || 0));
    return list;
  }, [cards, search, neighborhood, maxBudget, sort]);

  const visible = filtered.slice(0, visibleCount);
  const hasMore = filtered.length > visibleCount;

  const clearFilters = () => {
    setSearch('');
    setNeighborhood('');
    setMaxBudget(null);
    setSort('match');
    setVisibleCount(PAGE_SIZE);
  };

  const onView = (c: RoommateCard) => {
    try { navigation.navigate('WebRoommateDetail' as any, { userId: c.id }); } catch { /* no-op */ }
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
      <ScrollView style={{ flex: 1, backgroundColor: C.bg2 }} contentContainerStyle={{ padding: 32 }}>
        <View style={{ maxWidth: 1200, alignSelf: 'center', width: '100%' as any }}>
          <View style={{ marginBottom: 20 }}>
            <Text style={{ fontSize: 26, fontWeight: '800', color: C.ink, letterSpacing: -0.5 }}>Find roommates</Text>
            <Sub style={{ marginTop: 4 }}>{filtered.length} {filtered.length === 1 ? 'profile' : 'profiles'}</Sub>
          </View>

          {/* Filter bar */}
          <View style={s.filterBar}>
            <FilterChip label="Best Match" active={sort === 'match'} onPress={() => setSort('match')} />
            <FilterChip label="Budget: Low to High" active={sort === 'budget_low'} onPress={() => setSort('budget_low')} />
            <FilterChip label="Budget: High to Low" active={sort === 'budget_high'} onPress={() => setSort('budget_high')} />
            {neighborhoods.length > 0 ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <FilterChip
                  label={neighborhood || 'All neighborhoods'}
                  active={!!neighborhood}
                  onPress={() => {
                    if (!neighborhood) {
                      const next = neighborhoods[0];
                      if (next) setNeighborhood(next);
                    } else {
                      const i = neighborhoods.indexOf(neighborhood);
                      const next = neighborhoods[(i + 1) % neighborhoods.length];
                      setNeighborhood(next);
                    }
                  }}
                />
                {neighborhood ? (
                  <Pressable onPress={() => setNeighborhood('')} style={s.clearChip}>
                    <Feather name="x" size={12} color={C.ink3} />
                  </Pressable>
                ) : null}
              </View>
            ) : null}
            <View style={{ flex: 1 }} />
            <View style={s.search}>
              <Feather name="search" size={14} color={C.ink3} />
              <TextInput
                value={search}
                onChangeText={setSearch}
                placeholder="Search name, occupation, area"
                placeholderTextColor={C.ink3}
                style={s.searchInput as any}
              />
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
            <View style={[s.grid, { gap: 16 }]}>
              {visible.map((c) => {
                const cardWidth = cols === 1 ? '100%' : cols === 2 ? 'calc(50% - 8px)' : 'calc(33.333% - 11px)';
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
                      {Platform.OS === 'web' ? <View style={s.photoGradient} /> : null}

                      <View style={s.photoBadges}>
                        {c.match > 0 ? (
                          <View style={[s.scoreBadge, { backgroundColor: scoreColor(c.match) }]}>
                            <Text style={s.scoreBadgeText}>{c.match}%</Text>
                          </View>
                        ) : null}
                        {c.verified ? (
                          <View style={s.verifiedBadge}>
                            <Feather name="shield" size={13} color="#fff" />
                          </View>
                        ) : null}
                      </View>

                      <View style={s.photoName}>
                        <Text style={s.photoNameText} numberOfLines={1}>
                          {c.name}{c.age ? `, ${c.age}` : ''}
                        </Text>
                        {c.occupation ? <Text style={s.photoOcc} numberOfLines={1}>{c.occupation}</Text> : null}
                      </View>
                    </View>

                    <View style={s.body}>
                      {c.neighborhood ? (
                        <View style={s.detail}>
                          <Feather name="map-pin" size={13} color={C.ink3} />
                          <Text style={s.detailText} numberOfLines={1}>{c.neighborhood}</Text>
                        </View>
                      ) : null}
                      <View style={s.detail}>
                        <Feather name="dollar-sign" size={13} color={C.ink3} />
                        <Text style={s.detailText} numberOfLines={1}>{c.budget}</Text>
                      </View>

                      {c.tags.length > 0 ? (
                        <View style={s.chipRow}>
                          {c.tags.slice(0, 3).map((t) => (
                            <View key={t} style={s.tag}><Text style={s.tagText} numberOfLines={1}>{t}</Text></View>
                          ))}
                          {c.tags.length > 3 ? (
                            <View style={[s.tag, s.tagMore]}><Text style={[s.tagText, { color: C.ink3 }]}>+{c.tags.length - 3} more</Text></View>
                          ) : null}
                        </View>
                      ) : null}

                      <View style={s.actionsRow}>
                        <Pressable style={s.cta} onPress={() => onView(c)}>
                          <Text style={s.ctaText}>View Profile</Text>
                        </Pressable>
                        <Pressable
                          style={[s.saveBtn, likedIds.has(c.id) ? { backgroundColor: C.primary, borderColor: C.primary } : null]}
                          onPress={(e) => onLike(c, e)}
                          accessibilityLabel="Save"
                        >
                          <Feather
                            name="heart"
                            size={18}
                            color={likedIds.has(c.id) ? '#fff' : C.ink2}
                          />
                        </Pressable>
                      </View>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          )}

          {hasMore ? (
            <View style={{ alignItems: 'center', marginTop: 24 }}>
              <Button
                label={`Load more (${filtered.length - visibleCount})`}
                variant="outline"
                onPress={() => setVisibleCount((n) => n + PAGE_SIZE)}
              />
            </View>
          ) : null}
        </View>
      </ScrollView>
    </WebPage>
  );
}

function FilterChip({ label, active, onPress }: { label: string; active?: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={[s.chip, active ? { backgroundColor: C.primary, borderColor: C.primary } : null]}
    >
      <Text style={[s.chipText, active ? { color: '#fff' } : null]}>{label}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  filterBar: {
    flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 16, flexWrap: 'wrap',
  },
  chip: {
    paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999,
    backgroundColor: C.bg, borderWidth: 1, borderColor: C.line,
  },
  chipText: { fontSize: 13, fontWeight: '600', color: C.ink2 },
  clearChip: {
    width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center',
    backgroundColor: C.bg2, borderWidth: 1, borderColor: C.line,
  },
  search: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999,
    backgroundColor: C.bg, borderWidth: 1, borderColor: C.line, minWidth: 220,
  },
  searchInput: {
    flex: 1, fontSize: 13, color: C.ink, borderWidth: 0, outlineWidth: 0,
  } as any,
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  card: {
    backgroundColor: C.bg, borderRadius: 16, borderWidth: 1, borderColor: C.line, overflow: 'hidden',
    ...(Platform.OS === 'web' ? ({ transition: 'box-shadow 0.18s ease, transform 0.18s ease', cursor: 'pointer' } as any) : {}),
  },
  cardHover: Platform.OS === 'web'
    ? ({ boxShadow: '0 8px 24px rgba(15, 23, 42, 0.12)', transform: 'translateY(-2px)' } as any)
    : {},
  photoBox: { width: '100%', aspectRatio: 4 / 5, position: 'relative' as any, backgroundColor: C.bg2, overflow: 'hidden' },
  photoImg: { width: '100%', height: '100%' },
  photoFallback: { width: '100%', height: '100%', alignItems: 'center', justifyContent: 'center' },
  fallbackInitials: { color: '#fff', fontSize: 64, fontWeight: '800' },
  photoGradient: Platform.OS === 'web'
    ? ({
      position: 'absolute' as any, left: 0, right: 0, bottom: 0, height: '50%',
      backgroundImage: 'linear-gradient(to top, rgba(0,0,0,0.65), rgba(0,0,0,0))',
    } as any)
    : { position: 'absolute' as any, left: 0, right: 0, bottom: 0, height: '50%' as any },
  photoBadges: {
    position: 'absolute' as any, top: 12, right: 12,
    flexDirection: 'row', gap: 6, alignItems: 'center',
  },
  scoreBadge: {
    paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999,
    ...(Platform.OS === 'web' ? ({ backdropFilter: 'blur(8px)' } as any) : {}),
  },
  scoreBadgeText: { color: '#fff', fontSize: 12, fontWeight: '800' },
  verifiedBadge: {
    width: 26, height: 26, borderRadius: 13,
    backgroundColor: 'rgba(62,207,142,0.95)',
    alignItems: 'center', justifyContent: 'center',
    ...(Platform.OS === 'web' ? ({ backdropFilter: 'blur(8px)' } as any) : {}),
  },
  photoName: {
    position: 'absolute' as any, left: 16, right: 16, bottom: 12,
  },
  photoNameText: {
    color: '#fff', fontSize: 18, fontWeight: '800', letterSpacing: -0.3,
    ...(Platform.OS === 'web' ? ({ textShadow: '0 1px 3px rgba(0,0,0,0.4)' } as any) : {}),
  },
  photoOcc: {
    color: 'rgba(255,255,255,0.92)', fontSize: 12, fontWeight: '600', marginTop: 2,
    ...(Platform.OS === 'web' ? ({ textShadow: '0 1px 2px rgba(0,0,0,0.4)' } as any) : {}),
  },
  body: { padding: 16 },
  detail: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 },
  detailText: { fontSize: 13, color: C.ink2, fontWeight: '500', flex: 1 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8, marginBottom: 12 },
  tag: {
    paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999,
    backgroundColor: C.bg2, borderWidth: 1, borderColor: C.line,
  },
  tagMore: { borderStyle: 'dashed' },
  tagText: { fontSize: 11, fontWeight: '600', color: C.ink2 },
  actionsRow: { flexDirection: 'row', gap: 8, marginTop: 4 },
  cta: {
    flex: 1, alignItems: 'center', justifyContent: 'center',
    paddingVertical: 10, borderRadius: 8, backgroundColor: C.primary,
  },
  ctaText: { color: '#fff', fontSize: 14, fontWeight: '700' },
  saveBtn: {
    width: 40, height: 40, borderRadius: 8,
    borderWidth: 1, borderColor: C.line, backgroundColor: C.bg,
    alignItems: 'center', justifyContent: 'center',
  },
  empty: {
    alignItems: 'center', justifyContent: 'center', padding: 48,
    borderRadius: 16, borderWidth: 1, borderColor: C.line, backgroundColor: C.bg,
  },
});
