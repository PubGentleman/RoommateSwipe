import React, { useMemo, useState } from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView, TextInput, useWindowDimensions } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { C, R, Badge, Avatar, WebPage } from './_shell';
import { useAuth } from '../../contexts/AuthContext';

const LISTINGS = [
  { id: '1', price: '$1,850/mo', neighborhood: 'Crown Heights', meta: '2BR · 1BA · 850 sqft', emoji: '🏙️', grad: ['#FF6B6B', '#FFA500'], badge: '✓ Verified', match: 94, save: '♡' },
  { id: '2', price: '$2,200/mo', neighborhood: 'Williamsburg', meta: '1BR · Loft · 720 sqft', emoji: '🌆', grad: ['#4ECDC4', '#5B7FFF'], badge: '🔥 Hot', hot: true, match: 89, save: '💜' },
  { id: '3', price: '$1,650/mo', neighborhood: 'Bed-Stuy', meta: '2BR · Garden · 900 sqft', emoji: '🌳', grad: ['#3ECF8E', '#4ECDC4'], badge: '✓ Verified', match: 92, save: '♡' },
  { id: '4', price: '$2,100/mo', neighborhood: 'Park Slope', meta: '1BR · Pre-war · 680 sqft', emoji: '🏢', grad: ['#5B7FFF', '#A855F7'], match: 86, save: '♡' },
  { id: '5', price: '$1,950/mo', neighborhood: 'Prospect Hts', meta: '2BR · Renovated · 820 sqft', emoji: '☀️', grad: ['#FFA500', '#FF6B6B'], badge: '✓ Verified', match: 91, save: '♡' },
  { id: '6', price: '$2,450/mo', neighborhood: 'DUMBO', meta: '1BR · Waterfront · 750 sqft', emoji: '🌃', grad: ['#E85555', '#A855F7'], match: 84, save: '♡' },
  { id: '7', price: '$1,750/mo', neighborhood: 'Bushwick', meta: '2BR · Rooftop · 880 sqft', emoji: '🎨', grad: ['#A855F7', '#FF6B6B'], match: 88, save: '♡' },
  { id: '8', price: '$2,000/mo', neighborhood: 'Greenpoint', meta: 'Studio · 520 sqft', emoji: '🏛️', grad: ['#5B7FFF', '#3ECF8E'], badge: '✓ Verified', match: 90, save: '♡' },
];

const QUICK_FILTERS = ['Under $2k', 'Pet Friendly', 'No Fee', 'Available Now'];
const TYPE_FILTERS = ['Entire Unit', 'Private Room', 'Shared Room'];

const PINS = [
  { x: 28, y: 38, label: '$1,850' },
  { x: 52, y: 28, label: '$2,200' },
  { x: 70, y: 52, label: '$1,650' },
  { x: 38, y: 64, label: '$2,100' },
  { x: 60, y: 70, label: '$1,950' },
  { x: 22, y: 72, label: '$2,450' },
];

