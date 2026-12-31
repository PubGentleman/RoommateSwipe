import React, { useEffect, useState } from 'react';
import { Platform, View, ActivityIndicator } from 'react-native';
import { useAuth } from '../../contexts/AuthContext';
import { resolveAccountPlan, resolvePlanId } from '../../supabase/functions/_shared/pricing.ts';
import { isHostSide, resolveAppRole } from '../../utils/roleAccess';
import WebPricingScreen from './marketing/WebPricingScreen';
import { PublicBatch3Shell } from './marketing/_publicBatch3Shell';
import { getSubscription } from '../../services/subscriptionService';
import type { HostType } from '../../constants/hostPlansByType';
import ManageSubscriptionPanel from '../../components/batch8/ManageSubscriptionPanel';

// Normal visits show Redesign Batch 3 pricing; management visits show Batch 8 Manage subscription.
export default function WebHostPricingScreen({ route }: { route?: { params?: { legacyManagement?: boolean } } }) {
  if (Platform.OS === 'web' && !route?.params?.legacyManagement) {
    return <HostPricingRedesign />;
  }
  return <ManageSubscriptionPanel />;
}

function HostPricingRedesign() {
  const { user } = useAuth();
  const type = (user?.hostType as HostType) ?? 'individual';
  const accountType = type === 'agent' || type === 'company' ? type : 'host';
  const [currentPlanId, setCurrentPlanId] = useState<string | null | undefined>(undefined);
  const agentPlan = (user as any)?.agentPlan as string | undefined;

  useEffect(() => {
    let live = true;
    setCurrentPlanId(undefined);
    if (!user?.id) { setCurrentPlanId(null); return; }
    getSubscription(user.id)
      .then((sub) => {
        if (!live) return;
        if (accountType === 'agent') {
          const raw = agentPlan || (sub?.plan as string | undefined);
          if (!raw) { setCurrentPlanId('agent_free'); return; }
          const id = String(raw).startsWith('agent_') || raw === 'free' || raw === 'none' ? String(raw) : 'agent_' + raw;
          setCurrentPlanId(resolvePlanId(id, 'agent'));
        } else {
          setCurrentPlanId(resolveAccountPlan({
            role: 'host',
            hostType: accountType === 'company' ? 'company' : 'individual',
            subscriptionPlan: (sub?.plan as string | undefined) || undefined,
          }));
        }
      })
      .catch(() => { if (live) setCurrentPlanId(null); });
    return () => { live = false; };
  }, [user?.id, accountType, agentPlan]);

  if (currentPlanId === undefined) {
    return <PublicBatch3Shell active="WebPricing"><View style={{ padding: 64, alignItems: 'center' }}><ActivityIndicator color="#111111" /></View></PublicBatch3Shell>;
  }
  return <WebPricingScreen initialTab={!!user && isHostSide(resolveAppRole(user as any)) ? 'hosts' : 'renters'} hostContext={!!user && isHostSide(resolveAppRole(user as any)) ? { accountType, currentPlanId } : undefined} />;
}

export function SignedInWebPricingScreen() {
  const { user } = useAuth();
  if (user && isHostSide(resolveAppRole(user as any))) return <HostPricingRedesign />;
  return <WebPricingScreen initialTab="renters" />;
}
