import React, { useState, useEffect } from 'react'
import { View, StyleSheet, ActivityIndicator, Pressable, Platform } from 'react-native'
import { Feather } from '../../components/VectorIcons'
import { ThemedText } from '../../components/ThemedText'
import { useTheme } from '../../hooks/useTheme'
import { useAuth } from '../../contexts/AuthContext'
import { useConfirm } from '../../contexts/ConfirmContext'
import { Spacing, BorderRadius, Typography } from '../../constants/theme'
import { ScreenScrollView } from '../../components/ScreenScrollView'
import { startBackgroundCheck, getMyBackgroundCheck, pollVerificationStatus, BackgroundCheckBadge as BadgeType } from '../../services/backgroundCheckService'
import { BackgroundCheckBadge } from '../../components/BackgroundCheckBadge'
import * as WebBrowser from 'expo-web-browser'
import { ID_VERIFIED_BADGE_LABEL, ENHANCED_CHECK_ENABLED, sandboxMayAwardBadge } from '../../constants/verification'
import WebBackgroundCheckScreen from '../web/WebBackgroundCheckScreen';

import { palette } from '../../constants/tokens';
export const BackgroundCheckScreen = ({ navigation }: any) => {
  if (Platform.OS === 'web') return <WebBackgroundCheckScreen />;
  const { theme } = useTheme()
  const styles = createStyles(theme);
  const { user } = useAuth()
  const { alert, confirm } = useConfirm()
  const [loading, setLoading] = useState(true)
  const [starting, setStarting] = useState(false)
  const [badge, setBadge] = useState<BadgeType | null>(null)
  const [selectedPlan, setSelectedPlan] = useState<'standard' | 'premium'>('standard')

  const isDev = __DEV__

  useEffect(() => {
    loadBadge()
  }, [])

  const loadBadge = async () => {
    setLoading(true)
    try {
      const result = await getMyBackgroundCheck(user!.id)
      setBadge(result)
    } catch (_e) {}
    setLoading(false)
  }

  const handleStart = async () => {
    if (isDev) {
      const confirmed = await confirm({
        title: 'Dev Mode',
        message: 'Simulate ID verification approval (dev only)?',
        confirmText: 'Approve',
        variant: 'info',
      })
      if (confirmed) {
        setBadge({
          status: 'approved',
          identityVerified: true,
          criminalClear: false, // Legal A3: an ID check never implies criminal history
          checkType: 'standard',
          expiresAt: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
        })
      }
      return
    }

    setStarting(true)
    try {
      const result = await startBackgroundCheck(selectedPlan)

      if (result.sandbox || !result.shareableUrl) {
        // Legal A3: a sandbox result can never award a badge in a production build.
        if (!sandboxMayAwardBadge(!__DEV__)) {
          await alert({ title: 'Verification unavailable', message: 'ID verification is not available right now. Please try again later.', variant: 'info' })
          setStarting(false)
          return
        }
        setBadge({
          status: 'approved',
          identityVerified: true,
          criminalClear: false, // Legal A3: an ID check never implies criminal history
          checkType: 'standard',
          expiresAt: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
        })
        await alert({
          title: 'Verification Complete',
          message: 'Sandbox mode: Your verification has been auto-approved for testing.',
          variant: 'info',
        })
      } else {
        await WebBrowser.openBrowserAsync(result.shareableUrl)
        const updatedBadge = await pollVerificationStatus(result.idvId)
        setBadge(updatedBadge)
        if (updatedBadge.status === 'pending' || updatedBadge.status === 'processing') {
          await alert({
            title: 'Verification In Progress',
            message: 'Your identity verification is being reviewed. We\'ll notify you when it\'s complete.',
            variant: 'info',
          })
        }
      }
    } catch (err: any) {
      await alert({ title: 'Error', message: err.message || 'Something went wrong', variant: 'warning' })
    }
    setStarting(false)
  }

  if (loading) {
    return (
      <View style={[styles.loadingContainer, { backgroundColor: theme.background }]}>
        <ActivityIndicator color={theme.primary} size="large" />
      </View>
    )
  }

  if (badge?.status === 'approved') {
    return (
      <ScreenScrollView>
        <View style={[styles.successCard, { backgroundColor: theme.backgroundSecondary }]}>
          <Feather name="shield" size={60} color="#4CAF50" />
          <ThemedText style={[Typography.h2, { color: theme.text, marginTop: Spacing.md }]}>
            ID verified
          </ThemedText>
          <ThemedText style={[Typography.body, { color: theme.textSecondary, textAlign: 'center', marginTop: Spacing.sm }]}>
            Your profile shows "{ID_VERIFIED_BADGE_LABEL}". This confirms your identity only; it is not a background, criminal or credit check.
          </ThemedText>
          <View style={{ marginTop: Spacing.lg }}>
            <BackgroundCheckBadge badge={badge} size="large" />
          </View>
          {badge.expiresAt ? (
            <ThemedText style={[Typography.caption, { color: theme.textSecondary, marginTop: Spacing.md }]}>
              Valid until {new Date(badge.expiresAt).toLocaleDateString()}
            </ThemedText>
          ) : null}
        </View>

        {ENHANCED_CHECK_ENABLED && badge.checkType === 'standard' ? (
          <Pressable
            style={[styles.upgradeCard, { backgroundColor: theme.backgroundSecondary }]}
            onPress={() => {
              setSelectedPlan('premium')
              handleStart()
            }}
          >
            <Feather name="credit-card" size={24} color="#FF9800" />
            <View style={{ flex: 1 }}>
              <ThemedText style={[Typography.body, { color: theme.text, fontWeight: '600' }]}>
                Upgrade to Premium
              </ThemedText>
              <ThemedText style={[Typography.caption, { color: theme.textSecondary }]}>
                Enhanced verification with additional checks. Premium renters get priority.
              </ThemedText>
            </View>
            <Feather name="chevron-right" size={20} color={theme.textSecondary} />
          </Pressable>
        ) : null}
      </ScreenScrollView>
    )
  }

  if (badge?.status === 'pending' || badge?.status === 'processing') {
    return (
      <View style={[styles.loadingContainer, { backgroundColor: theme.background }]}>
        <ActivityIndicator size="large" color={theme.primary} />
        <ThemedText style={[Typography.h3, { color: theme.text, textAlign: 'center', marginTop: Spacing.lg }]}>
          Your verification is being processed...
        </ThemedText>
        <ThemedText style={[Typography.body, { color: theme.textSecondary, textAlign: 'center', marginTop: Spacing.sm }]}>
          We'll send you a notification when it's ready.
        </ThemedText>
      </View>
    )
  }

  return (
    <ScreenScrollView>
      <ThemedText style={[Typography.h2, { color: theme.text }]}>Verify your ID</ThemedText>
      <ThemedText style={[Typography.body, { color: theme.textSecondary, marginTop: Spacing.sm, marginBottom: Spacing.lg }]}>
        Confirm you are who you say you are. This is an identity check only, not a background, criminal or credit check.
      </ThemedText>

      <Pressable
        style={[
          styles.planCard,
          { backgroundColor: theme.backgroundSecondary },
          selectedPlan === 'standard' ? styles.planCardSelected : undefined,
        ]}
        onPress={() => setSelectedPlan('standard')}
      >
        <View style={styles.planHeader}>
          <ThemedText style={[Typography.h3, { color: theme.text, flex: 1 }]}>Identity Check</ThemedText>
          <ThemedText style={[Typography.h3, { color: theme.primary }]}>$2</ThemedText>
        </View>
        <ThemedText style={[styles.planFeature, { color: theme.textSecondary }]}>Government ID verification</ThemedText>
        <ThemedText style={[styles.planFeature, { color: theme.textSecondary }]}>Selfie match confirmation</ThemedText>
        <ThemedText style={[styles.planFeature, { color: theme.textSecondary }]}>"{ID_VERIFIED_BADGE_LABEL}" badge</ThemedText>
        <ThemedText style={[styles.planFeature, { color: theme.textSecondary }]}>KYC compliance check</ThemedText>
        <ThemedText style={[Typography.caption, { color: theme.textSecondary, marginTop: Spacing.sm }]}>Valid for 12 months</ThemedText>
      </Pressable>

      {/* Legal A3: "Enhanced Check" hidden — it ran the same identity template and its listed extras did not exist. */}
      {ENHANCED_CHECK_ENABLED ? (
      <Pressable
        style={[
          styles.planCard,
          { backgroundColor: theme.backgroundSecondary },
          selectedPlan === 'premium' ? styles.planCardSelected : undefined,
        ]}
        onPress={() => setSelectedPlan('premium')}
      >
        <View style={styles.planHeader}>
          <ThemedText style={[Typography.h3, { color: theme.text, flex: 1 }]}>Enhanced Check</ThemedText>
          <ThemedText style={[Typography.h3, { color: theme.primary }]}>$5</ThemedText>
          <View style={styles.popularBadge}>
            <ThemedText style={styles.popularText}>Most Popular</ThemedText>
          </View>
        </View>
        <ThemedText style={[styles.planFeature, { color: theme.textSecondary }]}>Everything in Identity Check</ThemedText>
        <ThemedText style={[styles.planFeature, { color: theme.textSecondary }]}>Enhanced document verification</ThemedText>
        <ThemedText style={[styles.planFeature, { color: theme.textSecondary }]}>Address history verification</ThemedText>
        <ThemedText style={[styles.planFeature, { color: theme.textSecondary }]}>Verified badge on profile</ThemedText>
        <ThemedText style={[Typography.caption, { color: theme.textSecondary, marginTop: Spacing.sm }]}>Valid for 12 months</ThemedText>
      </Pressable>
      ) : null}

      <View style={styles.trustNote}>
        <Feather name="lock" size={14} color={theme.textSecondary} />
        <ThemedText style={[Typography.caption, { color: theme.textSecondary, flex: 1, lineHeight: 18 }]}>
          Your verification details are private. Others see only "{ID_VERIFIED_BADGE_LABEL}". Powered by Plaid.
        </ThemedText>
      </View>

      <Pressable
        style={[styles.startButton, starting ? { opacity: 0.6 } : undefined]}
        onPress={handleStart}
        disabled={starting}
      >
        {starting ? (
          <ActivityIndicator color={theme.text} />
        ) : (
          <ThemedText style={styles.startButtonText}>
            Start ID check — $2
          </ThemedText>
        )}
      </Pressable>

      <View style={styles.poweredBy}>
        <Feather name="shield" size={14} color={theme.textSecondary} />
        <ThemedText style={[Typography.caption, { color: theme.textSecondary }]}>
          Powered by Plaid Identity Verification
        </ThemedText>
      </View>
    </ScreenScrollView>
  )
}

