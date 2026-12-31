import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, ActivityIndicator } from 'react-native';
import { useAuth } from '../../contexts/AuthContext';
import { getMyReports } from '../../services/moderationService';
import { B8, B8Page, B8Card, B8Pill, B8Text, B8Divider, B8Button, BODY, DISPLAY } from '../../components/batch8/b8ui';

type Report = { id: string; reportedType: string; reason: string; status: string; createdAt: string; resolvedAt?: string; resolution?: string };

function fmtDate(iso?: string) {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}
function resolved(s: string) { const k = (s || '').toLowerCase(); return k === 'actioned' || k === 'resolved' || k === 'dismissed' || k === 'closed'; }
function typeLabel(t: string, reason: string) {
  const k = (t || '').toLowerCase();
  const base = k === 'user' ? 'User report' : k === 'listing' ? 'Listing report' : k === 'group' ? 'Group report' : k === 'message' ? 'Message report' : 'Report';
  return reason ? base.replace(' report', '') + ' ' + reason.replace(/_/g, ' ') + ' report' : base;
}

/** S06 My reports. Shared by web and native, renter and host. */
export default function MyReportsB8Screen() {
  const { user } = useAuth() as any;
  const [items, setItems] = useState<Report[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(async () => {
    if (!user?.id) { setItems([]); setLoading(false); return; }
    setLoading(true); setErr(null);
    try { setItems(((await getMyReports(user.id)) as Report[]) || []); }
    catch (e: any) { setErr(e?.message || 'Could not load your reports'); }
    finally { setLoading(false); }
  }, [user?.id]);
  useEffect(() => { load(); }, [load]);

  return (
    <B8Page title="My reports" testID="my-reports">
      <B8Card title={'My reports' + (loading ? '' : ' (' + items.length + ')')} testID="my-reports-card">
        {loading ? <ActivityIndicator color={B8.ink} style={{ marginVertical: 20 }} /> : err ? (
          <View style={{ gap: 8 }}><B8Text>{err}</B8Text><B8Button label="Try again" onPress={load} /></View>
        ) : items.length === 0 ? (
          <View style={{ paddingVertical: 20, alignItems: 'center' }} testID="my-reports-empty">
            <Text style={[{ fontSize: 15, fontWeight: '700', color: B8.ink }, DISPLAY]}>No reports yet</Text>
            <B8Text muted style={{ marginTop: 4 }}>Reports you submit show here with their status.</B8Text>
          </View>
        ) : items.map((r) => (
          <View key={r.id}>
            <B8Divider />
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingVertical: 6 }} testID={'my-report-' + r.id}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={[{ fontSize: 15, fontWeight: '600', color: B8.ink }, BODY]}>{typeLabel(r.reportedType, r.reason)}</Text>
                <Text style={[{ fontSize: 14, color: B8.muted }, BODY]}>{'Submitted ' + fmtDate(r.createdAt)}</Text>
                {r.resolution ? <Text style={[{ fontSize: 14, color: B8.secondary }, BODY]}>{r.resolution}</Text> : null}
              </View>
              <B8Pill label={resolved(r.status) ? 'Resolved' : 'Under review'} tone={resolved(r.status) ? 'ok' : 'tint'} />
            </View>
          </View>
        ))}
      </B8Card>
    </B8Page>
  );
}
