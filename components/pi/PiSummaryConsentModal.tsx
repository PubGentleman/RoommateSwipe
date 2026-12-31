/**
 * Pi AI Preference Summary Modal (Batch 4 Spec — R04 / 01-pi-modal-390.png).
 *
 * Rules:
 * - Centered white 20px-radius dialog (maxWidth 460) over rgba(17,17,17,0.48) scrim.
 * - Top-right 44x44 Close X button (accessibilityLabel="Close").
 * - Closing via X, Esc, or scrim counts as "Not now" and re-shows after 7 days.
 * - Equal side-by-side neutral radio cards ("Allow" / "Don't allow") with #111111 ink selected state.
 * - Coral (#FF5A4A) + ink (#111111) "Save choice" CTA.
 * - Pre-Jan 13 GO: saves choice locally in AsyncStorage only. Never writes user_ai_memory
 *   and never calls any new Pi profile RPC before the Jan 13 Pi GO.
 */
import React, { useEffect, useState } from 'react';
import { Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Feather } from '../VectorIcons';

export type PiSummaryChoice = 'allow' | 'deny';

export const PI_SUMMARY_CHOICE_KEY = 'rhome_pi_summary_choice_v1';
export const PI_SUMMARY_DISMISSED_AT_KEY = 'rhome_pi_summary_dismissed_at_v1';
export const PI_SUMMARY_RESHOW_DAYS = 7;
export const PI_SUMMARY_RESHOW_MS = PI_SUMMARY_RESHOW_DAYS * 24 * 60 * 60 * 1000;

const HEADING = Platform.OS === 'web' ? ('"Plus Jakarta Sans", Inter, system-ui, sans-serif' as any) : undefined;
const BODY = Platform.OS === 'web' ? ('Inter, system-ui, sans-serif' as any) : undefined;

export function shouldShowPiSummaryModal(
  savedChoice: string | null | undefined,
  dismissedAtMs: number | null | undefined,
  nowMs: number = Date.now(),
): boolean {
  if (savedChoice === 'allow' || savedChoice === 'deny') return false;
  if (typeof dismissedAtMs === 'number' && Number.isFinite(dismissedAtMs) && dismissedAtMs > 0) {
    if (nowMs - dismissedAtMs < PI_SUMMARY_RESHOW_MS) return false;
  }
  return true;
}

export async function loadPiSummaryModalEligibility(nowMs: number = Date.now()): Promise<{
  shouldShow: boolean;
  savedChoice: PiSummaryChoice | null;
  dismissedAtMs: number | null;
}> {
  try {
    const [choiceRaw, dismissedRaw] = await Promise.all([
      AsyncStorage.getItem(PI_SUMMARY_CHOICE_KEY),
      AsyncStorage.getItem(PI_SUMMARY_DISMISSED_AT_KEY),
    ]);
    const savedChoice: PiSummaryChoice | null =
      choiceRaw === 'allow' || choiceRaw === 'deny' ? choiceRaw : null;
    const parsed = dismissedRaw ? Number(dismissedRaw) : NaN;
    const dismissedAtMs = Number.isFinite(parsed) && parsed > 0 ? parsed : null;
    return {
      shouldShow: shouldShowPiSummaryModal(savedChoice, dismissedAtMs, nowMs),
      savedChoice,
      dismissedAtMs,
    };
  } catch {
    return { shouldShow: false, savedChoice: null, dismissedAtMs: null };
  }
}

export async function dismissPiSummaryModalNotNow(nowMs: number = Date.now()): Promise<void> {
  try {
    await AsyncStorage.setItem(PI_SUMMARY_DISMISSED_AT_KEY, String(nowMs));
  } catch {
    /* ignore storage error */
  }
}

export async function savePiSummaryChoiceLocal(choice: PiSummaryChoice): Promise<void> {
  try {
    await AsyncStorage.setItem(PI_SUMMARY_CHOICE_KEY, choice);
    await AsyncStorage.removeItem(PI_SUMMARY_DISMISSED_AT_KEY);
  } catch {
    /* ignore storage error */
  }
}

export interface PiSummaryConsentModalProps {
  visible: boolean;
  onDismissNotNow: () => void;
  onSaveChoice: (choice: PiSummaryChoice) => void;
  initialChoice?: PiSummaryChoice | null;
}

