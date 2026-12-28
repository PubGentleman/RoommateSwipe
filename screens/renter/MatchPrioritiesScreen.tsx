import { WAVE2_D3 } from '../../theme/wave2D3';
import React, { useState, useEffect, useCallback } from 'react';
import {
  View, Text, ScrollView, StyleSheet, Pressable, ActivityIndicator, Platform,
} from 'react-native';
import WebMatchPrioritiesScreen from '../web/WebMatchPrioritiesScreen';
import Slider from '@react-native-community/slider';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { useAuth } from '../../contexts/AuthContext';
import { getWeightProfile, updateWeightProfile, MatchWeightProfile } from '../../services/matchWeightService';
import { useTheme } from '@/hooks/useTheme';

import { palette } from '../../constants/tokens';
const PRIORITY_FACTORS = [
  { key: 'weight_location', label: 'Location Match', icon: 'map-pin' as const, description: 'How important is living in the same area?' },
  { key: 'weight_budget', label: 'Budget Alignment', icon: 'dollar-sign' as const, description: 'How close should your budgets be?' },
  { key: 'weight_sleep', label: 'Sleep Schedule', icon: 'moon' as const, description: 'How important is matching sleep times?' },
  { key: 'weight_cleanliness', label: 'Cleanliness', icon: 'droplet' as const, description: 'How important is cleanliness compatibility?' },
  { key: 'weight_smoking', label: 'Smoking Preferences', icon: 'slash' as const, description: 'How much does smoking preference matter?' },
  { key: 'weight_pets', label: 'Pet Compatibility', icon: 'heart' as const, description: 'How important is pet preference alignment?' },
  { key: 'weight_lifestyle', label: 'Lifestyle Match', icon: 'activity' as const, description: 'Hobbies, interests, daily routine alignment.' },
  { key: 'weight_social', label: 'Social Style', icon: 'users' as const, description: 'Guest policy, noise tolerance, interaction level.' },
];

const WEIGHT_LABELS = ['Not important', 'Slightly', 'Somewhat', 'Important', 'Very', 'Critical'];

