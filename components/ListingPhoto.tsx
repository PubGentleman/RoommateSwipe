// Listing photo with a clean fallback (Dec 25 2026). Some stored listing photos are empty files (0 bytes) or fail to
// load; before this, the card showed a blank white/gray box. Now a failed or missing photo shows a neutral tile with a
// home icon instead.
import React, { useEffect, useState } from 'react';
import { View, StyleSheet, type StyleProp, type ImageStyle, type ViewStyle } from 'react-native';
import { PrivateRNImage as Image } from './PrivateImage';
import { Feather } from './VectorIcons';
import { firstListingPhoto, isUsablePhotoUrl } from '../utils/listingPhoto';

export { firstListingPhoto, isUsablePhotoUrl };

// Stored seed image that is itself a drawn test placeholder ("[TEST] LISTING HOST 1"). Display only; data is unchanged.
const DRAWN_PLACEHOLDER_PATHS = [
  '/listing-photos/dc27bcd4-52c1-4e6a-9abd-7e5779cbc5b7/1798308545440_l2a6zn_listing-host1.jpg',
  '/listing-photos/25696836-12eb-490c-a5ff-4221c03c1686/1798305976586_u2g65c_qa24_valid_photo.jpg',
];

export function ListingPhoto({
  uri,
  photos,
  style,
  resizeMode = 'cover',
  accessibilityLabel,
  iconSize = 28,
  discoverPlaceholder = false,
}: {
  uri?: string | null;
  photos?: unknown;
  style?: StyleProp<ImageStyle>;
  resizeMode?: 'cover' | 'contain' | 'stretch' | 'center';
  accessibilityLabel?: string;
  iconSize?: number;
  /** DES-66 follow-up: Designer placeholder for web Discover cards. */
  discoverPlaceholder?: boolean;
}) {
  const resolved = isUsablePhotoUrl(uri) ? uri.trim() : firstListingPhoto(photos);
  const [failed, setFailed] = useState(false);
  useEffect(() => { setFailed(false); }, [resolved]);
  const drawnPlaceholder = discoverPlaceholder && !!resolved && DRAWN_PLACEHOLDER_PATHS.some((p) => resolved.split('?')[0].endsWith(p));
  if (!resolved || failed || drawnPlaceholder) {
    return (
      <View
        style={[style as StyleProp<ViewStyle>, styles.fallback, discoverPlaceholder && styles.discoverFallback]}
        accessibilityLabel={accessibilityLabel ? `${accessibilityLabel} (no photo)` : 'No photo'}
        testID="listing-photo-fallback"
      >
        <Feather name="home" size={discoverPlaceholder ? 32 : iconSize} color={discoverPlaceholder ? '#9AA0A6' : 'rgba(17,17,17,0.35)'} />
      </View>
    );
  }
  return (
    <Image
      source={{ uri: resolved }}
      style={style}
      resizeMode={resizeMode}
      onError={() => setFailed(true)}
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="image"
    />
  );
}

const styles = StyleSheet.create({
  fallback: {
    backgroundColor: '#ECEAE6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  discoverFallback: { backgroundColor: '#F2F3F5' },
});

export default ListingPhoto;
