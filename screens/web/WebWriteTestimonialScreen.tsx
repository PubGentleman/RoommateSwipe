import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, ScrollView, TextInput, Pressable, StyleSheet, ActivityIndicator } from 'react-native';
import { useNavigation, useRoute, useFocusEffect } from '@react-navigation/native';
import { C, Card, Avatar, Badge, Button, H2, Sub, WebPage } from './_shell';
import { notify } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import { supabase } from '../../lib/supabase';
import { writeTestimonial, canWriteTestimonial } from '../../services/socialProfileService';
import { displayNameOf } from '../../utils/displayName';

const TAGS = ['Clean', 'Quiet', 'Communicative', 'Friendly', 'Respectful', 'On time'];

const RELATIONSHIPS: { v: string; label: string }[] = [
  { v: 'roommate', label: 'Lived together' },
  { v: 'co_signer', label: 'Co-signer / guarantor' },
  { v: 'friend', label: 'Friend' },
  { v: 'colleague', label: 'Colleague' },
];

function initialsOf(name?: string | null) {
  if (!name) return '?';
  return name.trim().split(/\s+/).slice(0, 2).map(p => p[0]?.toUpperCase() || '').join('') || '?';
}

export default function WebWriteTestimonialScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { user } = useAuth();
  const recipientId: string | undefined = route?.params?.userId || route?.params?.recipientId;

  const [recipient, setRecipient] = useState<{ id: string; full_name?: string | null; avatar_url?: string | null } | null>(null);
  const [loadingRecipient, setLoadingRecipient] = useState(true);
  const [allowed, setAllowed] = useState<boolean | null>(null);

  const [rating, setRating] = useState(5);
  const [text, setText] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [relationship, setRelationship] = useState<string>('roommate');
  const [submitting, setSubmitting] = useState(false);

  const goBack = useCallback(() => { try { navigation.goBack(); } catch { /* no-op */ } }, [navigation]);

  const loadRecipient = useCallback(async () => {
    if (!recipientId) { setLoadingRecipient(false); return; }
    try {
      const { data } = await supabase
        .from('users')
        .select('id, display_name, avatar_url')
        .eq('id', recipientId)
        .maybeSingle();
      setRecipient((data as any) || null);
    } catch (e: any) {
      console.warn('[WebWriteTestimonial] load recipient failed', e?.message || e);
    } finally {
      setLoadingRecipient(false);
    }
  }, [recipientId]);

  useFocusEffect(useCallback(() => { loadRecipient(); }, [loadRecipient]));

  useEffect(() => {
    let active = true;
    if (!user?.id || !recipientId) { setAllowed(null); return; }
    canWriteTestimonial(user.id, recipientId)
      .then(ok => { if (active) setAllowed(ok); })
      .catch(() => { if (active) setAllowed(true); });
    return () => { active = false; };
  }, [user?.id, recipientId]);

  const toggle = (t: string) => setTags(p => (p.includes(t) ? p.filter(x => x !== t) : [...p, t]));

  const onSubmit = useCallback(async () => {
    if (!user?.id) { notify('Please sign in'); return; }
    if (!recipientId) { notify('No recipient selected'); return; }
    if (allowed === false) { notify("You can't write a testimonial for this user"); return; }
    if (!text.trim() || text.trim().length < 20) { notify('Write at least a few sentences'); return; }
    setSubmitting(true);
    try {
      await writeTestimonial(user.id, recipientId, text.trim(), rating, relationship, tags);
      notify('Testimonial submitted — pending approval');
      goBack();
    } catch (e: any) {
      notify(e?.message || 'Failed to submit');
    } finally {
      setSubmitting(false);
    }
  }, [user?.id, recipientId, text, rating, relationship, tags, goBack]);

  if (!recipientId) {
    return (
      <WebPage>
        <View style={s.empty}>
          <H2>Pick a roommate to vouch for</H2>
          <Sub style={{ marginTop: 6, textAlign: 'center' }}>Open someone's profile and tap "Write a testimonial" to vouch for them.</Sub>
          <Button label="Browse roommates" onPress={() => { try { navigation.navigate('WebRoommates' as any); } catch { /* no-op */ } }} style={{ marginTop: 16 }} />
        </View>
      </WebPage>
    );
  }

  if (loadingRecipient) {
    return (
      <WebPage>
        <View style={s.empty}><ActivityIndicator color={C.primary} /></View>
      </WebPage>
    );
  }

  return (
    <WebPage>
      <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 24, maxWidth: 640, width: '100%', alignSelf: 'center' }}>
        <H2>Write a testimonial</H2>
        <Sub>Help others know what it's like to live with this person</Sub>

        <Card style={{ marginTop: 16, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Avatar initials={initialsOf(displayNameOf(recipient, ''))} size={48} gradient={['#FF6B6B', '#FFA500']} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 15, fontWeight: '700', color: C.ink }}>{displayNameOf(recipient, 'This person')}</Text>
            {allowed === false ? (
              <Badge variant="warning">You can't write a testimonial for this user</Badge>
            ) : (
              <Text style={{ fontSize: 12, color: C.ink3 }}>Your testimonial will be sent for their approval</Text>
            )}
          </View>
        </Card>

        <Card style={{ marginTop: 16 }}>
          <Text style={{ fontSize: 13, fontWeight: '600', color: C.ink2 }}>Relationship</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
            {RELATIONSHIPS.map(r => (
              <Pressable key={r.v} onPress={() => setRelationship(r.v)}>
                <Badge variant={relationship === r.v ? 'primary' : 'neutral'}>{r.label}</Badge>
              </Pressable>
            ))}
          </View>
        </Card>

        <Card style={{ marginTop: 16 }}>
          <Text style={{ fontSize: 13, fontWeight: '600', color: C.ink2 }}>Rating</Text>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
            {[1, 2, 3, 4, 5].map(n => (
              <Pressable key={n} onPress={() => setRating(n)}>
                <Text style={{ fontSize: 32, color: n <= rating ? C.warning : C.line }}>★</Text>
              </Pressable>
            ))}
          </View>
        </Card>

        <Card style={{ marginTop: 16 }}>
          <Text style={{ fontSize: 13, fontWeight: '600', color: C.ink2 }}>Highlights</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
            {TAGS.map(t => (
              <Pressable key={t} onPress={() => toggle(t)}>
                <Badge variant={tags.includes(t) ? 'primary' : 'neutral'}>{t}</Badge>
              </Pressable>
            ))}
          </View>
        </Card>

        <Card style={{ marginTop: 16 }}>
          <Text style={{ fontSize: 13, fontWeight: '600', color: C.ink2 }}>Your testimonial</Text>
          <TextInput
            value={text}
            onChangeText={setText}
            multiline
            numberOfLines={6}
            placeholder="Share what made them a great roommate…"
            placeholderTextColor={C.ink4}
            style={s.area}
            maxLength={500}
            editable={!submitting}
          />
          <Text style={{ fontSize: 11, color: C.ink4, marginTop: 6, textAlign: 'right' }}>{text.length}/500</Text>
        </Card>

        <View style={{ flexDirection: 'row', gap: 8, marginTop: 16, alignItems: 'center' }}>
          <Button label="Cancel" variant="outline" onPress={goBack} />
          <View style={{ flex: 1 }} />
          {submitting ? <ActivityIndicator color={C.primary} /> : null}
          <Button label={submitting ? 'Submitting…' : 'Submit'} onPress={onSubmit} disabled={allowed === false || submitting} />
        </View>
      </ScrollView>
    </WebPage>
  );
}

const s = StyleSheet.create({
  area: { height: 140, paddingHorizontal: 12, paddingTop: 12, borderRadius: 8, borderWidth: 1, borderColor: C.line, backgroundColor: C.bg, fontSize: 14, color: C.ink, textAlignVertical: 'top', marginTop: 8, ...(({ outlineStyle: 'none' } as any)) },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 60, gap: 8 },
});
