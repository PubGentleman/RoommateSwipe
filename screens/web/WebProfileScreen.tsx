import { hasPassedIdCheck, ID_VERIFIED_BADGE_SHORT } from '../../constants/verification';
import { MyVerificationCard } from '../../components/verification/VerificationStatusBadges';
import { useMonetizationFlags, BETA_PAID_OFF_COPY } from '../../hooks/useMonetizationFlags';
import React from 'react';
import { View, Text, Pressable, StyleSheet, useWindowDimensions, Platform, ScrollView } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { useAuth } from '../../contexts/AuthContext';
import { C, R, Card, Avatar, Badge, Button, H2, H3, Sub, WebPage } from './_shell';
import { whatIDoLine } from '../../utils/matchingCore';
import { useProfileMedia } from '../../hooks/useProfileMedia';
import { ProfileMenu } from './_profileMenu';
import HostRoommateProfileSwitch from '../../components/HostRoommateProfileSwitch';
import { HostRenterSearchSetting } from '../../components/HostRenterSearchPrompt';
import { WebHostAccountPage } from './_hostAccount';
import { isHostSide, resolveAppRole } from '../../utils/roleAccess';
import { isWholeRenterProfile } from '../../utils/wholeApartment';
import { SearchModeSwitcherPill } from '../../components/SearchModeSwitcherPill';
import { ownNameParts, formatProfileLocation } from '../../utils/displayName';
import { completenessFromRows } from '../../utils/firstProfileWizard';
import { getMyProfile } from '../../services/profileService';
import { formatBudgetDisplay } from '../../utils/money';
import { PrivateRNImage as Image } from '../../components/PrivateImage';
import { parseLocalDate } from '../../utils/dateUtils';

import { palette } from '../../constants/tokens';
import { nameWithAge, ownAgeOf } from '../../utils/ageDisplay';
type IconName = React.ComponentProps<typeof Feather>['name'];

const titleCase = (v: unknown) => String(v).replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

/** Renters see their profile; hosts see a short account page. Both end with the same role-based ProfileMenu. */
export default function WebProfileScreen() {
  const { user } = useAuth();
  return isHostSide(resolveAppRole(user)) ? <WebHostAccountPage /> : <WebRenterProfile />;
}

