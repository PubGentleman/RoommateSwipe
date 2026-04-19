import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, Pressable, StyleSheet, useWindowDimensions, Platform, ScrollView, Image, ActivityIndicator } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { C, R, Card, Avatar, Button, Sub, WebPage } from './_shell';
import { notify } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import { getSwipeDeck, sendLike, sendPass } from '../../services/discoverService';
import { sendSuperInterest } from '../../services/superInterestService';

const GRADIENT_OVERLAY = 'linear-gradient(180deg, rgba(0,0,0,0) 35%, rgba(0,0,0,0.45) 60%, rgba(0,0,0,0.92) 100%)';

type Candidate = {
  id: string;
  name: string;
  age: number;
  role: string;
  bio: string;
  budget: string;
  location: string;
  match: number;
  photo?: string;
  gradient: string;
  avatarGradient: [string, string];
  tags: string[];
  dealbreaker?: string;
};

const PALETTE_GRADS: string[] = [
  'linear-gradient(160deg, #B8B8D1 0%, #8B8FB5 55%, #4A4E7A 100%)',
  'linear-gradient(160deg, #FFD9B5 0%, #FFA060 55%, #C75A1A 100%)',
  'linear-gradient(160deg, #B5E8D0 0%, #4ECDB0 55%, #1F7A60 100%)',
  'linear-gradient(160deg, #B5C7FF 0%, #5B7FFF 55%, #1F3FA8 100%)',
  'linear-gradient(160deg, #FFD4D4 0%, #FF8A8A 55%, #C73838 100%)',
  'linear-gradient(160deg, #E0CFFF 0%, #A855F7 55%, #6B21A8 100%)',
];
const AVATAR_PALETTE: [string, string][] = [
  ['#FF6B6B', '#FF8787'], ['#4ECDC4', '#44A08D'], ['#FFA500', '#FFB84D'],
  ['#5B7FFF', '#7FA1FF'], ['#A855F7', '#C084FC'], ['#3ECF8E', '#5BD9A6'],
];
function pick<T>(arr: T[], seed: string): T {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return arr[h % arr.length];
}

function mapToCandidate(p: any): Candidate {
  const profile = p.profile || {};
  const name = (p.full_name || p.name || 'Roommate').split(' ')[0];
  const age = p.age || profile.age || 0;
  const occ = p.occupation || profile.occupation || '';
  const city = p.city || profile.city || '';
  const role = [occ, city].filter(Boolean).join(' · ') || 'Roommate';
  const bio = profile.about_me || profile.bio || '';
  const min = profile.budget_min, max = profile.budget_max;
  const budget = min && max ? `$${min}-${max}/mo` : max ? `Up to $${max}/mo` : 'Budget flexible';
  const photos: string[] = profile.photos || p.photos || [];
  const first = photos[0] as any;
  const photo = typeof first === 'string' ? first : first?.uri;
  const tags = (profile.lifestyle_tags || profile.interests || []).slice(0, 5);
  return {
    id: p.id,
    name,
    age,
    role,
    bio: bio ? `"${bio}"` : '',
    budget,
    location: city,
    match: Math.round(p.compatibility_score || profile.compatibility_score || 0),
    photo,
    gradient: pick(PALETTE_GRADS, p.id),
    avatarGradient: pick(AVATAR_PALETTE, p.id),
    tags,
  };
}

type Decision = 'pass' | 'like' | 'super' | 'message';
type HistoryEntry = { id: string; decision: Decision };

