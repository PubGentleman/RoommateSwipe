// Listing photo with a clean fallback (Dec 25 2026). Some stored listing photos are empty files (0 bytes) or fail to
// load; before this, the card showed a blank white/gray box. Now a failed or missing photo shows a neutral tile with a
// home icon instead.
import React, { useEffect, useState } from 'react';
import { View, StyleSheet, type StyleProp, type ImageStyle, type ViewStyle } from 'react-native';
import { PrivateRNImage as Image } from './PrivateImage';
import { Feather } from './VectorIcons';
import { firstListingPhoto, isUsablePhotoUrl } from '../utils/listingPhoto';

export { firstListingPhoto, isUsablePhotoUrl };

export function ListingPhoto({
  uri,
  photos,
  style,
  resizeMode = 'cover',
  accessibilityLabel,
  iconSize = 28,
}: {
  uri?: string | null;
  photos?: unknown;
  style?: StyleProp<ImageStyle>;
  resizeMode?: 'cover' | 'contain' | 'stretch' | 'center';
  accessibilityLabel?: string;
  iconSize?: number;
}) {
  const resolved = isUsablePhotoUrl(uri) ? uri.trim() : firstListingPhoto(photos);
  const [failed, setFailed] = useState(false);
  useEffect(() => { setFailed(false); }, [resolved]);
  if (!resolved || failed) {
    return (
      <View
        style={[style as StyleProp<ViewStyle>, styles.fallback]}
        accessibilityLabel={accessibilityLabel ? `${accessibilityLabel} (no photo)` : 'No photo'}
        testID="listing-photo-fallback"
      >
        <Feather name="home" size={iconSize} color="rgba(17,17,17,0.35)" />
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
});

export default ListingPhoto;
