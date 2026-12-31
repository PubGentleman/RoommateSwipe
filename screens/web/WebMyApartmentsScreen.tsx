/**
 * CTO-55: web "My apartments" for whole-apartment renters (sidebar item from WHOLE_RENTER_WEB_NAV).
 */
import React from 'react';
import { useClearApartmentUpdates } from '../../hooks/useClearApartmentUpdates';
import { ScrollView } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { C, H2, Sub, WebPage } from './_shell';
import { confirmAction } from './_actions';
import MyApartmentInquiries from '../../components/wholeApartment/MyApartmentInquiries';
import { WEB_WHOLE_PALETTE } from './_wholePalette';

export default function WebMyApartmentsScreen() {
  useClearApartmentUpdates();
  const nav = useNavigation<any>();
  return (
    <WebPage>
      <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 24, maxWidth: 880, width: '100%', alignSelf: 'center' }}>
        <H2>My apartments</H2>
        <Sub style={{ marginBottom: 16 }}>Tour requests and messages you sent about whole apartments</Sub>
        <MyApartmentInquiries
          p={WEB_WHOLE_PALETTE}
          confirm={(message) => Promise.resolve(confirmAction(message))}
          onOpenChat={(matchId, otherId, otherName) => nav.navigate('WebChat', { matchId, otherId, otherName })}
          onOpenListing={(listingId) => nav.navigate('WebListingDetail', { listingId })}
          onExplore={() => nav.navigate('WebExplore')}
        />
      </ScrollView>
    </WebPage>
  );
}
