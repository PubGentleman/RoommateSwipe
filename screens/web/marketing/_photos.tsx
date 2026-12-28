import React from 'react';
import { View, Text, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { M, FONT_BODY } from './_shell';

/** Curated NYC apartment and neighborhood photography already used on the Rhome home page. */
export const MARKETING_PHOTOS = {
  skyline: { src: require('../../../assets/images/editorial/nyc-skyline-golden.jpg'), alt: 'Golden-hour New York City skyline over the East River', caption: 'New York City' },
  brownstone: { src: require('../../../assets/images/editorial/nyc-brownstone-interior.jpg'), alt: 'Sunlit NYC brownstone apartment living room', caption: 'Brownstone living' },
  sofa: { src: require('../../../assets/images/editorial/nyc-roommates-sofa.jpg'), alt: 'Three roommates laughing together on a living room sofa', caption: 'Roommate life' },
  dinner: { src: require('../../../assets/images/editorial/nyc-roommates-dinner.jpg'), alt: 'Roommates sharing dinner together in their NYC apartment', caption: 'Dinner at home' },
  cabs: { src: require('../../../assets/images/editorial/nyc-avenue-cabs.jpg'), alt: 'Yellow cabs driving down a New York City avenue', caption: 'Out in the city' },
  subway: { src: require('../../../assets/images/editorial/nyc-subway-platform.jpg'), alt: 'Commuters waiting on an NYC subway platform as a train arrives', caption: 'On the subway' },
  bus: { src: require('../../../assets/images/editorial/nyc-bus-brownstones.jpg'), alt: 'Blue-and-white NYC bus passing brownstones and sidewalk cafes', caption: 'Neighborhood streets' },
  stoops: { src: require('../../../assets/images/editorial/brooklyn-stoops-golden.jpg'), alt: 'Tree-lined Brooklyn brownstone stoops at golden hour', caption: 'Brooklyn' },
  neighborhood: { src: require('../../../assets/web/home/nyc-neighborhood-golden.jpg'), alt: 'Golden-hour New York City brownstone street', caption: 'NYC neighborhoods' },
} as const;

export type MarketingPhotoKey = keyof typeof MARKETING_PHOTOS;

export function MarketingPhoto({ photo, aspect = 4 / 3, height, caption, style, testID, radius = 16 }: {
  photo: MarketingPhotoKey; aspect?: number; height?: number; caption?: boolean; style?: any; testID?: string; radius?: number;
}) {
  const p = MARKETING_PHOTOS[photo];
  return (
    <View
      testID={testID || `marketing-photo-${photo}`}
      style={[{ width: '100%', ...(height ? { height } : { aspectRatio: aspect }), borderRadius: radius, overflow: 'hidden', backgroundColor: M.bg3, position: 'relative' }, style]}
    >
      <Image
        source={p.src}
        alt={p.alt}
        accessibilityLabel={p.alt}
        contentFit="cover"
        contentPosition={photo === 'sofa' || photo === 'dinner' ? { top: '30%' } : photo === 'cabs' || photo === 'bus' ? { top: '70%' } : 'center'}
        transition={150}
        style={{ width: '100%', height: '100%' }}
      />
      {caption ? (
        <View style={{ position: 'absolute', left: 12, bottom: 12, backgroundColor: M.bg, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5 }}>
          <Text style={[{ fontSize: 14, fontWeight: '700', color: M.ink }, FONT_BODY]}>{p.caption}</Text>
        </View>
      ) : null}
    </View>
  );
}

/** A single wide editorial banner. */
export function PhotoBanner({ photo, height = 240, mobileHeight = 180, style }: { photo: MarketingPhotoKey; height?: number; mobileHeight?: number; style?: any }) {
  const { width } = useWindowDimensions();
  return <MarketingPhoto photo={photo} height={width < 768 ? mobileHeight : height} caption style={style} />;
}
