import React from 'react';
import Svg, { Circle, Path } from 'react-native-svg';

/**
 * Official provider marks for the Login / Signup OAuth buttons, drawn with
 * react-native-svg so they render identically on web, iOS and Android
 * (no font icons, no bitmap assets).
 */

// Google "G" (4 colors), viewBox 0 0 48 48.
const GOOGLE_BLUE = 'M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z';
const GOOGLE_GREEN = 'M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z';
const GOOGLE_YELLOW = 'M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24s.92 7.54 2.56 10.78l7.97-6.19z';
const GOOGLE_RED = 'M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z';

// Apple logo mark, viewBox 0 0 24 24.
const APPLE_PATH = 'M17.05 20.28c-.98.95-2.05.88-3.08.4-1.09-.5-2.08-.48-3.24 0-1.44.62-2.2.44-3.06-.4C2.79 15.25 3.51 7.59 9.05 7.31c1.35.07 2.29.74 3.08.8 1.18-.24 2.31-.93 3.57-.84 1.51.12 2.65.72 3.4 1.8-3.12 1.87-2.38 5.98.48 7.13-.57 1.5-1.31 2.99-2.54 4.09zM12.03 7.25c-.15-2.23 1.66-4.07 3.74-4.25.32 2.32-2.11 4.45-3.74 4.25z';

// Facebook "f" (white), drawn inside the #1877F2 circle, viewBox 0 0 24 24.
const FACEBOOK_F = 'M13.397 20.997v-8.196h2.765l.411-3.209h-3.176V7.548c0-.926.258-1.56 1.587-1.56h1.684V3.127A22.336 22.336 0 0 0 14.201 3c-2.444 0-4.122 1.492-4.122 4.231v2.355H7.332v3.209h2.753v8.202h3.312z';

export const OAUTH_ICON_SIZE = 20;

export function GoogleLogo({ size = OAUTH_ICON_SIZE }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 48 48" accessibilityElementsHidden importantForAccessibility="no">
      <Path fill="#4285F4" d={GOOGLE_BLUE} />
      <Path fill="#34A853" d={GOOGLE_GREEN} />
      <Path fill="#FBBC05" d={GOOGLE_YELLOW} />
      <Path fill="#EA4335" d={GOOGLE_RED} />
    </Svg>
  );
}

export function AppleLogo({ size = OAUTH_ICON_SIZE, color = '#000000' }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessibilityElementsHidden importantForAccessibility="no">
      <Path fill={color} d={APPLE_PATH} />
    </Svg>
  );
}

export function FacebookLogo({ size = OAUTH_ICON_SIZE }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessibilityElementsHidden importantForAccessibility="no">
      <Circle cx={12} cy={12} r={12} fill="#1877F2" />
      <Path fill="#FFFFFF" d={FACEBOOK_F} />
    </Svg>
  );
}

export type OAuthProviderName = 'google' | 'apple' | 'facebook';

export function OAuthProviderIcon({ provider, size = OAUTH_ICON_SIZE, appleColor }: { provider: OAuthProviderName; size?: number; appleColor?: string }) {
  if (provider === 'google') return <GoogleLogo size={size} />;
  if (provider === 'apple') return <AppleLogo size={size} color={appleColor} />;
  return <FacebookLogo size={size} />;
}
