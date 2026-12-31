import type { ImageSourcePropType } from 'react-native';

export const D3_PHOTOS = {
  dinner: require('../../assets/photos/nyc-roommates-dinner.jpg') as ImageSourcePropType,
  sunlitApartment: require('../../assets/photos/nyc-sunlit-apartment.jpg') as ImageSourcePropType,
  brownstone: require('../../assets/photos/nyc-brownstone-street.jpg') as ImageSourcePropType,
  livingRoom: require('../../assets/photos/nyc-roommates-living-room.jpg') as ImageSourcePropType,
} as const;
