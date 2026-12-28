import React from 'react';
import { Pressable, Text } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Feather } from '../../../components/VectorIcons';
import { cityAreaPath, getCityMarket } from '../../../constants/cityAreas';
import { FONT_BODY, M } from './_shell';

/** Quiet inline link to the city area guide. */
export function CityAreasLink({ style }: { style?: any }) {
  const navigation = useNavigation<any>();
  const city = getCityMarket();
  const label = `Explore the ${city.cityShortName} ${city.areaTermPlural.toLowerCase()} guide`;
  return (
    <Pressable
      testID="city-areas-inline-link"
      accessibilityRole="link"
      {...({ href: cityAreaPath() } as any)}
      onPress={(e: any) => { try { e?.preventDefault?.(); navigation.navigate('WebCityAreas'); } catch { /* no-op */ } }}
      style={[{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start' }, style]}
    >
      <Text style={[{ fontSize: 15, fontWeight: '700', color: M.primaryText, flexShrink: 1 }, FONT_BODY]}>{label}</Text>
      <Feather name="arrow-right" size={16} color={M.primaryText} />
    </Pressable>
  );
}