export default function WebRoommatesScreen() {
  const navigation = useNavigation<any>();
  const { user } = useAuth();
  const { width } = useWindowDimensions();
  const showRail = width >= 1180;

  const [deck, setDeck] = useState<Candidate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [index, setIndex] = useState(0);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [liked, setLiked] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);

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
      setDeck((data || []).map(mapToCandidate));
      setIndex(0);
      setHistory([]);
    } catch (e: any) {
      setError(e?.message || 'Could not load matches');
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => { load(); }, [load]);

  const current = deck[index];
  const remaining = Math.max(deck.length - index, 0);

  const advance = async (decision: Decision) => {
    if (!current || submitting || !user) return;
    setSubmitting(true);
    try {
      if (decision === 'pass') {
        await sendPass(user.id, current.id, current.match);
      } else if (decision === 'like') {
        await sendLike(user.id, current.id, current.match);
      } else if (decision === 'super') {
        try { await sendSuperInterest(user.id, current.id); }
        catch (e: any) { notify(e?.message || 'Out of super interests'); }
      }
      setHistory((h) => [...h, { id: current.id, decision }]);
      if (decision === 'like' || decision === 'super') {
        setLiked((arr) => (arr.includes(current.id) ? arr : [...arr, current.id]));
      }
      setIndex((i) => i + 1);
    } catch (e: any) {
      notify(e?.message || 'Something went wrong');
    } finally {
      setSubmitting(false);
    }
  };

  const onPass = () => advance('pass');
  const onLike = () => advance('like');
  const onSuper = () => advance('super');
  const onMessage = () => {
    if (!current) return;
    advance('like');
    try { navigation.navigate('WebMessages' as any); } catch { /* no-op */ }
  };
  const onUndo = () => {
    if (history.length === 0) return;
    const last = history[history.length - 1];
    setHistory((h) => h.slice(0, -1));
    if (last.decision === 'like' || last.decision === 'super') {
      setLiked((arr) => arr.filter((id) => id !== last.id));
    }
    setIndex((i) => Math.max(i - 1, 0));
    notify('Undo applied locally');
  };

  const likedPeople = useMemo(
    () => deck.filter((c) => liked.includes(c.id)).slice(-4),
    [deck, liked]
  );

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

  if (!current) {
    return (
      <WebPage>
        <ScrollView style={{ flex: 1, backgroundColor: C.bg2 }} contentContainerStyle={{ padding: 32, alignItems: 'center', justifyContent: 'center', flexGrow: 1 }}>
          <View style={{ alignItems: 'center', maxWidth: 460 }}>
            <Feather name="check-circle" size={48} color={C.success} />
            <Text style={{ fontSize: 22, fontWeight: '800', color: C.ink, marginTop: 16, marginBottom: 8 }}>You&rsquo;re all caught up</Text>
            <Sub style={{ textAlign: 'center', marginBottom: 20 }}>
              {deck.length === 0
                ? 'No matches yet — adjust your preferences or check back soon.'
                : 'You\'ve gone through everyone in your deck. We\'ll add new matches every day.'}
            </Sub>
            <Button label="Refresh deck" onPress={load} />
          </View>
        </ScrollView>
      </WebPage>
    );
  }

  return (
    <WebPage>
      <ScrollView style={{ flex: 1, backgroundColor: C.bg2 }} contentContainerStyle={{ padding: 32 }}>
        <View style={[s.layout, !showRail && { flexDirection: 'column' }]}>
          <View style={{ flex: 1, alignItems: 'center' }}>
            <View style={{ width: '100%' as any, marginBottom: 24 }}>
              <Text style={{ fontSize: 26, fontWeight: '800', color: C.ink, letterSpacing: -0.5 }}>Find roommates</Text>
              <Sub style={{ marginTop: 4 }}>{remaining} {remaining === 1 ? 'match' : 'matches'} in your deck</Sub>
            </View>

            <View style={s.swipe}>
              <View style={[s.photo, Platform.OS === 'web' ? ({ backgroundImage: current.gradient } as any) : { backgroundColor: '#8B8FB5' }]}>
                {current.photo ? (
                  <Image source={{ uri: current.photo }} style={s.photoImg} resizeMode="cover" />
                ) : (
                  <Feather name="user" size={120} color="rgba(255,255,255,0.85)" />
                )}
                {Platform.OS === 'web' ? <View style={s.photoOverlay} /> : null}
                <Pressable style={s.piBadge} onPress={() => notify(`Pi: ${current.match}% match based on lifestyle, schedule, and budget overlap.`)}>
                  <Text style={{ color: '#fff', fontSize: 16, fontWeight: '800', fontStyle: 'italic' }}>π</Text>
                </Pressable>

                <View style={s.cardInfo}>
                  <Text style={s.cardName}>{current.name}{current.age ? `, ${current.age}` : ''}</Text>
                  <Text style={s.cardRole}>{current.role}</Text>
                  {current.bio ? <Text style={s.cardBio} numberOfLines={2}>{current.bio}</Text> : null}

                  <View style={s.chipRow}>
                    <View style={s.glassChip}><Text style={s.glassChipText}>{current.budget}</Text></View>
                    {current.location ? <View style={s.glassChip}><Text style={s.glassChipText}>{current.location}</Text></View> : null}
                  </View>

                  {current.match > 0 ? (
                    <View style={s.chipRow}>
                      <View style={s.matchChip}><Text style={s.matchChipText}>♥ {current.match}% Match</Text></View>
                    </View>
                  ) : null}
                </View>
              </View>
            </View>

            <View style={{ flexDirection: 'row', gap: 14, marginTop: 24, justifyContent: 'center' }}>
              <Pressable
                style={[s.action, { borderColor: C.line, opacity: history.length === 0 || submitting ? 0.5 : 1 }]}
                disabled={history.length === 0 || submitting}
                onPress={onUndo}
              >
                <Feather name="rotate-ccw" size={18} color={C.ink2} />
              </Pressable>
              <Pressable disabled={submitting} style={[s.action, s.actionLg, { borderColor: '#FFD4D4', backgroundColor: '#FFF5F5', opacity: submitting ? 0.6 : 1 }]} onPress={onPass}>
                <Feather name="x" size={24} color="#FF4D4D" />
              </Pressable>
              <Pressable disabled={submitting} style={[s.action, s.actionLg, { backgroundColor: '#3B82F6', borderColor: '#3B82F6', opacity: submitting ? 0.6 : 1 }]} onPress={onSuper}>
                <Feather name="star" size={22} color="#fff" />
              </Pressable>
              <Pressable disabled={submitting} style={[s.action, { borderColor: '#FFD4D4', backgroundColor: '#FFF5F5', opacity: submitting ? 0.6 : 1 }]} onPress={onMessage}>
                <Feather name="message-circle" size={18} color="#FF6B6B" />
              </Pressable>
              <Pressable disabled={submitting} style={[s.action, { borderColor: '#C4F5DC', backgroundColor: '#F0FBF5', opacity: submitting ? 0.6 : 1 }]} onPress={onLike}>
                <Feather name="heart" size={18} color="#3ECF8E" />
              </Pressable>
            </View>

            {current.dealbreaker ? (
              <View style={s.dealbreaker}>
                <Feather name="alert-triangle" size={14} color="#92400E" />
                <Text style={{ color: '#92400E', fontSize: 13, fontWeight: '600', marginLeft: 6 }}>{current.dealbreaker}</Text>
              </View>
            ) : null}

            {current.tags.length > 0 ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 16, justifyContent: 'center', maxWidth: 460 }}>
                {current.tags.map((t) => (
                  <View key={t} style={s.tag}><Text style={s.tagText}>{t}</Text></View>
                ))}
              </View>
            ) : null}
          </View>

          {showRail ? (
            <View style={{ width: 280, gap: 16 }}>
              <Card>
                <Text style={s.miniHead}>TODAY'S STACK</Text>
                <Text style={{ fontSize: 28, fontWeight: '800', color: C.primary }}>{remaining}</Text>
                <Sub style={{ marginBottom: 14 }}>remaining</Sub>
                <View style={{ flexDirection: 'row' }}>
                  {deck.slice(index, index + 4).map((p, i) => (
                    <Avatar
                      key={p.id}
                      initials={p.name[0]}
                      size={32}
                      gradient={p.avatarGradient}
                      style={{ marginLeft: i === 0 ? 0 : -8, borderWidth: 2, borderColor: '#fff' }}
                    />
                  ))}
                  {remaining > 4 ? (
                    <View style={[s.plus, { marginLeft: -8 }]}>
                      <Text style={{ color: '#fff', fontSize: 11, fontWeight: '700' }}>+{remaining - 4}</Text>
                    </View>
                  ) : null}
                </View>
              </Card>

              <Card>
                <Text style={s.miniHead}>YOU LIKED</Text>
                {likedPeople.length === 0 ? (
                  <Sub>Like someone to see them here.</Sub>
                ) : (
                  likedPeople.map((u) => {
                    const lastEntry = [...history].reverse().find((h) => h.id === u.id);
                    const label = lastEntry?.decision === 'super' ? 'Super liked' : 'Waiting to hear';
                    return (
                      <View key={u.id} style={{ flexDirection: 'row', gap: 10, alignItems: 'center', marginBottom: 12 }}>
                        <Avatar initials={u.name[0]} size={32} gradient={u.avatarGradient} />
                        <View>
                          <Text style={{ fontSize: 13, fontWeight: '700', color: C.ink }}>{u.name}</Text>
                          <Text style={{ fontSize: 12, color: C.ink3 }}>{label}</Text>
                        </View>
                      </View>
                    );
                  })
                )}
              </Card>

              <View style={s.boostCard}>
                <Feather name="zap" size={24} color={C.primaryDark} />
                <Text style={{ fontWeight: '800', color: C.primaryDark, marginTop: 6, marginBottom: 4 }}>Boost Your Profile</Text>
                <Sub style={{ marginBottom: 12 }}>Stand out and get 3x more matches</Sub>
                <Button label="Get Boost" size="sm" full onPress={() => { try { navigation.navigate('WebPlans' as any); } catch {} }} />
              </View>
            </View>
          ) : null}
        </View>
      </ScrollView>
    </WebPage>
  );
}

