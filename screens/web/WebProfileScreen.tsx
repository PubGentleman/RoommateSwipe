import { hasPassedIdCheck, ID_VERIFIED_BADGE_SHORT } from '../../constants/verification';
import React from 'react';
import { View, Text, Pressable, StyleSheet, useWindowDimensions, Platform, ScrollView } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useAuth } from '../../contexts/AuthContext';
import { C, R, Card, Avatar, Badge, Button, H2, H3, Sub, WebPage } from './_shell';
import { notify } from './_actions';
import { whatIDoLine } from '../../utils/matchingCore';
import { uploadProfilePhoto, updateProfile, getMyProfile } from '../../services/profileService';

function pickImageFile(): Promise<{ uri: string; name: string } | null> {
  if (Platform.OS !== 'web') return Promise.resolve(null);
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return resolve(null);
      const ext = file.name.split('.').pop() || 'jpg';
      resolve({ uri: URL.createObjectURL(file), name: `${Date.now()}.${ext}` });
    };
    input.click();
  });
}

type IconName = React.ComponentProps<typeof Feather>['name'];

const titleCase = (v: unknown) => String(v).replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

export default function WebProfileScreen() {
  const navigation = useNavigation<any>();
  const { user } = useAuth();
  const { width } = useWindowDimensions();
  const showRail = width >= 1180;
  const emailLocal = (user?.email || '').split('@')[0] || '';
  const first = user?.profileData?.first_name || emailLocal || 'Your';
  const last = user?.profileData?.last_name || (user?.profileData?.first_name ? '' : 'Profile');
  const initials = ((first[0] || '?') + (last[0] || '')).toUpperCase();
  const fullName = last ? `${first} ${last}` : first;
  const go = (k: string, p?: any) => { try { navigation.navigate(k as any, p); } catch { /* no-op */ } };
  const goEdit = () => go('WebProfileQuestionnaire');

  const [coverUrl, setCoverUrl] = React.useState<string | null>(null);
  const [photos, setPhotos] = React.useState<string[]>([]);
  const [uploading, setUploading] = React.useState<'cover' | 'photo' | null>(null);
  const [profile, setProfile] = React.useState<any>(null);

  React.useEffect(() => {
    if (!user?.id) return;
    let cancelled = false;
    getMyProfile(user.id).then((p: any) => {
      if (cancelled || !p) return;
      const prof = p.profile || p;
      setProfile(prof);
      setCoverUrl(prof?.cover_photo_url || null);
      const ph = prof?.photos;
      if (Array.isArray(ph)) setPhotos(ph);
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [user?.id]);

  const prefs = React.useMemo(() => {
    const bMin = profile?.budget_min;
    const bMax = profile?.budget_max;
    const budget = bMin && bMax ? `$${bMin.toLocaleString()}-$${bMax.toLocaleString()}/mo`
      : bMax ? `Up to $${bMax.toLocaleString()}/mo`
      : bMin ? `From $${bMin.toLocaleString()}/mo`
      : 'Not set';
    const beds = profile?.bedrooms || profile?.preferred_bedrooms;
    const bedrooms = beds ? `${beds} ${beds === 1 ? 'Bedroom' : 'Bedrooms'}` : 'Not set';
    const moveInRaw = profile?.move_in_date;
    let moveIn = 'Flexible';
    if (moveInRaw) {
      try {
        const d = new Date(moveInRaw);
        moveIn = d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
      } catch { moveIn = String(moveInRaw); }
    }
    const nbhArr = Array.isArray(profile?.preferred_neighborhoods) ? profile.preferred_neighborhoods : [];
    const neighborhoods = nbhArr.length ? nbhArr.slice(0, 4).join(', ') : 'Not set';
    return { budget, bedrooms, moveIn, neighborhoods };
  }, [profile]);

  // Real data only — no placeholder stats, bio, tags, reviews or badges (removed Nov 30 2026).
  const pd: any = user?.profileData || {};
  const locationLine = [profile?.neighborhood || pd.neighborhood, profile?.city || pd.city || (user as any)?.city].filter(Boolean).join(', ');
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

  const onUploadCover = async () => {
    if (!user?.id || uploading) return;
    const picked = await pickImageFile();
    if (!picked) return;
    setUploading('cover');
    try {
      const url = await uploadProfilePhoto(user.id, picked.uri, `cover-${picked.name}`);
      await updateProfile(user.id, { cover_photo_url: url });
      setCoverUrl(url);
      notify('Cover photo updated');
    } catch (e: any) {
      notify(e?.message || 'Cover upload failed');
    } finally {
      setUploading(null);
    }
  };

  const onAddPhoto = async () => {
    if (!user?.id || uploading) return;
    const picked = await pickImageFile();
    if (!picked) return;
    setUploading('photo');
    try {
      const url = await uploadProfilePhoto(user.id, picked.uri, picked.name);
      const next = [...photos, url];
      // updateProfile enforces 3+ photos minimum on save; only persist when safe.
      if (next.length >= 3) {
        await updateProfile(user.id, { photos: next });
      }
      setPhotos(next);
      notify('Photo uploaded');
    } catch (e: any) {
      notify(e?.message || 'Photo upload failed');
    } finally {
      setUploading(null);
    }
  };

  return (
    <WebPage>
      <ScrollView style={{ flex: 1, backgroundColor: C.bg2 }} contentContainerStyle={{ padding: 32 }}>
        <View style={[s.layout, !showRail && { flexDirection: 'column' }]}>
          <View style={{ flex: 1, gap: 24 }}>
            <View style={{ position: 'relative', marginBottom: 8 }}>
              <View
                style={[
                  s.cover,
                  coverUrl && Platform.OS === 'web'
                    ? ({ backgroundImage: `url(${coverUrl})`, backgroundSize: 'cover', backgroundPosition: 'center' } as any)
                    : null,
                ]}
              >
                <Pressable onPress={onUploadCover} disabled={uploading === 'cover'} style={s.coverEdit}>
                  <Text style={{ color: '#0F172A', fontSize: 13, fontWeight: '600' }}>
                    {uploading === 'cover' ? 'Uploading…' : 'Edit cover'}
                  </Text>
                </Pressable>
              </View>
              <View style={s.headerRow}>
                <Avatar initials={initials} size={96} gradient={['#FF6B6B', '#FF8787']} style={{ borderWidth: 4, borderColor: '#fff' }} />
                <View style={{ paddingTop: 56, flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <H2>{fullName}</H2>
                    {isVerified ? <Badge variant="success">{`✓ ${ID_VERIFIED_BADGE_SHORT}`}</Badge> : null}
                    {isPremium ? <Badge variant="info">{plan === 'elite' ? 'Elite' : 'Plus'}</Badge> : null}
                  </View>
                  {locationLine ? <Sub style={{ marginTop: 4 }}>{locationLine}</Sub> : null}
                  {whatIDo ? <Sub style={{ marginTop: 2 }}>What I do: {whatIDo}</Sub> : null}
                  <Button label="Edit profile" variant="outline" size="sm" onPress={goEdit} style={{ marginTop: 12, alignSelf: 'flex-start' }} />
                </View>
              </View>
            </View>

            <Card>
              <H3 style={{ marginBottom: 12 }}>About me</H3>
              {bio ? (
                <Text style={{ color: C.ink2, lineHeight: 22, fontSize: 14 }}>{bio}</Text>
              ) : (
                <Pressable onPress={goEdit}><Text style={{ color: C.ink3, fontSize: 14 }}>No bio yet. Add a few lines about yourself →</Text></Pressable>
              )}
            </Card>

            <Card>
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
            </Card>

            <Card>
              <H3 style={{ marginBottom: 12 }}>Photos</H3>
              <View style={{ flexDirection: 'row', gap: 12, flexWrap: 'wrap' }}>
                {photos.length > 0
                  ? photos.map((url, i) => (
                      <View
                        key={`${url}-${i}`}
                        style={[
                          s.photo,
                          Platform.OS === 'web'
                            ? ({ backgroundImage: `url(${url})`, backgroundSize: 'cover', backgroundPosition: 'center' } as any)
                            : { backgroundColor: '#ccc' },
                        ]}
                      />
                    ))
                  : null}
                <Pressable
                  onPress={onAddPhoto}
                  disabled={uploading === 'photo'}
                  style={[s.photo, { backgroundColor: '#5B7FFF', alignItems: 'center', justifyContent: 'center', opacity: uploading === 'photo' ? 0.6 : 1 }]}
                >
                  <Text style={{ color: '#fff', fontSize: 18, fontWeight: '700' }}>
                    {uploading === 'photo' ? '…' : '+ Add'}
                  </Text>
                </Pressable>
              </View>
              {photos.length > 0 && photos.length < 3 ? (
                <Sub style={{ marginTop: 10 }}>Upload at least 3 photos to save your gallery.</Sub>
              ) : null}
            </Card>

            <Card>
              <H3 style={{ marginBottom: 12 }}>More about you</H3>
              <View style={{ gap: 4 }}>
                <QuickLink icon="edit-2" tint={C.info} label="Testimonials" sub="Vouches from friends & roommates" onPress={() => go('WebTestimonials')} />
                <QuickLink icon="heart" tint={C.primary} label="My interests" sub="People you've liked" onPress={() => go('WebMyInterests')} />
                <QuickLink icon="moon" tint={C.secondary} label="Lifestyle questions" sub="Help us match you better" onPress={() => go('WebLifestyleQuestions')} />
                <QuickLink icon="dollar-sign" tint={C.success} label="Affiliate dashboard" sub="Earn by referring friends" onPress={() => go('WebAffiliateDashboard')} />
              </View>
            </Card>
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
                      <Text style={{ fontSize: 12, color: C.ink4 }}>{it.l}</Text>
                      <Text style={{ fontSize: 14, fontWeight: '600', color: C.ink, marginTop: 2 }}>{it.v}</Text>
                    </View>
                  ))}
                </View>
                <Button label="Update preferences" full size="sm" onPress={() => go('WebProfileQuestionnaire')} style={{ marginTop: 14 }} />
              </Card>
              <View style={s.boostCard}>
                <Feather name="zap" size={26} color={C.primaryDark} style={{ marginBottom: 6 }} />
                <Text style={{ fontWeight: '800', color: C.primaryDark, marginBottom: 4 }}>Boost Your Profile</Text>
                <Sub style={{ marginBottom: 12 }}>Complete your profile so people can get to know you</Sub>
                <Button label="Get Boost" size="sm" full onPress={() => go('WebPlans')} />
              </View>
            </View>
          ) : null}
        </View>
      </ScrollView>
    </WebPage>
  );
}

