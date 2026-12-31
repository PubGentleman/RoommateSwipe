import React, { useRef, useState } from 'react';
import {
  View,
  StyleSheet,
  Platform,
  Text,
} from 'react-native';
import { Feather } from '../../../components/VectorIcons';
import { HostRolePicker } from '../../../components/host/HostRolePicker';
import { useTheme } from '../../../hooks/useTheme';
import { Typography, Spacing } from '../../../constants/theme';
import { useAuth } from '../../../contexts/AuthContext';
import { useConfirm } from '../../../contexts/ConfirmContext';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import WebHostOnboardingScreen from '../../web/WebHostOnboardingScreen';
import { nativeHostOnboardingPending, setNativeHostOnboardingPending } from '../../../utils/nativeHostOnboarding';
import { navigationRef } from '../../../navigation/navigationRef';
import { useNavigation } from '@react-navigation/native';
import { isHostTypeEditable } from '../../../utils/hostTypeUtils';
import {
  HOST_LISTING_ROLES,
  listingRoleFromSettings,
  saveHostListingRole,
  isHostListingRoleComingSoon,
  storedHostTypeForRole,
  type HostListingRole,
} from '../../../utils/signupHostRoles';

// Dec 27 2026 (Errol): four host roles, from the shared metadata used by web host onboarding too.
const HOST_TYPES: Array<{
  id: HostListingRole;
  icon: string;
  label: string;
  description: string;
  color: string;
  hostOnly: boolean;
  comingSoon: boolean;
  lockWarning: string;
}> = HOST_LISTING_ROLES.map((r) => ({
  id: r.key,
  icon: r.icon,
  label: r.title,
  description: r.description,
  color: r.color,
  hostOnly: r.hostOnly,
  comingSoon: r.comingSoon,
  lockWarning: r.hostOnly
    ? `${r.title} accounts are host-only. To use Rhome as a renter, create a separate renter account.`
    : 'You can switch between Renter and Host mode at any time.',
}));

/** Preselect from the saved host_type (agent / company) or the remembered listing role. */
function initialRole(user: any): HostListingRole | null {
  const remembered = listingRoleFromSettings(user?.privacySettings);
  if (remembered) return remembered;
  if (user?.hostType === 'agent' || user?.hostType === 'company' || user?.hostType === 'landlord') return user.hostType;
  return null;
}

const BENEFITS_BY_TYPE: Record<string, Array<{ icon: string; text: string }>> = {
  individual: [
    { icon: 'users', text: 'Reach renters, including ID-verified ones' },
    { icon: 'dollar-sign', text: 'Start free with 1 listing. Upgrade any time for more.' },
    { icon: 'zap', text: 'Smart AI matching connects your listings to ideal tenants' },
    { icon: 'bell', text: 'Instant notifications when renters show interest' },
  ],
  agent: [
    { icon: 'users', text: 'Reach renters, including ID-verified ones' },
    { icon: 'dollar-sign', text: 'Start free with 1 listing. Upgrade any time for more.' },
    { icon: 'zap', text: 'Smart AI matching connects your listings to ideal tenants' },
    { icon: 'bell', text: 'Instant notifications when renters show interest' },
  ],
  company: [
    { icon: 'users', text: 'Reach renters, including ID-verified ones' },
    { icon: 'dollar-sign', text: 'Flat monthly plans. No per-match, per-lease or placement fees.' },
    { icon: 'zap', text: 'Smart AI matching connects your listings to ideal tenants' },
    { icon: 'bell', text: 'Instant notifications when renters show interest' },
  ],
};