export default function MatchPrioritiesScreen({ navigation }: any) {
  if (Platform.OS === 'web') return <WebMatchPrioritiesScreen />;
  const { theme } = useTheme();
  const styles = createStyles(theme);
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const [profile, setProfile] = useState<MatchWeightProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [hasChanges, setHasChanges] = useState(false);

  useEffect(() => {
    if (user) {
      getWeightProfile(user.id)
        .then(p => { setProfile(p); setLoading(false); })
        .catch(() => setLoading(false));
    }
  }, [user]);

  const handleSliderChange = useCallback((key: string, value: number) => {
    setProfile(prev => {
      if (!prev) return prev;
      return { ...prev, [key]: Math.round(value) } as MatchWeightProfile;
    });
    setHasChanges(true);
  }, []);

  const handleSave = async () => {
    if (!profile || !user) return;
    setSaving(true);
    try {
      const updates: any = {};
      for (const factor of PRIORITY_FACTORS) {
        updates[factor.key] = (profile as any)[factor.key];
      }
      await updateWeightProfile(user.id, updates);
      setHasChanges(false);
    } catch (err) {
      console.error('Failed to save priorities:', err);
    } finally {
      setSaving(false);
    }
  };

  const handleReset = () => {
    if (!profile) return;
    const reset = { ...profile };
    for (const factor of PRIORITY_FACTORS) {
      (reset as any)[factor.key] = 5;
    }
    setProfile(reset);
    setHasChanges(true);
  };

  const getWeightLabel = (value: number): string => {
    const idx = Math.min(Math.floor(value / 2), WEIGHT_LABELS.length - 1);
    return WEIGHT_LABELS[idx];
  };

  if (loading || !profile) {
    return (
      <View style={[styles.center, { paddingTop: insets.top }]}>
        <ActivityIndicator size="large" color={palette.amber} />
      </View>
    );
  }

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Pressable onPress={() => navigation.goBack()} hitSlop={8} style={styles.backBtn}>
          <Feather name="chevron-left" size={28} color={theme.text} />
        </Pressable>
        <Text style={styles.headerTitle}>Match Priorities</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={styles.headerText}>
          Adjust what matters most to you. Your matches will be ranked based on these priorities.
        </Text>

        {profile.total_swipes_analyzed >= 20 ? (
          <View style={styles.learningBanner}>
            <Feather name="zap" size={16} color="#7A4B00" />
            <Text style={styles.learningText}>
              Analyzed {profile.total_swipes_analyzed} swipes to fine-tune your matches
            </Text>
          </View>
        ) : null}

        {PRIORITY_FACTORS.map(factor => {
          const value = (profile as any)[factor.key] as number;
          return (
            <View key={factor.key} style={styles.factorCard}>
              <View style={styles.factorHeader}>
                <View style={styles.iconCircle}>
                  <Feather name={factor.icon} size={16} color={palette.amber} />
                </View>
                <Text style={styles.factorLabel}>{factor.label}</Text>
                <Text style={[styles.factorValue, {
                  color: value >= 7 ? '#166534' : value <= 3 ? '#B91C1C' : '#7A4B00',
                }]}>
                  {value}/10
                </Text>
              </View>
              <Text style={styles.factorDescription}>{factor.description}</Text>
              <Slider
                style={styles.slider}
                minimumValue={0}
                maximumValue={10}
                step={1}
                value={value}
                onValueChange={(v) => handleSliderChange(factor.key, v)}
                minimumTrackTintColor={palette.amber}
                maximumTrackTintColor={theme.borderLight}
                thumbTintColor={palette.amber}
              />
              <Text style={styles.weightLabel}>{getWeightLabel(value)}</Text>
            </View>
          );
        })}

        <Pressable style={styles.resetButton} onPress={handleReset}>
          <Feather name="refresh-cw" size={14} color="#4B5563" />
          <Text style={styles.resetText}>Reset to Defaults</Text>
        </Pressable>
      </ScrollView>

      {hasChanges ? (
        <View style={[styles.saveBar, { paddingBottom: Math.max(insets.bottom, 16) }]}>
          <Pressable
            style={[styles.saveButton, saving ? styles.saveButtonDisabled : null]}
            onPress={handleSave}
            disabled={saving}
          >
            <Text style={styles.saveText}>{saving ? 'Saving...' : 'Save Priorities'}</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const createStyles = (theme: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: WAVE2_D3.canvas },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: theme.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  backBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: theme.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: theme.text,
  },
  content: { padding: 16, paddingBottom: 100 },
  headerText: { color: theme.textSecondary, fontSize: 14, lineHeight: 20, marginBottom: 20 },
  learningBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(243,156,18,0.1)',
    padding: 12,
    borderRadius: 10,
    marginBottom: 16,
  },
  learningText: { color: '#7A4B00', fontSize: 14, flex: 1 },
  factorCard: {
    backgroundColor: theme.card,
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: 'rgba(17,17,17,0.08)',
  },
  factorHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 4 },
  iconCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255,90,74,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  factorLabel: { flex: 1, color: theme.text, fontSize: 15, fontWeight: '600' },
  factorValue: { fontSize: 15, fontWeight: '700' },
  factorDescription: { color: theme.textSecondary, fontSize: 14, marginBottom: 8, marginLeft: 42 },
  slider: { width: '100%', height: 36 },
  weightLabel: { color: theme.textSecondary, fontSize: 14, textAlign: 'center' },
  resetButton: { minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 16,
  },
  resetText: { color: theme.textSecondary, fontSize: 14 },
  saveBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 16,
    paddingTop: 12,
    backgroundColor: theme.background,
    borderTopWidth: 1,
    borderTopColor: theme.border,
  },
  saveButton: { minHeight: 44, justifyContent: 'center',
    backgroundColor: palette.amber,
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
  },
  saveButtonDisabled: {
    opacity: 0.6,
  },
  saveText: { color: theme.text, fontSize: 16, fontWeight: '700' },
});
