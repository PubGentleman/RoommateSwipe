import { WAVE2_D3 } from '../../theme/wave2D3';
import React, { useCallback, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, Switch, ActivityIndicator, Pressable, Platform } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { C, Card, Badge, Button, H2, Sub, WebPage } from './_shell';
import { notify, confirmAction, promptAction } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import {
  getSavedSearches,
  updateSavedSearch,
  deleteSavedSearch,
  type SavedSearch,
  type SavedSearchFilters,
} from '../../services/savedSearchService';

type LoadState = 'loading' | 'ready' | 'error' | 'guest';

function formatCriteria(f: SavedSearchFilters): string {
  const parts: string[] = [];
  if (f.neighborhood || f.city) parts.push([f.neighborhood, f.city].filter(Boolean).join(', '));
  if (f.minBedrooms != null) parts.push(`${f.minBedrooms}BR+`);
  if (f.minPrice != null || f.maxPrice != null) {
    const fmt = (n: number) => `$${n.toLocaleString()}`;
    if (f.minPrice != null && f.maxPrice != null) parts.push(`${fmt(f.minPrice)}–${fmt(f.maxPrice)}`);
    else if (f.minPrice != null) parts.push(`${fmt(f.minPrice)}+`);
    else if (f.maxPrice != null) parts.push(`Up to ${fmt(f.maxPrice)}`);
  }
  if (f.petFriendly) parts.push('Pet-friendly');
  if (f.noFee) parts.push('No fee');
  if (f.availableNow) parts.push('Available now');
  if (f.amenities && f.amenities.length) parts.push(f.amenities.slice(0, 3).join(', '));
  return parts.join(' · ') || 'Any listing';
}

async function promptText(message: string, defaultValue: string): Promise<string | null> {
  if (Platform.OS !== 'web') return defaultValue;
  const next = await promptAction(message, defaultValue, { title: 'Rename search', confirmText: 'Save' });
  return next === null ? null : next.trim();
}

