import React from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { C } from './_shell';

type Cell = { emoji: string; gradient: [string, string] };

const PHOTOS: Cell[] = [
  { emoji: '📷', gradient: ['#667EEA', '#764BA2'] },
  { emoji: '🏠', gradient: ['#F59E0B', '#EF4444'] },
  { emoji: '📷', gradient: ['#4ADE80', '#3B82F6'] },
  { emoji: '🏠', gradient: ['#EC4899', '#A855F7'] },
  { emoji: '📷', gradient: ['#3ECF8E', '#4ECDC4'] },
  { emoji: '🏠', gradient: ['#FF6B6B', '#FF8A7A'] },
  { emoji: '📷', gradient: ['#6366F1', '#3B82F6'] },
  { emoji: '🏠', gradient: ['#F59E0B', '#FBBF24'] },
  { emoji: '📷', gradient: ['#A855F7', '#EC4899'] },
];

export default function WebSharedMediaScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const empty = route.params?.empty === '1' || route.params?.empty === true;

  const back = () => { try { navigation.goBack(); } catch { /* no-op */ } };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg2 }}>
      <View style={s.layout}>
        <View style={[s.header, { borderBottomColor: C.line }]}>
          <Pressable onPress={back} style={s.backBtn}>
            <Text style={{ fontSize: 20, color: C.ink }}>←</Text>
          </Pressable>
          <Text style={s.title}>Shared Media</Text>
          <View style={{ width: 40 }} />
        </View>

        {empty ? (
          <View style={s.empty}>
            <Text style={[s.emptyIcon, { color: C.ink3 }]}>🖼</Text>
            <Text style={s.emptyText}>No shared media yet</Text>
            <Text style={s.emptySub}>Photos shared in this conversation will appear here</Text>
          </View>
        ) : (
          <View style={s.grid}>
            {PHOTOS.map((p, i) => (
              <Pressable
                key={i}
                style={[
                  s.cell,
                  {
                    backgroundColor: p.gradient[0],
                    backgroundImage: `linear-gradient(135deg, ${p.gradient[0]}, ${p.gradient[1]})`,
                  } as any,
                ]}
              >
                <Text style={s.cellEmoji}>{p.emoji}</Text>
              </Pressable>
            ))}
          </View>
        )}
      </View>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  layout: { maxWidth: 500, width: '100%', alignSelf: 'center' },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    padding: 16, borderBottomWidth: 1,
  },
  backBtn: {
    width: 40, height: 40, borderRadius: 20,
    alignItems: 'center', justifyContent: 'center',
  },
  title: { fontSize: 17, fontWeight: '800', color: C.ink },

  grid: {
    flexDirection: 'row', flexWrap: 'wrap', gap: 2, padding: 2,
  },
  cell: {
    width: 'calc((100% - 4px) / 3)' as any,
    aspectRatio: 1, borderRadius: 4, overflow: 'hidden',
    alignItems: 'center', justifyContent: 'center',
  },
  cellEmoji: { fontSize: 24, color: 'rgba(255,255,255,0.5)' },

  empty: {
    alignItems: 'center', justifyContent: 'center',
    paddingVertical: 80, paddingHorizontal: 20, gap: 10,
  },
  emptyIcon: { fontSize: 48 },
  emptyText: { fontSize: 17, fontWeight: '700', color: C.ink2 },
  emptySub: { fontSize: 13, color: C.ink3, textAlign: 'center', maxWidth: 260 },
});
