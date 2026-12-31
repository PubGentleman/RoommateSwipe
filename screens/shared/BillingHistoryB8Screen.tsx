import BillingPortalB8 from '../../components/batch8/BillingPortalB8';
import React, { useCallback, useState } from 'react';
import { View, Text, ActivityIndicator, Platform } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { useAuth } from '../../contexts/AuthContext';
import { BETA_MODE } from '../../constants/betaConfig';
import { getRecentTransactions, formatCents, type Transaction } from '../../services/revenueService';
import {
  B8, B8Page, B8Card, B8Button, B8Notice, B8Text, B8Divider, BETA_LINE, BODY,
} from '../../components/batch8/b8ui';

function fmtDate(iso?: string | null) {
  if (!iso) return '';
  const d = new Date(iso);
  return isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

/** S18 Billing history. Shared by web and native, renter and host. */
export default function BillingHistoryB8Screen() {
  const navigation = useNavigation<any>();
  const { user } = useAuth() as any;
  const [txs, setTxs] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    if (!user?.id) { setLoading(false); return; }
    setLoading(true);
    try { setTxs(await getRecentTransactions(user.id, 20).catch(() => [] as Transaction[])); }
    finally { setLoading(false); }
  }, [user?.id]);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  const go = (web: string, native: string) => { try { navigation.navigate((Platform.OS === 'web' ? web : native) as any); } catch { /* no-op */ } };

  return (
    <B8Page title="Billing history" testID="billing-history">
      <B8Card title="Billing history & payment methods" testID="billing-history-card">
        {loading ? <ActivityIndicator color={B8.ink} /> : txs.length === 0 ? (
          <View style={{ gap: 12 }} testID="billing-history-empty">
            {BETA_MODE ? <B8Notice>{BETA_LINE} No payment method is required and no invoices have been issued yet.</B8Notice> : null}
            {!BETA_MODE && txs.length === 0 ? <B8Text muted>No invoices yet.</B8Text> : null}
            <B8Button label="View plans" onPress={() => go('WebPlans', 'Plans')} testID="billing-history-view-plans" style={{ alignSelf: 'flex-start' }} />
          </View>
        ) : (
          <View testID="billing-history-list">
            {txs.map((t: any) => (
              <View key={t.id}>
                <B8Divider />
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={[{ fontSize: 15, fontWeight: '600', color: B8.ink }, BODY]}>{String(t.description || t.type || 'Payment').replace(/_/g, ' ')}</Text>
                    <Text style={[{ fontSize: 14, color: B8.muted }, BODY]}>{fmtDate(t.createdAt)}</Text>
                  </View>
                  <Text style={[{ fontSize: 14, fontWeight: '700', color: B8.ink }, BODY]}>{formatCents(Math.abs(t.amountCents))}</Text>
                </View>
              </View>
            ))}
          </View>
        )}
      </B8Card>
      {Platform.OS === 'web' || !BETA_MODE ? <BillingPortalB8 testID="billing-history-portal" /> : null}
      <B8Card title="Manage subscription">
        <B8Button label="Manage subscription" onPress={() => go('WebManageSubscription', 'ManageSubscription')} testID="billing-history-manage" style={{ alignSelf: 'flex-start' }} />
      </B8Card>
    </B8Page>
  );
}
