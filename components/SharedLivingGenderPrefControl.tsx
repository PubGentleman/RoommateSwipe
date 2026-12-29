import React, { useEffect, useState } from 'react';
import Svg, { Path } from 'react-native-svg';
import { Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import {
  GENDER_PREF_CHIP_LABELS,
  HOST_SHARED_HOME_FOOTNOTE,
  HOST_SHARED_HOME_PREF_HELPER,
  HOST_SHARED_HOME_PREF_SECTION,
  LIVE_IN_ATTESTATION_TEXT,
  RENTER_GENDER_PREF_HELPER,
  RENTER_GENDER_PREF_LABEL,
  SHARED_LIVING_CORAL,
  decodeGenderPrefToChips,
  formatSharedHomePreferenceChip,
  getGenderPrefChips,
  selectSingleGenderPrefChip,
  type CanonicalGenderPreference,
  type SharedLivingGenderChipKey,
} from '../constants/sharedLivingGenderPref';
import { GENDER_FIELD, GENDER_PREFERENCE_CONFIRM } from '../constants/genderFieldCopy';
import { supabase } from '../lib/supabase';
import { fetchMyUserRow } from '../lib/publicColumns';
import { useGenderNonbinaryFlag } from '../hooks/useGenderNonbinaryFlag';
import { gateGenderPreferenceChange } from '../utils/genderPreferenceConfirm';
import { genderPreferenceConfirmStore } from '../utils/genderPreferenceConfirmStore';

function OneTimeExplainerModal({
  visible,
  onConfirm,
  onCancel,
}: {
  visible: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  if (!visible) return null;
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={styles.modalBackdrop}>
        <View style={styles.modalCard} testID="gender-pref-explainer-modal">
          <Text style={styles.modalTitle}>{GENDER_PREFERENCE_CONFIRM.title}</Text>
          <Text style={styles.modalBody}>{GENDER_PREFERENCE_CONFIRM.message}</Text>
          <View style={styles.modalActions}>
            <Pressable
              testID="gender-pref-explainer-cancel"
              accessibilityRole="button"
              onPress={onCancel}
              style={styles.modalCancelBtn}
            >
              <Text style={styles.modalCancelText}>{GENDER_PREFERENCE_CONFIRM.cancelText}</Text>
            </Pressable>
            <Pressable
              testID="gender-pref-explainer-confirm"
              accessibilityRole="button"
              onPress={onConfirm}
              style={styles.modalConfirmBtn}
            >
              <Text style={styles.modalConfirmText}>{GENDER_PREFERENCE_CONFIRM.confirmText}</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const BODY = Platform.OS === 'web' ? ({ fontFamily: "'Inter', system-ui, sans-serif" } as any) : {};
const DISPLAY = Platform.OS === 'web' ? ({ fontFamily: "'Plus Jakarta Sans', Inter, system-ui, sans-serif" } as any) : {};

function CheckIcon({ white = false }: { white?: boolean }) {
  return (
    <Svg width={white ? 14 : 16} height={white ? 14 : 16} viewBox="0 0 16 16" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Path d="M3 8.5l3.2 3.2L13 5" fill="none" stroke={white ? '#FFFFFF' : '#111111'} strokeWidth={white ? 2.4 : 2.2} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

function SelfNonbinaryControl({
  userId,
  testIDPrefix,
  onSaved,
}: {
  userId?: string | null;
  testIDPrefix: string;
  onSaved?: (gender: string | null) => void | Promise<void>;
}) {
  const [gender, setGender] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setGender(null);
    setLoaded(false);
    setError(null);
    if (!userId) return;
    void fetchMyUserRow().then(({ data, error: readError }) => {
      if (cancelled) return;
      if (readError || !data || data.id !== userId) {
        setError("Couldn't load your gender. Please try again.");
        return;
      }
      setGender(data.gender ?? null);
      setLoaded(true);
    }).catch(() => {
      if (!cancelled) setError("Couldn't load your gender. Please try again.");
    });
    return () => { cancelled = true; };
  }, [userId]);

  const active = gender === 'nonbinary' || gender === 'non_binary';
  const disabled = !userId || !loaded || saving;

  const toggle = async () => {
    if (disabled || !userId) return;
    const next = active ? null : 'nonbinary';
    setSaving(true);
    setError(null);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session || session.user.id !== userId) throw new Error('Not signed in');
      const { error: saveError } = await supabase.from('users')
        .update({ gender: next, gender_self_description: null } as any)
        .eq('id', userId).select('id').single();
      if (saveError) throw saveError;
      setGender(next);
      try { await onSaved?.(next); } catch { /* The server has saved the change. */ }
    } catch {
      setError("Couldn't save your gender. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <View testID={testIDPrefix + '-self'}>
      <Text style={styles.sub}>{GENDER_FIELD.label}</Text>
      <View style={styles.chipRow}>
        <Pressable
          testID={testIDPrefix + '-self-nonbinary'}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: active, disabled, busy: saving }}
          {...(Platform.OS === 'web' ? ({ 'aria-checked': active, 'aria-disabled': disabled } as any) : {})}
          disabled={disabled}
          onPress={() => { void toggle(); }}
          style={[styles.chip, active && styles.chipActive]}
        >
          {active ? <CheckIcon /> : null}
          <Text style={[styles.chipText, active && styles.chipTextActive]}>Nonbinary</Text>
        </Pressable>
      </View>
      <Text style={[styles.helper, styles.selfHelp]}>{GENDER_FIELD.help}</Text>
      {error ? <Text accessibilityRole="alert" style={[styles.helper, styles.selfHelp]}>{error}</Text> : null}
    </View>
  );
}

export function RenterGenderPrefControl({
  value,
  onChange,
  userId,
  nonbinaryEnabledOverride,
  testIDPrefix = 'renter-gender-pref',
  onSelfGenderSaved,
}: {
  value: string | null | undefined;
  onChange: (next: Exclude<CanonicalGenderPreference, 'same_gender'>) => void;
  userId?: string | null;
  nonbinaryEnabledOverride?: boolean;
  compact?: boolean;
  testIDPrefix?: string;
  onSelfGenderSaved?: (gender: string | null) => void | Promise<void>;
}) {
  const nonbinaryEnabled = useGenderNonbinaryFlag(nonbinaryEnabledOverride);
  const chips = getGenderPrefChips(nonbinaryEnabled);
  const selected = decodeGenderPrefToChips(value, nonbinaryEnabled);
  const isAny = selected.length === 0;

  const [pendingResolver, setPendingResolver] = useState<((ok: boolean) => void) | null>(null);

  const handleTap = async (key: 'any' | SharedLivingGenderChipKey) => {
    const next = selectSingleGenderPrefChip(key, nonbinaryEnabled);
    if (next === (value || 'any')) return;
    const ok = await gateGenderPreferenceChange({
      prev: value,
      next,
      userId,
      store: genderPreferenceConfirmStore,
      ask: () =>
        new Promise<boolean>((resolve) => {
          setPendingResolver(() => resolve);
        }),
    });
    if (ok) onChange(next);
  };

  return (
    <View style={styles.container} testID={testIDPrefix}>
      <Text style={styles.label} accessibilityRole="header">{RENTER_GENDER_PREF_LABEL}</Text>
      <Text style={styles.helper}>{RENTER_GENDER_PREF_HELPER}</Text>
      <View style={styles.chipRow} accessibilityRole="radiogroup" accessibilityLabel={RENTER_GENDER_PREF_LABEL}>
        {chips.map((chip) => {
          const active = chip.key === 'any' ? isAny : selected.includes(chip.key);
          return (
            <Pressable
              key={chip.key}
              testID={`${testIDPrefix}-chip-${chip.key}`}
              accessibilityRole="radio"
              accessibilityState={{ checked: active }}
              {...(Platform.OS === 'web' ? ({ 'aria-checked': active } as any) : {})}
              onPress={() => { void handleTap(chip.key); }}
              style={[styles.chip, active && styles.chipActive]}
            >
              {active ? <CheckIcon /> : null}
              <Text style={[styles.chipText, active && styles.chipTextActive]}>{chip.label}</Text>
            </Pressable>
          );
        })}
      </View>
      {nonbinaryEnabled ? <SelfNonbinaryControl userId={userId} testIDPrefix={testIDPrefix} onSaved={onSelfGenderSaved} /> : null}
      <OneTimeExplainerModal
        visible={pendingResolver !== null}
        onConfirm={() => {
          const r = pendingResolver;
          setPendingResolver(null);
          r?.(true);
        }}
        onCancel={() => {
          const r = pendingResolver;
          setPendingResolver(null);
          r?.(false);
        }}
      />
    </View>
  );
}

export function LiveInHostSharedHomePrefControl({
  attested,
  onToggleAttested,
  value,
  onChange,
  userId,
  nonbinaryEnabledOverride,
  testIDPrefix = 'host-shared-home-pref',
}: {
  attested: boolean;
  onToggleAttested: (next: boolean) => void;
  value: string | null | undefined;
  onChange: (next: Exclude<CanonicalGenderPreference, 'same_gender'>) => void;
  userId?: string | null;
  nonbinaryEnabledOverride?: boolean;
  testIDPrefix?: string;
}) {
  const nonbinaryEnabled = useGenderNonbinaryFlag(nonbinaryEnabledOverride);
  const chips = getGenderPrefChips(nonbinaryEnabled);
  const selected = attested ? decodeGenderPrefToChips(value, nonbinaryEnabled) : [];
  const isAny = selected.length === 0;

  const [pendingResolver, setPendingResolver] = useState<((ok: boolean) => void) | null>(null);

  const handleTap = async (key: 'any' | SharedLivingGenderChipKey) => {
    if (!attested) return;
    const next = selectSingleGenderPrefChip(key, nonbinaryEnabled);
    if (next === (value || 'any')) return;
    const ok = await gateGenderPreferenceChange({
      prev: value,
      next,
      userId,
      store: genderPreferenceConfirmStore,
      ask: () =>
        new Promise<boolean>((resolve) => {
          setPendingResolver(() => resolve);
        }),
    });
    if (ok) onChange(next);
  };

  return (
    <View style={styles.container} testID={testIDPrefix}>
      <Text style={styles.label} accessibilityRole="header">{HOST_SHARED_HOME_PREF_SECTION}</Text>
      <Text style={styles.helper}>{HOST_SHARED_HOME_PREF_HELPER}</Text>
      <View style={styles.chipRow} accessibilityRole="radiogroup" accessibilityLabel={HOST_SHARED_HOME_PREF_SECTION}>
        {chips.map((chip) => {
          const active = attested && (chip.key === 'any' ? isAny : selected.includes(chip.key));
          return (
            <Pressable
              key={chip.key}
              testID={`${testIDPrefix}-chip-${chip.key}`}
              disabled={!attested}
              accessibilityRole="radio"
              accessibilityState={{ checked: active, disabled: !attested }}
              {...(Platform.OS === 'web' ? ({ 'aria-checked': active, 'aria-disabled': !attested } as any) : {})}
              onPress={() => { void handleTap(chip.key); }}
              style={[styles.chip, active && styles.chipActive]}
            >
              {active ? <CheckIcon /> : null}
              <Text style={[styles.chipText, active && styles.chipTextActive]}>
                {chip.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <Pressable
        testID="live-in-attestation-checkbox"
        accessibilityRole="checkbox"
        accessibilityState={{ checked: attested }}
        {...(Platform.OS === 'web' ? ({ 'aria-checked': attested } as any) : {})}
        onPress={() => {
          const next = !attested;
          onToggleAttested(next);
          if (!next) onChange('any');
        }}
        style={styles.attestRow}
      >
        <View style={[styles.checkbox, attested && styles.checkboxChecked]}>
          {attested ? <CheckIcon white /> : null}
        </View>
        <Text style={styles.attestText}>{LIVE_IN_ATTESTATION_TEXT}</Text>
      </Pressable>


      <OneTimeExplainerModal
        visible={pendingResolver !== null}
        onConfirm={() => {
          const r = pendingResolver;
          setPendingResolver(null);
          r?.(true);
        }}
        onCancel={() => {
          const r = pendingResolver;
          setPendingResolver(null);
          r?.(false);
        }}
      />
    </View>
  );
}

export function SharedHomePreferencePublicBadge({
  listingType,
  liveInAttested,
  hostLivesIn,
  liveInPrefSuspended,
  preferredTenantGender,
  nonbinaryEnabledOverride,
  showFootnote = true,
  footnoteOnly = false,
}: {
  listingType?: string | null;
  liveInAttested?: boolean | null;
  hostLivesIn?: boolean | null;
  liveInPrefSuspended?: boolean | null;
  preferredTenantGender?: string | null;
  nonbinaryEnabledOverride?: boolean;
  showFootnote?: boolean;
  footnoteOnly?: boolean;
}) {
  const nonbinaryEnabled = useGenderNonbinaryFlag(nonbinaryEnabledOverride);
  const chipLabel = formatSharedHomePreferenceChip({
    listingType,
    liveInAttested,
    hostLivesIn,
    liveInPrefSuspended,
    preferredTenantGender,
    nonbinaryEnabled,
  });

  if (!chipLabel) return null;

  return (
    <View style={[styles.publicWrap, !showFootnote && styles.publicWrapInline]} testID="shared-home-pref-public-badge">
      {footnoteOnly ? null : <View style={styles.publicChip}>
        <Svg width={14} height={14} viewBox="0 0 24 24" fill="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" stroke="#111111" strokeWidth={2} fill="none" />
        </Svg>
        <Text style={styles.publicChipText}>{chipLabel}</Text>
      </View>}
      {showFootnote ? <Text style={styles.footnote}>{HOST_SHARED_HOME_FOOTNOTE}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 16,
    marginVertical: 12,
    width: '100%',
    maxWidth: 640,
    alignSelf: 'flex-start',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: 'rgba(17,17,17,0.08)',
    borderRadius: 16,
    ...(Platform.OS === 'web'
      ? ({ boxShadow: '0 1px 2px rgba(17,17,17,0.04), 0 6px 18px rgba(17,17,17,0.06)' } as any)
      : Platform.OS === 'android'
        ? { elevation: 3 }
        : { shadowColor: '#111111', shadowOpacity: 0.06, shadowRadius: 9, shadowOffset: { width: 0, height: 6 } }),
  },
  label: { ...DISPLAY, fontSize: 18, fontWeight: '700', color: '#111111', marginBottom: 4 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(17,17,17,0.16)',
    backgroundColor: '#FFFFFF',
    maxWidth: '100%',
  },
  chipActive: {
    borderWidth: 2,
    borderColor: '#111111',
    backgroundColor: '#FFE9E6',
    paddingHorizontal: 15,
    paddingVertical: 7,
  },
  chipText: { ...BODY, fontSize: 15, fontWeight: '600', color: '#111111', flexShrink: 1 },
  chipTextActive: { fontWeight: '700' },
  helper: { ...BODY, fontSize: 14, lineHeight: 20.3, color: '#5F6368', marginBottom: 12 },
  sub: { ...BODY, fontSize: 14, fontWeight: '700', color: '#111111', marginTop: 14, marginBottom: 8 },
  selfHelp: { marginTop: 8, marginBottom: 0 },
  attestRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    padding: 12,
    borderRadius: 12,
    backgroundColor: '#F2F3F5',
    borderWidth: 1,
    borderColor: 'rgba(17,17,17,0.08)',
    marginTop: 12,
  },
  checkbox: {
    width: 24,
    height: 24,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: '#111111',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  checkboxChecked: { backgroundColor: '#111111' },
  attestText: { ...BODY, flex: 1, fontSize: 14, lineHeight: 20.3, color: '#111111' },
  publicWrap: { gap: 6, width: '100%', maxWidth: '100%', flexShrink: 1, flexDirection: 'column' },
  publicWrapInline: { width: 'auto', alignSelf: 'flex-start', maxWidth: '100%', flexShrink: 1, minWidth: 0 },
  publicChip: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 28,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: '#F2F3F5',
    borderWidth: 1,
    borderColor: 'rgba(17,17,17,0.08)',
    maxWidth: '100%',
  },
  publicChipText: { ...BODY, minWidth: 0, fontSize: 14, fontWeight: '600', color: '#111111', flexShrink: 1 },
  footnote: { ...BODY, fontSize: 14, lineHeight: 20.3, color: '#5F6368', flexShrink: 1, width: '100%' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(17, 17, 17, 0.5)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 20,
    gap: 12,
  },
  modalTitle: { fontSize: 17, fontWeight: '700', color: '#1F1E1C' },
  modalBody: { fontSize: 14, lineHeight: 20, color: '#4A4640' },
  modalActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 6 },
  modalCancelBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#DDD6CE',
    backgroundColor: '#FFFFFF',
  },
  modalCancelText: { fontSize: 14, fontWeight: '600', color: '#3F3B36' },
  modalConfirmBtn: {
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: SHARED_LIVING_CORAL,
  },
  modalConfirmText: { fontSize: 14, fontWeight: '700', color: '#FFFFFF' },
});

export function SharedHomeHostLivesHereChip() {
  return (
    <View style={[styles.publicChip, { backgroundColor: '#FFFFFF' }]}>
      <Text style={styles.publicChipText}>Host lives here</Text>
    </View>
  );
}
