import React, { useState } from 'react';
import { View, ScrollView } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { A, Btn, H1, Sub } from './_shell';
import { AdminRolePill } from '../../../components/offerLinks/AdminRolePill';
import { AdminGate } from './AdminGate';
import AdminOverviewTab from './AdminOverviewTab';
import AdminInboxTab from './AdminInboxTab';
import AdminModerationTab from './AdminModerationTab';
import AdminUsersTab from './AdminUsersTab';
import AdminListingsGroupsTab from './AdminListingsGroupsTab';
import AdminControlsTab from './AdminControlsTab';
import AdminAuditTab from './AdminAuditTab';
import AdminTeamTab from './AdminTeamTab';
import AdminProductsPricingTab from './AdminProductsPricingTab';
import { AdminRole, AdminTabKey, ROLE_DESCRIPTIONS, ROLE_LABELS } from '../../../utils/adminPermissions';
import AdminOfferLinksScreen from '../../admin/AdminOfferLinksScreen';
import { Platform, useWindowDimensions, Pressable, Text } from 'react-native';
import AdminAnnouncements from '../../../components/admin/AdminAnnouncements';

const ALL_TABS: [AdminTabKey, string][] = [
  ['overview', 'Overview'],
  ['inbox', 'Inbox & Support'],
  ['moderation', 'Moderation'],
  ['users', 'Users'],
  ['listings', 'Listings & Groups'],
  ['controls', 'Controls'],
  ['products', 'Products & Pricing'],
  ['offers', 'Offer links'],
  ['audit', 'Audit log'],
  ['team', 'Team'],
  ['announcements', 'Announcements'],
];

// Designer's spec: active coral tab is #FF5A4A with #111111 text.
function OfferActiveTab({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="tab" accessibilityState={{ selected: true }} onPress={onPress}
      style={{ minHeight: 44, paddingHorizontal: 16, borderRadius: 12, backgroundColor: '#FF5A4A', alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: '#111111', fontSize: 14, fontWeight: '700' }}>{label}</Text>
    </Pressable>
  );
}

/**
 * /admin (also /panel/*): the only admin surface on the web. AdminGate shows a generic 403 / sign-in screen to
 * everyone who is not in public.admin_users, and every call below is re-checked on the server.
 */
export default function WebAdminConsoleScreen() {
  const nav = useNavigation<any>();
  const initialTab: AdminTabKey = Platform.OS === 'web' && typeof window !== 'undefined' && /\/panel\/(promotions|offer-links)\/?$/.test(window.location.pathname) ? 'offers' : 'overview';
  const [tab, setTab] = useState<AdminTabKey>(initialTab);
  const { width: winW } = useWindowDimensions();
  const mobileWeb = winW < 1024;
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
        // CTO-245: mobile web uses the standalone Offer links screen with a back header, like native.
        if (mobileWeb && activeTab === 'offers') {
          return <AdminOfferLinksScreen embedded onExit={() => {
            setTab('overview');
            if (Platform.OS === 'web' && typeof window !== 'undefined' && /\/panel\/(promotions|offer-links)\/?$/.test(window.location.pathname)) {
              window.history.replaceState(window.history.state, '', '/panel');
            }
          }} />;
        }
        return (
          <ScrollView style={{ flex: 1, backgroundColor: A.bg2 }} contentContainerStyle={{ padding: 28, gap: 18, maxWidth: 1180, width: '100%' as any, alignSelf: 'center' as any }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
              <View style={{ gap: 4, flexShrink: 1, maxWidth: '100%' }}>
                <H1>Rhome admin</H1>
                <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <AdminRolePill role={ctx.role} />
                  <Sub style={{ flexShrink: 1, minWidth: 0 }}>{ROLE_DESCRIPTIONS[ctx.role]}</Sub>
                </View>
              </View>
              <Btn label="Back to app" variant="outline" size="sm" onPress={() => { try { nav.navigate('WebExplore'); } catch { /* no-op */ } }} />
            </View>
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
              {visibleTabs.filter(([k]) => !(mobileWeb && k === 'offers')).map(([k, label]) => (
                activeTab === k && k === 'offers' ? <OfferActiveTab key={k} label={label} onPress={() => setTab(k)} /> :
                <Btn key={k} label={label} variant={activeTab === k ? 'primary' : 'outline'} onPress={() => setTab(k)} />
              ))}
            </View>
            {activeTab === 'overview' ? <AdminOverviewTab onNavigate={setTab} /> : null}
            {activeTab === 'inbox' ? <AdminInboxTab onJumpToUser={jumpToUser} /> : null}
            {activeTab === 'moderation' ? <AdminModerationTab onJumpToUser={jumpToUser} onJumpToListing={jumpToListing} /> : null}
            {activeTab === 'users' ? <AdminUsersTab initialQuery={userSearchPreset} /> : null}
            {activeTab === 'listings' ? <AdminListingsGroupsTab initialSearch={listingSearchPreset} /> : null}
            {activeTab === 'controls' ? <AdminControlsTab /> : null}
            {activeTab === 'products' ? <AdminProductsPricingTab /> : null}
            {activeTab === 'audit' ? <AdminAuditTab /> : null}
            {activeTab === 'offers' ? <AdminOfferLinksScreen embedded /> : null}
            {activeTab === 'team' ? <AdminTeamTab /> : null}
            {activeTab === 'announcements' ? <AdminAnnouncements role={ctx.role} /> : null}
          </ScrollView>
        );
      }}
    </AdminGate>
  );
}
