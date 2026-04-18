import React, { useState } from 'react';
import { View, Text, ScrollView, TextInput, Pressable, StyleSheet } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { C, Card, Avatar, Badge, Button, H2, Sub, WebPage } from './_shell';
import { notify } from './_actions';

export default function WebWriteTestimonialScreen() {
  const navigation = useNavigation<any>();
  const goBack = () => { try { navigation.goBack(); } catch { /* no-op */ } };
  const onSubmit = () => { notify('Thanks! Your testimonial is pending approval.'); goBack(); };
  const [rating, setRating] = useState(5);
  const [text, setText] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const TAGS = ['Clean', 'Quiet', 'Communicative', 'Friendly', 'Respectful', 'On time'];
  const toggle = (t: string) => setTags((p) => (p.includes(t) ? p.filter((x) => x !== t) : [...p, t]));

  return (
    <WebPage>
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 24, maxWidth: 640, width: '100%', alignSelf: 'center' }}>
      <H2>Write a testimonial</H2>
      <Sub>Help others know what it's like to live with this person</Sub>

      <Card style={{ marginTop: 16, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Avatar initials="SM" size={48} gradient={['#FF6B6B', '#FFA500']} />
        <View>
          <Text style={{ fontSize: 15, fontWeight: '700', color: C.ink }}>Sarah M.</Text>
          <Text style={{ fontSize: 12, color: C.ink3 }}>Lived together · 8 months</Text>
        </View>
      </Card>

      <Card style={{ marginTop: 16 }}>
        <Text style={{ fontSize: 13, fontWeight: '600', color: C.ink2 }}>Rating</Text>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
          {[1, 2, 3, 4, 5].map((n) => (
            <Pressable key={n} onPress={() => setRating(n)}>
              <Text style={{ fontSize: 32, color: n <= rating ? C.warning : C.line }}>★</Text>
            </Pressable>
          ))}
        </View>
      </Card>

      <Card style={{ marginTop: 16 }}>
        <Text style={{ fontSize: 13, fontWeight: '600', color: C.ink2 }}>Highlights</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
          {TAGS.map((t) => (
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
        />
      </Card>

      <View style={{ flexDirection: 'row', gap: 8, marginTop: 16 }}>
        <Button label="Cancel" variant="outline" onPress={goBack} />
        <View style={{ flex: 1 }} />
        <Button label="Submit" onPress={onSubmit} />
      </View>
    </ScrollView>
    </WebPage>
  );
}

const s = StyleSheet.create({
  area: { height: 140, paddingHorizontal: 12, paddingTop: 12, borderRadius: 8, borderWidth: 1, borderColor: C.line, backgroundColor: C.bg, fontSize: 14, color: C.ink, textAlignVertical: 'top', marginTop: 8, ...(({ outlineStyle: 'none' } as any)) },
});
