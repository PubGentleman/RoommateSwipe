/** CTO-246: native Admin Dashboard > Quick Actions > Announcements. */
import React from 'react';
import { ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AdminAnnouncements from '../../components/admin/AdminAnnouncements';

export default function AdminAnnouncementsScreen() {
  const insets = useSafeAreaInsets();
  return (
    <ScrollView style={{ flex: 1, backgroundColor: '#F2F3F5' }} contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 40 }} keyboardShouldPersistTaps="handled">
      <AdminAnnouncements />
    </ScrollView>
  );
}
