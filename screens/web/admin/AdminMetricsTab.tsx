import React, { useCallback, useEffect, useState } from 'react';
import { View, Text } from 'react-native';
import { A, Btn, Small, StatBox } from './_shell';
import { describeError } from './AdminGate';
import { AdminMetrics, getAdminMetrics } from '../../../services/adminConsoleService';

export default function AdminMetricsTab() {
  const [m, setM] = useState<AdminMetrics | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(async () => {
    setErr(null);
    try { setM(await getAdminMetrics()); } catch (e) { setErr(describeError(e)); }
  }, []);
  useEffect(() => { load(); }, [load]);
  const n = (v?: number) => (v === undefined || v === null ? '…' : String(v));
  const row = (items: [string, number | undefined][]) => (
    <View style={{ flexDirection: 'row', gap: 12, flexWrap: 'wrap' }}>
      {items.map(([label, v]) => <View key={label} style={{ flexBasis: 170, flexGrow: 1 }}><StatBox value={n(v)} label={label} /></View>)}
    </View>
  );
  return (
    <View style={{ gap: 14 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <Small>{m ? `Computed ${new Date(m.computed_at).toLocaleString()} · "today" starts at midnight New York time` : ''}</Small>
        <Btn label="Refresh" size="sm" variant="outline" onPress={load} />
      </View>
      {err ? <Text style={{ color: A.danger, fontSize: 13 }}>{err}</Text> : null}
      {row([['SIGNUPS TODAY', m?.signups_today], ['LAST 7 DAYS', m?.signups_7d], ['LAST 30 DAYS', m?.signups_30d], ['ALL SIGNUPS', m?.signups_total]])}
      {row([['VERIFIED RENTERS (ID)', m?.verified_renters_identity], ['VERIFIED RENTERS (ID + SELFIE)', m?.verified_renters_full], ['GROUPS CREATED', m?.groups_created], ['MATCHES', m?.matches]])}
      {row([['WAITLIST SIGNUPS', m?.waitlist_total], ['WAITLIST NOT HANDLED', m?.waitlist_open], ['OPEN CONTACT MESSAGES', m?.contact_open], ['RESTRICTED USERS', m?.restricted_users], ['PENDING REPORTS', m?.pending_reports]])}
    </View>
  );
}
