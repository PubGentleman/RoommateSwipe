import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, Text, View, type ViewStyle } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { supabase } from '../../lib/supabase';
import { getMyListings } from '../../services/listingService';
import { acceptsAgentOffers } from '../../utils/agentOffers';
import { filterHostDeckCandidateIds } from '../../services/liveInHostGenderService';
import { availabilityOf } from '../../utils/groupListingShare';
import { buildHostSafeRenterCard, type HostSafeRenterCard } from '../../utils/hostTabsD3';
import { scoreSortedByFit, sortedByFitInputsFromProfile, sortedByFitListingOf } from '../../utils/sortedByFit';
import { piSafeText } from '../../services/piDailyFeedModel';
import { ListingPhoto } from '../ListingPhoto';

const BODY = Platform.OS === 'web' ? ({ fontFamily: "'Inter', system-ui, sans-serif" } as any) : {};
const SELECT = 'id, role, display_name, first_name, avatar_url, accept_agent_offers, account_restricted, preferred_neighborhoods, profile:profiles(budget_min, budget_max, move_in_date, photos, preferred_neighborhoods)';

export type HostPiMatch = { listingId: string; listingTitle: string; renter: HostSafeRenterCard; score: number };

/** Uses the existing deterministic fit score and only objective, host-safe renter data. */
export function hostRenterFit(listing: any, renter: any): number | null {
  const rawProfile = Array.isArray(renter?.profile) ? renter.profile[0] : renter?.profile;
  const profile = rawProfile ?? {};
  const fit = scoreSortedByFit(
    sortedByFitInputsFromProfile({ budget_max: profile.budget_max, move_in_date: profile.move_in_date }),
    sortedByFitListingOf(listing),
  ).score;
  const preferred = Array.isArray(profile.preferred_neighborhoods) && profile.preferred_neighborhoods.length
    ? profile.preferred_neighborhoods : Array.isArray(renter?.preferred_neighborhoods) ? renter.preferred_neighborhoods : [];
  const areas = [listing?.neighborhood, listing?.city].filter((x) => typeof x === 'string' && x.trim()).map((x: string) => x.trim().toLowerCase());
  const wants = preferred.filter((x: any) => typeof x === 'string' && x.trim()).map((x: string) => x.trim().toLowerCase());
  if (!areas.length || !wants.length) return fit;
  const area = wants.some((x: string) => areas.includes(x)) ? 100 : 0;
  // A city preference is also a match when it names the listing's city area.
  return fit == null ? area : Math.round((fit * 3 + area) / 4);
}

export async function loadHostPiMatch(hostId: string, contextListingId?: string | null): Promise<{ listingCount: number; match: HostPiMatch | null }> {
  const listings = ((await getMyListings(hostId)) || []).filter((l: any) => availabilityOf(l) === 'available');
  if (!listings.length) return { listingCount: 0, match: null };
  const [renters, interest, blocked, blockedBy, passed] = await Promise.all([
    supabase.from('users').select(SELECT).eq('role', 'renter').eq('accept_agent_offers', true)
      .or('account_restricted.is.null,account_restricted.eq.false').neq('id', hostId).limit(60),
    supabase.from('interest_cards').select('sender_id, action').eq('recipient_id', hostId),
    supabase.from('blocked_users').select('blocked_id').eq('blocker_id', hostId),
    supabase.from('blocked_users').select('blocker_id').eq('blocked_id', hostId),
    supabase.from('interest_cards').select('recipient_id, action').eq('sender_id', hostId).eq('action', 'pass'),
  ]);
  if (renters.error) throw new Error(renters.error.message);
  if (blocked.error || blockedBy.error) throw new Error('Could not check blocked users');
  const excluded = new Set<string>([hostId]);
  for (const b of (blocked.data || []) as any[]) excluded.add(String(b.blocked_id));
  for (const b of (blockedBy.data || []) as any[]) excluded.add(String(b.blocker_id));
  for (const p of (passed.data || []) as any[]) excluded.add(String(p.recipient_id));

  let rows: any[] = ((renters.data || []) as any[]).filter((r) => acceptsAgentOffers(r.accept_agent_offers));
  const incoming = [...new Set(((interest.data || []) as any[])
    .filter((c) => ['like', 'super_interest', 'super_like'].includes(c.action))
    .map((c) => String(c.sender_id)))].filter((id) => !excluded.has(id) && !rows.some((r) => String(r.id) === id)).slice(0, 60);
  if (incoming.length) {
    const { data } = await supabase.from('users').select(SELECT).eq('role', 'renter').in('id', incoming).neq('id', hostId);
    rows = [...rows, ...((data || []) as any[])];
  }
  rows = rows.filter((r) => r?.id && !r.account_restricted && !excluded.has(String(r.id)));
  const ordered = [...listings].sort((a: any, b: any) => Number(String(b.id) === contextListingId) - Number(String(a.id) === contextListingId));

  for (const listing of ordered.slice(0, 5) as any[]) {
    const scored = rows.map((r) => ({ r, score: hostRenterFit(listing, r) }))
      .filter((x): x is { r: any; score: number } => typeof x.score === 'number' && Number.isFinite(x.score))
      .sort((a, b) => b.score - a.score);
    if (!scored.length) continue;
    const allowed = await filterHostDeckCandidateIds(String(listing.id), scored.map((x) => String(x.r.id)));
    const best = scored.find((x) => allowed.has(String(x.r.id)));
    if (!best) continue;
    return {
      listingCount: listings.length,
      match: {
        listingId: String(listing.id),
        listingTitle: String(listing.title || 'Private room'),
        renter: buildHostSafeRenterCard({ ...best.r, profile: Array.isArray(best.r.profile) ? best.r.profile[0] : best.r.profile }, best.score),
        score: best.score,
      },
    };
  }
  return { listingCount: listings.length, match: null };
}

