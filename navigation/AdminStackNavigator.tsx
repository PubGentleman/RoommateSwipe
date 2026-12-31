import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useTheme } from '../hooks/useTheme';
import { getCommonScreenOptions } from './screenOptions';
import AdminDashboardScreen from '../screens/admin/AdminDashboardScreen';
import AdminSupportScreen from '../screens/admin/AdminSupportScreen';
import AdminUsersScreen from '../screens/admin/AdminUsersScreen';
import AdminModerationScreen from '../screens/admin/AdminModerationScreen';
import AdminNotificationsScreen from '../screens/admin/AdminNotificationsScreen';
import AdminAnnouncementsScreen from '../screens/admin/AdminAnnouncementsScreen';
import AdminSettingsScreen from '../screens/admin/AdminSettingsScreen';
import AdminOfferLinksScreen from '../screens/admin/AdminOfferLinksScreen';
import AdminAffiliatePayoutsScreenImpl from '../screens/admin/AdminAffiliatePayoutsScreen';
import ModerationQueueScreen from '../screens/admin/ModerationQueueScreen';
import AdminAffiliateReceiptsScreenImpl from '../screens/admin/AdminAffiliateReceiptsScreen';
import AdminAffiliateSummaryEmailsScreenImpl from '../screens/admin/AdminAffiliateSummaryEmailsScreen';
import AdminMarketingInquiriesScreen from '../screens/admin/AdminMarketingInquiriesScreen';
import AdminMarketingSmsScreen from '../screens/admin/AdminMarketingSmsScreen';
import { ChatScreen } from '../screens/shared/ChatScreen';
import { gateScreen } from '../utils/gateScreen';
import { AFFILIATE_PROGRAM_ENABLED } from '../constants/noLicenseFlags';
const AFFILIATE_HOLD_COPY = { title: 'Affiliate program is on hold', body: 'The affiliate program is paused until counsel clears it. Nothing is paid out or emailed.' };
const AdminAffiliatePayoutsScreen = gateScreen(AdminAffiliatePayoutsScreenImpl, AFFILIATE_PROGRAM_ENABLED, AFFILIATE_HOLD_COPY);
const AdminAffiliateReceiptsScreen = gateScreen(AdminAffiliateReceiptsScreenImpl, AFFILIATE_PROGRAM_ENABLED, AFFILIATE_HOLD_COPY);
const AdminAffiliateSummaryEmailsScreen = gateScreen(AdminAffiliateSummaryEmailsScreenImpl, AFFILIATE_PROGRAM_ENABLED, AFFILIATE_HOLD_COPY);

const Stack = createNativeStackNavigator();

export function AdminStackNavigator() {
  const { theme } = useTheme();
  const common = getCommonScreenOptions(theme);

  return (
    <Stack.Navigator screenOptions={{ ...common, headerShown: true }}>
      <Stack.Screen name="AdminDashboard" component={AdminDashboardScreen} options={{ title: 'Admin' }} />
      <Stack.Screen name="AdminSupport" component={AdminSupportScreen} options={{ title: 'Support' }} />
      <Stack.Screen name="AdminUsers" component={AdminUsersScreen} options={{ title: 'Users' }} />
      <Stack.Screen name="AdminModeration" component={AdminModerationScreen} options={{ title: 'Moderation' }} />
      <Stack.Screen name="AdminNotifications" component={AdminNotificationsScreen} options={{ title: 'Notifications' }} />
      <Stack.Screen name="AdminAnnouncements" component={AdminAnnouncementsScreen} options={{ title: 'Announcements' }} />
      <Stack.Screen name="AdminSettings" component={AdminSettingsScreen} options={{ title: 'Settings' }} />
      <Stack.Screen name="AdminPromotions" component={AdminOfferLinksScreen} options={{ title: 'Offer links', headerShown: false }} />
      <Stack.Screen name="AdminAffiliatePayouts" component={AdminAffiliatePayoutsScreen} options={{ title: 'Affiliate Payouts' }} />
      <Stack.Screen name="AdminModerationQueue" component={ModerationQueueScreen} options={{ title: 'Moderation Queue' }} />
      <Stack.Screen name="AdminAffiliateReceipts" component={AdminAffiliateReceiptsScreen} options={{ title: 'Affiliate Receipts' }} />
      <Stack.Screen name="AdminAffiliateSummaryEmails" component={AdminAffiliateSummaryEmailsScreen} options={{ title: 'Yearly Summary Emails' }} />
      <Stack.Screen name="AdminMarketingInquiries" component={AdminMarketingInquiriesScreen} options={{ title: 'Contact Inquiries' }} />
      <Stack.Screen name="AdminMarketingSms" component={AdminMarketingSmsScreen} options={{ title: 'SMS Download Requests' }} />
      <Stack.Screen name="AdminChatView" component={ChatScreen} options={{ title: 'Support Chat', headerShown: false }} />
    </Stack.Navigator>
  );
}
