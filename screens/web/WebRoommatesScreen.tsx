import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, Pressable, StyleSheet, useWindowDimensions, Platform, ScrollView } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { C, R, Card, Avatar, Button, Sub, WebPage } from './_shell';
import { notify, readStoredJson, writeStoredJson } from './_actions';

const TAGS = ['Non-smoker', 'Morning person', 'Has a cat', 'Quiet weekends', 'Very clean'];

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
  emoji: string;
  gradient: string;
  avatarGradient: [string, string];
  dealbreaker?: string;
};

const CANDIDATES: Candidate[] = [
  {
    id: 'c1', name: 'Sarah', age: 26, role: 'Software Designer · Brooklyn, NY',
    bio: '"Love dinner parties, morning yoga, and new coffee shops. Looking for clean, chill roommates!"',
    budget: '$1,400-1,800/mo', location: 'Brooklyn, NY', match: 98, emoji: '👩',
    gradient: 'linear-gradient(160deg, #B8B8D1 0%, #8B8FB5 55%, #4A4E7A 100%)',
    avatarGradient: ['#FF6B6B', '#FF8787'],
    dealbreaker: 'They have pets — you said no pets',
  },
  {
    id: 'c2', name: 'Maya', age: 28, role: 'Product Manager · Brooklyn, NY',
    bio: '"Big into cooking, hiking weekends, and quiet weeknights. Need clean roommates who respect space."',
    budget: '$1,600-2,000/mo', location: 'Crown Heights, NY', match: 94, emoji: '🧑',
    gradient: 'linear-gradient(160deg, #FFD9B5 0%, #FFA060 55%, #C75A1A 100%)',
    avatarGradient: ['#4ECDC4', '#44A08D'],
  },
  {
    id: 'c3', name: 'Jordan', age: 25, role: 'Visual Artist · Brooklyn, NY',
    bio: '"Plant lover, vinyl collector, occasional dinner party host. Looking for fun, kind humans."',
    budget: '$1,500-1,900/mo', location: 'Bed-Stuy, NY', match: 91, emoji: '🧑‍🎨',
    gradient: 'linear-gradient(160deg, #B5E8D0 0%, #4ECDB0 55%, #1F7A60 100%)',
    avatarGradient: ['#FFA500', '#FFB84D'],
  },
  {
    id: 'c4', name: 'Alex', age: 27, role: 'Data Scientist · Brooklyn, NY',
    bio: '"WFH most days, gym 4x/week, low-key social. Searching for a tidy, considerate roommate."',
    budget: '$1,800-2,200/mo', location: 'Park Slope, NY', match: 88, emoji: '👨',
    gradient: 'linear-gradient(160deg, #B5C7FF 0%, #5B7FFF 55%, #1F3FA8 100%)',
    avatarGradient: ['#5B7FFF', '#7FA1FF'],
  },
];

type Decision = 'pass' | 'like' | 'super' | 'message';
type HistoryEntry = { id: string; decision: Decision };

const STORAGE_KEY = 'roommates.swipeState.v1';

type StoredState = {
  index: number;
  history: HistoryEntry[];
  liked: string[];
};

const EMPTY_STATE: StoredState = { index: 0, history: [], liked: [] };

function loadState(): StoredState {
  const stored = readStoredJson<StoredState>(STORAGE_KEY, EMPTY_STATE);
  // Defensive: clamp to current candidate set in case CANDIDATES shrinks
  // between sessions, and drop liked ids that no longer exist.
  const validIds = new Set(CANDIDATES.map((c) => c.id));
  return {
    index: Math.min(Math.max(stored.index ?? 0, 0), CANDIDATES.length),
    history: Array.isArray(stored.history)
      ? stored.history.filter((h) => h && validIds.has(h.id))
      : [],
    liked: Array.isArray(stored.liked) ? stored.liked.filter((id) => validIds.has(id)) : [],
  };
}