export default function PiHostTopMatch({ userId, listingContextId }: { userId?: string; listingContextId?: string | null }) {
  const navigation = useNavigation<any>();
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [result, setResult] = useState<{ listingCount: number; match: HostPiMatch | null } | null>(null);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      if (!userId) { setLoading(false); return; }
      try {
        const next = await loadHostPiMatch(userId, listingContextId);
        if (alive) { setResult(next); setFailed(false); }
      } catch {
        if (alive) { setResult(null); setFailed(true); }
      } finally {
        if (alive) setLoading(false);
      }
    };
    setLoading(true);
    void load();
    return () => { alive = false; };
  }, [userId, listingContextId]);

  const root = () => { let r = navigation; while (r?.getParent?.()) r = r.getParent(); return r; };
  const go = (name: string, params?: any) => {
    const r = root();
    const target = r?.getState?.()?.routeNames?.includes(name) ? r : navigation;
    target.navigate(name, params);
  };
  if (loading) return <ActivityIndicator color="#FF5A4A" style={{ marginVertical: 16 }} testID="pi-host-loading" />;
  if (failed) return <Text style={[BODY, { fontSize: 15, lineHeight: 21, color: '#4A4F55' }]} testID="pi-host-error">Could not load renter matches right now.</Text>;
  const match = result?.match;
  if (!match) {
    const noListings = !result?.listingCount;
    return (
      <View style={{ gap: 4 }} testID="pi-host-no-match">
        <Text style={[BODY, { fontSize: 15, lineHeight: 21, color: '#4A4F55' }]}>
          {noListings ? 'Add a listing and Pi will pick a renter match for it.' : 'No renter matches for your listings right now.'}
        </Text>
        {noListings ? (
          <Pressable accessibilityRole="link" style={{ alignSelf: 'flex-start' }}
            onPress={() => Platform.OS === 'web' ? go('WebCreateListing') : go('Main', { screen: 'Listings', params: { screen: 'CreateEditListing' } })}>
            <Text style={[BODY, { color: '#C62F28', fontWeight: '600', fontSize: 14, lineHeight: 20 }]}>Add a listing →</Text>
          </Pressable>
        ) : null}
      </View>
    );
  }
  const r = match.renter;
  const photo = r.photos[0] || null;
  const meta = [String(match.score) + '% match', piSafeText(r.neighborhood), r.moveInLabel ? piSafeText(r.moveInLabel) : null].filter(Boolean).join(' · ');
  const card: ViewStyle = { backgroundColor: '#FFF1EF', borderRadius: 16, borderWidth: 1, borderColor: 'rgba(255,90,74,0.25)', padding: 18, gap: 12 };
  return (
    <View style={card} testID="pi-host-top-pick">
      <Text style={[BODY, { fontWeight: '800', fontSize: 16, color: '#111111' }]} accessibilityRole="header">{'Top renter match for ' + match.listingTitle}</Text>
      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
        {photo ? <ListingPhoto uri={photo} style={{ width: 76, height: 76, borderRadius: 12 }} accessibilityLabel={r.displayName + ' photo'} iconSize={22} /> : (
          <View style={{ width: 76, height: 76, borderRadius: 12, backgroundColor: '#FFE9E6', alignItems: 'center', justifyContent: 'center' }}>
            <Text style={[BODY, { fontSize: 22, fontWeight: '700', color: '#111111' }]}>{r.initials}</Text>
          </View>
        )}
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={[BODY, { fontWeight: '700', fontSize: 16, color: '#111111' }]}>{r.displayName}</Text>
          <Text style={[BODY, { fontSize: 14, lineHeight: 20, color: '#4A4F55' }]} testID="pi-host-match">{meta}</Text>
          <Pressable accessibilityRole="link" accessibilityLabel="View profile" style={{ alignSelf: 'flex-start' }}
            onPress={() => Platform.OS === 'web'
              ? go('WebRenterProfileDetail', { userId: r.id, listingId: match.listingId })
              : go('Main', { screen: 'Dashboard', params: { screen: 'RenterProfileDetail', params: { renter: { id: r.id, name: r.displayName, photos: photo ? [photo] : [] } } } })}>
            <Text style={[BODY, { color: '#C62F28', fontWeight: '600', fontSize: 14, lineHeight: 20 }]}>View profile →</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}
