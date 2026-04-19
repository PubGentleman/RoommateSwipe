import React, { useEffect, useState, useCallback } from 'react';
import { View, Pressable, Image } from 'react-native';
import { AdminShell, A, Card, H1, H3, Sub, Small, Btn, Badge } from './_shell';
import { getReports, updateReportStatus, getPhotoModeration, moderatePhoto } from '../../../services/adminService';
import { useAuth } from '../../../contexts/AuthContext';

type Tab = 'reports' | 'photos';

export default function WebAdminModerationScreen() {
  const { user } = useAuth();
  const [tab, setTab] = useState<Tab>('reports');
  const [reports, setReports] = useState<any[]>([]);
  const [photos, setPhotos] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      if (tab === 'reports') setReports((await getReports('pending')) || []);
      else setPhotos((await getPhotoModeration('pending')) || []);
    } catch { /* noop */ }
    setLoading(false);
  }, [tab]);

  useEffect(() => { load(); }, [load]);

  const reportAction = async (id: string, status: 'reviewed' | 'dismissed' | 'actioned') => {
    try { await updateReportStatus(id, status, undefined, user?.id); await load(); } catch (e: any) { alert(e?.message); }
  };
  const photoAction = async (id: string, status: 'approved' | 'rejected') => {
    try { await moderatePhoto(id, status, undefined, user?.id); await load(); } catch (e: any) { alert(e?.message); }
  };

  return (
    <AdminShell activeKey="WebAdminModeration">
      <View style={{ maxWidth: 1240, gap: 24 }}>
        <View>
          <H1>Content moderation</H1>
          <Sub style={{ marginTop: 6 }}>Reports and photos awaiting review</Sub>
        </View>

        <View style={{ flexDirection: 'row', gap: 8 }}>
          {(['reports','photos'] as Tab[]).map(t => (
            <Pressable key={t} onPress={() => setTab(t)} style={{
              paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10,
              borderWidth: 1, borderColor: tab === t ? A.purple : A.line,
              backgroundColor: tab === t ? A.purpleLight : A.bg,
            }}>
              <Sub style={{ color: tab === t ? '#7C3AED' : A.ink2, fontWeight: '700', textTransform: 'capitalize' }}>{t}</Sub>
            </Pressable>
          ))}
        </View>

        {loading ? <Sub>Loading…</Sub> : tab === 'reports' ? (
          reports.length === 0 ? <Card><Sub>Inbox zero — no pending reports.</Sub></Card> :
          <View style={{ gap: 12 }}>
            {reports.map((r: any) => (
              <Card key={r.id}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap' }}>
                  <View style={{ flex: 1, minWidth: 280 }}>
                    <View style={{ flexDirection: 'row', gap: 8, marginBottom: 8 }}>
                      <Badge variant="warning">PENDING</Badge>
                      {r.reported_user_id ? <Badge variant="danger">USER</Badge> : null}
                      {r.reported_listing_id ? <Badge variant="info">LISTING</Badge> : null}
                      {r.reported_message_id ? <Badge variant="purple">MESSAGE</Badge> : null}
                    </View>
                    <H3>{r.reason || 'No reason given'}</H3>
                    <Small style={{ marginTop: 4 }}>Reported {new Date(r.created_at).toLocaleString()}</Small>
                    {r.reporter ? <Small style={{ marginTop: 2 }}>By: {r.reporter.full_name || r.reporter.email}</Small> : null}
                  </View>
                  <View style={{ flexDirection: 'row', gap: 6 }}>
                    <Btn label="Dismiss" variant="ghost" size="sm" onPress={() => reportAction(r.id, 'dismissed')} />
                    <Btn label="Mark reviewed" variant="outline" size="sm" onPress={() => reportAction(r.id, 'reviewed')} />
                    <Btn label="Action" variant="danger" size="sm" onPress={() => reportAction(r.id, 'actioned')} />
                  </View>
                </View>
              </Card>
            ))}
          </View>
        ) : (
          photos.length === 0 ? <Card><Sub>No pending photos.</Sub></Card> :
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}>
            {photos.map((p: any) => (
              <Card key={p.id} style={{ width: 280, padding: 12, gap: 10 }}>
                <Image source={{ uri: p.photo_url }} style={{ width: '100%', height: 200, borderRadius: 8, backgroundColor: A.bg3 } as any} />
                <Small>{new Date(p.created_at).toLocaleDateString()}</Small>
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  <Btn label="Approve" variant="success" size="sm" full onPress={() => photoAction(p.id, 'approved')} />
                  <Btn label="Reject" variant="danger" size="sm" full onPress={() => photoAction(p.id, 'rejected')} />
                </View>
              </Card>
            ))}
          </View>
        )}
      </View>
    </AdminShell>
  );
}