export default function WebExploreScreen() {
  const nav = useNavigation<any>();
  const { width } = useWindowDimensions();
  const showMap = width >= 1100;
  const [tab, setTab] = useState<'all' | 'saved' | 'foryou'>('all');
  const { user } = useAuth();
  const initials = (user?.profileData?.first_name?.[0] || 'U').toUpperCase() + (user?.profileData?.last_name?.[0] || '').toUpperCase();

  const onCardPress = (id: string) => {
    try { nav.navigate('Listings' as any, { listingId: id }); } catch {}
  };

  return (
    <WebPage>
    <View style={[s.layout, !showMap && { flexDirection: 'column' }]}>
      <View style={[
        showMap
          ? { width: 480, flexGrow: 0, flexShrink: 0, flexBasis: 480, borderRightWidth: 1, borderRightColor: C.lineLight }
          : { flex: 1, width: '100%' },
      ]}>
        <View style={s.topBar}>
          <View>
            <Text style={s.locText}>📍 Brooklyn, NY</Text>
            <Text style={s.title}>Explore</Text>
          </View>
          <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
            <Pressable style={s.iconBtn}><Text style={{ fontSize: 18 }}>🔔</Text></Pressable>
            <Avatar initials={initials} size={36} />
          </View>
        </View>

        <View style={s.search}>
          <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
            <TextInput
              placeholder="Search neighborhoods, zip codes..."
              placeholderTextColor={C.ink4}
              style={s.input}
            />
            <Pressable style={s.outlineBtn}><Text style={s.outlineBtnText}>Filters</Text></Pressable>
            <Pressable style={s.primaryBtn}><Text style={s.primaryBtnText}>🤖 AI</Text></Pressable>
          </View>
          <View style={{ flexDirection: 'row', gap: 6, marginTop: 10, flexWrap: 'wrap' }}>
            {QUICK_FILTERS.map((f) => <Chip key={f}>{f}</Chip>)}
            <Chip dashed>+ Add</Chip>
          </View>
          <View style={{ flexDirection: 'row', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
            {TYPE_FILTERS.map((f, i) => <Chip key={f} active={i === 0}>{f}</Chip>)}
          </View>
        </View>

        <View style={s.tabsRow}>
          <View style={{ flexDirection: 'row', gap: 4 }}>
            {(['all', 'saved', 'foryou'] as const).map((t) => (
              <Pressable key={t} style={[s.tab, tab === t && s.tabActive]} onPress={() => setTab(t)}>
                <Text style={[s.tabText, tab === t && s.tabTextActive]}>{t === 'all' ? 'All' : t === 'saved' ? 'Saved' : 'For you'}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={{ fontSize: 13, color: C.ink3 }}>{LISTINGS.length} results</Text>
        </View>

        <ScrollView contentContainerStyle={s.grid}>
          {LISTINGS.map((l) => (
            <Pressable key={l.id} style={s.card} onPress={() => onCardPress(l.id)}>
              <View style={[s.cardImg, { backgroundColor: l.grad[0], ...(({ background: `linear-gradient(135deg, ${l.grad[0]}, ${l.grad[1]})` } as any)) }]}>
                <Text style={{ fontSize: 36 }}>{l.emoji}</Text>
                <View style={s.saveBtn}><Text style={{ fontSize: 14 }}>{l.save}</Text></View>
                {l.badge ? (
                  <View style={[s.cardBadge, l.hot && { backgroundColor: C.primary }]}>
                    <Text style={s.cardBadgeText}>{l.badge}</Text>
                  </View>
                ) : null}
              </View>
              <View style={{ padding: 12 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={s.cardPrice}>{l.price}</Text>
                  <View style={s.matchPill}>
                    <Text style={s.matchPillText}>{l.match}% match</Text>
                  </View>
                </View>
                <Text style={s.cardLoc}>{l.neighborhood}</Text>
                <Text style={s.cardMeta}>{l.meta}</Text>
              </View>
            </Pressable>
          ))}
        </ScrollView>
      </View>

      {showMap ? (
        <View style={s.mapPane}>
          <View style={s.mapInner}>
            <Text style={[s.mapNeighborhood, { left: '20%', top: '20%' }]}>WILLIAMSBURG</Text>
            <Text style={[s.mapNeighborhood, { left: '60%', top: '30%' }]}>BUSHWICK</Text>
            <Text style={[s.mapNeighborhood, { left: '25%', top: '55%' }]}>CROWN HTS</Text>
            <Text style={[s.mapNeighborhood, { left: '60%', top: '65%' }]}>BED-STUY</Text>
            <Text style={[s.mapNeighborhood, { left: '40%', top: '80%' }]}>PROSPECT</Text>

            {PINS.map((p, i) => (
              <View key={i} style={[s.pin, { left: `${p.x}%` as any, top: `${p.y}%` as any }]}>
                <View style={s.pinLabel}><Text style={s.pinLabelText}>{p.label}</Text></View>
              </View>
            ))}

            <View style={s.mapControls}>
              <Pressable style={s.mapCtrl}><Text style={{ fontSize: 18 }}>+</Text></Pressable>
              <Pressable style={[s.mapCtrl, { borderTopWidth: 0 }]}><Text style={{ fontSize: 18 }}>−</Text></Pressable>
            </View>
            <View style={s.searchAreaBtn}>
              <Text style={{ fontSize: 13, fontWeight: '600', color: C.ink2 }}>🔍 Search this area</Text>
            </View>
          </View>
        </View>
      ) : null}
    </View>
    </WebPage>
  );
}

const Chip = ({ children, dashed, active }: { children: React.ReactNode; dashed?: boolean; active?: boolean }) => (
  <View style={[
    { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, borderWidth: 1, borderColor: C.line, backgroundColor: C.bg },
    dashed && { borderStyle: 'dashed', backgroundColor: 'transparent' as any },
    active && { backgroundColor: C.primary, borderColor: C.primary },
  ]}>
    <Text style={{ fontSize: 12, color: active ? '#fff' : C.ink2, fontWeight: '600' }}>{children}</Text>
  </View>
);

const s = StyleSheet.create({
  layout: { flex: 1, flexDirection: 'row', backgroundColor: C.bg },
  listings: { flex: 1 },
  topBar: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 24, paddingTop: 20, paddingBottom: 14,
    borderBottomWidth: 1, borderBottomColor: C.lineLight, backgroundColor: C.bg,
  },
  locText: { fontSize: 13, color: C.ink3, marginBottom: 2 },
  title: { fontSize: 24, fontWeight: '800', color: C.ink, letterSpacing: -0.5 },
  iconBtn: {
    width: 36, height: 36, borderRadius: 10, borderWidth: 1, borderColor: C.line,
    alignItems: 'center', justifyContent: 'center', backgroundColor: C.bg,
  },
  search: { paddingHorizontal: 24, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: C.lineLight, backgroundColor: C.bg },
  input: {
    flex: 1, height: 40, paddingHorizontal: 14, borderRadius: 10, borderWidth: 1, borderColor: C.line,
    backgroundColor: C.bg, fontSize: 14, color: C.ink,
    ...(({ outlineStyle: 'none' } as any)),
  },
  outlineBtn: { height: 40, paddingHorizontal: 14, borderRadius: 10, borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center' },
  outlineBtnText: { fontSize: 13, fontWeight: '600', color: C.ink2 },
  primaryBtn: { height: 40, paddingHorizontal: 14, borderRadius: 10, backgroundColor: C.primary, alignItems: 'center', justifyContent: 'center' },
  primaryBtnText: { fontSize: 13, fontWeight: '700', color: '#fff' },
  tabsRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 24, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: C.lineLight,
  },
  tab: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 999 },
  tabActive: { backgroundColor: C.primaryLight },
  tabText: { fontSize: 13, fontWeight: '600', color: C.ink3 },
  tabTextActive: { color: C.primaryDark },
  grid: { padding: 20, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  card: {
    width: '48.5%', marginBottom: 14,
    backgroundColor: C.bg, borderRadius: R.md,
    overflow: 'hidden', borderWidth: 1, borderColor: C.lineLight,
  },
  cardImg: { width: '100%', aspectRatio: 16 / 10, alignItems: 'center', justifyContent: 'center', position: 'relative' as any },
  saveBtn: {
    position: 'absolute' as any, top: 8, right: 8, width: 32, height: 32, borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.92)', alignItems: 'center', justifyContent: 'center',
  },
  cardBadge: {
    position: 'absolute' as any, bottom: 8, left: 8, paddingHorizontal: 10, paddingVertical: 3,
    borderRadius: 999, backgroundColor: 'rgba(0,0,0,0.6)',
  },
  cardBadgeText: { fontSize: 11, fontWeight: '700', color: '#fff' },
  cardPrice: { fontSize: 17, fontWeight: '800', color: C.ink },
  cardLoc: { fontSize: 13, color: C.ink2, fontWeight: '600', marginTop: 4 },
  cardMeta: { fontSize: 12, color: C.ink3, marginTop: 2 },
  matchPill: { backgroundColor: 'rgba(62,207,142,0.18)', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  matchPillText: { fontSize: 10, fontWeight: '800', color: '#2CA870' },

  mapPane: { flex: 1, backgroundColor: C.bg2, position: 'relative' as any },
  mapInner: {
    flex: 1, position: 'relative' as any,
    ...(({
      background: `radial-gradient(circle at 30% 60%, rgba(78, 205, 196, 0.12) 0%, transparent 50%), radial-gradient(circle at 70% 30%, rgba(91, 127, 255, 0.10) 0%, transparent 40%), #F7F8FA`,
    } as any)),
  },
  mapNeighborhood: {
    position: 'absolute' as any, fontSize: 11, fontWeight: '700', letterSpacing: 1.5, color: C.ink3, opacity: 0.45,
  },
  pin: { position: 'absolute' as any, transform: [{ translateX: -30 }, { translateY: -100 }] },
  pinLabel: { backgroundColor: C.ink, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999 },
  pinLabelText: { color: '#fff', fontSize: 13, fontWeight: '700' },
  mapControls: { position: 'absolute' as any, top: 16, right: 16 },
  mapCtrl: {
    width: 36, height: 36, backgroundColor: C.bg, borderWidth: 1, borderColor: C.line,
    alignItems: 'center', justifyContent: 'center',
  },
  searchAreaBtn: {
    position: 'absolute' as any, top: 16, left: '50%' as any, transform: [{ translateX: -90 }],
    backgroundColor: C.bg, borderWidth: 1, borderColor: C.line, borderRadius: 999,
    paddingHorizontal: 16, paddingVertical: 8,
  },
});
