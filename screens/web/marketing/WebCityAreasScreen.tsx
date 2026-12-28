import React, { useMemo } from 'react';
import { useNavigation, useRoute } from '@react-navigation/native';
import { MarketingShell } from './_shell';
import CityAreaGuide, { type CityAreaGuideNav } from '../../../components/cityAreas/CityAreaGuide';
import { getCityArea } from '../../../constants/cityAreas';
import WebNotFoundScreen from '../WebNotFoundScreen';

/** /boroughs and /boroughs/<slug>. Content comes from constants/cityAreas.ts. */
export default function WebCityAreasScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const slug: string | undefined = route?.params?.slug;
  const nav = useMemo<CityAreaGuideNav>(() => ({
    openHub: () => navigation.navigate('WebCityAreas'),
    openArea: (next) => navigation.push('WebCityArea', { slug: next }),
    browse: (q) => navigation.navigate('WebDiscover', { q, tab: 'rooms' }),
  }), [navigation]);
  if (route?.name === 'WebCityArea' && !getCityArea(slug)) return <WebNotFoundScreen />;
  return (
    <MarketingShell active="WebCityAreas">
      <CityAreaGuide slug={slug} nav={nav} />
    </MarketingShell>
  );
}
