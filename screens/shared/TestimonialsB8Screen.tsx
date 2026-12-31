import React from 'react';
import { View, Text, ActivityIndicator, Platform } from 'react-native';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { notify } from '../../components/batch8/b8notify';
import { useAuth } from '../../contexts/AuthContext';
import { getReceivedTestimonials, getTestimonialsWrittenByMe, updateTestimonialStatus } from '../../services/socialProfileService';
import { displayNameOf } from '../../utils/displayName';
import { B8, B8Page, B8Grid, B8Card, B8Button, B8Pill, B8Text, B8Divider, BODY } from '../../components/batch8/b8ui';

type ReceivedItem = { id: string; name: string; when: string; text: string; status: 'pending' | 'approved' | 'hidden' };
type WrittenItem = { id: string; name: string; when: string; text: string };

function timeAgo(iso?: string) {
  if (!iso) return '';
  const d = new Date(iso);
  return isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

/** S13 Testimonials. Shared by web and native. Real testimonials only. */
export default function TestimonialsB8Screen() {
  const navigation = useNavigation<any>();
  const { user } = useAuth() as any;
  const [received, setReceived] = React.useState<ReceivedItem[]>([]);
  const [written, setWritten] = React.useState<WrittenItem[]>([]);
  const [loading, setLoading] = React.useState(true);

  const load = React.useCallback(async () => {
    if (!user?.id) { setLoading(false); return; }
    setLoading(true);
    try {
      const [r, w] = await Promise.all([
        getReceivedTestimonials(user.id).catch(() => []),
        getTestimonialsWrittenByMe(user.id).catch(() => []),
      ]);
      setReceived((r || []).map((t: any): ReceivedItem => ({ id: t.id, name: displayNameOf(t.author, 'Someone'), when: timeAgo(t.created_at), text: t.content || '', status: (t.status as any) || 'pending' })));
      setWritten((w || []).map((t: any): WrittenItem => ({ id: t.id, name: displayNameOf(t.recipient, 'Someone'), when: timeAgo(t.created_at), text: t.content || '' })));
    } finally { setLoading(false); }
  }, [user?.id]);
  useFocusEffect(React.useCallback(() => { load(); }, [load]));

  const setStatus = async (id: string, next: 'approved' | 'hidden') => {
    if (!user) return;
    try {
      await updateTestimonialStatus(id, user.id, next);
      setReceived((prev) => prev.map((t) => (t.id === id ? { ...t, status: next } : t)));
      notify(next === 'approved' ? 'Testimonial approved' : 'Testimonial hidden');
    } catch (e: any) { notify(e?.message || 'Failed to update'); }
  };

  const card = (t: { id: string; name: string; when: string; text: string }, extra?: React.ReactNode, pill?: React.ReactNode) => (
    <View key={t.id}>
      <B8Divider />
      <View style={{ paddingVertical: 10, gap: 6 }} testID={'testimonial-' + t.id}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <Text style={[{ fontSize: 15, fontWeight: '600', color: B8.ink }, BODY]}>{t.name}</Text>
          {pill ?? <Text style={[{ fontSize: 14, color: B8.muted }, BODY]}>{t.when}</Text>}
        </View>
        <Text style={[{ fontSize: 14, lineHeight: 20, color: B8.secondary }, BODY]}>{t.text}</Text>
        {extra}
      </View>
    </View>
  );

  return (
    <B8Page title="Testimonials" testID="testimonials-b8">
      {loading ? <ActivityIndicator color={B8.ink} /> : null}
      <B8Grid>
        <B8Card title={'Received' + (loading ? '' : ' (' + received.length + ')')} testID="testimonials-received">
          {!loading && received.length === 0 ? <B8Text muted testID="testimonials-received-empty">No testimonials yet. Testimonials from roommates and hosts show here.</B8Text> : null}
          {received.map((t) => card(t,
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
              {t.status !== 'approved' ? <B8Button label="Show on profile" onPress={() => setStatus(t.id, 'approved')} /> : null}
              {t.status !== 'hidden' ? <B8Button label="Hide" onPress={() => setStatus(t.id, 'hidden')} /> : null}
            </View>,
            <B8Pill label={t.status === 'approved' ? 'Visible' : t.status === 'hidden' ? 'Hidden' : 'Pending approval'} tone={t.status === 'approved' ? 'ok' : 'neutral'} />,
          ))}
        </B8Card>
        <View style={{ gap: 16 }}>
          <B8Card title={'Written by you' + (loading ? '' : ' (' + written.length + ')')} testID="testimonials-written">
            {!loading && written.length === 0 ? <B8Text muted>You haven't written any testimonials yet.</B8Text> : null}
            {written.map((t) => card(t))}
          </B8Card>
          <B8Card title="Share a testimonial" testID="testimonials-share">
            <B8Text muted>Open a roommate's profile to write a testimonial about living with them.</B8Text>
            <B8Button label="Go to roommates" onPress={() => { try { navigation.navigate((Platform.OS === 'web' ? 'WebRoommates' : 'Roommates') as any); } catch { /* */ } }} testID="testimonials-go-roommates" style={{ marginTop: 10, alignSelf: 'flex-start' }} />
          </B8Card>
        </View>
      </B8Grid>
    </B8Page>
  );
}
