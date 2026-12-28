import { WAVE2_D3 } from '../../theme/wave2D3';
import { preserveQuickMatchTags } from '../../utils/quickMatchQuestions';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView, Platform, ActivityIndicator } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { C, R, Card, Badge, Button, H2, H3, Sub, WebPage } from './_shell';
import { notify } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import { supabase } from '../../lib/supabase';

type Factor = { key: string; label: string; icon: keyof typeof Feather.glyphMap; desc: string };
const FACTORS: Factor[] = [
  { key: 'location', label: 'Location match', icon: 'map-pin', desc: 'Same neighborhood, commute compatibility' },
  { key: 'budget', label: 'Budget alignment', icon: 'dollar-sign', desc: 'How close your budgets are to each other' },
  { key: 'sleep', label: 'Sleep schedule', icon: 'moon', desc: 'Night owl vs early bird compatibility' },
  { key: 'cleanliness', label: 'Cleanliness', icon: 'feather', desc: 'Tolerance and standards for shared spaces' },
  { key: 'smoking', label: 'Smoking preferences', icon: 'wind', desc: 'Smoker / non-smoker / 420-friendly' },
  { key: 'pets', label: 'Pet compatibility', icon: 'github', desc: 'Has pets, allergic, pet-friendly' },
  { key: 'lifestyle', label: 'Lifestyle match', icon: 'target', desc: 'Hobbies, interests, daily routine' },
  { key: 'social', label: 'Social style', icon: 'users', desc: 'Guests, noise tolerance, social energy' },
];

const LABELS = ['Skip it', 'Low', 'Some', 'Important', 'Very', 'Critical'];
const clamp5 = (n: any) => Math.max(0, Math.min(5, Math.round((Number(n) || 0) / 2)));

const DEFAULT_WEIGHTS: Record<string, number> = {
  location: 4, budget: 5, sleep: 3, cleanliness: 4, smoking: 5, pets: 2, lifestyle: 3, social: 3,
};
const DEFAULT_DEALBREAKERS = [
  { key: 'smokes_inside', label: 'Smokes inside the home', on: false },
  { key: 'has_dogs', label: 'Has dogs (severe allergy)', on: false },
  { key: 'guests_3plus', label: 'Overnight guests 3+ nights/week', on: false },
  { key: 'budget_low', label: 'Budget less than $1,200', on: false },
];

