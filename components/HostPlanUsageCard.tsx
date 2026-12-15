/**
 * Host plan usage card (phone Dashboard and web Dashboard). Same rows and wording on both; colors come from the caller.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, Pressable } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { usageRows, resetLine, type PlanUsage, type UsageRowKey } from '../utils/hostPlanUsage';
import { loadHostPlanUsage } from '../services/hostPlanUsageService';
import { analyticsRowDetail } from '../utils/hostAnalyticsTiers';

export type UsageCardTarget = 'claims' | 'boosts' | 'analytics';


export interface UsageCardColors { card: string; ink: string; muted: string; line: string; accent: string }

const ICONS: Record<UsageRowKey, any> = { claims: 'users', boosts: 'zap', listings: 'home' };

export default function HostPlanUsageCard({ user, colors, onOpen, reloadKey }: {
  user: any; colors: UsageCardColors; onOpen: (target: UsageCardTarget) => void; reloadKey?: number;
}) {
  const [usage, setUsage] = useState<PlanUsage | null>(null);
  const load = useCallback(async () => {
    try { setUsage(await loadHostPlanUsage(user)); } catch { setUsage({ claims: null, boosts: null, listings: null }); }
  }, [user?.id, user?.hostSubscription?.plan, user?.agentPlan, user?.hostType]);
  useEffect(() => { load(); }, [load, reloadKey]);

  if (!usage) return null;
  const rows = usageRows(usage);
  const reset = resetLine(usage);
  return (
    <View testID="host-plan-usage-card" style={{ backgroundColor: colors.card, borderRadius: 14, borderWidth: 1, borderColor: colors.line, padding: 14, gap: 10 }}>
      <Text style={{ color: colors.ink, fontWeight: '800', fontSize: 15 }}>Your plan this month</Text>
      {rows.map((r) => {
        const body = (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Feather name={ICONS[r.key]} size={16} color={colors.accent} />
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.muted, fontSize: 12 }}>{r.label}</Text>
              <Text style={{ color: colors.ink, fontWeight: '700', fontSize: 14 }}>{r.value} <Text style={{ color: colors.muted, fontWeight: '400', fontSize: 12 }}>{r.detail}</Text></Text>
            </View>
            {r.tappable ? <Feather name="chevron-right" size={16} color={colors.muted} /> : null}
          </View>
        );
        return r.tappable ? (
          <Pressable key={r.key} onPress={() => onOpen(r.key as 'claims' | 'boosts')} accessibilityRole="button" accessibilityLabel={r.label + ': ' + r.value} hitSlop={6}>
            {body}
          </Pressable>
        ) : <View key={r.key}>{body}</View>;
      })}
      <Pressable testID="usage-card-analytics" onPress={() => onOpen('analytics')} accessibilityRole="button" accessibilityLabel="Listing analytics" hitSlop={6}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Feather name="bar-chart-2" size={16} color={colors.accent} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.muted, fontSize: 12 }}>Listing analytics</Text>
            <Text style={{ color: colors.ink, fontWeight: '700', fontSize: 14 }}>{analyticsRowDetail(user)}</Text>
          </View>
          <Feather name="chevron-right" size={16} color={colors.muted} />
        </View>
      </Pressable>
      {reset ? <Text style={{ color: colors.muted, fontSize: 12 }}>{reset}</Text> : null}
    </View>
  );
}
