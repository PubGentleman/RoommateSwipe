/**
 * Card photo carousel with a "1/N" counter (Dec 27 2026), shared by web (react-native-web) and native iOS/Android.
 * - photos.length > 1: subtle "1/N" pill, left/right tap arrows (stopPropagation so arrows never open the detail) and dots.
 * - photos.length <= 1: just the photo (or the placeholder), no clutter.
 */
import React, { useEffect, useState } from 'react';
import { View, Text, Pressable, StyleSheet, Platform, type StyleProp, type ViewStyle } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { PrivateRNImage as Image } from './PrivateImage';
import { normalizeCardPhotos } from '../utils/cardHostIdentity';

/** Next photo index, wrapping around at both ends. */
export function nextPhotoIndex(current: number, delta: number, count: number): number {
  if (count <= 0) return 0;
  const cur = Math.min(Math.max(current, 0), count - 1);
  return (cur + delta + count) % count;
}

export interface CardPhotoCarouselProps {
  photos?: unknown;
  fallbackPhoto?: string | null;
  style?: StyleProp<ViewStyle>;
  placeholder?: React.ReactNode;
  accessibilityLabel?: string;
  testID?: string;
  /** Smaller arrows/badge for narrow 2-column native grid cards. */
  compact?: boolean;
  /** Portrait-friendly framing for the photo (web only; e.g. 'center 20%' keeps foreheads in frame). */
  imagePosition?: string;
  /** Overlay content rendered above the photo (e.g. the Save button). */
  children?: React.ReactNode;
}

export function CardPhotoCarousel({
  photos,
  fallbackPhoto,
  style,
  placeholder,
  accessibilityLabel,
  testID,
  compact = false,
  imagePosition,
  children,
}: CardPhotoCarouselProps) {
  const list = normalizeCardPhotos(photos, fallbackPhoto);
  const [index, setIndex] = useState(0);
  const key = list.join('|');
  useEffect(() => { setIndex(0); }, [key]);
  const count = list.length;
  const safeIndex = count ? Math.min(index, count - 1) : 0;
  const multi = count > 1;
  // A1/R1 (Dec 27 2026): 44px carousel arrows on every surface.
  void compact;
  const arrow = 44;

  const step = (delta: number) => (e: any) => {
    e?.stopPropagation?.();
    e?.preventDefault?.();
    setIndex((i) => nextPhotoIndex(i, delta, count));
  };

  return (
    <View style={[styles.wrap, style]} testID={testID} {...(imagePosition && Platform.OS === 'web' ? ({ dataSet: { rhomePhotoPos: imagePosition } } as any) : {})}>
      {count ? (
        <Image
          source={{ uri: list[safeIndex] }}
          style={[styles.img, imagePosition && Platform.OS === 'web' ? ({ objectPosition: imagePosition, backgroundPosition: imagePosition } as any) : null] as any}
          resizeMode="cover"
          accessibilityLabel={accessibilityLabel}
        />
      ) : (
        placeholder ?? null
      )}
      {multi ? (
        <>
          <Pressable
            onPress={step(-1)}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel="Previous photo"
            testID={testID ? testID + '-prev' : undefined}
            style={[styles.arrow, { left: 8, width: arrow, height: arrow, borderRadius: arrow / 2 }]}
          >
            <Feather name="chevron-left" size={20} color="#111111" />
          </Pressable>
          <Pressable
            onPress={step(1)}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel="Next photo"
            testID={testID ? testID + '-next' : undefined}
            style={[styles.arrow, { right: 8, width: arrow, height: arrow, borderRadius: arrow / 2 }]}
          >
            <Feather name="chevron-right" size={20} color="#111111" />
          </Pressable>
          <View style={styles.counter} pointerEvents="none" testID={testID ? testID + '-count' : undefined}>
            <Text style={styles.counterText}>{safeIndex + 1}/{count}</Text>
          </View>
          {count <= 8 ? (
            <View style={styles.dots} pointerEvents="none">
              {list.map((_, i) => (
                <View key={i} style={[styles.dot, i === safeIndex && styles.dotActive]} />
              ))}
            </View>
          ) : null}
        </>
      ) : null}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'relative', overflow: 'hidden' },
  img: { width: '100%', height: '100%' },
  arrow: {
    position: 'absolute',
    top: '50%',
    marginTop: -22,
    backgroundColor: 'rgba(255,255,255,0.9)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 3,
  },
  counter: {
    position: 'absolute',
    right: 8,
    bottom: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: 'rgba(17,17,17,0.78)',
    zIndex: 3,
  },
  counterText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700', letterSpacing: 0.2 },
  dots: {
    position: 'absolute',
    bottom: 8,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 4,
    zIndex: 2,
  },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.6)' },
  dotActive: { backgroundColor: '#FFFFFF', width: 14 },
});

export default CardPhotoCarousel;
