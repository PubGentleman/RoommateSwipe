import React, { useEffect, useMemo } from 'react';
import { BackHandler, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather } from '../../components/VectorIcons';
import CityAreaGuide, { CITY_AREA_TAP, type CityAreaGuideNav } from '../../components/cityAreas/CityAreaGuide';
import { getCityArea, getCityMarket } from '../../constants/cityAreas';
import { setNativeDiscoverSearch } from '../../components/NativeDiscoverChrome';
import { handleLegalBack } from '../../navigation/legalHeaderOptions';
import { M } from '../web/marketing/_shell';

/** Native iOS/Android city area guide. Shares its template with the web /boroughs pages. */
export default function CityAreasScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const insets = useSafeAreaInsets();
  const market = getCityMarket();
  const area = getCityArea(route?.params?.slug);

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => handleLegalBack(navigation));
    return () => sub.remove();
  }, [navigation]);

  const nav = useMemo<CityAreaGuideNav>(() => ({
    openHub: () => {
      const routes: any[] = navigation.getState?.()?.routes || [];
      if (routes.some((r) => r.name === 'CityAreas')) navigation.popTo('CityAreas');
      else navigation.replace('CityAreas');
    },
    openArea: (slug) => navigation.push('CityArea', { slug }),
    browse: (q) => {
      setNativeDiscoverSearch(q);
      navigation.popTo('Main', { screen: 'Discover', params: { tab: 'rooms' } });
    },
    listPlace: () => {
      try { navigation.navigate('CreateEditListing' as never); } catch { /* no-op */ }
    },
    roommates: (q) => {
      setNativeDiscoverSearch(q);
      navigation.popTo('Main', { screen: 'Discover', params: { tab: 'roommates' } });
    },
  }), [navigation]);

  return (
    <View style={{ flex: 1, backgroundColor: M.bg, paddingTop: insets.top }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, minHeight: 56, borderBottomWidth: 1, borderBottomColor: M.line }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back" testID="city-areas-back" onPress={() => handleLegalBack(navigation)}
          style={{ width: CITY_AREA_TAP, height: CITY_AREA_TAP, alignItems: 'center', justifyContent: 'center' }}>
          <Feather name="chevron-left" size={26} color={M.ink} />
        </Pressable>
        <Text numberOfLines={1} style={{ flex: 1, textAlign: 'center', fontSize: 17, fontWeight: '700', color: M.ink }}>
          {area ? area.name : `${market.cityShortName} ${market.areaTermPlural}`}
        </Text>
        <View style={{ width: CITY_AREA_TAP }} />
      </View>
      <ScrollView style={{ flex: 1, backgroundColor: M.bg2 }} contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}>
        <CityAreaGuide slug={area?.slug} nav={nav} native />
      </ScrollView>
    </View>
  );
}