function WebRenterProfile() {
  const navigation = useNavigation<any>();
  const { user } = useAuth();
  const monetization = useMonetizationFlags();
  const profileBoostLive = monetization.profileBoostLive;
  const { width } = useWindowDimensions();
  const showRail = width >= 1180;
  const own = ownNameParts(user);
  const first = own.first || 'Your';
  const last = own.last || (own.first ? '' : 'Profile');
  const initials = ((first[0] || '?') + (last[0] || '')).toUpperCase();
  const fullName = last ? `${first} ${last}` : first;
  const go = (k: string, p?: any) => { try { navigation.navigate(k as any, p); } catch { /* no-op */ } };
  const goEdit = () => go('WebProfileQuestionnaire');

  const { profile, coverUrl, photos, uploading, onUploadCover, onAddPhoto, reload: reloadMedia } = useProfileMedia(user?.id);
  const [avatarLoadErr, setAvatarLoadErr] = React.useState(false);
  React.useEffect(() => { setAvatarLoadErr(false); }, [photos[0]]);
  // Profile completion (same checklist as Edit profile), from the saved rows.
  const [completionRows, setCompletionRows] = React.useState<{ user: any; profile: any } | null>(null);
  const loadCompletionRows = React.useCallback(() => {
    if (!user?.id) return;
    getMyProfile(user.id).then((me: any) => { if (me) setCompletionRows({ user: me.user || null, profile: me.profile || null }); }).catch(() => {});
  }, [user?.id]);
  React.useEffect(() => { loadCompletionRows(); }, [loadCompletionRows, photos.length]);
  useFocusEffect(React.useCallback(() => { void reloadMedia(); loadCompletionRows(); }, [reloadMedia, loadCompletionRows]));
  const completion = React.useMemo(() => (completionRows ? completenessFromRows(completionRows.user, completionRows.profile) : null), [completionRows]);

  const prefs = React.useMemo(() => {
    const pos = (n: unknown) => (typeof n === 'number' && n > 0 ? n : 0);
    const bMin = pos(profile?.budget_min) || pos(profile?.budget_per_person_min);
    const bMax = pos(profile?.budget_max) || pos(profile?.budget_per_person_max);
    const budget = formatBudgetDisplay({
      min: bMin || null,
      max: bMax || null,
      noLimit: profile?.budget_no_limit,
      emptyLabel: 'Not set',
      noLimitLabel: 'No limit',
      suffix: '/mo',
    });
    const beds = pos(profile?.desired_bedrooms) || pos(profile?.desired_bedroom_count) || pos(profile?.bedrooms) || pos(profile?.preferred_bedrooms) || pos((user as any)?.preferred_bedrooms);
    const roomPref = String(profile?.room_type || '').toLowerCase();
    const bedrooms = beds
      ? `${beds} ${beds === 1 ? 'Bedroom' : 'Bedrooms'}`
      : roomPref === 'room' || roomPref === 'private' || roomPref === 'private_room'
        ? 'Private room'
        : roomPref === 'shared_room' || roomPref === 'shared'
          ? 'Shared room'
          : roomPref === 'either'
            ? 'Private or shared room'
            : roomPref === 'entire'
              ? 'Entire apartment'
              : 'Not set';
    const moveInRaw = profile?.move_in_date;
    let moveIn = 'Flexible';
    if (moveInRaw) {
      const d = parseLocalDate(moveInRaw);
      moveIn = d ? d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : String(moveInRaw);
    }
    const nbhArr = Array.isArray(profile?.preferred_neighborhoods) ? profile.preferred_neighborhoods : [];
    const neighborhoods = nbhArr.length ? nbhArr.join(', ') : 'Not set';
    return { budget, bedrooms, moveIn, neighborhoods };
  }, [profile]);

  // Real data only — no placeholder stats, bio, tags, reviews or badges (removed Nov 30 2026).
  const pd: any = user?.profileData || {};
  const savedHoods: string[] = Array.isArray(profile?.preferred_neighborhoods) && profile.preferred_neighborhoods.length
    ? profile.preferred_neighborhoods
    : Array.isArray((user as any)?.preferred_neighborhoods) ? (user as any).preferred_neighborhoods : [];
  const locationLine = formatProfileLocation(savedHoods, profile?.neighborhood || pd.neighborhood, profile?.city || pd.city || (user as any)?.city);
  const whatIDo = whatIDoLine({ ...(user as any), profile });
  const bio: string = (profile?.bio || pd.bio || '').trim();
  // Badge only for a real ID check (Legal, Nov 30 2026).
  const isVerified = hasPassedIdCheck(user) || hasPassedIdCheck(profile);
  const plan = (user as any)?.subscription?.plan;
  const isPremium = plan === 'plus' || plan === 'elite';
  const interests: string[] = Array.isArray(profile?.interests) ? profile.interests : Array.isArray(pd.interests) ? pd.interests : [];
  const lifestyle = [
    { l: 'Cleanliness', v: profile?.cleanliness ?? pd.preferences?.cleanliness },
    { l: 'Sleep schedule', v: profile?.sleep_schedule ?? pd.preferences?.sleepSchedule },
    { l: 'Guests', v: profile?.guest_policy ?? pd.preferences?.guestPolicy },
    { l: 'Work style', v: profile?.work_location ?? pd.preferences?.workLocation },
  ].filter((x) => x.v !== undefined && x.v !== null && x.v !== '');

  return (
    <WebPage>
      <ScrollView style={{ flex: 1, backgroundColor: C.bg2 }} contentContainerStyle={{ padding: 32 }}>
        {/* Wave 1 D3 P1: centered desktop shell */}
        <View style={{ width: '100%' as any, maxWidth: 1040, alignSelf: 'center' }}>
        <View style={[s.layout, !showRail && { flexDirection: 'column' }]}>
          <View style={{ flex: 1, gap: 24 }}>
            <View style={{ position: 'relative', marginBottom: 8 }}>
              <View style={[s.cover, { overflow: 'hidden' }]}>
                {coverUrl ? (
                  <Image source={{ uri: coverUrl }} style={StyleSheet.absoluteFillObject} resizeMode="cover" accessibilityLabel="Cover photo" />
                ) : null}
                <Pressable onPress={onUploadCover} disabled={uploading === 'cover'} style={s.coverEdit}>
                  <Text style={{ color: '#0F172A', fontSize: 14, fontWeight: '600' }}>
                    {uploading === 'cover' ? 'Uploading…' : 'Edit cover'}
                  </Text>
                </Pressable>
              </View>
              <View style={s.headerRow}>
                {photos[0] && !avatarLoadErr ? (
                  <Image
                    source={{ uri: photos[0] }}
                    style={[s.avatarPhoto, { borderWidth: 4, borderColor: '#fff' }]}
                    resizeMode="cover"
                    onError={() => setAvatarLoadErr(true)}
                    accessibilityLabel="Your profile photo"
                  />
                ) : (
                  <Avatar initials={initials} size={96} gradient={[palette.coral, palette.coral]} style={{ borderWidth: 4, borderColor: '#fff' }} />
                )}
                <View style={{ paddingTop: 56, flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <H2>{nameWithAge(fullName, ownAgeOf(user as any))}</H2>
                    {isVerified ? <Badge variant="success">{`✓ ${ID_VERIFIED_BADGE_SHORT}`}</Badge> : null}
                    {isPremium ? <Badge variant="info">{plan === 'elite' ? 'Elite' : 'Plus'}</Badge> : null}
                  </View>
                  {locationLine ? <Sub style={{ marginTop: 4 }}>{locationLine}</Sub> : null}
                  {whatIDo ? <Sub style={{ marginTop: 2 }}>What I do: {whatIDo}</Sub> : null}
                  <Button label="Edit profile" variant="outline" size="sm" onPress={goEdit} style={{ marginTop: 12, alignSelf: 'flex-start' }} />
                  <MyVerificationCard userId={user?.id} onPress={() => go('WebVerification')} />
                </View>
              </View>
            </View>

            {completion ? (
              <Card>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                  <H3>Profile completion</H3>
                  <Text testID="profile-completion-pct" style={{ fontSize: 14, fontWeight: '800', color: C.ink }}>{completion.pct}%</Text>
                </View>
                <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: completion.pct }} accessibilityLabel={`Profile ${completion.pct}% complete`} style={{ height: 8, borderRadius: 4, backgroundColor: C.bg3, overflow: 'hidden' }}>
                  <View style={{ width: `${completion.pct}%`, height: '100%', backgroundColor: C.primary }} />
                </View>
                {completion.missing.length ? (
                  <Pressable onPress={goEdit} testID="profile-completion-missing"><Sub style={{ marginTop: 8 }}>Still to add: {completion.missing.join(', ')} →</Sub></Pressable>
                ) : (
                  <Sub style={{ marginTop: 8 }}>Your profile is complete.</Sub>
                )}
              </Card>) : null}

            <SearchModeSwitcherPill variant="card" />
            <Card><H3 style={{ marginBottom: 12 }}>About me</H3>
              {bio ? <Text style={{ color: C.ink2, lineHeight: 22, fontSize: 14 }}>{bio}</Text> : <Pressable onPress={goEdit}><Text style={{ color: C.ink3, fontSize: 14 }}>No bio yet. Add a few lines about yourself →</Text></Pressable>}</Card>

            {!isWholeRenterProfile(user) ? (<><Card>
              <H3 style={{ marginBottom: 16 }}>Lifestyle</H3>
              {lifestyle.length ? (
                <View style={{ gap: 12 }}>
                  {lifestyle.map((x) => (
                    <View key={x.l}>
                      <Text style={s.barLabel}>{x.l}</Text>
                      <View style={s.tag}><Text style={s.tagText}>{titleCase(x.v)}</Text></View>
                    </View>
                  ))}
                </View>
              ) : (
                <Pressable onPress={() => go('WebLifestyleQuestions')}><Text style={{ color: C.ink3, fontSize: 14 }}>Not answered yet. Answer the lifestyle questions →</Text></Pressable>
              )}
            </Card>

            <Card>
              <H3 style={{ marginBottom: 12 }}>Interests</H3>
              {interests.length ? (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {interests.map((t) => (
                    <View key={t} style={s.tag}><Text style={s.tagText}>{titleCase(t)}</Text></View>
                  ))}
                </View>
              ) : (
                <Pressable onPress={goEdit}><Text style={{ color: C.ink3, fontSize: 14 }}>No interests added yet →</Text></Pressable>
              )}
            </Card></>) : null}

            <Card>
              <H3 style={{ marginBottom: 12 }}>Photos</H3>
              <View style={{ flexDirection: 'row', gap: 12, flexWrap: 'wrap' }}>
                {photos.length > 0
                  ? photos.map((url, i) => (
                      <Image
                        key={`${url}-${i}`}
                        source={{ uri: url }}
                        style={[s.photo, { backgroundColor: C.bg3 }]}
                        resizeMode="cover"
                        accessibilityLabel={`Profile photo ${i + 1}`}
                      />
                    ))
                  : null}
                <Pressable
                  onPress={onAddPhoto}
                  disabled={uploading === 'photo'}
                  style={[s.photo, { backgroundColor: '#FFE9E6', alignItems: 'center', justifyContent: 'center', opacity: uploading === 'photo' ? 0.6 : 1 }]}
                >
                  <Text style={{ color: '#111111', fontSize: 18, fontWeight: '700' }}>
                    {uploading === 'photo' ? '…' : '+ Add'}
                  </Text>
                </Pressable>
              </View>
              {photos.length === 0 ? (
                <Sub style={{ marginTop: 10 }}>{isWholeRenterProfile(user) ? 'Add a photo for your profile and host inquiries.' : "Add a photo so people can see who they'd be living with."}</Sub>
              ) : null}
            </Card>

            {/* Host in renter mode only (renders nothing otherwise). */}
            <HostRenterSearchSetting />
            <HostRoommateProfileSwitch />

            <ProfileMenu />
          </View>

          {showRail ? (
            <View style={{ width: 320, gap: 16 }}>
              <Card>
                <Text style={s.miniHead}>WHAT I'M LOOKING FOR</Text>
                <View style={{ gap: 12 }}>
                  {[
                    { l: 'Budget', v: prefs.budget },
                    { l: 'Bedrooms', v: prefs.bedrooms },
                    { l: 'Move-in', v: prefs.moveIn },
                    { l: 'Neighborhoods', v: prefs.neighborhoods },
                  ].map((it) => (
                    <View key={it.l}>
                      <Text style={{ fontSize: 14, color: C.ink4 }}>{it.l}</Text>
                      <Text style={{ fontSize: 14, fontWeight: '600', color: C.ink, marginTop: 2 }}>{it.v}</Text>
                    </View>
                  ))}
                </View>
                <Button label="Update preferences" full size="sm" onPress={() => go('WebProfileQuestionnaire')} style={{ marginTop: 14 }} />
              </Card>
              <View style={s.boostCard}>
                <Feather name="zap" size={26} color={C.primaryDark} style={{ marginBottom: 6 }} />
                <Text style={{ fontWeight: '800', color: C.primaryDark, marginBottom: 4 }}>Boost your profile</Text>
                <Sub style={{ marginBottom: 12 }}>{profileBoostLive ? 'Go first in hosts\' decks with a "Boosted" label. From $1.99 for 24 hours.' : BETA_PAID_OFF_COPY}</Sub>
                <Button label={profileBoostLive ? 'Boost your profile' : 'Off during beta'} size="sm" full disabled={!profileBoostLive} onPress={() => go('WebProfileBoost')} />
              </View>
            </View>
          ) : null}
        </View>
        </View>
      </ScrollView>
    </WebPage>
  );
}