function QuickLink({ icon, tint, label, sub, onPress }: { icon: IconName; tint: string; label: string; sub: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={({ hovered }: any) => [
        { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingHorizontal: 8, borderRadius: 10 },
        hovered ? { backgroundColor: C.bg2 } : null,
      ]}
    >
      <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: tint + '22', alignItems: 'center', justifyContent: 'center' }}>
        <Feather name={icon} size={16} color={tint} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 14, fontWeight: '700', color: C.ink }}>{label}</Text>
        <Text style={{ fontSize: 12, color: C.ink3, marginTop: 2 }}>{sub}</Text>
      </View>
      <Feather name="chevron-right" size={18} color={C.ink4} />
    </Pressable>
  );
}

function Bar({ label, value, pct, color }: { label: string; value: string; pct: number; color: string }) {
  return (
    <View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 }}>
        <Text style={s.barLabel}>{label}</Text>
        <Text style={{ fontSize: 12, color: C.ink3 }}>{value}</Text>
      </View>
      <View style={{ height: 6, backgroundColor: C.bg3, borderRadius: 3, overflow: 'hidden' }}>
        <View style={{ width: `${pct}%`, height: '100%', backgroundColor: color }} />
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  layout: { flexDirection: 'row', gap: 24, alignItems: 'flex-start' },
  cover: { aspectRatio: 4, borderRadius: 16, ...(Platform.OS === 'web' ? ({ backgroundImage: 'linear-gradient(135deg, #FF6B6B 0%, #4ECDC4 100%)' } as any) : { backgroundColor: '#FF6B6B' }), position: 'relative' as any },
  coverEdit: { position: 'absolute' as any, top: 16, right: 16, backgroundColor: 'rgba(255,255,255,0.9)', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8 },
  headerRow: { flexDirection: 'row', gap: 20, alignItems: 'flex-start', marginTop: -40, paddingHorizontal: 4 },
  statsRow: { flexDirection: 'row', gap: 16 },
  stat: { flex: 1, padding: 18, backgroundColor: C.bg, borderRadius: 14, borderWidth: 1, borderColor: C.line },
  barLabel: { fontSize: 12, fontWeight: '700', color: C.ink, marginBottom: 8 },
  tag: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, backgroundColor: C.primaryLight, borderWidth: 1, borderColor: C.primary, alignSelf: 'flex-start' as any },
  tagText: { fontSize: 12, fontWeight: '600', color: C.primaryDark },
  photo: { width: 'calc(25% - 9px)' as any, aspectRatio: 1, borderRadius: 12 },
  miniHead: { fontSize: 11, fontWeight: '700', color: C.ink3, letterSpacing: 1, marginBottom: 12 },
  boostCard: { padding: 18, borderRadius: 14, backgroundColor: C.primaryLight, borderWidth: 1, borderColor: C.primary },
});