const createStyles = (theme: any) => StyleSheet.create({
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.xl,
  },
  successCard: {
    alignItems: 'center',
    padding: Spacing.xl,
    borderRadius: BorderRadius.lg,
    marginBottom: Spacing.md,
  },
  upgradeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    borderRadius: BorderRadius.lg,
    padding: Spacing.md,
    marginTop: Spacing.md,
  },
  planCard: {
    borderRadius: BorderRadius.lg,
    padding: Spacing.lg,
    marginBottom: Spacing.md,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  planCardSelected: {
    borderColor: palette.coral,
  },
  planHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: Spacing.md,
  },
  popularBadge: {
    backgroundColor: palette.coral,
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 3,
    marginLeft: Spacing.sm,
  },
  popularText: {
    color: theme.text,
    fontSize: 11,
    fontWeight: '700',
  },
  planFeature: {
    fontSize: 14,
    marginBottom: 4,
  },
  trustNote: {
    flexDirection: 'row',
    gap: Spacing.sm,
    marginBottom: Spacing.lg,
    alignItems: 'flex-start',
  },
  startButton: {
    backgroundColor: palette.coral,
    borderRadius: BorderRadius.lg,
    padding: Spacing.md,
    alignItems: 'center',
    marginBottom: Spacing.md,
  },
  startButtonText: {
    color: theme.text,
    fontSize: 17,
    fontWeight: '700',
  },
  poweredBy: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: Spacing.xs,
    marginBottom: Spacing.xl,
  },
})
