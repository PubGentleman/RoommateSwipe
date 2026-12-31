import { B8, B8Page, B8Grid, B8Card, B8Pill, B8Text, B8Button, B8Notice, BETA_LINE } from '../../components/batch8/b8ui';
import { BETA_MODE } from '../../constants/betaConfig';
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

  const done = badge?.status === 'approved';
  const pending = badge?.status === 'pending' || badge?.status === 'processing';
  const label = done ? 'Completed' : pending ? 'In progress' : ['declined', 'failed'].includes(String(badge?.status || '')) ? 'Action needed' : 'Not started';
  return (
    <B8Page title="Verification & screening" testID="background-check-b8">
      {loading ? <ActivityIndicator color={B8.ink} /> : (
        <B8Grid>
          <B8Card title="Optional screening report" right={<B8Pill label={label} tone={done ? 'ok' : 'neutral'} />} testID="background-check-status">
            <B8Text muted>You control whether to run an optional third-party identity check. It is an identity check only, not a background, criminal or credit check.</B8Text>
            {done ? <View style={{ marginTop: 12 }}><BackgroundCheckBadge badge={badge!} size="large" /></View> : null}
            {badge?.expiresAt ? <B8Text muted>Valid until {new Date(badge.expiresAt).toLocaleDateString()}</B8Text> : null}
            {pending ? <B8Text style={{ marginTop: 8 }}>Your identity check is being processed. We'll send you a notification when it's ready.</B8Text> : null}
            {!done && !pending ? (
              <>
                {BETA_MODE ? <View style={{ marginTop: 8 }}><B8Notice>{BETA_LINE}</B8Notice></View> : null}
                <B8Button label={starting ? 'Starting…' : 'Start identity check'} variant="coral" disabled={starting} onPress={handleStart} testID="background-check-start" style={{ marginTop: 12 }} />
              </>
            ) : null}
            {ENHANCED_CHECK_ENABLED && done && badge?.checkType === 'standard' ? (
              <B8Button label="Upgrade to Premium" onPress={() => { setSelectedPlan('premium'); handleStart(); }} style={{ marginTop: 12 }} />
            ) : null}
          </B8Card>
          <B8Card title="How it works">
            <B8Text>Government ID check</B8Text>
            <B8Text>Selfie match</B8Text>
            <B8Text muted style={{ marginTop: 8 }}>Your details are private. Others see only "{ID_VERIFIED_BADGE_LABEL}". Powered by Plaid Identity Verification.</B8Text>
            <B8Text muted>Valid for 12 months</B8Text>
            {ENHANCED_CHECK_ENABLED && !done && !pending ? (
              <B8Button label={selectedPlan === 'premium' ? 'Enhanced check selected' : 'Choose enhanced check'} onPress={() => setSelectedPlan(selectedPlan === 'premium' ? 'standard' : 'premium')} style={{ marginTop: 8 }} />
            ) : null}
          </B8Card>
        </B8Grid>
      )}
    </B8Page>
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
