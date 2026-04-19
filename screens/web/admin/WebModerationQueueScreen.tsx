import React, { useEffect, useState, useCallback } from 'react';
import { View, Pressable } from 'react-native';
import { AdminShell, A, Card, H1, H3, Sub, Small, Btn, Badge } from './_shell';
import { getReports, updateReportStatus } from '../../../services/adminService';
import { useAuth } from '../../../contexts/AuthContext';

type StatusF = 'pending' | 'reviewed' | 'dismissed' | 'actioned' | 'all';
type SeverityF = 'all' | 'high' | 'medium' | 'low';

const HIGH_REASONS = ['harassment', 'threat', 'fraud', 'scam', 'inappropriate', 'abuse'];
const MED_REASONS = ['spam', 'misleading', 'duplicate'];

function severityOf(reason?: string | null): 'high' | 'medium' | 'low' {
  const r = (reason || '').toLowerCase();
  if (HIGH_REASONS.some(k => r.includes(k))) return 'high';
  if (MED_REASONS.some(k => r.includes(k))) return 'medium';
  return 'low';
}

export default function WebModerationQueueScreen() {
  const { user } = useAuth();
  const [reports, setReports] = useState<any[]>([]);
  const [status, setStatus] = useState<StatusF>('pending');
  const [severity, setSeverity] = useState<SeverityF>('all');
  const [type, setType] = useState<'all' | 'user' | 'listing' | 'message'>('all');
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try { setReports((await getReports(status)) || []); } catch { setReports([]); }
    setLoading(false);
  }, [status]);

  useEffect(() => { load(); }, [load]);

  const filtered = reports.filter(r => {
    const sev = severityOf(r.reason);
    if (severity !== 'all' && sev !== severity) return false;
    if (type === 'user' && !r.reported_user_id) return false;
    if (type === 'listing' && !r.reported_listing_id) return false;
    if (type === 'message' && !r.reported_message_id) return false;
    return true;
  });

  const act = async (id: string, st: 'reviewed' | 'dismissed' | 'actioned') => {
    try { await updateReportStatus(id, st, undefined, user?.id); await load(); } catch (e: any) { alert(e?.message); }
  };

  const sevBadge = (s: 'high' | 'medium' | 'low') =>
    s === 'high' ? <Badge variant="danger">HIGH</Badge> :
    s === 'medium' ? <Badge variant="warning">MEDIUM</Badge> :
    <Badge variant="neutral">LOW</Badge>;

  return (
    <AdminShell activeKey="WebModerationQueue">
      <View style={{ maxWidth: 1240, gap: 24 }}>
        <View>
          <H1>Moderation queue</H1>
          <Sub style={{ marginTop: 6 }}>Triage by severity and type</Sub>
        </View>

        <Card>
          <View style={{ gap: 12 }}>
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <Small style={{ fontWeight: '700' }}>STATUS</Small>
              {(['pending','reviewed','dismissed','actioned','all'] as StatusF[]).map(s => (
                <Pressable key={s} onPress={() => setStatus(s)} style={{
                  paddingHorizontal: 10, paddingVertical: 6, borderRadius: 6, borderWidth: 1,
                  borderColor: status === s ? A.purple : A.line,
                  backgroundColor: status === s ? A.purpleLight : A.bg,
                }}>
                  <Small style={{ color: status === s ? '#7C3AED' : A.ink2, fontWeight: '700', textTransform: 'capitalize' }}>{s}</Small>
                </Pressable>
              ))}
            </View>
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <Small style={{ fontWeight: '700' }}>SEVERITY</Small>
              {(['all','high','medium','low'] as SeverityF[]).map(s => (
                <Pressable key={s} onPress={() => setSeverity(s)} style={{
                  paddingHorizontal: 10, paddingVertical: 6, borderRadius: 6, borderWidth: 1,
                  borderColor: severity === s ? A.purple : A.line,
                  backgroundColor: severity === s ? A.purpleLight : A.bg,
                }}>
                  <Small style={{ color: severity === s ? '#7C3AED' : A.ink2, fontWeight: '700', textTransform: 'capitalize' }}>{s}</Small>
                </Pressable>
              ))}
            </View>
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <Small style={{ fontWeight: '700' }}>TYPE</Small>
              {(['all','user','listing','message'] as const).map(t => (
                <Pressable key={t} onPress={() => setType(t)} style={{
                  paddingHorizontal: 10, paddingVertical: 6, borderRadius: 6, borderWidth: 1,
                  borderColor: type === t ? A.purple : A.line,
                  backgroundColor: type === t ? A.purpleLight : A.bg,
                }}>
                  <Small style={{ color: type === t ? '#7C3AED' : A.ink2, fontWeight: '700', textTransform: 'capitalize' }}>{t}</Small>
                </Pressable>
              ))}
            </View>
          </View>
        </Card>

        {loading ? <Sub>Loading…</Sub> : filtered.length === 0 ? (
          <Card><Sub>Queue is empty for these filters.</Sub></Card>
        ) : (
          <View style={{ gap: 10 }}>
            {filtered.map((r: any) => {
              const sev = severityOf(r.reason);
              return (
                <Card key={r.id} style={{ padding: 16 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                    <View style={{ flex: 1, minWidth: 240, gap: 6 }}>
                      <View style={{ flexDirection: 'row', gap: 6 }}>
                        {sevBadge(sev)}
                        <Badge variant="neutral">{(r.status || 'pending').toUpperCase()}</Badge>
                      </View>
                      <H3>{r.reason || 'No reason'}</H3>
                      <Small>{new Date(r.created_at).toLocaleString()}</Small>
                    </View>
                    <View style={{ flexDirection: 'row', gap: 6 }}>
                      <Btn label="Dismiss" variant="ghost" size="sm" onPress={() => act(r.id, 'dismissed')} />
                      <Btn label="Reviewed" variant="outline" size="sm" onPress={() => act(r.id, 'reviewed')} />
                      <Btn label="Action" variant="danger" size="sm" onPress={() => act(r.id, 'actioned')} />
                    </View>
                  </View>
                </Card>
              );
            })}
          </View>
        )}
      </View>
    </AdminShell>
  );
}
