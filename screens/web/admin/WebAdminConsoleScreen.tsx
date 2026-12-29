import React, { useState } from 'react';
import { View, ScrollView, Text, Pressable, Platform } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { A, Btn, H1, Sub } from './_shell';
import { AdminGate } from './AdminGate';
import AdminOverviewTab from './AdminOverviewTab';
import AdminInboxTab from './AdminInboxTab';
import AdminModerationTab from './AdminModerationTab';
import AdminUsersTab from './AdminUsersTab';
import AdminPiProfilesTab from './AdminPiProfilesTab';
import { AdminMfaChallengeScreen } from './AdminMfaScreens';
import AdminListingsGroupsTab from './AdminListingsGroupsTab';
import AdminControlsTab from './AdminControlsTab';
import AdminAuditTab from './AdminAuditTab';
import AdminTeamTab from './AdminTeamTab';
import AdminProductsPricingTab from './AdminProductsPricingTab';
import { AdminRole, AdminTabKey, ROLE_DESCRIPTIONS, ROLE_LABELS } from '../../../utils/adminPermissions';

const ALL_TABS: [AdminTabKey, string][] = [
  ['overview', 'Overview'],
  ['inbox', 'Inbox & Support'],
  ['moderation', 'Moderation'],
  ['users', 'Users'],
  ['pi_profiles', 'Pi Profiles'],
  ['listings', 'Listings & Groups'],
  ['controls', 'Controls'],
  ['products', 'Products & Pricing'],
  ['audit', 'Audit log'],
  ['team', 'Team'],
];

/** Header role pill and navigation tabs, local to the admin console. */
function AdminRolePill({ role, children }: { role: AdminRole; children: React.ReactNode }) {
  const colors: Record<AdminRole, { bg: string; fg: string }> = {
    super_admin: { bg: '#F2F3F5', fg: '#111111' },
    moderator: { bg: A.infoLight, fg: A.info },
    support: { bg: A.successLight, fg: '#1B7B4F' },
    read_only: { bg: A.bg2, fg: A.ink2 },
  };
  const c = colors[role];
  return (
    <View testID="admin-role-pill" style={{ paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999, backgroundColor: c.bg, alignSelf: 'flex-start' }}>
      <Text style={{ fontSize: 11, fontWeight: '700', color: c.fg }}>{children}</Text>
    </View>
  );
}

function AdminTab({ label, active, onPress, k }: { label: string; active: boolean; onPress: () => void; k: AdminTabKey }) {
  if (!active) return <Btn label={label} variant="outline" onPress={onPress} />;
  return (
    <Pressable
      testID={'admin-tab-' + k}
      accessibilityRole="tab"
      accessibilityState={{ selected: true }}
      onPress={onPress}
      style={{
        flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
        paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10, borderWidth: 1,
        backgroundColor: '#FF5A4A', borderColor: '#FF5A4A',
      }}
    >
      <Text style={{ color: '#111111', fontWeight: '700', fontSize: 14, ...(Platform.OS === 'web' ? { fontFamily: "'Inter', system-ui, sans-serif" } : {}) }}>{label}</Text>
    </Pressable>
  );
}

/**
 * /admin (also /panel/*): the only admin surface on the web. AdminGate shows a generic 403 / sign-in screen to
 * everyone who is not in public.admin_users, and every call below is re-checked on the server.
 */
export default function WebAdminConsoleScreen() {
  const nav = useNavigation<any>();
  const [tab, setTab] = useState<AdminTabKey>('overview');
  const [userSearchPreset, setUserSearchPreset] = useState('');
  const [listingSearchPreset, setListingSearchPreset] = useState('');

  const jumpToUser = (query: string) => {
    setUserSearchPreset(query);
    setTab('users');
  };
  const jumpToListing = (query: string) => {
    setListingSearchPreset(query);
    setTab('listings');
  };

  return (
    <AdminGate>
      {(ctx) => {
        const visibleTabs = ALL_TABS.filter(([k]) => ctx.canAccessTab(k));
        const activeTab: AdminTabKey = ctx.canAccessTab(tab) ? tab : 'overview';
        return (
          <ScrollView style={{ flex: 1, backgroundColor: activeTab === 'pi_profiles' && ctx.mfaState !== 'ready' ? '#F2F3F5' : A.bg2 }} contentContainerStyle={{ padding: 28, gap: 18, maxWidth: 1180, width: '100%' as any, alignSelf: 'center' as any }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
              <View style={{ gap: 4 }}>
                <H1 testID="admin-console-title">Rhome admin</H1>
                <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <AdminRolePill role={ctx.role}>{ROLE_LABELS[ctx.role]}</AdminRolePill>
                  <Sub>{ROLE_DESCRIPTIONS[ctx.role]}</Sub>
                </View>
              </View>
              <Btn label="Back to app" variant="outline" size="sm" onPress={() => { try { nav.navigate('WebExplore'); } catch { /* no-op */ } }} />
            </View>
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
              {visibleTabs.map(([k, label]) => (
                <AdminTab key={k} k={k} label={label} active={activeTab === k} onPress={() => setTab(k)} />
              ))}
            </View>
            {activeTab === 'overview' ? <AdminOverviewTab onNavigate={setTab} /> : null}
            {activeTab === 'inbox' ? <AdminInboxTab onJumpToUser={jumpToUser} /> : null}
            {activeTab === 'moderation' ? <AdminModerationTab onJumpToUser={jumpToUser} onJumpToListing={jumpToListing} /> : null}
            {activeTab === 'users' ? <AdminUsersTab initialQuery={userSearchPreset} /> : null}
            {activeTab === 'pi_profiles' ? (ctx.mfaState === 'ready' ? <AdminPiProfilesTab /> : <AdminMfaChallengeScreen onVerified={() => { void ctx.refreshMfa(); }} />) : null}
            {activeTab === 'listings' ? <AdminListingsGroupsTab initialSearch={listingSearchPreset} /> : null}
            {activeTab === 'controls' ? <AdminControlsTab /> : null}
            {activeTab === 'products' ? <AdminProductsPricingTab /> : null}
            {activeTab === 'audit' ? <AdminAuditTab /> : null}
            {activeTab === 'team' ? <AdminTeamTab /> : null}
          </ScrollView>
        );
      }}
    </AdminGate>
  );
}
