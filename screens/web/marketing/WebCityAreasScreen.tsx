import React, { useMemo } from 'react';
import { useNavigation, useRoute } from '@react-navigation/native';
import { PublicBatch3Shell } from './_publicBatch3Shell';
import CityAreaGuide, { type CityAreaGuideNav } from '../../../components/cityAreas/CityAreaGuide';
import { getCityArea } from '../../../constants/cityAreas';
import WebNotFoundScreen from '../WebNotFoundScreen';
import { useAuth } from '../../../contexts/AuthContext';

/** /boroughs and /boroughs/<slug>. Content comes from constants/cityAreas.ts. Redesign Batch 3 lean layout. */
export default function WebCityAreasScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { user } = useAuth();
  const slug: string | undefined = route?.params?.slug;
  const nav = useMemo<CityAreaGuideNav>(() => ({
    openHub: () => navigation.navigate('WebCityAreas'),
    openArea: (next) => navigation.push('WebCityArea', { slug: next }),
    browse: (q) => navigation.navigate('WebDiscover', { q, tab: 'rooms' }),
    roommates: (q) => navigation.navigate('WebDiscover', { q, tab: 'roommates' }),
    listPlace: () => navigation.navigate(user ? 'WebCreateListing' : 'WebSignUp'),
  }), [navigation, user]);
  if (route?.name === 'WebCityArea' && !getCityArea(slug)) return <WebNotFoundScreen />;
  return (
    <PublicBatch3Shell active="WebCityAreas">
      <CityAreaGuide slug={slug} nav={nav} />
    </PublicBatch3Shell>
  );
}
