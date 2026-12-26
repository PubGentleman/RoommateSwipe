import React, { useCallback, useEffect, useState } from 'react';
import { VerificationBadgesFor } from '../../components/verification/VerificationStatusBadges';
import { View, Text, ScrollView, ActivityIndicator } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { C, Card, Avatar, Badge, Button, H2, H3, Sub, WebPage } from './_shell';
import { notify } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import { WebGroupAddActions } from './_groupInvite';
import { getUserProfile, recordProfileView } from '../../services/profileService';
import { fetchHostSafeUserAndProfileRows } from '../../lib/publicColumns';
import { displayNameOf, safeInitials } from '../../utils/displayName';
import { liveInHostGenderActive } from '../../utils/liveInHostGenderAccess';
import { fetchMyLiveInHostGenderOptIn, fetchLiveInHostRenterGenders, fetchMyListingsForGenderGate } from '../../services/liveInHostGenderService';

import { palette } from '../../constants/tokens';
function initialsOf(name?: string | null) {
  return safeInitials(name);
}


export default function WebRenterProfileDetailScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { user: me } = useAuth();
  const userId: string | undefined = route.params?.userId;
  const routeListingId: string | undefined = route.params?.listingId;
  // Live-in host gender (Dec 24 2026): shown only when the host's saved Settings toggle is ON and the listing qualifies.
  const [hostGenderLabel, setHostGenderLabel] = useState<'Female' | 'Male' | 'Non-binary' | null>(null);
  const [user, setUser] = useState<any>(null);
  const [profile, setProfile] = useState<any>(null);
  const [listingRentPerRoom, setListingRentPerRoom] = useState<{ perRoom: number; isMultiRoom: boolean } | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!userId) { setLoading(false); return; }
    setLoading(true);
    try {
      // Pass 14 polish (Dec 25 2026): host-side viewers (hosts, agents, companies) load the host-safe columns, so age,
      // occupation, what_i_do, zodiac and gender are not returned by the API at all (not just dropped after load).
      const hostSide = (me as any)?.role === 'host';
      const { user: u, profile: p } = hostSide && (me as any)?.id !== userId
        ? await fetchHostSafeUserAndProfileRows(userId).then((r) => ({ user: r.userData, profile: r.profileData }))
        : await getUserProfile(userId);
      // Host-facing (Dec 24 2026): never keep age, occupation, birthday, zodiac or gender from the profile load.
      // Gender, when allowed, comes only from the gated live-in host RPC below.
      if ((me as any)?.role === 'host' && u) {
        for (const k of ['age', 'occupation', 'birthday', 'birthdate', 'zodiac_sign', 'what_i_do', 'gender', 'gender_self_description']) delete u[k];
      }
      if ((me as any)?.role === 'host' && p) {
        for (const k of ['age', 'occupation', 'birthday', 'birthdate', 'zodiac_sign', 'zodiac_sign_selected', 'zodiac_show_opt_in', 'zodiac_count_opt_in', 'what_i_do', 'gender']) delete p[k];
      }
      setUser(u);
      setProfile(p);
      if (me?.id && me.id !== userId) {
        try { await recordProfileView(me.id, userId); } catch { /* swallow */ }
      }
    } finally {
      setLoading(false);
    }
  }, [userId, me?.id, (me as any)?.role]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!routeListingId) { setListingRentPerRoom(null); return; }
    let cancelled = false;
    (async () => {
      try {
        const { supabase } = await import('../../lib/supabase');
        const [{ data: l }, { data: rms }] = await Promise.all([
          supabase.from('listings').select('id, rent, price, listing_type, rooms_available, bedrooms').eq('id', routeListingId).maybeSingle(),
          supabase.from('listing_rooms').select('rent, status').eq('listing_id', routeListingId),
        ]);
        if (cancelled || !l) return;
        const openRents = (rms || []).filter((r: any) => r.status !== 'rented' && Number(r.rent) > 0).map((r: any) => Number(r.rent));
        const total = Number((l as any).rent ?? (l as any).price ?? 0);
        const openCount = Number((l as any).rooms_available ?? (l as any).bedrooms ?? 0);
        const isWhole = (l as any).listing_type === 'entire_apartment';
        if (openRents.length > 0) {
          setListingRentPerRoom({ perRoom: Math.min(...openRents), isMultiRoom: openRents.length > 1 || !isWhole });
        } else if (!isWhole && openCount > 1 && total > 0) {
          setListingRentPerRoom({ perRoom: Math.round(total / openCount), isMultiRoom: true });
        } else if (total > 0) {
          setListingRentPerRoom({ perRoom: total, isMultiRoom: false });
        }
      } catch {
        if (!cancelled) setListingRentPerRoom(null);
      }
    })();
    return () => { cancelled = true; };
  }, [routeListingId]);

  useEffect(() => {
    let cancelled = false;
    setHostGenderLabel(null);
    const viewer: any = me;
    if (!viewer?.id || !userId || viewer.id === userId || viewer.role !== 'host') return;
    (async () => {
      const [optIn, listings] = await Promise.all([fetchMyLiveInHostGenderOptIn(), fetchMyListingsForGenderGate(viewer.id)]);
      if (!optIn) return;
      // The listing in context, or (no listing passed) only when every one of the host's listings qualifies.
      const candidates = routeListingId ? listings.filter((l) => l.id === routeListingId) : listings;
      const listing = routeListingId
        ? candidates[0]
        : (candidates.length > 0 && candidates.every((l) => liveInHostGenderActive({ viewer, settingsOptIn: true, selectedListing: l })) ? candidates[0] : null);
      if (!listing || !liveInHostGenderActive({ viewer, settingsOptIn: optIn, selectedListing: listing })) return;
      const labels = await fetchLiveInHostRenterGenders(listing.id, [userId]);
      if (!cancelled) setHostGenderLabel(labels.get(userId) ?? null);
    })().catch(() => { if (!cancelled) setHostGenderLabel(null); });
    return () => { cancelled = true; };
  }, [me, userId, routeListingId]);

  if (loading) {
    return (
      <WebPage>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 64 }}>
          <ActivityIndicator color={C.primary} />
        </View>
      </WebPage>
    );
  }

  if (!user) {
    return (
      <WebPage>
        <ScrollView contentContainerStyle={{ padding: 64, alignItems: 'center' }}>
          <Feather name="user-x" size={32} color={C.ink3} />
          <Text style={{ marginTop: 12, fontWeight: '700', color: C.ink }}>Profile not found</Text>
          <Sub style={{ marginTop: 4 }}>This person’s profile is private or unavailable.</Sub>
          <Button label="Go back" variant="outline" onPress={() => { try { if (navigation.canGoBack?.()) navigation.goBack(); else navigation.navigate('WebHostBrowseRenters' as any); } catch { /* no-op */ } }} style={{ marginTop: 16 }} />
        </ScrollView>
      </WebPage>
    );
  }

  const tags: string[] = Array.isArray(profile?.lifestyle_tags) ? profile.lifestyle_tags : [];
  const interests: string[] = Array.isArray(profile?.interests) ? profile.interests : [];
  const neighborhoods: string[] = Array.isArray(profile?.preferred_neighborhoods) ? profile.preferred_neighborhoods : [];
  const verified = !!user.is_verified;

  return (
    <WebPage>
      <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 24, maxWidth: 880, width: '100%', alignSelf: 'center' }}>
        <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 20, flexWrap: 'wrap' }}>
          <Avatar initials={initialsOf(displayNameOf(user, ''))} size={88} gradient={[palette.coral, '#FFA500']} />
          <View style={{ flex: 1, minWidth: 200 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <Text style={{ fontSize: 22, fontWeight: '800', color: C.ink }}>{displayNameOf(user, 'Renter')}</Text>
              <VerificationBadgesFor userId={user.id ?? userId} />
            </View>
            <Sub>
              {/* Host-facing: no age or occupation (Legal 6:59 PM ET review §2). */}{[profile?.current_city, profile?.move_in_date ? `Move-in ${profile.move_in_date}` : null].filter(Boolean).join(' · ') || 'Looking for a place'}
            </Sub>
            {/* Gender only for an eligible live-in host whose Settings toggle is ON (Dec 24 2026). */}
            {hostGenderLabel ? <Sub testID="renter-detail-gender">{hostGenderLabel}</Sub> : null}
            {tags.length > 0 ? (
              <View style={{ flexDirection: 'row', gap: 6, marginTop: 10, flexWrap: 'wrap' }}>
                {tags.slice(0, 6).map((t) => <Badge key={t} variant="neutral">{t}</Badge>)}
              </View>
            ) : null}
          </View>
          <View style={{ gap: 8 }}>
            <Button label="Message" onPress={() => { try { navigation.navigate('WebMessages' as any, { participantId: user.id }); } catch { notify('Opening messages'); } }} />
            {(me as any)?.role === 'renter' ? (
              // group-invites-1215: renters use the renter flow (groups they run / suggest), not the agent group builder.
              <WebGroupAddActions viewerId={(me as any).id} otherUserId={user.id ?? userId} otherName={displayNameOf(user, 'them')} testIDPrefix="profile-group" />
            ) : (me as any)?.role === 'host' ? null : (
              <Button label="Add to group" variant="outline" onPress={() => { try { navigation.navigate('WebAgentBuildGroup' as any, { renterId: user.id }); } catch { notify('Opening group builder'); } }} />
            )}
          </View>
        </Card>

        <View style={{ flexDirection: 'row', gap: 16, marginTop: 16, flexWrap: 'wrap' }}>
          <Card style={{ flex: 1, minWidth: 280 }}>
            <H3>About</H3>
            <Text style={{ fontSize: 14, color: C.ink2, lineHeight: 22, marginTop: 8 }}>
              {user?.bio || profile?.bio || profile?.about_me || 'No bio yet — message them to learn more.'}
            </Text>
            {interests.length > 0 ? (
              <View style={{ flexDirection: 'row', gap: 6, marginTop: 12, flexWrap: 'wrap' }}>
                {interests.slice(0, 8).map((t) => <Badge key={t} variant="neutral">{t}</Badge>)}
              </View>
            ) : null}
          </Card>

          <Card style={{ flex: 1, minWidth: 280 }}>
            <H3>Budget & area</H3>
            <View style={{ marginTop: 12, gap: 10 }}>
              <Row label="Budget" value={profile?.budget_min && profile?.budget_max ? `$${Number(profile.budget_min).toLocaleString()}–$${Number(profile.budget_max).toLocaleString()}` : profile?.budget_max ? `Up to $${Number(profile.budget_max).toLocaleString()}` : '—'} />
              {listingRentPerRoom && Number(profile?.budget_max) > 0 ? (() => {
                const fits = Number(profile.budget_max) >= listingRentPerRoom.perRoom;
                const priceLabel = `$${listingRentPerRoom.perRoom.toLocaleString()}${listingRentPerRoom.isMultiRoom ? '/room' : '/mo'}`;
                return (
                  <View testID="renter-budget-fit-badge" style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
                    <Badge variant={fits ? 'success' : 'warning'}>
                      {fits ? `Fits ${priceLabel}` : `Below ${priceLabel}`}
                    </Badge>
                  </View>
                );
              })() : null}
              <Row label="Move-in" value={profile?.move_in_date || 'Flexible'} />
              <Row label="Lease" value={profile?.lease_length || '—'} />
              <Row label="Areas" value={neighborhoods.slice(0, 3).join(' · ') || '—'} />
            </View>
          </Card>
        </View>

        <Card style={{ marginTop: 16 }}>
          <H3>Lifestyle</H3>
          <View style={{ flexDirection: 'row', gap: 24, marginTop: 12, flexWrap: 'wrap' }}>
            <Stat label="Cleanliness" val={profile?.cleanliness ? `${profile.cleanliness}/5` : '—'} />
            <Stat label="Social" val={profile?.social_level ? `${profile.social_level}/5` : '—'} />
            <Stat label="Sleep" val={profile?.sleep_schedule || '—'} />
            <Stat label="Work" val={profile?.work_schedule || '—'} />
            <Stat label="Pets" val={profile?.has_pets ? 'Yes' : profile?.pets_okay ? 'OK with pets' : '—'} />
            <Stat label="Smoking" val={profile?.smoking === true ? 'Yes' : (Array.isArray(profile?.dealbreakers) && profile.dealbreakers.some((d: any) => /smok/i.test(String(d)))) ? 'No' : '—'} />
          </View>
        </Card>
      </ScrollView>
    </WebPage>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
      <Text style={{ fontSize: 13, color: C.ink3 }}>{label}</Text>
      <Text style={{ fontSize: 13, fontWeight: '700', color: C.ink, flex: 1, textAlign: 'right' }}>{value}</Text>
    </View>
  );
}

function Stat({ label, val }: { label: string; val: string }) {
  return (
    <View>
      <Text style={{ fontSize: 12, color: C.ink3 }}>{label}</Text>
      <Text style={{ fontSize: 16, fontWeight: '800', color: C.ink, marginTop: 2 }}>{val}</Text>
    </View>
  );
}
