import React, { useState } from 'react';
import { Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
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
  toggleGenderPrefChip,
  type CanonicalGenderPreference,
  type SharedLivingGenderChipKey,
} from '../constants/sharedLivingGenderPref';
import { GENDER_PREFERENCE_CONFIRM } from '../constants/genderFieldCopy';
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

export function RenterGenderPrefControl({
  value,
  onChange,
  userId,
  nonbinaryEnabledOverride,
  compact = false,
  testIDPrefix = 'renter-gender-pref',
}: {
  value: string | null | undefined;
  onChange: (next: Exclude<CanonicalGenderPreference, 'same_gender'>) => void;
  userId?: string | null;
  nonbinaryEnabledOverride?: boolean;
  compact?: boolean;
  testIDPrefix?: string;
}) {
  const nonbinaryEnabled = useGenderNonbinaryFlag(nonbinaryEnabledOverride);
  const chips = getGenderPrefChips(nonbinaryEnabled);
  const selected = decodeGenderPrefToChips(value, nonbinaryEnabled);
  const isAny = selected.length === 0;

  const [pendingResolver, setPendingResolver] = useState<((ok: boolean) => void) | null>(null);

  const handleTap = async (key: 'any' | SharedLivingGenderChipKey) => {
    const next = toggleGenderPrefChip(value, key, nonbinaryEnabled);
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
    <View style={[styles.container, compact && styles.containerCompact]} testID={testIDPrefix}>
      <Text style={styles.label}>{RENTER_GENDER_PREF_LABEL}</Text>
      <View style={styles.chipRow}>
        {chips.map((chip) => {
          const active = chip.key === 'any' ? isAny : selected.includes(chip.key);
          return (
            <Pressable
              key={chip.key}
              testID={`${testIDPrefix}-chip-${chip.key}`}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: active }}
              {...(Platform.OS === 'web' ? ({ 'aria-checked': active } as any) : {})}
              onPress={() => { void handleTap(chip.key); }}
              style={[styles.chip, active && styles.chipActive]}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>{chip.label}</Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={styles.helper}>{RENTER_GENDER_PREF_HELPER}</Text>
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
    const next = toggleGenderPrefChip(value, key, nonbinaryEnabled);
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
      <Text style={styles.label}>{HOST_SHARED_HOME_PREF_SECTION}</Text>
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
          {attested ? <Feather name="check" size={13} color="#FFFFFF" /> : null}
        </View>
        <Text style={styles.attestText}>{LIVE_IN_ATTESTATION_TEXT}</Text>
      </Pressable>

      <View style={[styles.chipRow, !attested && styles.chipRowLocked]}>
        {chips.map((chip) => {
          const active = attested && (chip.key === 'any' ? isAny : selected.includes(chip.key));
          return (
            <Pressable
              key={chip.key}
              testID={`${testIDPrefix}-chip-${chip.key}`}
              disabled={!attested}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: active, disabled: !attested }}
              {...(Platform.OS === 'web' ? ({ 'aria-checked': active, 'aria-disabled': !attested } as any) : {})}
              onPress={() => { void handleTap(chip.key); }}
              style={[styles.chip, active && styles.chipActive, !attested && styles.chipDisabled]}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive, !attested && styles.chipTextDisabled]}>
                {chip.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <Text style={styles.helper}>{HOST_SHARED_HOME_PREF_HELPER}</Text>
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
}: {
  listingType?: string | null;
  liveInAttested?: boolean | null;
  hostLivesIn?: boolean | null;
  liveInPrefSuspended?: boolean | null;
  preferredTenantGender?: string | null;
  nonbinaryEnabledOverride?: boolean;
  showFootnote?: boolean;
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
      <View style={styles.publicChip}>
        <Text style={styles.publicChipText}>{chipLabel}</Text>
      </View>
      {showFootnote ? <Text style={styles.footnote}>{HOST_SHARED_HOME_FOOTNOTE}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 10 },
  containerCompact: { gap: 8 },
  label: { fontSize: 14, fontWeight: '700', color: '#1F1E1C' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chipRowLocked: { opacity: 0.5 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#DDD6CE',
    backgroundColor: '#FFFFFF',
  },
  chipActive: {
    borderColor: SHARED_LIVING_CORAL,
    backgroundColor: SHARED_LIVING_CORAL,
  },
  chipDisabled: {
    backgroundColor: '#F5F2EE',
    borderColor: '#E5DFD8',
  },
  chipText: { fontSize: 13, fontWeight: '600', color: '#3F3B36' },
  chipTextActive: { color: '#FFFFFF' },
  chipTextDisabled: { color: '#9B948B' },
  helper: { fontSize: 12, lineHeight: 17, color: '#6E685F' },
  attestRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 4 },
  checkbox: {
    width: 20,
    height: 20,
    borderRadius: 5,
    marginTop: 1,
    borderWidth: 2,
    borderColor: '#9B948B',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  checkboxChecked: {
    borderColor: SHARED_LIVING_CORAL,
    backgroundColor: SHARED_LIVING_CORAL,
  },
  attestText: { flex: 1, fontSize: 13, lineHeight: 18, color: '#3F3B36' },
  publicWrap: { gap: 6, marginTop: 6, width: '100%', maxWidth: '100%', flexShrink: 1 },
  publicWrapInline: { marginTop: 0, width: 'auto' },
  publicChip: {
    alignSelf: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#FFF0EE',
    borderWidth: 1,
    borderColor: '#FFCDC7',
  },
  publicChipText: { fontSize: 12, fontWeight: '700', color: '#C93829' },
  footnote: { fontSize: 12, lineHeight: 16, color: '#6E685F', flexShrink: 1, width: '100%' },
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
