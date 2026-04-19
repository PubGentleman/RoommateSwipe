import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, ActivityIndicator, Image, StyleSheet, Pressable, Platform } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { C, Card, Avatar, Badge, Button, H2, H3, Sub, WebPage } from './_shell';
import { notify } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import { getUserProfile, recordProfileView } from '../../services/profileService';
import { sendLike, sendPass } from '../../services/discoverService';
import { sendSuperInterest } from '../../services/superInterestService';
import { getRoommateBreakdown, CompatibilityBreakdown, BreakdownCategory } from '../../services/compatibilityBreakdownService';

const STATUS_COLOR: Record<BreakdownCategory['status'], string> = {
  excellent: '#3ECF8E',
  good: '#4ECDC4',
  fair: '#F39C12',
  poor: '#FF8787',
  dealbreaker: '#ef4444',
};

function initialsOf(name?: string | null) {
  if (!name) return '?';
  return name.split(' ').map((p) => p[0]).filter(Boolean).slice(0, 2).join('').toUpperCase() || '?';
}

function buildTargetForBreakdown(targetUser: any, targetProfile: any) {
  return {
    id: targetUser.id,
    full_name: targetUser.full_name,
    age: targetUser.age,
    preferred_neighborhoods: targetProfile?.preferred_neighborhoods || [],
    budget: targetProfile?.budget_max || targetProfile?.budget_min,
    profileData: {
      ...targetProfile,
      preferences: {
        sleepSchedule: targetProfile?.sleep_schedule,
        cleanliness: targetProfile?.cleanliness,
        smoking: targetProfile?.smoking,
        pets: targetProfile?.pets,
        guestPolicy: targetProfile?.guests,
        noiseTolerance: targetProfile?.noise_tolerance,
      },
    },
    lifestyle: targetProfile,
  };
}

