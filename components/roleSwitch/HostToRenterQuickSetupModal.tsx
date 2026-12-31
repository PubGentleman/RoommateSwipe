import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { B1, D3Button, D3Card, D3ErrorBanner, focusRingWeb } from '../d3/batch1Tokens';
import { setMyHostSetup } from '../../services/accountSetupService';
import { QuickSetupPrefsFields, NYC_QUICK_AREAS, type QuickSetupPrefsValue } from './QuickSetupPrefsFields';

export { NYC_QUICK_AREAS };

export const ALLOWED_ONBOARDING_STEPS = ['profile', 'plan', 'complete'] as const;
export type AllowedOnboardingStep = (typeof ALLOWED_ONBOARDING_STEPS)[number];

/** True when a profile row already carries enough renter preferences to browse Places directly. */
export function hasRenterQuickProfile(profile: any): boolean {
  if (!profile) return false;
  const hasBudget = (typeof profile.budget_max === 'number' && profile.budget_max > 0)
    || (typeof profile.budget_min === 'number' && profile.budget_min > 0);
  const hasAreas = Array.isArray(profile.preferred_neighborhoods) && profile.preferred_neighborhoods.length > 0;
  const hasMoveIn = typeof profile.move_in_date === 'string' && profile.move_in_date.trim().length > 0;
  return hasBudget && (hasAreas || hasMoveIn);
}

/**
 * 2-step quick setup for hosts tapping "Switch to renting" who don't yet have a renter profile.
 * Step 1: Budget & NYC areas
 * Step 2: Move-in date
 * Writes ONLY through existing services (updateProfile, setMyHostSetup, updateUser) and ONLY
 * triggers mode switch + navigation to Places AFTER the server succeeds.
 */
