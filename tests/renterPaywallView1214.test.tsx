/** Paywall screen content (NY GBL 527-a / ROSCA disclosures, Apple 3.1.1 / 3.1.2) rendered with react-native-web. */
import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { RenterPaywallView } from '../components/renterPaywall/RenterPaywallView';

const html = (platform: 'ios' | 'web' | 'android', extra: any = {}) => renderToStaticMarkup(
  <RenterPaywallView platform={platform} currentTier="free" reason="roommate_swipe" onBuy={() => {}} onManage={() => {}} {...extra} />,
).replace(/<[^>]+>/g, ' ').replace(/&#x27;|&#39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ');

describe('RenterPaywallView', () => {
  it('iOS: both plans with price + monthly + auto-renew + cancel path, Restore Purchases, no-guarantee, no web steering', () => {
    const t = html('ios', { onRestore: () => {} });
    for (const s of ['Plus', 'Elite', '$14.99', '$29.99', 'per month', 'renews automatically', 'Restore Purchases', 'Manage subscription', 'does not guarantee', 'Terms', 'Privacy']) expect(t, s).toContain(s);
    expect(t).not.toMatch(/rhomeapp\.io|website|on the web|stripe/i);
  });
  it('web: card billing copy and manage path; no Restore button', () => {
    const t = html('web');
    expect(t).toContain('$14.99'); expect(t).toContain('until you cancel'); expect(t).toContain('Manage subscription');
    expect(t).not.toContain('Restore Purchases');
  });
  it('says what stays free', () => {
    expect(html('web')).toMatch(/free/i);
    expect(html('web')).toMatch(/apartments/i);
  });
});
