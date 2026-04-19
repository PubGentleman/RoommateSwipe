import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { AdminShell, A, Card, H1, H3, Sub, Btn, StatBox, Badge } from './_shell';
import { getDashboardStats, getReports } from '../../../services/adminService';
import { useNavigation } from '@react-navigation/native';

export default function WebAdminDashboardScreen() {
  const nav = useNavigation<any>();
  const [stats, setStats] = useState<any>(null);
  const [reports, setReports] = useState<any[]>([]);

  useEffect(() => {
    (async () => {
      try { setStats(await getDashboardStats()); } catch {}
      try { setReports((await getReports('pending')).slice(0, 5)); } catch {}
    })();
  }, []);

  const s = stats || {};
  return (
    <AdminShell activeKey="WebAdminDashboard">
      <View style={{ maxWidth: 1240, gap: 24 }}>
        <View>
          <H1>Admin Dashboard</H1>
          <Sub style={{ marginTop: 6 }}>Platform overview, moderation queue, system health</Sub>
        </View>

        <View style={{ flexDirection: 'row', gap: 16, flexWrap: 'wrap' }}>
          <StatBox value={String(s.totalUsers ?? '—')} label="TOTAL USERS" />
          <StatBox value={String(s.activeUsers ?? '—')} label="ACTIVE" color={A.success} />
          <StatBox value={String(s.suspendedUsers ?? '—')} label="SUSPENDED" color={A.warning} />
          <StatBox value={String(s.bannedUsers ?? '—')} label="BANNED" color={A.danger} />
          <StatBox value={String(s.pendingReports ?? '—')} label="PENDING REPORTS" color="#7C3AED" />
        </View>

        <View style={{ flexDirection: 'row', gap: 16, flexWrap: 'wrap' }}>
          <Card style={{ flex: 2, minWidth: 480 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <H3>Pending reports</H3>
              <Btn label="View all" variant="outline" size="sm" onPress={() => nav.navigate('WebModerationQueue' as any)} />
            </View>
            {reports.length === 0 ? (
              <Sub>No pending reports.</Sub>
            ) : reports.map((r: any) => (
              <View key={r.id} style={{
                flexDirection: 'row', alignItems: 'center', gap: 12,
                paddingVertical: 12, borderTopWidth: 1, borderTopColor: A.lineLight,
              }}>
                <View style={{ flex: 1 }}>
                  <Sub style={{ color: A.ink, fontWeight: '600' }}>{r.reason || 'No reason'}</Sub>
                  <Sub style={{ fontSize: 12, marginTop: 2 }}>{new Date(r.created_at).toLocaleString()}</Sub>
                </View>
                <Badge variant="warning">PENDING</Badge>
              </View>
            ))}
          </Card>

          <Card style={{ flex: 1, minWidth: 280, gap: 12 }}>
            <H3>Quick actions</H3>
            <Btn label="User management" variant="outline" full onPress={() => nav.navigate('WebAdminUsers' as any)} />
            <Btn label="Content moderation" variant="outline" full onPress={() => nav.navigate('WebAdminModeration' as any)} />
            <Btn label="Send notification" variant="outline" full onPress={() => nav.navigate('WebAdminNotifications' as any)} />
            <Btn label="Promotions" variant="outline" full onPress={() => nav.navigate('WebAdminPromotions' as any)} />
            <Btn label="Feature flags" variant="outline" full onPress={() => nav.navigate('WebAdminSettings' as any)} />
          </Card>
        </View>
      </View>
    </AdminShell>
  );
}