export function HostTypeSelectScreen() {
  const { theme } = useTheme();
  const { user, updateUser, completeOnboardingStep } = useAuth();
  const { confirm, alert: showAlert } = useConfirm();
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const [selected, setSelected] = useState<HostListingRole | null>(initialRole(user));
  const [saving, setSaving] = useState(false);
  const initialRoleRef = useRef(initialRole(user));
  const [continuation, setContinuation] = useState<{
    role: HostListingRole;
    merged: Record<string, unknown> | null;
    lockedAt: string;
  } | null>(() => {
    const role = initialRoleRef.current;
    if (Platform.OS !== 'web' && user?.role === 'host' && user.onboardingStep !== 'complete' &&
        nativeHostOnboardingPending(user) && (role === 'live_in_host' || role === 'landlord')) {
      return { role, merged: user.privacySettings as unknown as Record<string, unknown>, lockedAt: user.hostTypeLockedAt || new Date().toISOString() };
    }
    return null;
  });
  const finishing = useRef(false);

  const isRenterSwitching = user?.role === 'renter' || user?.onboardingStep === 'complete';
  const hasValidLock = !!user?.hostTypeLockedAt && !!user?.hostType;
  const isLocked = hasValidLock && !isHostTypeEditable(user?.hostTypeLockedAt || null);
  const lockedType = isLocked
    ? (HOST_TYPES.find(t => t.id === initialRole(user)) ?? HOST_TYPES.find(t => t.id === 'live_in_host') ?? null)
    : null;

  const visibleTypes = HOST_TYPES;

  const selectedType = HOST_TYPES.find(t => t.id === selected);

  function handleSelect(typeId: HostListingRole) {
    if (isLocked) return;
    // Agent / Company stay "Coming soon" while the Dec 2 legal hold is in place.
    if (isHostListingRoleComingSoon(typeId)) return;
    setSelected(typeId);
  }

  async function handleContinue() {
    if (!selected || !user || saving || isHostListingRoleComingSoon(selected)) return;

    const isFromSettings = user.onboardingStep === 'complete';
    const typeInfo = HOST_TYPES.find(t => t.id === selected)!;

    if (selected === 'agent' || selected === 'company') {
      const ok = await confirm({
        title: `Continue as ${typeInfo.label}?`,
        message: `${typeInfo.lockWarning}\n\nThis selection cannot be changed later.`,
        confirmText: 'Continue',
        cancelText: 'Go Back',
      });
      if (ok) {
        await proceedWithSelection(selected, isFromSettings);
      }
      return;
    }

    // Individual — no extra confirmation needed
    await proceedWithSelection(selected, isFromSettings);
  }

  async function proceedWithSelection(
    role: HostListingRole,
    isFromSettings: boolean,
  ) {
    setSaving(true);
    try {
      const hostType = storedHostTypeForRole(role);
      // Roles save 1-to-1 to host_type (individual / landlord / agent / company); the role is also remembered on the account.
      const merged = await saveHostListingRole(user!.id, role, { lock: hostType === 'individual' || hostType === 'landlord' });
      if (hostType === 'company') {
        await updateUser({ hostType, role: 'host', hostTypeLockedAt: undefined, privacySettings: merged as any });
        navigation.navigate('HostCompanySetup');
      } else if (hostType === 'agent') {
        await updateUser({ hostType, role: 'host', hostTypeLockedAt: undefined, privacySettings: merged as any });
        navigation.navigate('HostAgentSetup');
      } else if (Platform.OS !== 'web') {
        // Continue with the shared Profile, First listing and Review steps. The navigator changes only when they finish.
        const nextSettings = isFromSettings ? merged : await setNativeHostOnboardingPending(user!.id, true);
        setContinuation({ role, merged: nextSettings, lockedAt: new Date().toISOString() });
      } else {
        await updateUser({
          hostType: hostType as any,
          role: 'host',
          hostTypeLockedAt: new Date().toISOString(),
          hasCompletedHostOnboarding: true,
          activeMode: 'host' as 'renter' | 'host',
          privacySettings: merged as any,
        });
        if (isFromSettings) {
          navigation.replace('HostSubscription');
        } else if (user?.onboardingStep === 'plan') {
          await completeOnboardingStep('complete');
        } else {
          await completeOnboardingStep('plan');
        }
      }
    } catch (e: any) {
      console.error(e);
      showAlert({ title: 'Something went wrong', message: e?.message || 'Please try again.' });
    } finally {
      setSaving(false);
    }
  }

  if (continuation && user) {
    const finishContinuation = async (target: 'dashboard' | 'listing', listingId: string | null, profile: { name: string; bio: string }) => {
      if (finishing.current) return;
      finishing.current = true;
      try {
        const isFromSettings = user.onboardingStep === 'complete';
        const hostType = storedHostTypeForRole(continuation.role);
        const settings = nativeHostOnboardingPending({ privacySettings: continuation.merged })
          ? await setNativeHostOnboardingPending(user.id, false)
          : continuation.merged;
        await updateUser({
          hostType: hostType as any,
          role: 'host',
          hostTypeLockedAt: continuation.lockedAt,
          hasCompletedHostOnboarding: true,
          activeMode: 'host' as 'renter' | 'host',
          privacySettings: settings as any,
          name: profile.name,
          profileData: { ...(user.profileData || {}), bio: profile.bio },
        });
        if (isFromSettings) {
          if (target === 'listing' && listingId) navigation.replace('Main', { screen: 'Dashboard', params: { screen: 'CreateEditListing', params: { propertyId: listingId } } });
          else navigation.replace('HostSubscription');
        } else {
          if (user.onboardingStep === 'plan') await completeOnboardingStep('complete');
          else await completeOnboardingStep('plan');
          if (target === 'listing' && listingId) {
            let tries = 0;
            const timer = setInterval(() => {
              tries += 1;
              try {
                const ref = navigationRef as any;
                const names: string[] = ref.isReady() ? (ref.getRootState()?.routeNames || []) : [];
                if (names.includes('WebHostListingDetail')) {
                  clearInterval(timer);
                  ref.navigate('WebHostListingDetail', { listingId });
                  return;
                }
              } catch { clearInterval(timer); }
              if (tries >= 40) clearInterval(timer);
            }, 250);
          }
        }
      } finally {
        finishing.current = false;
      }
    };
    return (
      <WebHostOnboardingScreen
        nativeContinuation={{
          role: continuation.role,
          onBack: () => {
            // Keep the resume marker until the host finishes; choosing a role again continues from the saved draft.
            setSelected(continuation.role);
            setContinuation(null);
          },
          onFinish: finishContinuation,
        }}
      />
    );
  }

  // --- Locked state: user already has a confirmed host type ---
  if (isLocked && lockedType && !(Platform.OS !== 'web' && user?.onboardingStep !== 'complete' && nativeHostOnboardingPending(user))) {
    return (
      <View
        style={[
          styles.container,
          {
            backgroundColor: theme.background,
            paddingTop: insets.top + Spacing.xl,
          },
        ]}
      >
        <Text style={[Typography.h2, { color: theme.text, marginBottom: 6 }]}>
          Your Host Type
        </Text>
        <Text
          style={[
            Typography.body,
            { color: theme.textSecondary, marginBottom: Spacing.xl },
          ]}
        >
          This was set when you joined as a host.
        </Text>

        <View
          style={[
            styles.typeCard,
            {
              backgroundColor: '#FFF5F4',
              borderColor: '#FF5A4A',
            },
          ]}
        >
          <View
            style={[
              styles.typeIcon,
              { backgroundColor: lockedType.id === 'landlord' ? '#F2F3F5' : '#FFF0EE' },
            ]}
          >
            <Feather name={lockedType.icon} size={22} color={lockedType.id === 'landlord' ? '#111111' : '#C62F28'} />
          </View>
          <View style={{ flex: 1 }}>
            <Text
              style={[
                Typography.body,
                { fontWeight: '700', color: theme.text },
              ]}
            >
              {lockedType.label}
            </Text>
            <Text style={[Typography.caption, { color: theme.textSecondary }]}>
              {lockedType.description}
            </Text>
          </View>
          <View style={[styles.checkCircle, { backgroundColor: '#FF5A4A' }]}>
            <Feather name="lock" size={13} color="#111111" />
          </View>
        </View>

        <View style={[styles.lockedNotice, { backgroundColor: theme.card, borderColor: theme.border }]}>
          <Feather name="info" size={15} color={theme.textSecondary} />
          <Text style={[Typography.caption, { color: theme.textSecondary, flex: 1 }]}>
            To change your host type, contact{' '}
            <Text style={{ color: theme.primary }}>hello@rhomeapp.io</Text>
          </Text>
        </View>
      </View>
    );
  }

  // --- Selection state ---
  // Dec 27 2026 (Errol): Designer Option 2 "Split NYC" visual redesign, shared across mobile web, desktop web, iOS and Android.
  const goBack = () => {
    try {
      if (navigation.canGoBack?.()) navigation.goBack();
    } catch {
      /* root of the onboarding stack: nothing to go back to */
    }
  };

  return (
    <HostRolePicker
      selected={selected}
      onSelect={handleSelect}
      onContinue={handleContinue}
      onBack={goBack}
      saving={saving}
    >
      {/* Host-only notice — shown when agent or company is selected */}
      {selectedType?.hostOnly && (
        <View
          style={[
            styles.hostOnlyBanner,
            { backgroundColor: '#F59E0B15', borderColor: '#F59E0B40' },
          ]}
        >
          <Feather name="info" size={15} color="#F59E0B" />
          <Text style={[Typography.caption, { color: theme.text, flex: 1 }]}>
            <Text style={{ fontWeight: '700' }}>Host-only account. </Text>
            To use Rhome as a renter, create a separate renter account.
          </Text>
        </View>
      )}

      {selected ? (
        <View style={[styles.benefitsSection, { borderTopColor: theme.border }]}>
          <Text style={[styles.benefitsTitle, { color: theme.text }]}>
            Why list on Rhome?
          </Text>
          {(BENEFITS_BY_TYPE[selected === 'live_in_host' || selected === 'landlord' ? 'individual' : selected] || []).map((item, i) => (
            <View key={i} style={styles.benefitRow}>
              <View style={[styles.benefitIcon, { backgroundColor: '#F2F3F5' }]}>
                <Feather name={item.icon} size={14} color="#111111" />
              </View>
              <Text style={[styles.benefitText, { color: theme.textSecondary }]}>{item.text}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </HostRolePicker>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: Spacing.lg,
  },
  typeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: Spacing.md,
    borderRadius: 16,
    borderWidth: 1.5,
    marginBottom: Spacing.sm,
    gap: Spacing.sm,
  },
  typeIcon: {
    width: 48,
    height: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkCircle: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hostOnlyBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    padding: Spacing.sm,
    borderRadius: 12,
    borderWidth: 1,
    marginTop: Spacing.xs,
  },
  lockedNotice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    padding: Spacing.sm,
    borderRadius: 12,
    borderWidth: 1,
    marginTop: Spacing.lg,
  },
  comingSoonBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: '#EEF0F3',
    borderWidth: 1,
    borderColor: '#D9DCE1',
  },
  comingSoonText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#4A4F55',
  },
  continueBtn: {
    paddingVertical: 16,
    borderRadius: 14,
    alignItems: 'center',
  },
  benefitsSection: {
    marginTop: Spacing.xl,
    paddingTop: Spacing.lg,
    borderTopWidth: 1,
  },
  benefitsTitle: {
    fontSize: 15,
    fontWeight: '700',
    marginBottom: Spacing.md,
  },
  benefitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 12,
  },
  benefitIcon: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  benefitText: {
    fontSize: 14,
    flex: 1,
  },
});
