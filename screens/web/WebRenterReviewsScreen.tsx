import React from 'react';
import { View, Text, ScrollView, StyleSheet, Pressable, ActivityIndicator, TextInput } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { C, R, Card, Button, Avatar, H2, Sub, WebPage } from './_shell';
import { notify } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import {
  getRenterReviews,
  submitRenterReply,
  reportReview,
  RenterReview,
  ReviewSummary,
} from '../../services/reviewService';

type Tab = 'received' | 'written';

function initialsOf(name: string | null | undefined): string {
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

export default function WebRenterReviewsScreen() {
  const { user } = useAuth();
  const [tab, setTab] = React.useState<Tab>('received');
  const [reviews, setReviews] = React.useState<RenterReview[]>([]);
  const [summary, setSummary] = React.useState<ReviewSummary>({ averageRating: null, reviewCount: 0, starBreakdown: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } });
  const [loading, setLoading] = React.useState(true);
  const [replying, setReplying] = React.useState<string | null>(null);
  const [replyText, setReplyText] = React.useState('');

  const load = React.useCallback(async () => {
    if (!user) { setLoading(false); return; }
    setLoading(true);
    try {
      const r = await getRenterReviews(user.id);
      setReviews(r.reviews);
      setSummary(r.summary);
    } catch (err) {
      console.warn('[WebRenterReviews] load failed', err);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useFocusEffect(React.useCallback(() => { load(); }, [load]));

  const onReply = async (reviewId: string) => {
    if (!user || !replyText.trim()) return;
    try {
      const res = await submitRenterReply(reviewId, user.id, replyText.trim());
      if (res.success) {
        setReplying(null);
        setReplyText('');
        notify('Reply posted');
        load();
      } else {
        notify(res.error || 'Failed to post reply');
      }
    } catch (e: any) {
      notify(e?.message || 'Failed to post reply');
    }
  };

  const onReport = async (reviewId: string) => {
    if (!user) return;
    try {
      const res = await reportReview(reviewId, 'renter', user.id, 'Reported from web');
      if (res?.success !== false) notify('Thanks — review reported');
      else notify(res.error || 'Failed to report');
    } catch (e: any) {
      notify(e?.message || 'Failed to report');
    }
  };

  const avg = summary.averageRating ?? 0;
  const totalCount = summary.reviewCount;
  const maxBreakdown = Math.max(1, ...Object.values(summary.starBreakdown));

  return (
    <WebPage>
      <ScrollView style={{ flex: 1, backgroundColor: C.bg2 }} contentContainerStyle={{ padding: 32, maxWidth: 980, alignSelf: 'center', width: '100%' }}>
        <H2>Renter reviews</H2>
        <Sub style={{ marginTop: 6, marginBottom: 20 }}>How past hosts have rated you as a renter</Sub>

        <View style={s.summary}>
          <View style={{ flex: 1, alignItems: 'center' }}>
            <Text style={{ fontSize: 38, fontWeight: '800', color: C.ink }}>{avg ? avg.toFixed(1) : '—'}</Text>
            <Stars value={Math.round(avg)} />
            <Sub style={{ fontSize: 12, marginTop: 4 }}>
              {totalCount > 0 ? `Avg rating · ${totalCount} review${totalCount === 1 ? '' : 's'}` : 'No reviews yet'}
            </Sub>
          </View>
          <View style={{ flex: 2, gap: 6 }}>
            {[5, 4, 3, 2, 1].map((n) => {
              const count = summary.starBreakdown[n] || 0;
              const pct = totalCount > 0 ? Math.round((count / maxBreakdown) * 100) : 0;
              return (
                <View key={n} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Text style={{ width: 16, fontSize: 12, color: C.ink3 }}>{n}★</Text>
                  <View style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: C.bg3 }}>
                    <View style={{ height: '100%', borderRadius: 3, backgroundColor: C.warning, width: `${pct}%` as any }} />
                  </View>
                  <Text style={{ width: 24, fontSize: 12, color: C.ink3, textAlign: 'right' }}>{count}</Text>
                </View>
              );
            })}
          </View>
        </View>

        <View style={s.tabs}>
          {([
            { k: 'received' as Tab, label: `Received · ${reviews.length}` },
            { k: 'written' as Tab, label: 'Written by you' },
          ]).map((t) => (
            <Pressable key={t.k} onPress={() => setTab(t.k)} style={[s.tab, tab === t.k && s.tabActive]}>
              <Text style={[s.tabText, tab === t.k && s.tabTextActive]}>{t.label}</Text>
            </Pressable>
          ))}
        </View>

        {loading ? (
          <View style={{ padding: 40, alignItems: 'center' }}><ActivityIndicator color={C.primary} /></View>
        ) : tab === 'received' ? (
          reviews.length === 0 ? (
            <Card>
              <View style={{ alignItems: 'center', paddingVertical: 32 }}>
                <Feather name="star" size={32} color={C.ink4} />
                <Text style={{ marginTop: 10, fontWeight: '700', color: C.ink }}>No reviews yet</Text>
                <Sub style={{ marginTop: 4 }}>After your first stay, your host can review you here.</Sub>
              </View>
            </Card>
          ) : (
            <View style={{ gap: 14 }}>
              {reviews.map((r) => (
                <Card key={r.id}>
                  <View style={{ flexDirection: 'row', gap: 12 }}>
                    <Avatar initials={initialsOf(r.reviewer_name)} size={48} />
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontWeight: '700', color: C.ink }}>{r.reviewer_name || 'Verified host'}</Text>
                      <Sub style={{ fontSize: 12 }}>{timeAgo(r.created_at)}</Sub>
                      <View style={{ marginTop: 6 }}><Stars value={r.rating} /></View>
                      {r.review_text ? (
                        <Sub style={{ marginTop: 12, color: C.ink2, lineHeight: 21 }}>{r.review_text}</Sub>
                      ) : null}
                      {r.tags && r.tags.length > 0 ? (
                        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
                          {r.tags.map((t: string) => (
                            <View key={t} style={s.tag}>
                              <Text style={{ fontSize: 11, color: C.ink2, fontWeight: '600' }}>{t}</Text>
                            </View>
                          ))}
                        </View>
                      ) : null}
                      {r.renter_reply ? (
                        <View style={s.replyBox}>
                          <Text style={{ fontWeight: '700', color: C.ink, fontSize: 12 }}>Your reply</Text>
                          <Sub style={{ marginTop: 4, color: C.ink2 }}>{r.renter_reply}</Sub>
                        </View>
                      ) : null}
                      <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
                        {!r.renter_reply ? (
                          <Button label="Reply" size="sm" variant="outline" onPress={() => { setReplying(r.id); setReplyText(''); }} />
                        ) : null}
                        <Button label="Report" size="sm" variant="ghost" onPress={() => onReport(r.id)} />
                      </View>
                      {replying === r.id ? (
                        <View style={{ marginTop: 10, gap: 8 }}>
                          <ReplyInput value={replyText} onChange={setReplyText} />
                          <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'flex-end' }}>
                            <Button label="Cancel" size="sm" variant="outline" onPress={() => { setReplying(null); setReplyText(''); }} />
                            <Button label="Submit reply" size="sm" onPress={() => onReply(r.id)} />
                          </View>
                        </View>
                      ) : null}
                    </View>
                  </View>
                </Card>
              ))}
            </View>
          )
        ) : (
          <Card>
            <View style={{ alignItems: 'center', paddingVertical: 32 }}>
              <Feather name="edit-3" size={32} color={C.ink4} />
              <Text style={{ marginTop: 10, fontWeight: '700', color: C.ink }}>Reviews of hosts go in the mobile app</Text>
              <Sub style={{ marginTop: 4 }}>You can review the hosts you've stayed with from your bookings.</Sub>
            </View>
          </Card>
        )}
      </ScrollView>
    </WebPage>
  );
}

function ReplyInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <TextInput
      value={value}
      onChangeText={onChange}
      multiline
      placeholder="Write a thoughtful reply…"
      placeholderTextColor={C.ink4}
      style={s.input}
    />
  );
}

function Stars({ value, size = 16 }: { value: number; size?: number }) {
  return (
    <View style={{ flexDirection: 'row', gap: 2 }}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Feather key={n} name="star" size={size} color={n <= value ? C.warning : C.bg3} />
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  summary: { flexDirection: 'row', alignItems: 'center', gap: 24, padding: 22, backgroundColor: C.bg, borderRadius: R.lg, borderWidth: 1, borderColor: C.line, marginBottom: 18 },
  tabs: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: C.line, marginBottom: 18, gap: 24 },
  tab: { paddingVertical: 12, borderBottomWidth: 2, borderBottomColor: 'transparent' },
  tabActive: { borderBottomColor: C.primary },
  tabText: { color: C.ink3, fontWeight: '600' },
  tabTextActive: { color: C.primary },
  tag: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: C.bg2, borderWidth: 1, borderColor: C.line },
  replyBox: { marginTop: 12, padding: 12, borderRadius: R.md, backgroundColor: C.bg2, borderLeftWidth: 3, borderLeftColor: C.primary },
  input: { paddingHorizontal: 14, paddingVertical: 12, borderRadius: 10, borderWidth: 1, borderColor: C.line, backgroundColor: '#fff', fontSize: 14, color: C.ink, minHeight: 90, textAlignVertical: 'top' as any, ...(({ outlineStyle: 'none' } as any)) },
});
