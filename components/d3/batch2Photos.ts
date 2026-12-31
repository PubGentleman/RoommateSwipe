import type { ImageSourcePropType } from 'react-native';

export const D3_PHOTOS = {
  dinner: { uri: '/photos/nyc-roommates-dinner.jpg' } as ImageSourcePropType,
  sunlitApartment: { uri: '/photos/nyc-sunlit-apartment.jpg' } as ImageSourcePropType,
  brownstone: { uri: '/photos/nyc-brownstone-street.jpg' } as ImageSourcePropType,
  livingRoom: { uri: '/photos/nyc-roommates-living-room.jpg' } as ImageSourcePropType,
} as const;
