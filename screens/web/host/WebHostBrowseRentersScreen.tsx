import React, { useEffect, useMemo, useState, useCallback } from 'react';
import { View, Text, Pressable, StyleSheet, TextInput, Platform, ScrollView, Modal, ActivityIndicator } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Feather } from '../../../components/VectorIcons';
import { H, R, HostShell, Card, H1, H4, Sub, Small, Badge, Btn } from './_shell';
import { notify } from '../_actions';
import { useAuth } from '../../../contexts/AuthContext';
import { supabase } from '../../../lib/supabase';
import {
  AgentRenter,
  calculateRenterRelevance,
  renterRelevancePercent,
  getShortlistedRenterIds,
  addToShortlist,
  removeFromShortlist,
  agentPetFields,
  renterFitReason,
} from '../../../services/agentMatchmakerService';
import { budgetAnswerOf } from '../../../supabase/functions/_shared/matching/moveBasics';
import { HostMatchmakerPicks } from '../../../components/pi/HostMatchmakerPicks';
import { scoreHostMatchmakerCandidate } from '../../../supabase/functions/_shared/matching/hostMatchmaker';
import { withGapsProfileColumns } from '../../../constants/matchingGapsFlags';
import { getHostRecommendations } from '../../../services/piMatchingService';
import { reorderWithPiFirst } from '../../../utils/piReorder';
import { fetchLiveProfileBoostUserIds, orderLiveBoostedFirst } from '../../../services/profileBoostService';
import { HOST_PI_RANKING_ENABLED } from '../../../constants/noLicenseFlags';
import type { Property } from '../../../types/models';

import { USER_WITH_PROFILE_HOST_SAFE_SELECT } from '../../../lib/publicColumns';
import { liveInHostGenderActive, applyHostGenderFilter, HOST_GENDER_FILTER_CHIPS, type HostGenderFilter } from '../../../utils/liveInHostGenderAccess';
import { fetchMyLiveInHostGenderOptIn, fetchLiveInHostRenterGenders } from '../../../services/liveInHostGenderService';
import { displayNameOf } from '../../../utils/displayName';
import { acceptsAgentOffers } from '../../../utils/agentOffers';
import { InviteToApplyButton, useHostInvites } from '../../../components/InviteToApplySheet';
import { useVerificationStatuses } from '../../../hooks/useVerificationStatuses';
import { VerificationStatusChips } from '../../../components/verification/VerificationStatusBadges';
import { VerifiedOnlyToggle } from '../../../components/verification/VerifiedOnlyToggle';
import { isVerifiedStatus } from '../../../utils/verificationBadges';
import { palette } from '../../../constants/tokens';
import { QuickMatchQuestionPrompt } from '../../../components/QuickMatchQuestionModal';
import { recordQuickMatchListing } from '../../../utils/quickMatchQuestions';
const BUDGETS: { label: string; min: number; max: number }[] = [
  { label: 'Any budget', min: 0, max: 99999 },
  { label: 'Under $1.5K', min: 0, max: 1500 },
  { label: '$1.5K-$2K', min: 1500, max: 2000 },
  { label: '$2K-$3K', min: 2000, max: 3000 },
  { label: '$3K+', min: 3000, max: 99999 },
];
const SORTS = ['Match score', 'Budget (high → low)', 'Most recent'] as const;

const COLORS = [palette.coral, '#4ECDC4', '#FFA500', palette.amber, '#5B7FFF', '#3ECF8E', '#FB7185', '#22D3EE'];
const initials = (name: string) => (name || '?').split(/\s+/).map(p => p[0]).filter(Boolean).slice(0, 2).join('').toUpperCase();
const colorFor = (id: string) => COLORS[Math.abs(Array.from(id).reduce((a, c) => a + c.charCodeAt(0), 0)) % COLORS.length];

function listingIsRoom(l: Property | null): boolean {
  if (!l) return false;
  const t = (l as any).listing_type || (l as any).listingType || (l as any).roomType;
  if (typeof t === 'string') {
    if (t.includes('entire')) return false;
    if (t.includes('room') || t.includes('shared')) return true;
  }
  return !!(l as any).hostLivesIn;
}

