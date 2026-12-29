import React from 'react';
import Svg, { Path } from 'react-native-svg';

export const SAVED_HEART_COLOR = '#FF5A4A';

/** Shared listing-save glyph (Feather heart) for web, iOS and Android. */
export function SaveHeartIcon({ saved = false, size = 16, color = '#111111' }: { saved?: boolean; size?: number; color?: string }) {
  const ink = saved ? SAVED_HEART_COLOR : color;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" accessible={false}>
      <Path
        d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"
        stroke={ink}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill={saved ? SAVED_HEART_COLOR : 'none'}
      />
    </Svg>
  );
}
