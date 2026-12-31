import React, { useEffect, useState } from 'react';
import { View, Text, Platform } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useAuth } from '../../contexts/AuthContext';
import { BETA_MODE } from '../../constants/betaConfig';
import { PlanSelectionScreen as PostBetaPlanSelectionScreen } from './PlanSelectionScreen';
import { RENTER_PAID_PLANS, PLANS } from '../../supabase/functions/_shared/pricing.ts';
import { SUPER_MESSAGE_DAILY_LIMIT, weeklyAllowanceForPlan } from '../../supabase/functions/_shared/superMessageCatalog.ts';
import { notify } from '../../components/batch8/b8notify';
import {
  B8, B8Page, B8Grid, B8Card, B8Text, B8Button, B8Notice, B8Pill,
  BETA_LINE, BETA_PILL, FREE_TO_START, DISPLAY,
} from '../../components/batch8/b8ui';

/** O10 Plan selection onboarding gate. Free is pre-selected; paid plans are previews during beta. */
export function OnboardingPlanB8Screen() {
  const navigation = useNavigation<any>();
  const { user, completeOnboardingStep } = useAuth() as any;
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(false);
  const isHost = user?.role === 'host' || !!user?.hostType || !!user?.hostTypeLockedAt;
  const previewHost = user?.hostType === 'agent' ? PLANS.agent_solo : user?.hostType === 'company' ? PLANS.company_starter : PLANS.host_starter;

  useEffect(() => {
    if (user?.role === 'host' && user?.hostType === 'individual') {
      Promise.resolve(completeOnboardingStep('complete')).catch(() => notify('Could not finish setup. Please try again.'));
    }
  }, [user?.role, user?.hostType]);

  if (!BETA_MODE) return <PostBetaPlanSelectionScreen />;

  const finish = async () => {
    setBusy(true);
    try {
      await completeOnboardingStep('complete');
      if (Platform.OS === 'web') navigation.navigate(isHost ? 'WebHostDashboard' : 'WebExplore');
    } catch (e: any) {
      notify(e?.message || 'Could not finish setup. Please try again.');
    }
    setBusy(false);
  };

  const plus = RENTER_PAID_PLANS.renter_plus;
  const previewName = isHost ? previewHost.label : plus.label;
  const previewCents = isHost ? (previewHost.monthlyCents ?? 0) : plus.monthlyCents;
  const weekly = isHost ? weeklyAllowanceForPlan(previewHost.accountType, previewHost.id) : weeklyAllowanceForPlan('renter', 'plus');

  return (
    <B8Page title="Choose your plan" testID="onboarding-plan-b8">
      <View style={{ gap: 8 }}>
        <Text style={[{ fontSize: 24, lineHeight: 30, fontWeight: '800', color: B8.ink }, DISPLAY]} accessibilityRole="header">Welcome to Rhome</Text>
        <B8Text muted>{FREE_TO_START}</B8Text>
        <B8Notice>{BETA_LINE}</B8Notice>
      </View>
      <B8Grid>
        <B8Card title="Free ($0)" right={<B8Pill label="Selected" tone="ok" />} testID="onboarding-plan-free" style={{ borderColor: B8.ink, borderWidth: 2 }}>
          <B8Text muted>Full beta access · {SUPER_MESSAGE_DAILY_LIMIT + ' Super/day'}</B8Text>
        </B8Card>
        <B8Card title={previewName + ' ($' + (previewCents / 100).toFixed(2) + '/mo after beta)'} right={<B8Pill label={BETA_PILL} />} testID="onboarding-plan-preview">
          <B8Text muted>
            {isHost
              ? (previewHost.listings === -1 ? 'Unlimited listings' : previewHost.listings + ' listings') + ' · ' + weekly + ' Super/week'
              : plus.dailyRoommateSwipes + ' swipes/day · ' + plus.piPerDay + ' Pi messages/day · ' + weekly + ' Super/week'}
          </B8Text>
          <B8Button label={preview ? 'Hide preview' : 'Preview'} variant="outline" onPress={() => setPreview((v) => !v)} testID="onboarding-plan-preview-button" style={{ marginTop: 8, alignSelf: 'flex-start' }} />
          {preview ? (
            <View style={{ marginTop: 8, gap: 4 }} testID="onboarding-plan-preview-details">
              <B8Text muted>{previewName + ' is coming soon. Paid prices apply only after beta.'}</B8Text>
              {isHost ? (
                <B8Text muted>{previewHost.claimsPerMonth + ' claims a month · ' + (previewHost.activeGroups === -1 ? 'Unlimited' : previewHost.activeGroups) + ' active groups'}</B8Text>
              ) : (
                <B8Text muted>{plus.activeRoommateGroups + ' active roommate group' + (plus.activeRoommateGroups === 1 ? '' : 's')}</B8Text>
              )}
            </View>
          ) : null}
        </B8Card>
      </B8Grid>
      <B8Button label={busy ? 'Continuing…' : 'Continue to Rhome'} variant="coral" disabled={busy} onPress={finish} testID="onboarding-plan-continue" />
    </B8Page>
  );
}

export default OnboardingPlanB8Screen;