export default function WebMatchPrioritiesScreen() {
  // Keep private quick-match answer tags (qm:*) when the dealbreakers list is rewritten.
  const loadedDealbreakersRef = useRef<string[]>([]);
  const { user } = useAuth();
  const [weights, setWeights] = useState<Record<string, number>>(DEFAULT_WEIGHTS);
  const [dealbreakers, setDealbreakers] = useState(DEFAULT_DEALBREAKERS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!user) { setLoading(false); return; }
    setLoading(true);
    try {
      const [weightsRes, profRes] = await Promise.all([
        supabase
          .from('match_weight_profiles')
          .select('weight_location, weight_budget, weight_sleep, weight_cleanliness, weight_smoking, weight_pets, weight_lifestyle, weight_social')
          .eq('user_id', user.id)
          .maybeSingle(),
        supabase
          .from('profiles')
          .select('dealbreakers')
          .eq('user_id', user.id)
          .maybeSingle(),
      ]);
      const w = weightsRes.data;
      if (w) {
        setWeights({
          location: clamp5(w.weight_location),
          budget: clamp5(w.weight_budget),
          sleep: clamp5(w.weight_sleep),
          cleanliness: clamp5(w.weight_cleanliness),
          smoking: clamp5(w.weight_smoking),
          pets: clamp5(w.weight_pets),
          lifestyle: clamp5(w.weight_lifestyle),
          social: clamp5(w.weight_social),
        });
      }
      loadedDealbreakersRef.current = Array.isArray(profRes.data?.dealbreakers) ? profRes.data!.dealbreakers : [];
      const db = profRes.data?.dealbreakers;
      if (Array.isArray(db)) {
        const setOf = new Set(db as string[]);
        setDealbreakers((arr) => arr.map((d) => ({ ...d, on: setOf.has(d.key) })));
      }
    } catch {
      // keep defaults
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => { load(); }, [load]);

  const total = Object.values(weights).reduce((a, b) => a + b, 0);
  const setW = (k: string, v: number) => setWeights({ ...weights, [k]: v });
  const toggleDb = (key: string) => setDealbreakers((arr) => arr.map((d) => d.key === key ? { ...d, on: !d.on } : d));

  const usePiSuggested = () => setWeights({ ...weights, cleanliness: 5, sleep: 5 });

  const onSave = async () => {
    if (!user || saving) return;
    setSaving(true);
    try {
      const dbKeys = dealbreakers.filter((d) => d.on).map((d) => d.key);
      const x2 = (n: number) => Math.max(0, Math.min(10, n * 2));
      const weightRow = {
        user_id: user.id,
        weight_location: x2(weights.location),
        weight_budget: x2(weights.budget),
        weight_sleep: x2(weights.sleep),
        weight_cleanliness: x2(weights.cleanliness),
        weight_smoking: x2(weights.smoking),
        weight_pets: x2(weights.pets),
        weight_lifestyle: x2(weights.lifestyle),
        weight_social: x2(weights.social),
        updated_at: new Date().toISOString(),
      };
      const [wRes, pRes] = await Promise.all([
        supabase.from('match_weight_profiles').upsert(weightRow, { onConflict: 'user_id' }),
        supabase.from('profiles').update({ dealbreakers: preserveQuickMatchTags(loadedDealbreakersRef.current, dbKeys) }).eq('user_id', user.id),
      ]);
      if (wRes.error) throw wRes.error;
      if (pRes.error) throw pRes.error;
      notify('Priorities saved');
    } catch (e: any) {
      notify(e?.message || 'Could not save priorities');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <WebPage bg={WAVE2_D3.canvas}>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 64 }}>
          <ActivityIndicator color={C.primary} />
        </View>
      </WebPage>
    );
  }

  return (
    <WebPage bg={WAVE2_D3.canvas}>
      <ScrollView style={{ flex: 1, backgroundColor: WAVE2_D3.canvas }} contentContainerStyle={{ padding: 24, maxWidth: 880, width: '100%', alignSelf: 'center' }}>
        <View style={s.headerRow}>
          <View style={{ flex: 1 }}>
            <Text style={s.kicker}>SMART MATCH</Text>
            <H2 style={{ fontSize: 30, marginTop: 6 }}>What matters most in a roommate?</H2>
            <Sub style={{ marginTop: 8, lineHeight: 22, maxWidth: 620 }}>
              Pi uses these weights to score matches. Move the sliders to tell us what counts. There are no wrong answers — just what's right for you.
            </Sub>
          </View>
          <View style={s.summary}>
            <Text style={{ fontSize: 14, color: C.ink3, fontWeight: '700', letterSpacing: 0.6 }}>SCORE TOTAL</Text>
            <Text style={{ fontSize: 32, fontWeight: '800', color: '#C62F28', marginTop: 4 }}>{total}/40</Text>
            <Text style={{ fontSize: 14, color: C.ink3, marginTop: 4 }}>Higher = stricter matching</Text>
          </View>
        </View>

        <View style={s.layout}>
          <View style={{ flex: 1, gap: 16 }}>
            {FACTORS.map((f) => {
              const v = weights[f.key];
              return (
                <Card key={f.key} style={{ padding: 20 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 14 }}>
                    <View style={s.iconWrap}><Feather name={f.icon} size={20} color={C.primary} /></View>
                    <View style={{ flex: 1 }}>
                      <Text style={s.factorLabel}>{f.label}</Text>
                      <Text style={s.factorDesc}>{f.desc}</Text>
                    </View>
                    <Badge variant={v >= 4 ? 'success' : v >= 2 ? 'info' : 'neutral'}>{LABELS[v]}</Badge>
                  </View>

                  <View style={s.scaleRow}>
                    {[0, 1, 2, 3, 4, 5].map((n) => (
                      <Pressable key={n} onPress={() => setW(f.key, n)} style={{ flex: 1, alignItems: 'center', gap: 6 }}>
                        <View style={[s.scaleDot, n <= v && { backgroundColor: C.primary, borderColor: C.primary }]} />
                        <Text style={[s.scaleLabel, n === v && { color: C.primaryDark, fontWeight: '700' }]}>{LABELS[n]}</Text>
                      </Pressable>
                    ))}
                  </View>

                  <View style={s.scaleTrack}>
                    <View style={[s.scaleFill, { width: `${(v / 5) * 100}%` as any }]} />
                  </View>
                </Card>
              );
            })}
          </View>

          <View style={{ width: 320, gap: 16 }}>
            <Card>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 12 }}>
                <Feather name="zap" size={16} color={C.primary} />
                <H3 style={{ marginVertical: 0 }}>Pi's recommendation</H3>
              </View>
              <Text style={{ fontSize: 14, color: C.ink2, lineHeight: 19, marginBottom: 14 }}>
                Based on your profile, we suggest weighting <Text style={{ fontWeight: '700' }}>cleanliness</Text> and <Text style={{ fontWeight: '700' }}>sleep schedule</Text> highly — these are the top two reasons roommates report friction.
              </Text>
              <Button label="Use Pi's suggested weights" variant="outline" size="sm" full onPress={usePiSuggested} />
            </Card>

            <Card>
              <H3 style={{ marginBottom: 12 }}>Dealbreakers</H3>
              <Sub style={{ marginBottom: 14 }}>Items here will hide profiles entirely — not just lower their score.</Sub>
              {dealbreakers.map((d) => (
                <Pressable key={d.key} style={s.dealRow} onPress={() => toggleDb(d.key)}>
                  <Text style={{ fontSize: 14, color: C.ink2, flex: 1 }}>{d.label}</Text>
                  <View style={[s.toggle, d.on && { backgroundColor: C.primary }]}>
                    <View style={[s.toggleDot, d.on && { transform: [{ translateX: 20 }] }]} />
                  </View>
                </Pressable>
              ))}
            </Card>

            <View style={s.saveBar}>
              <Button label={saving ? 'Saving…' : 'Save priorities'} full size="lg" onPress={onSave} />
            </View>
          </View>
        </View>
      </ScrollView>
    </WebPage>
  );
}

