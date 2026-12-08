import React, { useState } from 'react';
import { View, ScrollView } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { A, Badge, Btn, H1, Sub } from './_shell';
import { AdminGate } from './AdminGate';
import AdminInboxTab from './AdminInboxTab';
import AdminUsersTab from './AdminUsersTab';
import AdminMetricsTab from './AdminMetricsTab';
import AdminAuditTab from './AdminAuditTab';
import AdminReportsTab from './AdminReportsTab';
import AdminLiveFeaturesTab from './AdminLiveFeaturesTab';

type Tab = 'inbox' | 'reports' | 'live' | 'users' | 'metrics' | 'audit';
const TABS: [Tab, string][] = [['inbox', 'Inbox'], ['reports', 'Reports'], ['live', 'Passes, groups & invites'], ['users', 'Users'], ['metrics', 'Metrics'], ['audit', 'Audit log']];

/**
 * /admin (also /panel/*): the only admin surface on the web. AdminGate shows a generic 403 / sign-in screen to
 * everyone who is not in public.admin_users, and every call below is re-checked on the server.
 */
export default function WebAdminConsoleScreen() {
  const nav = useNavigation<any>();
  const [tab, setTab] = useState<Tab>('inbox');
  return (
    <AdminGate>
      {(ctx) => (
        <ScrollView style={{ flex: 1, backgroundColor: A.bg2 }} contentContainerStyle={{ padding: 28, gap: 18, maxWidth: 1100, width: '100%' as any, alignSelf: 'center' as any }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <View style={{ gap: 4 }}>
              <H1>Rhome admin</H1>
              <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                <Badge variant={ctx.canWrite ? 'purple' : 'neutral'}>{ctx.canWrite ? 'ADMIN' : 'READ-ONLY'}</Badge>
                <Sub>{ctx.canWrite ? 'You can view and make changes.' : 'You can view everything; changes are turned off.'}</Sub>
              </View>
            </View>
            <Btn label="Back to app" variant="outline" size="sm" onPress={() => { try { nav.navigate('WebExplore'); } catch { /* no-op */ } }} />
          </View>
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            {TABS.map(([k, label]) => <Btn key={k} label={label} variant={tab === k ? 'primary' : 'outline'} onPress={() => setTab(k)} />)}
          </View>
          {tab === 'inbox' ? <AdminInboxTab /> : null}
          {tab === 'reports' ? <AdminReportsTab /> : null}
          {tab === 'live' ? <AdminLiveFeaturesTab /> : null}
          {tab === 'users' ? <AdminUsersTab /> : null}
          {tab === 'metrics' ? <AdminMetricsTab /> : null}
          {tab === 'audit' ? <AdminAuditTab /> : null}
        </ScrollView>
      )}
    </AdminGate>
  );
}
