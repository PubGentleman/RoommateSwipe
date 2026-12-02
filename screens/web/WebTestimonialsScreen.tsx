import React from 'react';
import { View, Text, ScrollView, StyleSheet, Pressable, ActivityIndicator } from 'react-native';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { C, R, Card, Badge, Button, Avatar, H2, Sub, WebPage } from './_shell';
import { notify } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import {
  getReceivedTestimonials,
  getTestimonialsWrittenByMe,
  updateTestimonialStatus,
} from '../../services/socialProfileService';
import { displayNameOf } from '../../utils/displayName';

type Tab = 'received' | 'written';

type ReceivedItem = {
  id: string;
  name: string;
  initials: string;
  when: string;
  text: string;
  status: 'approved' | 'pending' | 'hidden';
};

type WrittenItem = {
  id: string;
  name: string;
  initials: string;
  when: string;
  text: string;
};

function initialsOf(name: string): string {
  return (name || '?')
    .split(/\s+/)
    .map((p) => p[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase();
}

function timeAgo(iso?: string): string {
  if (!iso) return '';
  const ms = Date.now() - new Date(iso).getTime();
  const d = Math.round(ms / 86400000);
  if (d <= 0) return 'Today';
  if (d === 1) return 'Yesterday';
  if (d < 7) return `${d}d ago`;
  if (d < 30) return `${Math.round(d / 7)}w ago`;
  if (d < 365) return `${Math.round(d / 30)}mo ago`;
  return `${Math.round(d / 365)}y ago`;
}

export default function WebTestimonialsScreen() {
  const navigation = useNavigation<any>();
  const { user } = useAuth();
  const [tab, setTab] = React.useState<Tab>('received');
  const [received, setReceived] = React.useState<ReceivedItem[]>([]);
  const [written, setWritten] = React.useState<WrittenItem[]>([]);
  const [loading, setLoading] = React.useState(true);

  const load = React.useCallback(async () => {
    if (!user?.id) { setLoading(false); return; }
    setLoading(true);
    try {
      const withTimeout = <T,>(p: Promise<T>, ms = 10000): Promise<T> =>
        Promise.race([
          p,
          new Promise<T>((_, reject) => setTimeout(() => reject(new Error('Request timed out')), ms)),
        ]);
      const [r, w] = await Promise.all([
        withTimeout(getReceivedTestimonials(user.id)).catch((e) => { console.warn('[WebTestimonials] received', e); return []; }),
        withTimeout(getTestimonialsWrittenByMe(user.id)).catch((e) => { console.warn('[WebTestimonials] written', e); return []; }),
      ]);
      setReceived(
        (r || []).map((t: any): ReceivedItem => {
          const name = displayNameOf(t.author, 'Someone');
          return {
            id: t.id,
            name,
            initials: initialsOf(name),
            when: timeAgo(t.created_at),
            text: t.content || '',
            status: (t.status as ReceivedItem['status']) || 'pending',
          };
        }),
      );
      setWritten(
        (w || []).map((t: any): WrittenItem => {
          const name = displayNameOf(t.recipient, 'Someone');
          return {
            id: t.id,
            name,
            initials: initialsOf(name),
            when: timeAgo(t.created_at),
            text: t.content || '',
          };
        }),
      );
    } catch (err) {
      console.warn('[WebTestimonials] load failed', err);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useFocusEffect(React.useCallback(() => { load(); }, [load]));

  const setStatus = async (id: string, next: 'approved' | 'hidden') => {
    if (!user) return;
    try {
      await updateTestimonialStatus(id, user.id, next);
      setReceived((prev) => prev.map((t) => (t.id === id ? { ...t, status: next } : t)));
      notify(next === 'approved' ? 'Testimonial approved' : 'Testimonial hidden');
    } catch (e: any) {
      notify(e?.message || 'Failed to update');
    }
  };

  const visibleCount = received.filter((t) => t.status === 'approved').length;
  const pendingCount = received.filter((t) => t.status === 'pending').length;

  return (
    <WebPage>
      <ScrollView style={{ flex: 1, backgroundColor: C.bg2 }} contentContainerStyle={{ padding: 32, maxWidth: 880, alignSelf: 'center', width: '100%' }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 18 }}>
          <View>
            <H2>Testimonials</H2>
            <Sub style={{ marginTop: 6 }}>Roommate references that boost your trust score</Sub>
          </View>
          <Button label="+  Write testimonial" onPress={() => { try { navigation.navigate('WebRoommates' as any); notify('Open a roommate profile to write a testimonial'); } catch { /* no-op */ } }} />
        </View>

        <View style={s.statRow}>
          <Stat label="Received" value={String(received.length)} />
          <Stat label="Visible" value={String(visibleCount)} />
          <Stat label="Pending approval" value={String(pendingCount)} tone={C.warning} />
          <Stat label="Written by you" value={String(written.length)} />
        </View>

        <View style={s.tabs}>
          {(['received', 'written'] as Tab[]).map((t) => (
            <Pressable key={t} onPress={() => setTab(t)} style={[s.tab, tab === t && s.tabActive]}>
              <Text style={[s.tabText, tab === t && s.tabTextActive]}>{t === 'received' ? 'Received' : 'Written'}</Text>
            </Pressable>
          ))}
        </View>

        {loading ? (
          <View style={{ padding: 40, alignItems: 'center' }}>
            <ActivityIndicator color={C.primary} />
          </View>
        ) : tab === 'received' ? (
          received.length === 0 ? (
            <Card>
              <View style={{ alignItems: 'center', paddingVertical: 32 }}>
                <Text style={{ fontWeight: '700', color: C.ink }}>No testimonials yet</Text>
                <Sub style={{ marginTop: 4 }}>Ask past roommates to vouch for you</Sub>
              </View>
            </Card>
          ) : (
            <View style={{ gap: 14 }}>
              {received.map((r) => (
                <Card key={r.id}>
                  <View style={{ flexDirection: 'row', gap: 12 }}>
                    <Avatar initials={r.initials} size={48} />
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        <Text style={{ fontWeight: '700', color: C.ink }}>{r.name}</Text>
                        <Sub style={{ fontSize: 12 }}>· {r.when}</Sub>
                        {r.status === 'pending' ? <Badge variant="warning">Pending</Badge> : r.status === 'hidden' ? <Badge variant="neutral">Hidden</Badge> : <Badge variant="success">Visible</Badge>}
                      </View>
                      <Sub style={{ marginTop: 8, lineHeight: 21, color: C.ink2 }}>{r.text}</Sub>
                      <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
                        {r.status === 'pending' ? (
                          <>
                            <Button label="Approve" size="sm" onPress={() => setStatus(r.id, 'approved')} />
                            <Button label="Hide" size="sm" variant="outline" onPress={() => setStatus(r.id, 'hidden')} />
                          </>
                        ) : r.status === 'approved' ? (
                          <Button label="Hide from profile" size="sm" variant="outline" onPress={() => setStatus(r.id, 'hidden')} />
                        ) : (
                          <Button label="Show on profile" size="sm" variant="outline" onPress={() => setStatus(r.id, 'approved')} />
                        )}
                      </View>
                    </View>
                  </View>
                </Card>
              ))}
            </View>
          )
        ) : written.length === 0 ? (
          <Card>
            <View style={{ alignItems: 'center', paddingVertical: 32 }}>
              <Text style={{ fontWeight: '700', color: C.ink }}>You haven't written any yet</Text>
              <Sub style={{ marginTop: 4 }}>Write one for a past roommate to encourage a return reference</Sub>
            </View>
          </Card>
        ) : (
          <View style={{ gap: 14 }}>
            {written.map((w) => (
              <Card key={w.id}>
                <View style={{ flexDirection: 'row', gap: 12 }}>
                  <Avatar initials={w.initials} size={48} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontWeight: '700', color: C.ink }}>For {w.name} <Text style={{ color: C.ink4, fontWeight: '500', fontSize: 13 }}>· {w.when}</Text></Text>
                    <Sub style={{ marginTop: 8, lineHeight: 21, color: C.ink2 }}>{w.text}</Sub>
                  </View>
                </View>
              </Card>
            ))}
          </View>
        )}
      </ScrollView>
    </WebPage>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <View style={s.stat}>
      <Text style={{ fontSize: 22, fontWeight: '800', color: tone ?? C.ink }}>{value}</Text>
      <Sub style={{ fontSize: 12, marginTop: 2 }}>{label}</Sub>
    </View>
  );
}

const s = StyleSheet.create({
  statRow: { flexDirection: 'row', gap: 12, marginBottom: 18, flexWrap: 'wrap' },
  stat: { flex: 1, minWidth: 140, backgroundColor: C.bg, padding: 14, borderRadius: R.md, borderWidth: 1, borderColor: C.line },
  tabs: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: C.line, marginBottom: 18, gap: 24 },
  tab: { paddingVertical: 12, borderBottomWidth: 2, borderBottomColor: 'transparent' },
  tabActive: { borderBottomColor: C.primary },
  tabText: { color: C.ink3, fontWeight: '600' },
  tabTextActive: { color: C.primary },
});