export default function WebHostBrowseRentersScreen() {
  const navigation = useNavigation<any>();
  // A high-match alert (notify-host-match-alerts) opens this screen for one listing.
  const routeListingId: string | undefined = (useRoute<any>()?.params as any)?.listingId;
  const { user } = useAuth();

  const [loading, setLoading] = useState(true);
  const [listings, setListings] = useState<Property[]>([]);
  const [selectedListingId, setSelectedListingId] = useState<string | 'none'>('none');
  const [renters, setRenters] = useState<AgentRenter[]>([]);
  const [shortlisted, setShortlisted] = useState<Set<string>>(new Set());

  const [search, setSearch] = useState('');
  const [budget, setBudget] = useState(BUDGETS[0]);
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [petsOk, setPetsOk] = useState(false);
  const [verifiedRentersOnly, setVerifiedRentersOnly] = useState(false);
  const verificationStatuses = useVerificationStatuses(useMemo(() => renters.map((r) => r.id), [renters]));
  const [sort, setSort] = useState<typeof SORTS[number]>('Match score');
  const [liveBoosts, setLiveBoosts] = useState<Set<string>>(new Set());
  const [view, setView] = useState<'grid' | 'list'>('grid');
  const [matchmakerScores, setMatchmakerScores] = useState<Map<string, number>>(new Map());
  const onMatchmakerScores = useCallback((next: Map<string, number>) => {
    setMatchmakerScores(next);
  }, []);

  const [piActive, setPiActive] = useState(false);
  const [piOrder, setPiOrder] = useState<string[]>([]);
  const [piLoading, setPiLoading] = useState(false);

  const [selected, setSelected] = useState<AgentRenter | null>(null);
  useEffect(() => { if (selected?.id) recordQuickMatchListing(selected.id); }, [selected?.id]);
  const hostInvites = useHostInvites();


  const selectedListing = useMemo<Property | null>(
    () => listings.find(l => l.id === selectedListingId) || null,
    [listings, selectedListingId],
  );

  // Live-in host gender (Dec 24 2026): NO switch here. Reads the saved Settings toggle + the selected listing.
  const [hostGenderOptIn, setHostGenderOptIn] = useState(false);
  const [genderLabels, setGenderLabels] = useState<Map<string, 'Female' | 'Male' | 'Non-binary'>>(new Map());
  const [genderFilter, setGenderFilter] = useState<HostGenderFilter>('any');
  const genderActive = liveInHostGenderActive({ viewer: user as any, settingsOptIn: hostGenderOptIn, selectedListing: selectedListing as any });
  useEffect(() => {
    let cancelled = false;
    if (!user?.id) return;
    fetchMyLiveInHostGenderOptIn().then((on) => { if (!cancelled) setHostGenderOptIn(on); });
    return () => { cancelled = true; };
  }, [user?.id]);
  const renterIdsKey = renters.map((r) => r.id).join(',');
  useEffect(() => {
    let cancelled = false;
    if (!genderActive || !selectedListing?.id) { setGenderLabels(new Map()); return; }
    fetchLiveInHostRenterGenders(selectedListing.id, renterIdsKey ? renterIdsKey.split(',') : []).then((m) => { if (!cancelled) setGenderLabels(m); });
    return () => { cancelled = true; };
  }, [genderActive, selectedListing?.id, renterIdsKey]);
  // Switching to a listing that does not qualify clears any active gender filter.
  useEffect(() => { if (!genderActive && genderFilter !== 'any') setGenderFilter('any'); }, [genderActive, genderFilter]);
  const intent: 'entire' | 'room' | 'all' = selectedListing
    ? (listingIsRoom(selectedListing) ? 'room' : 'entire')
    : 'all';

  const loadAll = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true);
    try {
      const [{ data: rawListings }, { data: rawRenters }, sids, liveIds] = await Promise.all([
        supabase.from('listings').select('*').eq('host_id', user.id).eq('is_active', true).eq('is_paused', false).eq('is_rented', false),
        supabase.from('users').select(withGapsProfileColumns(USER_WITH_PROFILE_HOST_SAFE_SELECT)).eq('role', 'renter').eq('accept_agent_offers', true).or('account_restricted.is.null,account_restricted.eq.false').order('last_active_at', { ascending: false, nullsFirst: false }).limit(100),
        getShortlistedRenterIds(user.id).catch(() => [] as string[]),
        fetchLiveProfileBoostUserIds(),
      ]);

      const myListings: Property[] = (rawListings || []).map((l: any) => ({
        id: l.id,
        title: l.title,
        price: Number(String(l.rent || l.price || 0).replace(/[^0-9.]/g, '')) || 0,
        bedrooms: l.bedrooms,
        bathrooms: l.bathrooms,
        city: l.city,
        neighborhood: l.neighborhood,
        address: l.address,
        photos: l.photos || [],
        amenities: l.amenities || [],
        available: !!l.is_active,
        hostId: l.host_id,
        availableDate: l.available_date || undefined,
        latitude: l.latitude,
        longitude: l.longitude,
        listing_type: l.listing_type,
        roomType: l.listing_type === 'entire_apartment' ? 'entire' : 'room',
        hostLivesIn: l.host_lives_in === true,
        // Live-in gender gate inputs (Dec 24 2026).
        room_type: l.room_type ?? null,
        not_publicly_assisted_attested_at: l.not_publicly_assisted_attested_at ?? null,
        // Pets bug fix + matching gaps: the listing facts the host-side fit needs.
        petPolicy: l.pet_policy ?? null,
        homePetKinds: l.home_pet_kinds ?? null,
        leaseTerm: l.lease_term ?? null,
        leaseTermsOffered: l.lease_terms_offered ?? null,
        idealRenterPrefs: l.ideal_renter_prefs ?? null,
      } as any));
      setListings(myListings);
      if (myListings.length && selectedListingId === 'none') {
        setSelectedListingId(routeListingId && myListings.some((l: any) => l.id === routeListingId) ? routeListingId : myListings[0].id);
      }

      const mapped: AgentRenter[] = (rawRenters || []).filter((u: any) => acceptsAgentOffers(u.accept_agent_offers)).map((u: any) => {
        const p = Array.isArray(u.profile) ? (u.profile[0] ?? null) : (u.profile ?? null);
        return {
          id: u.id,
          name: displayNameOf(u, 'Unknown'),
          photos: p?.photos || (u.avatar_url ? [u.avatar_url] : []),
          city: u.city,
          preferred_neighborhoods: p?.preferred_neighborhoods || [],
          budgetMin: p?.budget_per_person_min ?? (p?.budget_max ? p.budget_max * 0.8 : undefined),
          budgetMax: p?.budget_per_person_max ?? p?.budget_max,
          moveInDate: p?.move_in_date,
          cleanliness: p?.cleanliness,
          smoking: p?.smoking,
          // Pets bug fix: draft-170 fields first (the old 'yes' test matched nobody), never the private allergy.
          ...agentPetFields(p),
          budgetNoLimit: budgetAnswerOf(p)?.kind === 'no_limit',
          leaseDuration: p?.lease_duration ?? undefined,
          leaseFlexible: typeof p?.lease_flexible === 'boolean' ? p.lease_flexible : null,
          noiseTolerance: p?.noise_tolerance ?? undefined,
          workLocation: p?.work_location ?? undefined,
          wfhDays: p?.wfh_days ?? undefined,
          homeDuringDay: typeof p?.home_during_day === 'boolean' ? p.home_during_day : null,
          guestPolicy: p?.guest_policy ?? p?.guests ?? undefined,
          sleepSchedule: p?.sleep_schedule ?? undefined,
          listingTypePreference: p?.listing_type_preference ?? undefined,
          apartmentSearchType: p?.apartment_search_type ?? u?.apartment_search_type ?? undefined,
          interests: p?.interests || [],
          roomType: p?.room_type,
          bio: p?.bio || u.bio,
          desiredBedrooms: p?.desired_bedrooms,
          locationFlexible: p?.location_flexible,
          apartmentPrefsComplete: p?.apartment_prefs_complete,
          lastActiveAt: u.last_active_at,
          acceptAgentOffers: acceptsAgentOffers(u.accept_agent_offers),
        };
      });
      setRenters(mapped);
      setShortlisted(new Set(sids || []));
      setLiveBoosts(liveIds || new Set());
    } catch (e) {
      console.warn('[WebHostBrowseRenters] load error', e);
    } finally {
      setLoading(false);
    }
  }, [user?.id, selectedListingId]);

  useEffect(() => { loadAll(); }, [user?.id]);

  // Pi recommendations (re-fetch when listing changes)
  useEffect(() => {
    setPiOrder([]);
    setPiActive(false);
  }, [selectedListingId]);

  const togglePi = useCallback(async () => {
    if (!piActive) {
      if (!selectedListing || !user?.id) {
        notify('Pick one of your listings first to use Pi order.');
        return;
      }
      setPiLoading(true);
      try {
        const recs = await getHostRecommendations(user.id, selectedListing.id);
        // getHostRecommendations returns { recommendations: [{ type, target_id, reason }] } (earlier code mapped the object itself and always failed).
        const raw: any[] = Array.isArray(recs) ? recs : ((recs as any)?.recommendations || []);
        const ids = raw.filter((r: any) => !r.type || r.type === 'renter').map((r: any) => r.target_id || r.renterId || r.renter_id || r.id).filter(Boolean) as string[];
        setPiOrder(ids);
        setPiActive(true);
      } catch (e) {
        notify('Pi order is unavailable right now. Your full renter list is unchanged.');
      } finally {
        setPiLoading(false);
      }
    } else {
      setPiActive(false);
    }
  }, [piActive, selectedListing, user?.id]);

  const onShortlist = useCallback(async (r: AgentRenter) => {
    if (!user?.id) return;
    const isOn = shortlisted.has(r.id);
    const next = new Set(shortlisted);
    if (isOn) {
      next.delete(r.id);
      setShortlisted(next);
      try { await removeFromShortlist(user.id, r.id); notify(`Removed ${r.name} from shortlist`); }
      catch { setShortlisted(shortlisted); notify('Could not update shortlist'); }
    } else {
      next.add(r.id);
      setShortlisted(next);
      try { await addToShortlist(user.id, r.id, selectedListing?.id); notify(`Added ${r.name} to shortlist`); }
      catch { setShortlisted(shortlisted); notify('Could not update shortlist'); }
    }
  }, [shortlisted, user?.id, selectedListing?.id]);

  const onMessage = (r: AgentRenter) => {
    try { navigation.navigate('WebMessages' as any, { renterName: r.name, renterId: r.id } as any); }
    catch { notify(`Couldn't open chat with ${r.name}`); }
  };

  const filtered = useMemo(() => {
    let list = renters.filter((r) => {
      if (search && !`${r.name} ${r.city || ''} ${(r.interests || []).join(' ')}`.toLowerCase().includes(search.toLowerCase())) return false;
      // "No limit" renters pass every budget band (matching gaps).
      const bm = r.budgetMax ?? r.budgetMin ?? 0;
      if (!r.budgetNoLimit && (bm < budget.min || bm > budget.max)) return false;
      if (verifiedOnly && !r.acceptAgentOffers) return false;
      if (petsOk && !r.hasPets) return false;
      // "Verified renters only": server-trusted phone or ID check (services/verificationBadgeService).
      if (verifiedRentersOnly && !isVerifiedStatus(verificationStatuses[r.id])) return false;
      // Intent filter from selected listing
      if (intent === 'entire') {
        // Want renters seeking entire apartment OR with bedrooms specified
        if (r.roomType && r.roomType.toString().toLowerCase().includes('room')) return false;
      } else if (intent === 'room') {
        if (r.roomType && r.roomType.toString().toLowerCase().includes('entire')) return false;
      }
      return true;
    });
    if (sort === 'Budget (high → low)') {
      list = [...list].sort((a, b) => (b.budgetMax ?? 0) - (a.budgetMax ?? 0));
    } else if (sort === 'Most recent') {
      list = [...list].sort((a, b) => String(b.lastActiveAt || '').localeCompare(String(a.lastActiveAt || '')));
    } else if (selectedListing) {
      const hostType = (user as any)?.hostType ?? (user as any)?.host_type ?? null;
      const scoreOf = (r: AgentRenter) => {
        const cached = matchmakerScores.get(r.id);
        if (cached != null) return cached;
        return scoreHostMatchmakerCandidate(null, { ...(r as any), id: r.id, name: r.name }, selectedListing as any, { hostType }).score;
      };
      list = [...list].sort((a, b) => scoreOf(b) - scoreOf(a));
    }
    // Pi may only REORDER (Legal G1): suggested renters first, everyone else after, nobody removed.
    if (HOST_PI_RANKING_ENABLED && piActive && piOrder.length > 0) list = reorderWithPiFirst(list, piOrder);
    // Gender filter chips apply only while gender access is active for the selected listing.
    if (genderActive && genderFilter !== 'any') {
      const keep = new Set(applyHostGenderFilter(list.map((r) => ({ id: r.id, genderLabel: genderLabels.get(r.id) ?? null })), genderFilter, true).map((r) => r.id));
      list = list.filter((r) => keep.has(r.id));
    }
    // Paid profile boost: live-boosted renters first (expiry checked in the boosts query), with a "Boosted" label.
    list = orderLiveBoostedFirst(list, (r) => r.id, liveBoosts);
    return list;
  }, [renters, search, budget, verifiedOnly, petsOk, verifiedRentersOnly, verificationStatuses, intent, piActive, piOrder, sort, selectedListing, liveBoosts, genderActive, genderFilter, genderLabels]);

  const matchPctFor = useCallback((r: AgentRenter): number => {
    // No listing picked: there is nothing to compare against, so no percent (the old fallback showed 60% for everyone).
    if (!selectedListing) return r.compatibility ?? 0;
    const unified = matchmakerScores.get(r.id);
    if (unified != null) return unified;
    const hostType = (user as any)?.hostType ?? (user as any)?.host_type ?? null;
    return scoreHostMatchmakerCandidate(null, { ...(r as any), id: r.id, name: r.name }, selectedListing as any, { hostType }).score;
  }, [selectedListing, matchmakerScores, user]);

  return (
    <HostShell activeKey="WebHostBrowseRenters">
      <View style={s.headerRow}>
        <View style={{ flex: 1 }}>
          <H1>Browse Renters</H1>
          <Sub style={{ marginTop: 8 }}>
            {selectedListing
              ? `Renters matched to ${selectedListing.title || 'your listing'}`
              : 'Showing all active renters. Pick a listing to tailor the pool.'}
          </Sub>
        </View>
        {HOST_PI_RANKING_ENABLED ? (
          <Btn label={piActive ? 'Pi order: ON (tap for default order)' : 'Pi order'} icon="✨" variant={piActive ? 'primary' : 'outline'} onPress={togglePi} />
        ) : null}
      </View>

      <View style={s.filterCard}>
        <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', maxWidth: '100%', overflow: 'hidden' }}>
          <Text style={s.filterLabel}>FOR LISTING</Text>
          {Platform.OS === 'web' ? (
            <select
              value={selectedListingId}
              onChange={(e) => setSelectedListingId((e.target as HTMLSelectElement).value)}
              style={{ padding: '8px 12px', borderRadius: 8, border: `1px solid ${H.line}`, backgroundColor: H.bg, color: H.ink, fontSize: 13, fontWeight: 600, maxWidth: '100%', minWidth: 0, flex: '1 1 200px', boxSizing: 'border-box' } as any}
            >
              <option value="none">— No listing (show all) —</option>
              {listings.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.title || `${l.bedrooms}BR · ${l.neighborhood || l.city || ''}`} · {'$'}{(l.price || 0).toLocaleString()}/mo
                </option>
              ))}
            </select>
          ) : null}
          {selectedListing ? (
            <Badge variant={intent === 'room' ? 'info' : 'success'}>
              {intent === 'room' ? 'Roommate seekers' : 'Entire-apartment seekers'}
            </Badge>
          ) : null}
        </View>

        <View style={s.searchRow}>
          <Feather name="search" size={16} color={H.ink3} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search by name, neighborhood, or interest"
            placeholderTextColor={H.ink4}
            style={s.search}
          />
        </View>
        <View style={{ flexDirection: 'row', gap: 24 }}>
          <View style={{ flex: 1 }}>
            <Text style={s.filterLabel}>BUDGET</Text>
            <View style={s.chipRow}>
              {BUDGETS.map((b) => (
                <Chip key={b.label} label={b.label} active={budget.label === b.label} onPress={() => setBudget(b)} />
              ))}
            </View>
          </View>
        </View>
        <View style={s.filterToggleRow}>
          <ToggleChip icon="check-circle" label="Open to host outreach" active={verifiedOnly} onPress={() => setVerifiedOnly(v => !v)} />
          <ToggleChip icon="heart" label="Has pets" active={petsOk} onPress={() => setPetsOk(v => !v)} />
          <VerifiedOnlyToggle value={verifiedRentersOnly} onChange={setVerifiedRentersOnly} />
          {genderActive ? (
            <View testID="live-in-host-gender-filter" style={{ flexDirection: 'row', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
              {HOST_GENDER_FILTER_CHIPS.map((c) => (
                <Pressable key={c.key} testID={'host-gender-filter-' + c.key} accessibilityRole="radio" accessibilityState={{ checked: genderFilter === c.key }} onPress={() => setGenderFilter(c.key)}
                  style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, borderWidth: 1, borderColor: genderFilter === c.key ? H.ink : '#E5E7EB' }}>
                  <Text style={{ fontSize: 12, fontWeight: '600', color: H.ink }}>{c.label}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
        </View>
      </View>

      <View style={s.subHeader}>
        <H4>{loading ? 'Loading…' : `${filtered.length} renter${filtered.length === 1 ? '' : 's'}`}{piActive ? ' · Pi suggestions first, all renters shown' : ''}</H4>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <View style={s.sortPill}>
            <Feather name="sliders" size={12} color={H.ink2} />
            {Platform.OS === 'web' ? (
              <select
                value={sort}
                onChange={(e) => setSort((e.target as HTMLSelectElement).value as any)}
                style={{ fontSize: 12, fontWeight: 600, color: H.ink2 as any, border: 'none', backgroundColor: 'transparent', outline: 'none', cursor: 'pointer' } as any}
              >
                {SORTS.map((opt) => <option key={opt}>{opt}</option>)}
              </select>
            ) : null}
          </View>
          <Btn label="Grid" variant={view === 'grid' ? 'primary' : 'outline'} size="sm" onPress={() => setView('grid')} />
          <Btn label="List" variant={view === 'list' ? 'primary' : 'outline'} size="sm" onPress={() => setView('list')} />
        </View>
      </View>

      {selectedListing && !loading ? (
        <HostMatchmakerPicks
          listing={selectedListing as any}
          renters={filtered as any}
          hostId={user?.id ?? null}
          hostType={(user as any)?.hostType ?? (user as any)?.host_type ?? null}
          onOpenRenter={(id) => { const r = renters.find((x) => x.id === id); if (r) setSelected(r); }}
          onScores={onMatchmakerScores}
        />
      ) : null}

      {loading || piLoading ? (
        <Card style={{ alignItems: 'center', padding: 48 }}>
          <ActivityIndicator color={H.primary} />
          <Sub style={{ marginTop: 10 }}>{piLoading ? 'Pi is ranking your matches…' : 'Loading renters…'}</Sub>
        </Card>
      ) : filtered.length === 0 ? (
        <Card style={{ alignItems: 'center', padding: 48 }}>
          <Feather name="users" size={36} color={H.ink4} />
          <H4 style={{ marginTop: 12 }}>No renters match these filters</H4>
          <Sub style={{ marginTop: 4, textAlign: 'center' }}>
            {selectedListing
              ? 'Try a different listing, widen your budget, or turn off Pi-rank.'
              : 'Try widening your budget or clearing the search.'}
          </Sub>
        </Card>
      ) : view === 'grid' ? (
        <View style={s.grid}>
          {filtered.map((r) => {
            const m = matchPctFor(r);
            const tone = m >= 80 ? { bg: 'rgba(34,197,94,0.95)', fg: '#fff' }
              : m >= 65 ? { bg: 'rgba(245,158,11,0.95)', fg: '#fff' }
              : { bg: 'rgba(249,115,22,0.95)', fg: '#fff' };
            const c = colorFor(r.id);
            const isShort = shortlisted.has(r.id);
            return (
              <View key={r.id} style={s.tile}>
                <Pressable onPress={() => setSelected(r)} style={s.photoCard}>
                  <View style={[s.photoBox, { backgroundColor: c }]}>
                    <Text style={s.fallbackInitials}>{initials(r.name)}</Text>
                    {Platform.OS === 'web' ? (
                      <View pointerEvents="none" style={s.overlayGradient} />
                    ) : (
                      <View pointerEvents="none" style={s.overlayFallback} />
                    )}
                    <View pointerEvents="none" style={s.overlayContent}>
                      <Text style={s.nameText} numberOfLines={1}>{r.name}</Text>
                      {liveBoosts.has(r.id) ? (
                        <View style={s.boostedPill} accessibilityLabel="Boosted profile"><Text style={s.boostedPillText}>Boosted</Text></View>
                      ) : null}
                      <Text style={s.occText} numberOfLines={1}>{r.city || ''}{genderActive && genderLabels.get(r.id) ? `${r.city ? ' · ' : ''}${genderLabels.get(r.id)}` : ''}</Text>
                      <View style={s.chipRowOverlay}>
                        {r.budgetMax || r.budgetNoLimit ? (
                          <View style={s.budgetChip}>
                            <Feather name="dollar-sign" size={10} color="#fff" />
                            <Text style={s.budgetChipText}>{r.budgetNoLimit ? 'No limit' : `$${(r.budgetMax || 0).toLocaleString()}/mo`}</Text>
                          </View>
                        ) : null}
                        {m > 0 ? (
                        <View style={[s.matchChip, { backgroundColor: tone.bg }]}>
                          <Feather name="heart" size={10} color={tone.fg} />
                          <Text style={[s.matchChipText, { color: tone.fg }]}>{m}% Match</Text>
                        </View>
                        ) : null}
                      </View>
                    </View>
                  </View>
                </Pressable>
                <VerificationStatusChips status={verificationStatuses[r.id]} compact />
                <View style={s.cardFooter}>
                  <View style={{ flexDirection: 'row', gap: 6 }}>
                    <Btn label="Profile" variant="outline" size="sm" style={{ flex: 1 }} onPress={() => setSelected(r)} />
                    <Btn label="Message" size="sm" style={{ flex: 1 }} onPress={() => onMessage(r)} />
                  </View>
                  <View style={{ marginTop: 6 }}>
                    <InviteToApplyButton renterId={r.id} renterName={r.name} defaultListingId={selectedListingId !== 'none' ? selectedListingId : null} host={hostInvites} compact />
                  </View>
                  <Btn
                    label={isShort ? 'Shortlisted ✓' : 'Shortlist'}
                    variant={isShort ? 'primary' : 'ghost'}
                    size="sm"
                    style={{ marginTop: 6 }}
                    onPress={() => onShortlist(r)}
                  />
                </View>
              </View>
            );
          })}
        </View>
      ) : (
        <Card style={{ padding: 0 }}>
          {filtered.map((r, idx) => {
            const m = matchPctFor(r);
            const c = colorFor(r.id);
            const isShort = shortlisted.has(r.id);
            return (
              <View key={r.id} style={[s.listRow, idx > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: (H as any).lineLight || H.line }]}>
                <View style={[s.avatarSm, { backgroundColor: c }]}>
                  <Text style={{ color: '#fff', fontWeight: '700', fontSize: 14 }}>{initials(r.name)}</Text>
                </View>
                <View style={{ flex: 2 }}>
                  <Text style={{ fontSize: 14, fontWeight: '700', color: H.ink }}>{r.name}</Text>
                  <VerificationStatusChips status={verificationStatuses[r.id]} compact />
                  {liveBoosts.has(r.id) ? (
                    <View style={[s.boostedPill, { alignSelf: 'flex-start', marginTop: 2 }]} accessibilityLabel="Boosted profile"><Text style={s.boostedPillText}>Boosted</Text></View>
                  ) : null}
                  <Small>{r.city || ''}{genderActive && genderLabels.get(r.id) ? `${r.city ? ' · ' : ''}${genderLabels.get(r.id)}` : ''}</Small>
                </View>
                <Text style={{ flex: 1, fontSize: 13, color: H.ink2, fontWeight: '700' }}>{r.budgetNoLimit ? 'No limit' : r.budgetMax ? `${r.budgetMax.toLocaleString()}/mo` : '—'}</Text>
                {m > 0 ? <Badge variant="success">{m}%</Badge> : null}
                <Btn label="Profile" variant="outline" size="sm" onPress={() => setSelected(r)} />
                <Btn label={isShort ? '✓ Shortlist' : 'Shortlist'} variant={isShort ? 'primary' : 'outline'} size="sm" onPress={() => onShortlist(r)} />
                <Btn label="Message" size="sm" onPress={() => onMessage(r)} />
                <InviteToApplyButton renterId={r.id} renterName={r.name} defaultListingId={selectedListingId !== 'none' ? selectedListingId : null} host={hostInvites} compact />
              </View>
            );
          })}
        </Card>
      )}

      {selected ? (
        <Modal transparent animationType="fade" visible onRequestClose={() => setSelected(null)}>
          <Pressable onPress={() => setSelected(null)} style={s.modalBackdrop}>
            <Pressable onPress={() => undefined} style={s.modalCard}>
              <ScrollView contentContainerStyle={{ paddingBottom: 24 }}>
                <View style={[s.modalHero, { backgroundColor: colorFor(selected.id) }]}>
                  <Text style={s.fallbackInitials}>{initials(selected.name)}</Text>
                  <Pressable onPress={() => setSelected(null)} style={s.closeBtn}>
                    <Feather name="x" size={18} color="#fff" />
                  </Pressable>
                </View>
                <View style={{ padding: 22 }}>
                  <H1>{selected.name}</H1>
                  <VerificationStatusChips status={verificationStatuses[selected.id]} />
                  <Sub>{selected.city || ''}{genderActive && genderLabels.get(selected.id) ? `${selected.city ? ' · ' : ''}${genderLabels.get(selected.id)}` : ''}</Sub>
                  {selectedListing && renterFitReason(selected, selectedListing) ? (
                    <Text testID="host-renter-fit-reason" style={{ marginTop: 8, fontSize: 13, color: H.ink2 }}>
                      Fit for {selectedListing.title || 'your listing'}: {renterFitReason(selected, selectedListing)}
                    </Text>
                  ) : null}
                  <View style={{ flexDirection: 'row', gap: 8, marginTop: 16, flexWrap: 'wrap' }}>
                    {matchPctFor(selected) > 0 ? <View style={s.statPill}><Feather name="heart" size={12} color={H.success || '#3ECF8E'} /><Text style={s.statPillText}>{matchPctFor(selected)}% Match</Text></View> : null}
                    {selected.budgetMax || selected.budgetNoLimit ? <View style={s.statPill}><Feather name="dollar-sign" size={12} color={H.ink2} /><Text style={s.statPillText}>{selected.budgetNoLimit ? 'No budget limit' : `${(selected.budgetMax || 0).toLocaleString()}/mo`}</Text></View> : null}
                    {selected.hasPets ? <View style={s.statPill}><Feather name="heart" size={12} color={H.ink2} /><Text style={s.statPillText}>Has pets</Text></View> : null}
                  </View>
                  {selected.bio ? (
                    <View style={{ marginTop: 20 }}>
                      <H4>About</H4>
                      <Sub style={{ marginTop: 6 }}>{selected.bio}</Sub>
                    </View>
                  ) : null}
                  {selected.interests && selected.interests.length ? (
                    <View style={{ marginTop: 20 }}>
                      <H4>Interests</H4>
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                        {selected.interests.slice(0, 12).map((t) => (
                          <View key={t} style={s.tagPill}><Text style={s.tagPillText}>{t}</Text></View>
                        ))}
                      </View>
                    </View>
                  ) : null}
                  <View style={{ marginTop: 10 }}>
                    <InviteToApplyButton renterId={selected.id} renterName={selected.name} defaultListingId={selectedListingId !== 'none' ? selectedListingId : null} host={hostInvites} />
                  </View>
                  <View style={{ flexDirection: 'row', gap: 10, marginTop: 24 }}>
                    <Btn label="Message" style={{ flex: 1 }} onPress={() => { onMessage(selected); setSelected(null); }} />
                    <Btn
                      label={shortlisted.has(selected.id) ? 'Shortlisted ✓' : 'Shortlist'}
                      variant={shortlisted.has(selected.id) ? 'primary' : 'outline'}
                      style={{ flex: 1 }}
                      onPress={() => onShortlist(selected)}
                    />
                  </View>
                </View>
              </ScrollView>
            </Pressable>
          </Pressable>
        </Modal>
      ) : null}
      <QuickMatchQuestionPrompt surface="host_renters" isLiveInHost={listings.some((l: any) => l.hostLivesIn === true && l.roomType !== 'entire')} />
    </HostShell>
  );
}

function Chip({ label, active, onPress }: { label: string; active?: boolean; onPress?: () => void }) {
  return (
    <Pressable onPress={onPress} style={[
      { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, borderWidth: 1, borderColor: H.line, backgroundColor: H.bg },
      active && { backgroundColor: H.primary, borderColor: H.primary },
    ]}>
      <Text style={{ fontSize: 12, fontWeight: '600', color: active ? '#fff' : H.ink2 }}>{label}</Text>
    </Pressable>
  );
}

function ToggleChip({ icon, label, active, onPress }: { icon: string; label: string; active?: boolean; onPress?: () => void }) {
  return (
    <Pressable onPress={onPress} style={[
      { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, borderWidth: 1, borderColor: H.line, backgroundColor: H.bg },
      active && { backgroundColor: H.primaryLight, borderColor: H.primary },
    ]}>
      <Feather name={icon as any} size={12} color={active ? H.primary : H.ink2} />
      <Text style={{ fontSize: 12, fontWeight: '600', color: active ? H.primary : H.ink2 }}>{label}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  headerRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 24 },
  filterCard: { padding: 20, backgroundColor: H.bg, borderRadius: R.lg, borderWidth: 1, borderColor: H.line, marginBottom: 24 },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, borderRadius: 10, borderWidth: 1, borderColor: H.line, backgroundColor: H.bg2, marginBottom: 16 },
  search: { flex: 1, paddingVertical: 12, fontSize: 14, color: H.ink, ...(({ outlineStyle: 'none' } as any)) },
  filterLabel: { fontSize: 11, fontWeight: '700', color: H.ink3, letterSpacing: 0.6, marginBottom: 8 },
  chipRow: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  chipRowOverlay: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 8 },
  filterToggleRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 16 },
  subHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
  sortPill: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, borderWidth: 1, borderColor: H.line, backgroundColor: H.bg },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  tile: { width: 'calc(33.333% - 11px)' as any },
  photoCard: { backgroundColor: H.bg, borderRadius: 16, borderWidth: 1, borderColor: H.line, overflow: 'hidden', ...(Platform.OS === 'web' ? ({ transition: 'box-shadow 0.2s, transform 0.2s', cursor: 'pointer' } as any) : {}) },
  photoBox: { width: '100%', aspectRatio: 3 / 4, position: 'relative' as any, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  fallbackInitials: { color: 'rgba(255,255,255,0.85)', fontSize: 72, fontWeight: '800', letterSpacing: -1 },
  overlayGradient: Platform.OS === 'web'
    ? ({ position: 'absolute' as any, left: 0, right: 0, bottom: 0, top: '40%', backgroundImage: 'linear-gradient(to top, rgba(20,20,20,0.96) 0%, rgba(20,20,20,0.85) 60%, rgba(20,20,20,0) 100%)' } as any)
    : ({} as any),
  overlayFallback: { position: 'absolute' as any, left: 0, right: 0, bottom: 0, top: '40%', backgroundColor: 'rgba(20,20,20,0.85)' },
  overlayContent: { position: 'absolute' as any, left: 0, right: 0, bottom: 0, padding: 14 },
  nameText: { color: '#fff', fontSize: 18, fontWeight: '800', letterSpacing: -0.3, marginBottom: 2, ...(Platform.OS === 'web' ? ({ textShadow: '0 1px 3px rgba(0,0,0,0.5)' } as any) : {}) },
  occText: { color: 'rgba(255,255,255,0.85)', fontSize: 12, marginBottom: 10 },
  budgetChip: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.18)' },
  budgetChipText: { color: '#fff', fontSize: 11, fontWeight: '700' },
  matchChip: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  matchChipText: { fontSize: 11, fontWeight: '700' },
  cardFooter: { padding: 12, backgroundColor: H.bg, borderRadius: 12, marginTop: 8, borderWidth: 1, borderColor: H.line },
  avatarSm: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.55)', alignItems: 'center', justifyContent: 'center', padding: 24 },
  modalCard: { width: '100%', maxWidth: 560, maxHeight: '90%' as any, backgroundColor: H.bg, borderRadius: 16, overflow: 'hidden', borderWidth: 1, borderColor: H.line },
  modalHero: { width: '100%', height: 220, alignItems: 'center', justifyContent: 'center', position: 'relative' as any },
  closeBtn: { position: 'absolute' as any, top: 12, left: 12, width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.35)' },
  statPill: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: H.bg2, borderWidth: 1, borderColor: H.line },
  statPillText: { fontSize: 12, fontWeight: '700', color: H.ink },
  tagPill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: H.bg2, borderWidth: 1, borderColor: H.line },
  tagPillText: { fontSize: 12, fontWeight: '600', color: H.ink2 },
  boostedPill: { backgroundColor: 'rgba(255,176,0,0.9)', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, marginTop: 4 },
  boostedPillText: { color: '#fff', fontSize: 10, fontWeight: '800', letterSpacing: 0.3 },
});
