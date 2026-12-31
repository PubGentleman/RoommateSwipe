import { DeckHelperLine } from '../../components/deck/UnifiedCards';
import { useHostProfilePhotoFit } from '../../components/host/useHostProfilePhotoFit';
import { StandaloneRenterProfileActions } from '../../components/host/StandaloneRenterProfileActions';
import React, { useCallback, useEffect, useState } from 'react';
import { VerificationBadgesFor } from '../../components/verification/VerificationStatusBadges';
import { View, Text, ScrollView, ActivityIndicator, Pressable, StyleSheet, Modal, Platform, Share, useWindowDimensions } from 'react-native';
import { PrivateRNImage as Image } from '../../components/PrivateImage';
import { B6, B6_DISPLAY, B6_BODY } from '../../components/host/batch6Tokens';
import { useHostRenterScore } from '../../components/HostMatchScore';
import { getShortlistedRenterIds, addToShortlist, removeFromShortlist } from '../../services/agentMatchmakerService';
import { ReportBlockModal } from '../../components/ReportBlockModal';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { C, Card, Avatar, Badge, Button, H2, H3, Sub, WebPage } from './_shell';
import { notify } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import { WebGroupAddActions } from './_groupInvite';
import { getUserProfile, recordProfileView } from '../../services/profileService';
import { fetchHostSafeUserAndProfileRows } from '../../lib/publicColumns';
import { displayNameOf, safeInitials } from '../../utils/displayName';
import { HostRenterGender } from '../../components/HostRenterGender';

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
  const [user, setUser] = useState<any>(null);
  const [profile, setProfile] = useState<any>(null);
  const [listingRentPerRoom, setListingRentPerRoom] = useState<{ perRoom: number; isMultiRoom: boolean } | null>(null);
  const [loading, setLoading] = useState(true);
  const { width: winW } = useWindowDimensions();
  const [saved, setSaved] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const authActions: any = useAuth();
  const fit = useHostProfilePhotoFit(!loading && !!user && (me as any)?.role === 'host' && !!me?.id && me.id !== userId, String(userId) + ':' + JSON.stringify([user?.display_name, profile?.budget_max, profile?.move_in_date, profile?.preferred_neighborhoods]));
  useEffect(() => {
    if ((me as any)?.role !== 'host' || !me?.id || !userId) return;
    getShortlistedRenterIds(me.id).then((ids) => setSaved((ids || []).includes(userId))).catch(() => {});
  }, [me?.id, userId, (me as any)?.role]);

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
      // Gender, when allowed, comes only from the gated live-in host RPC.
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

  if ((me as any)?.role === 'host' && user) {
    const name = displayNameOf(user, 'Renter');
    const photos: string[] = [user.avatar_url, ...(Array.isArray(profile?.photos) ? profile.photos : [])].filter(Boolean);
    const photo = photos[0];
    const about = user?.bio || profile?.bio || profile?.about_me || '';
    const hoods: string[] = Array.isArray(profile?.preferred_neighborhoods) ? profile.preferred_neighborhoods : [];
    const life: string[] = [
      ...(Array.isArray(profile?.lifestyle_tags) ? profile.lifestyle_tags : []),
      profile?.smoking === false ? 'Non-smoker' : null,
      profile?.has_pets === false ? 'No pets' : null,
    ].filter(Boolean);
    const budget = profile?.budget_min && profile?.budget_max
      ? '$' + Number(profile.budget_min).toLocaleString() + '–$' + Number(profile.budget_max).toLocaleString() + '/mo'
      : profile?.budget_max ? 'Up to $' + Number(profile.budget_max).toLocaleString() + '/mo' : null;
    const sub = [profile?.move_in_date ? 'Move-in ' + profile.move_in_date : null, ...hoods.slice(0, 2)].filter(Boolean).join(' · ');
    const rent = profile?.budget_max ? '$' + Number(profile.budget_max).toLocaleString() + '/mo' : '';
    const desktop = winW >= 1024;
    const goBack = () => { try { if (navigation.canGoBack?.()) navigation.goBack(); else navigation.navigate('WebRoommates' as any); } catch { /* no-op */ } };
    const toggleSave = async () => {
      if (!me?.id || !userId) return;
      const next = !saved;
      setSaved(next);
      try {
        if (next) await addToShortlist(me.id, userId, routeListingId);
        else await removeFromShortlist(me.id, userId);
      } catch { setSaved(!next); }
    };
    const share = async () => {
      setMenuOpen(false);
      const url = Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.href : '';
      try {
        if (Platform.OS === 'web' && (navigator as any)?.share) await (navigator as any).share({ title: name, url });
        else if (Platform.OS !== 'web') await Share.share({ message: url || name });
        else if (navigator.clipboard) { await navigator.clipboard.writeText(url); notify('Profile link copied'); }
      } catch { /* dismissed */ }
    };
    const panel = (
      <View style={desktop ? rp.panelDesktop : rp.panel} testID="host-renter-profile">
        <View style={rp.bar}>
          <Pressable onPress={goBack} accessibilityRole="button" accessibilityLabel="Back" style={rp.iconBtn}>
            <Feather name="arrow-left" size={22} color={B6.ink} />
          </Pressable>
          <Text style={rp.barTitle} numberOfLines={1}>{name}</Text>
          <Pressable onPress={() => void toggleSave()} accessibilityRole="button" accessibilityLabel={saved ? 'Remove from shortlist' : 'Save to shortlist'} accessibilityState={{ selected: saved }} style={rp.iconBtn} testID="host-renter-profile-bookmark">
            <Feather name="bookmark" size={20} color={saved ? B6.link : B6.ink} />
          </Pressable>
          <Pressable onPress={() => setMenuOpen(true)} accessibilityRole="button" accessibilityLabel="More" style={rp.iconBtn} testID="host-renter-profile-menu">
            <Feather name="more-horizontal" size={22} color={B6.ink} />
          </Pressable>
        </View>
        <ScrollView style={Platform.OS === 'web' ? undefined : { flex: 1 }} contentContainerStyle={{ paddingBottom: 24 }}>
          <View ref={fit.photoRef} collapsable={false} testID="host-profile-photo" style={[rp.photo, fit.short ? { height: fit.photoHeight, minHeight: 200 } : { aspectRatio: desktop ? 1 : 4 / 5 }]}>
            <HostProfileMatch listingId={routeListingId ?? null} renterId={userId ?? null} />
            {photo ? (
              <Image source={{ uri: photo }} style={[rp.photoImg, Platform.OS === 'web' ? ({ objectPosition: 'center 25%' } as any) : null]} resizeMode="cover" />
            ) : (
              <View style={rp.initials}><Text style={rp.initialsText}>{initialsOf(name)}</Text></View>
            )}
          </View>
          <View style={rp.body}>
            <View ref={fit.summaryRef} collapsable={false} testID="host-profile-summary" style={{ gap: 6 }}>
            <View style={rp.rowBetween}>
              <Text style={rp.name}>{name}</Text>
              {rent ? <Text style={rp.rent}>{rent}</Text> : null}
            </View>
            {sub ? <Text style={rp.meta}>{sub}</Text> : null}
            </View>
            <HostRenterGender renterId={user.id ?? userId} liveInGate listing={routeListingId ? { id: routeListingId } : undefined} testID="renter-detail-gender" />
            {about ? (<><Text style={rp.h3}>About</Text><Text style={rp.about}>{about}</Text></>) : null}
            {(budget || hoods.length) ? (
              <>
                <Text style={rp.h3}>Budget & area</Text>
                <View style={rp.chips}>
                  {budget ? <View style={rp.chip}><Text style={rp.chipText}>{budget}</Text></View> : null}
                  {hoods.slice(0, 4).map((h) => <View key={h} style={rp.chip}><Text style={rp.chipText}>{h}</Text></View>)}
                </View>
              </>
            ) : null}
            {life.length ? (
              <>
                <Text style={rp.h3}>Lifestyle</Text>
                <View style={rp.chips}>
                  {life.slice(0, 8).map((t) => <View key={t} style={rp.chip}><Text style={rp.chipText}>{t}</Text></View>)}
                </View>
              </>
            ) : null}
            {fit.short && me?.id && userId && me.id !== userId ? <DeckHelperLine testID="host-standalone-profile-helper" /> : null}
          </View>
        </ScrollView>
        {me?.id && userId && me.id !== userId ? (
          <StandaloneRenterProfileActions
            footerRef={fit.footerRef}
            key={me.id + ':' + userId + ':' + (routeListingId || '')}
            hostId={me.id}
            renterId={userId}
            listingId={routeListingId}
            name={name}
            firstName={name.split(' ')[0]}
            avatar={typeof photo === 'string' ? photo : null}
            budgetMax={profile?.budget_max ? Number(profile.budget_max) : null}
          />
        ) : null}
      </View>
    );
    return (
      <WebPage bg={B6.canvas}>
        <View style={[rp.stage, desktop && rp.stageDesktop]}>
          {desktop ? (
            <View style={rp.context}>
              <Text style={rp.contextTitle}>Roommates deck context</Text>
              <Text style={rp.meta}>The renter profile opens beside the deck so you keep your place.</Text>
            </View>
          ) : null}
          {panel}
        </View>
        <Modal visible={menuOpen} transparent animationType="fade" onRequestClose={() => setMenuOpen(false)}>
          <Pressable style={rp.backdrop} onPress={() => setMenuOpen(false)}>
            <View style={rp.menu}>
              <Pressable onPress={() => void share()} accessibilityRole="button" style={rp.menuItem}><Text style={rp.menuText}>Share</Text></Pressable>
              <Pressable onPress={() => { setMenuOpen(false); setReportOpen(true); }} accessibilityRole="button" style={rp.menuItem}><Text style={rp.menuText}>Report</Text></Pressable>
              <Pressable onPress={async () => { setMenuOpen(false); try { await authActions.blockUser?.(userId); notify('Blocked'); goBack(); } catch { notify('Could not block'); } }} accessibilityRole="button" style={rp.menuItem}><Text style={[rp.menuText, { color: B6.link }]}>Block</Text></Pressable>
            </View>
          </Pressable>
        </Modal>
        <ReportBlockModal
          visible={reportOpen}
          onClose={() => setReportOpen(false)}
          userName={name}
          onReport={async (reason: string) => { if (!me?.id || !userId) throw new Error('Sign in to report.'); await authActions.reportUser(userId, reason); }}
          onBlock={async () => { if (userId) await authActions.blockUser?.(userId); }}
        />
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
          <Avatar initials={initialsOf(displayNameOf(user, ''))} size={88} gradient={['#FFF1EF', '#FFF1EF']} />
          <View style={{ flex: 1, minWidth: 200 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <Text style={{ fontSize: 22, fontWeight: '800', color: C.ink }}>{displayNameOf(user, 'Renter')}</Text>
              <VerificationBadgesFor userId={user.id ?? userId} />
            </View>
            <Sub>
              {/* Host-facing: no age or occupation (Legal 6:59 PM ET review §2). */}{[profile?.current_city, profile?.move_in_date ? `Move-in ${profile.move_in_date}` : null].filter(Boolean).join(' · ') || 'Looking for a place'}
            </Sub>
            <HostRenterGender renterId={user.id ?? userId} testID="renter-detail-gender" />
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

function HostProfileMatch({ listingId, renterId }: { listingId: string | null; renterId: string | null }) {
  const score = useHostRenterScore(listingId, renterId);
  if (!score || typeof score.score !== 'number') return null;
  return <View style={rp.match}><Text style={rp.matchText}>{Math.round(score.score)}% match</Text></View>;
}

const rp = StyleSheet.create({
  stage: { flex: 1, backgroundColor: B6.canvas },
  stageDesktop: { flexDirection: 'row', justifyContent: 'flex-end' },
  context: { flex: 1, minWidth: 0, padding: 24 },
  contextTitle: { ...B6_DISPLAY, fontSize: 18, fontWeight: '700', color: B6.ink },
  panel: { flex: 1, backgroundColor: B6.canvas },
  panelDesktop: { flexGrow: 0, flexShrink: 0, flexBasis: 480, width: 480, maxWidth: '100%', backgroundColor: B6.card, borderLeftWidth: 1, borderLeftColor: B6.line },
  bar: { flexDirection: 'row', alignItems: 'center', minHeight: 56, paddingHorizontal: 8, backgroundColor: B6.card, borderBottomWidth: 1, borderBottomColor: B6.line },
  iconBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  barTitle: { ...B6_DISPLAY, flex: 1, fontSize: 18, fontWeight: '700', color: B6.ink },
  photo: { width: '100%', backgroundColor: B6.tint, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  photoImg: { ...StyleSheet.absoluteFillObject },
  initials: { width: 96, height: 96, borderRadius: 48, backgroundColor: B6.card, alignItems: 'center', justifyContent: 'center' },
  initialsText: { ...B6_DISPLAY, fontSize: 28, fontWeight: '800', color: B6.ink },
  match: { position: 'absolute', top: 12, left: 12, zIndex: 2, backgroundColor: B6.coral, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  matchText: { ...B6_BODY, fontSize: 14, fontWeight: '700', color: B6.ink },
  body: { padding: 16, gap: 6 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  name: { ...B6_DISPLAY, fontSize: 22, fontWeight: '800', color: B6.ink },
  rent: { ...B6_DISPLAY, fontSize: 18, fontWeight: '800', color: B6.ink },
  meta: { ...B6_BODY, fontSize: 14, color: B6.secondary },
  h3: { ...B6_DISPLAY, fontSize: 16, fontWeight: '700', color: B6.ink, marginTop: 10 },
  about: { ...B6_BODY, fontSize: 15, lineHeight: 22, color: B6.secondary },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { backgroundColor: B6.canvas, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  chipText: { ...B6_BODY, fontSize: 14, fontWeight: '600', color: B6.ink },
  backdrop: { flex: 1, backgroundColor: 'rgba(17,17,17,0.35)', alignItems: 'flex-end', paddingTop: 56, paddingRight: 12 },
  menu: { backgroundColor: B6.card, borderRadius: 12, minWidth: 180, borderWidth: 1, borderColor: B6.line },
  menuItem: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 16 },
  menuText: { ...B6_BODY, fontSize: 15, fontWeight: '600', color: B6.ink },
});