export function HostToRenterQuickSetupModal({
  visible,
  userId,
  onClose,
  onCompleted,
}: {
  visible: boolean;
  userId: string | undefined;
  onClose: () => void;
  onCompleted: () => Promise<void> | void;
}) {
  const [step, setStep] = useState<1 | 2>(1);
  const [prefs, setPrefs] = useState<QuickSetupPrefsValue>({
    budgetMin: '1200',
    budgetMax: '2200',
    moveInDate: '',
    neighborhoods: ['Williamsburg'],
    mustHaves: [],
  });
  const { budgetMin, budgetMax, moveInDate } = prefs;
  const areas = prefs.neighborhoods;
  const [flexible, setFlexible] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleContinue = () => {
    const minNum = Number(budgetMin.replace(/[^0-9]/g, ''));
    const maxNum = Number(budgetMax.replace(/[^0-9]/g, ''));
    if (!maxNum || maxNum < 300) {
      setError('Enter a monthly max budget of at least $300.');
      return;
    }
    if (minNum && minNum > maxNum) {
      setError('Minimum budget cannot exceed maximum budget.');
      return;
    }
    if (areas.length === 0) {
      setError('Pick at least one NYC neighborhood.');
      return;
    }
    setError(null);
    setStep(2);
  };

  const handleFinish = async () => {
    if (!userId) {
      setError('Sign in to save your renter preferences.');
      return;
    }
    const minNum = Number(budgetMin.replace(/[^0-9]/g, '')) || undefined;
    const maxNum = Number(budgetMax.replace(/[^0-9]/g, '')) || undefined;
    const cleanDate = flexible && !moveInDate.trim()
      ? new Date(Date.now() + 30 * 86400_000).toISOString().slice(0, 10)
      : moveInDate.trim();
    if (!cleanDate || !/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
      setError('Enter a move-in date as YYYY-MM-DD, or choose Flexible.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      // Write renter profile strictly through existing services; abort before switching if server fails.
      // Imported on demand so the sidebar drawer can host this modal without pulling Sentry/react-native into web tests.
      const { updateProfile, updateUser } = await import('../../services/profileService');
      await updateProfile(userId, {
        budget_min: minNum,
        budget_max: maxNum,
        preferred_neighborhoods: areas,
        move_in_date: cleanDate,
        lease_flexible: flexible,
      });
      await setMyHostSetup({ role: 'renter' });
      await updateUser(userId, { onboarding_step: 'complete' });
      await onCompleted();
    } catch (e: any) {
      setError(e?.message || 'Could not save your renter setup. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={saving ? undefined : onClose}>
      <View style={s.backdrop}>
        <ScrollView contentContainerStyle={s.scrollWrap} keyboardShouldPersistTaps="handled">
          <D3Card style={s.sheet} testID="host-to-renter-quick-setup">
            <View style={s.headerRow}>
              <Text style={s.stepBadge}>Step {step} of 2</Text>
              <Pressable onPress={saving ? undefined : onClose} accessibilityRole="button" accessibilityLabel="Cancel" style={s.cancelBtn}>
                <Text style={s.cancelText}>Cancel</Text>
              </Pressable>
            </View>

            <View style={s.progressTrack} accessibilityRole="progressbar" accessibilityValue={{ min: 1, max: 2, now: step }}>
              <View style={[s.progressBar, { backgroundColor: B1.coral }]} />
              <View style={[s.progressBar, { backgroundColor: step === 2 ? B1.coral : B1.progressUpcoming }]} />
            </View>

            {error ? <D3ErrorBanner message={error} onRetry={step === 2 ? handleFinish : undefined} /> : null}

            {step === 1 ? (
              <View style={{ gap: 16 }}>
                <View style={{ gap: 4 }}>
                  <Text style={s.h2}>Set your NYC budget & areas</Text>
                  <Text style={s.sub}>Quick setup before switching to renting. You can update this anytime in Profile & settings.</Text>
                </View>

                <QuickSetupPrefsFields step={1} value={prefs} onChange={setPrefs} flexible={flexible} onFlexibleChange={setFlexible} />

                <D3Button label="Continue →" onPress={handleContinue} testID="quick-setup-continue" style={{ minHeight: 48 }} />
              </View>
            ) : (
              <View style={{ gap: 16 }}>
                <View style={{ gap: 4 }}>
                  <Text style={s.h2}>When do you want to move in?</Text>
                  <Text style={s.sub}>We’ll tailor NYC Places around your target move-in window.</Text>
                </View>

                <QuickSetupPrefsFields step={2} value={prefs} onChange={setPrefs} flexible={flexible} onFlexibleChange={setFlexible} disabled={saving} />

                <View style={s.footerActions}>
                  <D3Button label="← Back" variant="outline" onPress={() => setStep(1)} disabled={saving} />
                  <D3Button
                    label={saving ? 'Saving…' : 'Browse NYC places'}
                    onPress={handleFinish}
                    busy={saving}
                    testID="quick-setup-finish"
                    style={{ flex: 1, minHeight: 48 }}
                  />
                </View>
              </View>
            )}
          </D3Card>
        </ScrollView>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(17, 17, 17, 0.44)',
    justifyContent: 'center',
    padding: 16,
  },
  scrollWrap: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  sheet: {
    width: '100%',
    maxWidth: 480,
    gap: 16,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  stepBadge: {
    fontSize: 14,
    fontWeight: '700',
    color: B1.ink,
    fontFamily: B1.fontBody,
  },
  cancelBtn: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  cancelText: {
    fontSize: 14,
    fontWeight: '600',
    color: B1.link,
    fontFamily: B1.fontBody,
  },
  progressTrack: {
    flexDirection: 'row',
    gap: 8,
  },
  progressBar: {
    flex: 1,
    height: 4,
    borderRadius: 2,
  },
  h2: {
    fontSize: 22,
    fontWeight: '800',
    color: B1.ink,
    fontFamily: B1.fontHeading,
  },
  sub: {
    fontSize: 15,
    lineHeight: 22,
    color: B1.inkSecondary,
    fontFamily: B1.fontBody,
  },
  row2: {
    flexDirection: 'row',
    gap: 12,
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
    color: B1.ink,
    fontFamily: B1.fontBody,
  },
  input: {
    minHeight: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: B1.mutedBorder,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 14,
    fontSize: 16,
    color: B1.ink,
    fontFamily: B1.fontBody,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: B1.mutedBorder,
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
  },
  chipActive: {
    backgroundColor: B1.coralTint,
    borderColor: B1.coral,
  },
  chipText: {
    fontSize: 14,
    fontWeight: '500',
    color: B1.ink,
    fontFamily: B1.fontBody,
  },
  footerActions: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
  },
});
