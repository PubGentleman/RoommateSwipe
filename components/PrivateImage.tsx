// Photos stage 2: drop-in replacements for expo-image's <Image> and react-native's <Image> that show photos from the private
// `profile-photos` bucket (draft 28). The stored value stays a public-form URL (users.avatar_url, profiles.photos); when the source is such a URL
// it is signed on first paint (batched, cached for an hour). Any other source (require(), listing photos, external links, local files) is passed through untouched.
// While the bucket is still public, a failed signing falls back to the stored URL, so deploying this before draft 28 is safe.
import React, { useEffect, useState } from 'react';
import { Image as RNImage, ImageProps as RNImageProps } from 'react-native';
import { Image as ExpoImage, ImageProps as ExpoImageProps } from 'expo-image';
import { PROFILE_PHOTOS_PRIVATE } from '../lib/storageBuckets';
import { peekSignedUrl, signPathBatched, storagePathFrom } from '../services/signedMediaService';

const BUCKET = 'profile-photos' as const;

/** The path inside profile-photos for a stored public URL, or null when this is not such a URL. */
export function profilePhotoPath(uri: unknown): string | null {
  return typeof uri === 'string' && /^https?:\/\//i.test(uri) ? storagePathFrom(BUCKET, uri) : null;
}

/** What to draw before/while the signed URL is being fetched: nothing once the bucket is private, otherwise the stored URL (still readable). */
export function firstPaintUri(uri: string, signed: string | null, bucketIsPrivate: boolean): string | undefined {
  return signed ?? (bucketIsPrivate ? undefined : uri);
}

/** uri to show now: the signed URL when the source is a profile photo, else the same uri. */
export function usePrivateUri(uri: string | undefined | null): string | undefined {
  const path = profilePhotoPath(uri);
  const [signed, setSigned] = useState<string | null>(() => (path ? peekSignedUrl(BUCKET, path) : null));
  useEffect(() => {
    if (!path) { setSigned(null); return; }
    const cached = peekSignedUrl(BUCKET, path);
    if (cached) { setSigned(cached); return; }
    // While profile-photos is public (draft 28 not applied), owner-only SELECT RLS rejects
    // cross-user signing requests. Draw the public URL directly without firing wasted sign errors.
    if (!PROFILE_PHOTOS_PRIVATE) { setSigned(null); return; }
    let alive = true;
    signPathBatched(BUCKET, path).then((u) => { if (alive) setSigned(u ?? null); });
    return () => { alive = false; };
  }, [path, uri]);
  if (!path) return uri ?? undefined;
  return firstPaintUri(uri as string, signed, PROFILE_PHOTOS_PRIVATE);
}

function useSource<T>(source: T): T {
  const uri = source && typeof source === 'object' && !Array.isArray(source) ? (source as any).uri : undefined;
  const shown = usePrivateUri(uri);
  if (!uri) return source;
  return { ...(source as any), uri: shown } as T;
}

export const PrivateImage = React.forwardRef<any, ExpoImageProps>(function PrivateImage(props, ref) {
  const source = useSource(props.source);
  return <ExpoImage ref={ref} {...props} source={source} />;
});

export const PrivateRNImage = React.forwardRef<any, RNImageProps>(function PrivateRNImage(props, ref) {
  const source = useSource(props.source);
  if (source && typeof source === 'object' && !Array.isArray(source) && 'uri' in (source as any) && !(source as any).uri) {
    return <RNImage ref={ref} {...props} source={undefined as any} />;   // still signing: draw nothing rather than a broken image
  }
  return <RNImage ref={ref} {...props} source={source} />;
});

export default PrivateImage;