export default function WebSavedSearchesScreen() {
  const navigation = useNavigation<any>();
  const { user } = useAuth();
  const [items, setItems] = useState<SavedSearch[]>([]);
  const [state, setState] = useState<LoadState>('loading');
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user?.id) {
      setItems([]);
      setState('guest');
      return;
    }
    setState('loading');
    setError(null);
    try {
      const rows = await getSavedSearches(user.id);
      setItems(rows);
      setState('ready');
    } catch (e: any) {
      setError(e?.message || 'Could not load your saved searches.');
      setState('error');
    }
  }, [user?.id]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const onToggleAlerts = async (q: SavedSearch) => {
    const next = !q.notify_enabled;
    setItems((arr) => arr.map((s) => (s.id === q.id ? { ...s, notify_enabled: next } : s)));
    try {
      await updateSavedSearch(q.id, { notify_enabled: next });
    } catch (e: any) {
      setItems((arr) => arr.map((s) => (s.id === q.id ? { ...s, notify_enabled: !next } : s)));
      notify(e?.message || 'Could not update alerts');
    }
  };

  const onRename = async (q: SavedSearch) => {
    const name = await promptText('Rename this saved search', q.name);
    if (name === null || name === '' || name === q.name) return;
    const prev = items;
    setItems((arr) => arr.map((s) => (s.id === q.id ? { ...s, name } : s)));
    try {
      await updateSavedSearch(q.id, { name });
      notify('Saved search renamed');
    } catch (e: any) {
      setItems(prev);
      notify(e?.message || 'Could not rename');
    }
  };

  const onDelete = async (q: SavedSearch) => {
    if (!(await confirmAction(`Delete "${q.name}"?`))) return;
    const prev = items;
    setItems((arr) => arr.filter((s) => s.id !== q.id));
    try {
      await deleteSavedSearch(q.id);
      notify('Saved search deleted');
    } catch (e: any) {
      setItems(prev);
      notify(e?.message || 'Could not delete');
    }
  };

  return (
    <WebPage bg={WAVE2_D3.canvas}>
      <ScrollView style={{ flex: 1, backgroundColor: WAVE2_D3.canvas }} contentContainerStyle={{ padding: 24, maxWidth: 880, width: '100%', alignSelf: 'center', paddingBottom: 64 }}>
        <H2>Saved searches</H2>
        <Sub>Get notified when new listings match your filters</Sub>

        {state === 'loading' ? (
          <View style={s.center}>
            <ActivityIndicator color={C.primary} />
            <Text style={s.centerText}>Loading your saved searches…</Text>
          </View>
        ) : state === 'error' ? (
          <View style={s.center}>
            <Feather name="alert-circle" size={28} color={C.ink3} />
            <Text style={s.centerText}>{error || 'Could not load your saved searches.'}</Text>
            <Pressable onPress={load} style={s.retryBtn}>
              <Feather name="refresh-cw" size={14} color="#111111" />
              <Text style={s.retryBtnText}>Try again</Text>
            </Pressable>
          </View>
        ) : state === 'guest' ? (
          <View style={s.center}>
            <Feather name="bookmark" size={28} color={C.ink4} />
            <Text style={s.centerText}>Sign in to save searches and get alerts when new listings match.</Text>
            <Pressable onPress={() => { try { navigation.navigate('Login' as any); } catch { /* no-op */ } }} style={s.retryBtn}>
              <Text style={s.retryBtnText}>Sign in</Text>
            </Pressable>
          </View>
        ) : items.length === 0 ? (
          <View style={s.center}>
            <Feather name="bookmark" size={28} color={C.ink4} />
            <Text style={s.centerText}>No saved searches yet. Apply filters in Explore and save them to get alerts.</Text>
            <Pressable onPress={() => navigation.navigate('WebExplore')} style={s.retryBtn}>
              <Feather name="search" size={14} color="#111111" />
              <Text style={s.retryBtnText}>Browse listings</Text>
            </Pressable>
          </View>
        ) : (
          <View style={{ marginTop: 20, gap: 12 }}>
            {items.map((q) => (
              <Card key={q.id}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <Text style={{ fontSize: 16, fontWeight: '700', color: C.ink }}>{q.name}</Text>
                      {q.new_match_count > 0 ? <Badge variant="success">{q.new_match_count} new</Badge> : null}
                    </View>
                    <Text style={{ fontSize: 14, color: C.ink3, marginTop: 4 }}>{formatCriteria(q.filters)}</Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Switch
                      value={q.notify_enabled}
                      onValueChange={() => onToggleAlerts(q)}
                      trackColor={{ true: C.primary, false: C.line }}
                      thumbColor="#fff"
                    />
                    <Text style={{ fontSize: 14, color: C.ink3, marginTop: 4 }}>Alerts</Text>
                  </View>
                </View>
                <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
                  <Button label="View results" variant="outline" onPress={() => navigation.navigate('WebExplore', { savedSearchId: q.id })} />
                  <Button label="Rename" variant="ghost" onPress={() => onRename(q)} />
                  <Button label="Delete" variant="ghost" onPress={() => onDelete(q)} />
                </View>
              </Card>
            ))}
          </View>
        )}
      </ScrollView>
    </WebPage>
  );
}

const s = StyleSheet.create({
  center: { paddingVertical: 48, alignItems: 'center', gap: 10 },
  centerText: { fontSize: 14, color: C.ink3, textAlign: 'center', maxWidth: 360 },
  retryBtn: { minHeight: 44, flexDirection: 'row', gap: 6, alignItems: 'center', paddingHorizontal: 14, paddingVertical: 9, borderRadius: 10, backgroundColor: C.primary, marginTop: 4 },
  retryBtnText: { color: '#111111', fontSize: 14, fontWeight: '700' },
});