const s = StyleSheet.create({
  layout: { flexDirection: 'row', gap: 32, alignItems: 'flex-start' },
  swipe: {
    width: '100%' as any, maxWidth: 460, borderRadius: 24, overflow: 'hidden',
    ...(Platform.OS === 'web' ? ({ boxShadow: '0 20px 50px rgba(15, 23, 42, 0.18)' } as any) : {}),
  },
  photo: { aspectRatio: 0.72, alignItems: 'center', justifyContent: 'center', position: 'relative' as any },
  photoImg: { position: 'absolute' as any, top: 0, left: 0, right: 0, bottom: 0, width: '100%', height: '100%' },
  photoOverlay: {
    position: 'absolute' as any, top: 0, left: 0, right: 0, bottom: 0,
    ...(Platform.OS === 'web' ? ({ backgroundImage: GRADIENT_OVERLAY } as any) : {}),
  },
  piBadge: {
    position: 'absolute' as any, top: 16, left: 16,
    width: 36, height: 36, borderRadius: 18,
    backgroundColor: 'rgba(15,23,42,0.55)',
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.18)',
  },
  cardInfo: {
    position: 'absolute' as any, left: 0, right: 0, bottom: 0,
    paddingHorizontal: 22, paddingBottom: 22, paddingTop: 30,
  },
  cardName: { color: '#fff', fontSize: 28, fontWeight: '800', letterSpacing: -0.5 },
  cardRole: { color: 'rgba(255,255,255,0.85)', fontSize: 14, fontWeight: '600', marginTop: 2 },
  cardBio: { color: 'rgba(255,255,255,0.92)', fontSize: 14, lineHeight: 20, marginTop: 10 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  glassChip: {
    paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.18)',
  },
  glassChipText: { color: '#fff', fontSize: 12, fontWeight: '600' },
  matchChip: {
    paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999,
    backgroundColor: 'rgba(255, 77, 109, 0.22)',
    borderWidth: 1, borderColor: 'rgba(255, 77, 109, 0.55)',
  },
  matchChipText: { color: '#FF6B7E', fontSize: 12, fontWeight: '700' },
  dealbreaker: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    marginTop: 16, paddingHorizontal: 14, paddingVertical: 10,
    borderRadius: 12, backgroundColor: '#FEF3C7', borderWidth: 1, borderColor: '#FCD34D',
    maxWidth: 460, alignSelf: 'center',
  },
  tag: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: C.primaryLight, borderWidth: 1, borderColor: C.primary },
  tagText: { fontSize: 11, fontWeight: '600', color: C.primaryDark },
  action: { width: 52, height: 52, borderRadius: 26, borderWidth: 2, alignItems: 'center', justifyContent: 'center', backgroundColor: C.bg },
  actionLg: { width: 60, height: 60, borderRadius: 30 },
  miniHead: { fontSize: 11, fontWeight: '700', color: C.ink3, letterSpacing: 1, marginBottom: 10 },
  plus: { width: 32, height: 32, borderRadius: 16, backgroundColor: C.ink, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#fff' },
  boostCard: { padding: 18, borderRadius: 14, backgroundColor: C.primaryLight, borderWidth: 1, borderColor: C.primary, alignItems: 'flex-start' },
});