export function PiSummaryConsentModal({
  visible,
  onDismissNotNow,
  onSaveChoice,
  initialChoice = null,
}: PiSummaryConsentModalProps) {
  const [selected, setSelected] = useState<PiSummaryChoice | null>(initialChoice);

  useEffect(() => {
    if (visible) setSelected(initialChoice);
  }, [visible, initialChoice]);

  useEffect(() => {
    if (!visible || Platform.OS !== 'web' || typeof document === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onDismissNotNow();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [visible, onDismissNotNow]);

  if (!visible) return null;

  const handleSave = () => {
    if (!selected) return;
    onSaveChoice(selected);
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onDismissNotNow}
    >
      <Pressable
        style={s.scrim}
        onPress={onDismissNotNow}
        accessibilityRole="button"
        accessibilityLabel="Close"
        testID="pi-summary-modal-scrim"
      >
        <Pressable
          style={s.card}
          onPress={(e) => {
            if ((e as any)?.stopPropagation) (e as any).stopPropagation();
          }}
          accessibilityViewIsModal
          role={'dialog' as any}
          accessibilityLabel="Let Pi use AI to summarize your preferences?"
          testID="pi-summary-modal"
        >
          <View style={s.headRow}>
            <View style={s.titleGroup}>
              <View style={s.piMark} accessible={false}>
                <Text style={s.piSparkle}>✦</Text>
              </View>
              <Text style={s.title} accessibilityRole="header">
                Let Pi use AI to summarize your preferences?
              </Text>
            </View>
            <Pressable
              onPress={onDismissNotNow}
              accessibilityRole="button"
              accessibilityLabel="Close"
              testID="pi-summary-modal-close"
              style={({ focused }: any) => [s.closeBtn, focused ? s.focus : null]}
            >
              <Feather name="x" size={20} color="#111111" />
            </Pressable>
          </View>

          <Text style={s.body}>
            If you allow this, Rhome may send your profile answers and activity summary to our AI provider (xAI) so Pi can give more relevant NYC roommate and listing suggestions.
          </Text>

          <Text style={s.sub}>
            Closing this window counts as &ldquo;Not now&rdquo; and won&apos;t ask again for 7 days. Change anytime in Settings.
          </Text>

          <View style={s.radioGrid} accessibilityRole={'radiogroup' as any} testID="pi-summary-radiogroup">
            {([
              { key: 'allow' as const, label: 'Allow' },
              { key: 'deny' as const, label: "Don't allow" },
            ]).map((opt) => {
              const isSel = selected === opt.key;
              return (
                <Pressable
                  key={opt.key}
                  onPress={() => setSelected(opt.key)}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: isSel }}
                  accessibilityLabel={opt.label}
                  testID={`pi-summary-option-${opt.key}`}
                  style={({ focused }: any) => [
                    s.radioCard,
                    isSel ? s.radioCardSelected : null,
                    focused ? s.focus : null,
                  ]}
                >
                  <View style={[s.radioDot, isSel ? s.radioDotSelected : null]} />
                  <Text style={s.radioLabel}>{opt.label}</Text>
                </Pressable>
              );
            })}
          </View>

          <Pressable
            onPress={handleSave}
            disabled={!selected}
            accessibilityRole="button"
            accessibilityLabel="Save choice"
            accessibilityState={{ disabled: !selected }}
            testID="pi-summary-save"
            style={({ focused }: any) => [
              s.saveBtn,
              !selected ? s.saveBtnDisabled : null,
              focused ? s.focus : null,
            ]}
          >
            <Text style={s.saveBtnText}>Save choice</Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const s = StyleSheet.create({
  scrim: {
    flex: 1,
    backgroundColor: 'rgba(17,17,17,0.48)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  card: {
    width: '100%',
    maxWidth: 460,
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 20,
    gap: 14,
    ...(Platform.OS === 'web'
      ? ({ boxShadow: '0 20px 50px rgba(17,17,17,0.25)' } as any)
      : { shadowColor: '#111111', shadowOpacity: 0.25, shadowRadius: 24, shadowOffset: { width: 0, height: 12 }, elevation: 12 }),
  },
  headRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  titleGroup: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minWidth: 0,
  },
  piMark: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#FF5A4A',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  piSparkle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#111111',
  },
  title: {
    flex: 1,
    fontSize: 19,
    fontWeight: '800',
    lineHeight: 24,
    color: '#111111',
    letterSpacing: -0.3,
    fontFamily: HEADING,
  },
  closeBtn: {
    width: 44,
    height: 44,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : {}),
  },
  body: {
    fontSize: 15,
    lineHeight: 22.5,
    color: '#111111',
    fontFamily: BODY,
  },
  sub: {
    fontSize: 14,
    lineHeight: 20,
    color: '#4A4F55',
    fontFamily: BODY,
  },
  radioGrid: {
    flexDirection: 'row',
    gap: 10,
  },
  radioCard: {
    flex: 1,
    minHeight: 52,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: 'rgba(17,17,17,0.2)',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : {}),
  },
  radioCardSelected: {
    borderWidth: 2,
    borderColor: '#111111',
  },
  radioDot: {
    width: 18,
    height: 18,
    borderRadius: 999,
    borderWidth: 2,
    borderColor: '#4A4F55',
    backgroundColor: '#FFFFFF',
  },
  radioDotSelected: {
    borderColor: '#111111',
    backgroundColor: '#111111',
  },
  radioLabel: {
    fontSize: 15,
    fontWeight: '700',
    color: '#111111',
    fontFamily: BODY,
  },
  saveBtn: {
    width: '100%',
    minHeight: 48,
    borderRadius: 12,
    backgroundColor: '#FF5A4A',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : {}),
  },
  saveBtnDisabled: {
    opacity: 0.45,
  },
  saveBtnText: {
    fontSize: 16,
    fontWeight: '700',
    color: '#111111',
    fontFamily: BODY,
  },
  focus: {
    outlineStyle: 'solid',
    outlineWidth: 2,
    outlineColor: '#111111',
    outlineOffset: 2,
  } as any,
});

export default PiSummaryConsentModal;
