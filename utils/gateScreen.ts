import React from 'react';

/**
 * gateScreen(Component, enabled, copy): returns Component untouched when `enabled`, otherwise a stand-in screen.
 * Used at route-registration time so ONE flag (constants/noLicenseFlags.ts) switches a whole feature off.
 * The stand-in is required lazily so this module stays free of React Native imports (and unit-testable).
 */
export function gateScreen<P extends object>(
  Component: React.ComponentType<P>,
  enabled: boolean,
  copy: { title: string; body: string },
): React.ComponentType<P> {
  if (enabled) return Component;
  const Off: React.FC = () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { FeatureOffScreen } = require('../components/FeatureOffScreen');
    return React.createElement(FeatureOffScreen, copy);
  };
  Off.displayName = `FeatureOff(${(Component as any).displayName || (Component as any).name || 'Screen'})`;
  return Off as unknown as React.ComponentType<P>;
}

export const RENTER_BROWSE_OFF_COPY = {
  title: 'Renter browsing is not available',
  body: 'Renters apply to your listings and you review every application that comes in. Nothing is hidden or ranked for you.',
};