export default function WebRoommatesScreen() {
  const navigation = useNavigation<any>();
  const { width } = useWindowDimensions();
  const showRail = width >= 1180;
  const go = (k: string, p?: any) => { try { navigation.navigate(k as any, p); } catch { /* no-op */ } };

  const initial = useMemo(() => loadState(), []);
  const [index, setIndex] = useState(initial.index);
  const [history, setHistory] = useState<HistoryEntry[]>(initial.history);
  const [liked, setLiked] = useState<string[]>(initial.liked);

  useEffect(() => {
    writeStoredJson<StoredState>(STORAGE_KEY, { index, history, liked });
  }, [index, history, liked]);

  const current = CANDIDATES[index];
  const remaining = CANDIDATES.length - index;

  const advance = (decision: Decision) => {
    if (!current) return;
    setHistory((h) => [...h, { id: current.id, decision }]);
    if (decision === 'like' || decision === 'super') {
      setLiked((arr) => (arr.includes(current.id) ? arr : [...arr, current.id]));
    }
    setIndex((i) => Math.min(i + 1, CANDIDATES.length));
  };

  const onPass = () => advance('pass');
  const onLike = () => advance('like');
  const onSuper = () => advance('super');
  const onMessage = () => {
    if (!current) return;
    advance('message');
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
  };

  const likedPeople = useMemo(
    () => CANDIDATES.filter((c) => liked.includes(c.id)).slice(0, 4),
    [liked]
  );

  if (!current) {
    return (
      <WebPage>
        <ScrollView style={{ flex: 1, backgroundColor: C.bg2 }} contentContainerStyle={{ padding: 32, alignItems: 'center', justifyContent: 'center', flexGrow: 1 }}>
          <View style={{ alignItems: 'center', maxWidth: 460 }}>
            <Text style={{ fontSize: 48, marginBottom: 12 }}>🎉</Text>
            <Text style={{ fontSize: 22, fontWeight: '800', color: C.ink, marginBottom: 8 }}>You&rsquo;re all caught up</Text>
            <Sub style={{ textAlign: 'center', marginBottom: 20 }}>Check back soon — we add new matches every day.</Sub>
            <Button label="Start over" variant="outline" onPress={() => { setIndex(0); setHistory([]); setLiked([]); }} />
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
              <Sub style={{ marginTop: 4 }}>{remaining} new matches today · Looking in Brooklyn</Sub>
            </View>

            <View style={s.swipe}>
              <View style={[s.photo, Platform.OS === 'web' ? ({ backgroundImage: current.gradient } as any) : { backgroundColor: '#8B8FB5' }]}>
                <Text style={{ fontSize: 140, opacity: 0.9 }}>{current.emoji}</Text>
                {Platform.OS === 'web' ? (
                  <View style={s.photoOverlay} />
                ) : null}
                <Pressable style={s.piBadge} onPress={() => notify(`Pi insights: ${current.match}% lifestyle match, similar budget, overlapping neighborhoods.`)}>
                  <Text style={{ color: '#fff', fontSize: 16, fontWeight: '800', fontStyle: 'italic' }}>π</Text>
                </Pressable>

                <View style={s.cardInfo}>
                  <Text style={s.cardName}>{current.name}, {current.age}</Text>
                  <Text style={s.cardRole}>{current.role}</Text>
                  <Text style={s.cardBio} numberOfLines={2}>{current.bio}</Text>

                  <View style={s.chipRow}>
                    <View style={s.glassChip}>
                      <Text style={s.glassChipText}>$ {current.budget}</Text>
                    </View>
                    <View style={s.glassChip}>
                      <Text style={s.glassChipText}>◎ {current.location}</Text>
                    </View>
                  </View>

                  <View style={s.chipRow}>
                    <View style={s.matchChip}>
                      <Text style={s.matchChipText}>♥ {current.match}% Match</Text>
                    </View>
                    <Pressable style={s.whyChip} onPress={() => notify(`Why this match? Pi compared lifestyle, schedule, and budget overlap with ${current.name}.`)}>
                      <Text style={s.whyChipText}>Why? </Text>
                      <Text style={{ color: '#A855F7', fontSize: 11 }}>π</Text>
                    </Pressable>
                    <Pressable style={s.askChip} onPress={() => notify(`Ask AI about ${current.name} — opening assistant`)}>
                      <Text style={s.askChipText}>π Ask AI</Text>
                    </Pressable>
                  </View>
                </View>
              </View>
            </View>

            <View style={{ flexDirection: 'row', gap: 14, marginTop: 24, justifyContent: 'center' }}>
              <Pressable
                style={[s.action, { borderColor: C.line, opacity: history.length === 0 ? 0.5 : 1 }]}
                disabled={history.length === 0}
                onPress={onUndo}
              >
                <Text style={{ fontSize: 18, color: C.ink2 }}>↶</Text>
              </Pressable>
              <Pressable style={[s.action, s.actionLg, { borderColor: '#FFD4D4', backgroundColor: '#FFF5F5' }]} onPress={onPass}>
                <Text style={{ fontSize: 24, color: '#FF4D4D' }}>✕</Text>
              </Pressable>
              <Pressable style={[s.action, s.actionLg, { backgroundColor: '#3B82F6', borderColor: '#3B82F6' }]} onPress={onSuper}>
                <Text style={{ fontSize: 22, color: '#fff' }}>★</Text>
              </Pressable>
              <Pressable style={[s.action, { borderColor: '#FFD4D4', backgroundColor: '#FFF5F5' }]} onPress={onMessage}>
                <Text style={{ fontSize: 18, color: '#FF6B6B' }}>💬</Text>
              </Pressable>
              <Pressable style={[s.action, { borderColor: '#C4F5DC', backgroundColor: '#F0FBF5' }]} onPress={onLike}>
                <Text style={{ fontSize: 18, color: '#3ECF8E' }}>♥</Text>
              </Pressable>
            </View>

            {current.dealbreaker ? (
              <View style={s.dealbreaker}>
                <Text style={{ color: '#92400E', fontSize: 13 }}>♥ </Text>
                <Text style={{ color: '#92400E', fontSize: 13, fontWeight: '600' }}>{current.dealbreaker}</Text>
              </View>
            ) : null}

            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 16, justifyContent: 'center', maxWidth: 460 }}>
              {TAGS.map((t) => (
                <View key={t} style={s.tag}><Text style={s.tagText}>{t}</Text></View>
              ))}
            </View>
          </View>

          {showRail ? (
            <View style={{ width: 280, gap: 16 }}>
              <Card>
                <Text style={s.miniHead}>TODAY'S STACK</Text>
                <Text style={{ fontSize: 28, fontWeight: '800', color: C.primary }}>{remaining}</Text>
                <Sub style={{ marginBottom: 14 }}>remaining</Sub>
                <View style={{ flexDirection: 'row' }}>
                  {CANDIDATES.slice(index, index + 4).map((p, i) => (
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
                    const label = lastEntry?.decision === 'super'
                      ? 'Super liked'
                      : lastEntry?.decision === 'message'
                        ? 'Messaged'
                        : 'Waiting to hear';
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
                <Text style={{ fontSize: 28, marginBottom: 6 }}>⚡</Text>
                <Text style={{ fontWeight: '800', color: C.primaryDark, marginBottom: 4 }}>Boost Your Profile</Text>
                <Sub style={{ marginBottom: 12 }}>Stand out and get 3x more matches</Sub>
                <Button label="Get Boost" size="sm" full onPress={() => go('Profile', { screen: 'ManageSubscription' })} />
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
    ...(Platform.OS === 'web'
      ? ({ boxShadow: '0 20px 50px rgba(15, 23, 42, 0.18)' } as any)
      : {}),
  },
  photo: {
    aspectRatio: 0.72,
    alignItems: 'center', justifyContent: 'center', position: 'relative' as any,
  },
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
  whyChip: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999,
    backgroundColor: 'rgba(139, 92, 246, 0.22)',
    borderWidth: 1, borderColor: 'rgba(139, 92, 246, 0.55)',
  },
  whyChipText: { color: '#C4B5FD', fontSize: 12, fontWeight: '700' },
  askChip: {
    paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999,
    backgroundColor: 'rgba(255, 77, 109, 0.18)',
    borderWidth: 1, borderColor: 'rgba(255, 77, 109, 0.5)',
  },
  askChipText: { color: '#FF8FA3', fontSize: 12, fontWeight: '700' },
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
  boostCard: { padding: 18, borderRadius: 14, backgroundColor: C.primaryLight, borderWidth: 1, borderColor: C.primary },
});