const s = StyleSheet.create({
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 24, marginBottom: 28 },
  kicker: { fontSize: 14, color: C.primaryDark, fontWeight: '800', letterSpacing: 1.4 },
  summary: { padding: 20, backgroundColor: C.bg, borderRadius: R.md, borderWidth: 1, borderColor: C.line, alignItems: 'center', minWidth: 200 },
  layout: { flexDirection: 'row', gap: 24, alignItems: 'flex-start' },
  iconWrap: { width: 44, height: 44, borderRadius: 12, backgroundColor: C.primaryLight, alignItems: 'center', justifyContent: 'center' },
  factorLabel: { fontSize: 16, fontWeight: '800', color: C.ink },
  factorDesc: { fontSize: 14, color: C.ink3, marginTop: 2 },
  scaleRow: { flexDirection: 'row', gap: 4, marginBottom: 10 },
  scaleDot: { width: 14, height: 14, borderRadius: 7, borderWidth: 2, borderColor: C.line, backgroundColor: C.bg },
  scaleLabel: { fontSize: 14, color: C.ink3, fontWeight: '600' },
  scaleTrack: { height: 4, borderRadius: 2, backgroundColor: C.bg3, overflow: 'hidden' },
  scaleFill: { height: '100%' as any, backgroundColor: C.primary, borderRadius: 2 },
  dealRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: C.lineLight },
  toggle: { width: 44, height: 24, borderRadius: 12, backgroundColor: C.bg3, padding: 2, justifyContent: 'center' },
  toggleDot: { width: 20, height: 20, borderRadius: 10, backgroundColor: '#fff', ...(Platform.OS === 'web' ? ({ boxShadow: '0 1px 3px rgba(0,0,0,0.2)' } as any) : {}) },
  saveBar: { padding: 16, backgroundColor: C.bg, borderRadius: R.md, borderWidth: 1, borderColor: C.line },
});
