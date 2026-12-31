/** Boost vs Super spec: Super icon = Feather star outline #C62F28; sent state = filled #C62F28 star. Never lightning. */
import React from 'react';
import Svg, { Polygon } from 'react-native-svg';
import { SUPER_STAR_COLOR } from '../../constants/boostVsSuperCopy';

const STAR = '12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2';

export function SuperStarIcon({ size = 24, filled = false, color = SUPER_STAR_COLOR }: { size?: number; filled?: boolean; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      <Polygon points={STAR} fill={filled ? color : 'none'} stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}
