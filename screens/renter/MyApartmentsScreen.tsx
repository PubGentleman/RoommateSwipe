/**
 * CTO-55: phone "My apartments" for whole-apartment renters: every tour request / inquiry they sent and where it stands.
 * Opened from the Messages header. Wraps components/wholeApartment/MyApartmentInquiries.
 */
import React from 'react';
import { useClearApartmentUpdates } from '../../hooks/useClearApartmentUpdates';
import { ScrollView, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { AppHeader } from '../../components/AppHeader';
import { useTheme } from '../../hooks/useTheme';
import { useConfirm } from '../../contexts/ConfirmContext';
import MyApartmentInquiries from '../../components/wholeApartment/MyApartmentInquiries';
import { LIGHT, DARK } from '../../components/wholeApartment/ui';
import { chatParamsForMatch } from '../../utils/chatRoute';

export default function MyApartmentsScreen() {
  useClearApartmentUpdates();
  const navigation = useNavigation<any>();
  const { theme, isDark } = useTheme();
  const { confirm } = useConfirm();
  const p = isDark ? DARK : LIGHT;
  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <AppHeader mode="back" title="My apartments" hideSeparator />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 48 }}>
        <MyApartmentInquiries
          p={p}
          confirm={(message) => confirm({ title: 'Are you sure?', message, confirmText: 'Yes' })}
          onOpenChat={(matchId, otherId, otherName) => navigation.navigate('Chat', chatParamsForMatch(matchId, otherId, otherName))}
          onOpenListing={(listingId) => navigation.navigate('Explore', { screen: 'ExploreMain', params: { viewListingId: listingId } })}
          onExplore={() => navigation.navigate('Explore')}
        />
      </ScrollView>
    </View>
  );
}