const s = StyleSheet.create({
  avatarPhoto: { width: 96, height: 96, borderRadius: 48, backgroundColor: '#E2E8F0' },
  layout: { flexDirection: 'row', gap: 24, alignItems: 'flex-start' },
  cover: { aspectRatio: 4, borderRadius: 16, ...(Platform.OS === 'web' ? ({ backgroundColor: '#FFE9E6' } as any) : { backgroundColor: palette.coral }), position: 'relative' as any },
  coverEdit: { position: 'absolute' as any, top: 16, right: 16, backgroundColor: 'rgba(255,255,255,0.9)', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8 },
  headerRow: { flexDirection: 'row', gap: 20, alignItems: 'flex-start', marginTop: -40, paddingHorizontal: 4 },
  statsRow: { flexDirection: 'row', gap: 16 },
  stat: { flex: 1, padding: 18, backgroundColor: C.bg, borderRadius: 16, borderWidth: 1, borderColor: C.line },
  barLabel: { fontSize: 14, fontWeight: '700', color: C.ink, marginBottom: 8 },
  tag: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, backgroundColor: C.primaryLight, borderWidth: 1, borderColor: C.primary, alignSelf: 'flex-start' as any },
  tagText: { fontSize: 14, fontWeight: '600', color: C.primaryDark },
  photo: { width: 'calc(25% - 9px)' as any, aspectRatio: 1, borderRadius: 12 },
  miniHead: { fontSize: 14, fontWeight: '700', color: C.ink3, letterSpacing: 1, marginBottom: 12 },
  boostCard: { padding: 18, borderRadius: 16, backgroundColor: C.primaryLight, borderWidth: 1, borderColor: C.primary },
});
