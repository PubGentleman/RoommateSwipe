import React from 'react';
import { Image, type ImageProps } from 'react-native';
import { useMapboxImageTile } from '../../utils/mapTiles';

/** Raster map tile that switches to the fallback map provider on errors or timeouts. */
export default function MapTileImage({ uri, ...props }: Omit<ImageProps, 'source' | 'onLoad' | 'onError'> & { uri: string }) {
  const events = useMapboxImageTile(uri);
  return <Image {...props} source={{ uri }} onLoad={events.onLoad} onError={events.onError} />;
}