export default function WebRoommateDetailScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { user: me } = useAuth();
  const userId: string | undefined = route.params?.userId;
  const [target, setTarget] = useState<{ user: any; profile: any } | null>(null);
  const [loading, setLoading] = useState(true);
  const [breakdown, setBreakdown] = useState<CompatibilityBreakdown | null>(null);
  const [busy, setBusy] = useState(false);

  const isPremium = useMemo(() => {
    const plan = (me as any)?.subscription?.plan || (me as any)?.profileData?.plan;
    return plan === 'plus' || plan === 'elite';
  }, [me]);

  const load = useCallback(async () => {
    if (!userId) { setLoading(false); return; }
    setLoading(true);
    try {
      const t = await getUserProfile(userId);
      if (!t.user) { setTarget(null); return; }
      setTarget(t as any);
      if (me?.id && me.id !== userId) {
        try { await recordProfileView(me.id, userId); } catch { /* swallow */ }
      }
      if (me?.id) {
        try {
          const b = await getRoommateBreakdown(
            me as any,
            buildTargetForBreakdown(t.user, t.profile),
            me.id,
            isPremium,
          );
          setBreakdown(b);
        } catch (e) { /* swallow */ }
      }
    } finally {
      setLoading(false);
    }
  }, [userId, me?.id, isPremium]);

  useEffect(() => { load(); }, [load]);

  const onLike = async () => {
    if (!me || !userId || busy) return;
    setBusy(true);
    try {
      await sendLike(me.id, userId, breakdown?.overallScore || 0);
      notify('Liked!');
    } catch (e: any) { notify(e?.message || 'Could not send'); }
    finally { setBusy(false); }
  };
  const onPass = async () => {
    if (!me || !userId || busy) return;
    setBusy(true);
    try {
      await sendPass(me.id, userId, breakdown?.overallScore || 0);
      navigation.goBack();
    } catch (e: any) { notify(e?.message || 'Could not send'); }
    finally { setBusy(false); }
  };
  const onSuper = async () => {
    if (!me || !userId || busy) return;
    setBusy(true);
    try {
      await sendSuperInterest(me.id, userId);
      notify('Super interest sent!');
    } catch (e: any) { notify(e?.message || 'Out of super interests'); }
    finally { setBusy(false); }
  };
  const onMessage = () => {
    try { navigation.navigate('WebMessages' as any); } catch { /* no-op */ }
  };

  if (loading) {
    return (
      <WebPage>
        <View style={s.centered}><ActivityIndicator color={C.primary} /></View>
      </WebPage>
    );
  }

  if (!target?.user) {
    return (
      <WebPage>
        <ScrollView contentContainerStyle={s.centered}>
          <Feather name="user-x" size={32} color={C.ink3} />
          <Text style={{ marginTop: 12, fontWeight: '700', color: C.ink }}>Profile not found</Text>
          <Sub style={{ marginTop: 4 }}>This roommate isn’t available right now.</Sub>
          <Button label="Go back" variant="outline" onPress={() => navigation.goBack()} style={{ marginTop: 16 }} />
        </ScrollView>
      </WebPage>
    );
  }

  const { user, profile } = target;
  const photos: string[] = (profile?.photos || []).filter(Boolean);
  const heroPhoto = photos[0];
  const tags: string[] = profile?.lifestyle_tags || profile?.interests || [];
  const neighborhoods: string[] = profile?.preferred_neighborhoods || [];
  const budgetMin = profile?.budget_min;
  const budgetMax = profile?.budget_max;
  const budget = budgetMin && budgetMax ? `$${budgetMin}-$${budgetMax}/mo` : budgetMax ? `Up to $${budgetMax}/mo` : '';

  return (
    <WebPage>
      <ScrollView style={{ flex: 1, backgroundColor: C.bg2 }} contentContainerStyle={{ padding: 24, maxWidth: 880, width: '100%', alignSelf: 'center' }}>
        <View style={[s.heroImg, !heroPhoto && (Platform.OS === 'web' ? ({ backgroundImage: 'linear-gradient(135deg, #4ECDC4 0%, #44A08D 100%)' } as any) : { backgroundColor: '#4ECDC4' })]}>
          {heroPhoto ? <Image source={{ uri: heroPhoto }} style={s.heroImgInner} resizeMode="cover" /> : <Avatar initials={initialsOf(user.full_name)} size={120} gradient={['#4ECDC4', '#44A08D']} />}
        </View>

        {photos.length > 1 ? (
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
            {photos.slice(1, 5).map((p, i) => (
              <Image key={`${p}-${i}`} source={{ uri: p }} style={s.thumb} resizeMode="cover" />
            ))}
          </View>
        ) : null}

        <View style={{ marginTop: 20, flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <H2>{(user.full_name || 'Roommate').split(' ')[0]}{user.age ? `, ${user.age}` : ''}</H2>
          {user.is_verified ? <Badge variant="success">✓ Verified</Badge> : null}
          {breakdown ? (
            <View style={[s.matchPill, { backgroundColor: breakdown.overallColor + '22', borderColor: breakdown.overallColor }]}>
              <Text style={{ color: breakdown.overallColor, fontWeight: '800', fontSize: 13 }}>♥ {breakdown.overallScore}% {breakdown.overallLabel}</Text>
            </View>
          ) : null}
        </View>
        {(user.occupation || profile?.city) ? (
          <Sub style={{ marginTop: 4 }}>{[user.occupation, profile?.city].filter(Boolean).join(' · ')}</Sub>
        ) : null}

        {profile?.about_me || profile?.bio ? (
          <Card style={{ marginTop: 16 }}>
            <H3 style={{ marginBottom: 8 }}>About</H3>
            <Text style={{ color: C.ink2, lineHeight: 22, fontSize: 14 }}>{profile.about_me || profile.bio}</Text>
          </Card>
        ) : null}

        {budget || neighborhoods.length > 0 ? (
          <Card style={{ marginTop: 16 }}>
            <H3 style={{ marginBottom: 12 }}>Looking for</H3>
            {budget ? <Sub style={{ marginBottom: 6 }}>Budget: <Text style={{ color: C.ink, fontWeight: '700' }}>{budget}</Text></Sub> : null}
            {neighborhoods.length > 0 ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                {neighborhoods.map((n) => (
                  <View key={n} style={s.chip}><Text style={s.chipText}>{n}</Text></View>
                ))}
              </View>
            ) : null}
          </Card>
        ) : null}

        {breakdown ? (
          <Card style={{ marginTop: 16 }}>
            <H3 style={{ marginBottom: 12 }}>Compatibility breakdown</H3>
            {breakdown.categories.slice(0, isPremium ? undefined : 4).map((cat) => (
              <View key={cat.key} style={{ marginBottom: 14 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                  <Feather name={cat.icon as any} size={14} color={STATUS_COLOR[cat.status]} />
                  <Text style={{ fontSize: 13, fontWeight: '600', color: C.ink, flex: 1 }}>{cat.label}</Text>
                  <Text style={{ fontSize: 13, fontWeight: '700', color: STATUS_COLOR[cat.status] }}>{cat.score}%</Text>
                </View>
                <View style={s.barTrack}>
                  <View style={[s.barFill, { width: `${cat.score}%` as any, backgroundColor: STATUS_COLOR[cat.status] }]} />
                </View>
                {isPremium ? <Sub style={{ marginTop: 6, fontSize: 12 }}>{cat.detail}</Sub> : null}
              </View>
            ))}
            {!isPremium && breakdown.categories.length > 4 ? (
              <Pressable onPress={() => navigation.navigate('WebPlans' as any)}>
                <Text style={{ color: C.primary, fontWeight: '700', fontSize: 13, marginTop: 6 }}>Upgrade to see all {breakdown.categories.length} factors →</Text>
              </Pressable>
            ) : null}
          </Card>
        ) : null}

        {tags.length > 0 ? (
          <Card style={{ marginTop: 16 }}>
            <H3 style={{ marginBottom: 10 }}>Lifestyle &amp; Interests</H3>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {tags.map((t: string) => (
                <View key={t} style={s.tag}><Text style={s.tagText}>{t}</Text></View>
              ))}
            </View>
          </Card>
        ) : null}

        <View style={{ flexDirection: 'row', gap: 10, marginTop: 24, marginBottom: 32, flexWrap: 'wrap' }}>
          <Button label="Pass" variant="outline" onPress={onPass} disabled={busy} style={{ flex: 1, minWidth: 120 }} />
          <Button label="Super" onPress={onSuper} disabled={busy} style={{ flex: 1, minWidth: 120, backgroundColor: '#3B82F6' as any }} />
          <Button label="Message" variant="outline" onPress={onMessage} style={{ flex: 1, minWidth: 120 }} />
          <Button label="Like" onPress={onLike} disabled={busy} style={{ flex: 1, minWidth: 120 }} />
        </View>
      </ScrollView>
    </WebPage>
  );
}

const s = StyleSheet.create({
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 64 },
  heroImg: { aspectRatio: 4 / 3, borderRadius: 16, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  heroImgInner: { width: '100%', height: '100%' },
  thumb: { width: 96, height: 96, borderRadius: 10 },
  matchPill: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, borderWidth: 1 },
  chip: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: C.bg2, borderWidth: 1, borderColor: C.lineLight },
  chipText: { fontSize: 12, fontWeight: '600', color: C.ink2 },
  tag: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: C.primaryLight, borderWidth: 1, borderColor: C.primary },
  tagText: { fontSize: 11, fontWeight: '600', color: C.primaryDark },
  barTrack: { height: 8, backgroundColor: C.bg2, borderRadius: 4, overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: 4 },
});
