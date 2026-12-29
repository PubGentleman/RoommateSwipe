import React from 'react';
vi.mock('@expo/vector-icons', () => import('./mocks/vectorIcons'));
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Platform } from 'react-native';

const mock = vi.hoisted(() => ({
  flag: false as boolean,
  invoke: vi.fn(async () => ({ data: { url: 'https://checkout.example.test' }, error: null })),
  balance: null as any,
}));

vi.mock('../lib/supabase', async () => {
  const actual: any = await import('./mocks/supabase');
  return {
    ...actual,
    supabase: {
      ...actual.supabase,
      rpc: async (fn: string) => {
        if (fn === 'get_public_feature_flags') {
          return { data: { super_message_enabled: true, super_message_charging_enabled: mock.flag }, error: null };
        }
        return { data: null, error: null };
      },
      functions: { invoke: mock.invoke },
    },
  };
});

import { SuperMessagePlanChart } from '../components/superMessage/SuperMessagePlanChart';
import { SuperMessagePackPreview } from '../components/superMessage/SuperMessagePackPreview';
import { SuperMessageComposerModal } from '../components/superMessage/SuperMessageComposerModal';
import { purchaseSuperMessagePack } from '../services/superMessageService';
import { BETA_MODE } from '../constants/betaConfig';

const originalOS = Platform.OS;
function platform(os: string) {
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });
}
afterEach(() => {
  platform(originalOS);
  mock.flag = false;
  mock.invoke.mockClear();
});

describe('Super message charging off', () => {
  it.each(['web', 'ios', 'android'] as const)('renders non-buyable renter and host plans and packs on %s', (os) => {
    platform(os);
    for (const audience of ['renter', 'host'] as const) {
      const html = renderToStaticMarkup(<SuperMessagePlanChart audience={audience} chargingEnabled={false} onSelectPlan={() => {}} />);
      const text = html.replace(/&#x27;/g, String.fromCharCode(39)).replace(/<!--.*?-->/g, '').replace(/<[^>]+>/g, ' ');
      expect(text).toContain('Free during beta · Coming soon');
      expect(text).toContain(audience === 'host' ? '$19.99/mo' : '$14.99/mo');
      expect(text).toContain('$2.99');
      expect(text).toContain('$7.99');
      expect(text).not.toMatch(/\bBuy\b|\bPay\b|\bChoose\b|\bUpgrade\b/);
      expect(html).not.toContain('plan-select-');
    }
    const packs = renderToStaticMarkup(<SuperMessagePackPreview onClose={() => {}} />);
    const text = packs.replace(/<!--.*?-->/g, '').replace(/<[^>]+>/g, ' ');
    expect(text).toContain('$2.99');
    expect(text).toContain('$7.99');
    expect(text.match(/Free during beta · Coming soon/g)?.length).toBe(2);
    expect(text).not.toMatch(/\bBuy\b|\bPay\b/);
  });

  it.each(['web', 'ios', 'android'] as const)('renders the free beta composer on %s', (os) => {
    platform(os);
    const html = renderToStaticMarkup(
      <SuperMessageComposerModal visible onClose={() => {}} recipientUserId="r1" recipientName="Alex" chargingEnabled={false} />
    );
    const text = html.replace(/&#x27;/g, String.fromCharCode(39)).replace(/<!--.*?-->/g, '').replace(/<[^>]+>/g, ' ');
    expect(text).toContain('Send Super message');
    expect(text).not.toMatch(/Send Super message\s*·\s*\$/);
    expect(text).toContain("Free during beta. You won't be charged.");
    expect(text).not.toContain("You're out of Super messages.");
    expect(html).not.toContain('super-buy-pack-btn');
    expect(BETA_MODE).toBe(true);
  });

  it.each(['web', 'ios', 'android'] as const)('never opens checkout on %s while the server flag is off', async (os) => {
    platform(os);
    mock.flag = false;
    expect((await purchaseSuperMessagePack('super_message_3', false)).status).toBe('failed_no_charge');
    // Even a stale client that believes charging is on must re-check the server.
    expect((await purchaseSuperMessagePack('super_message_10', true)).status).toBe('failed_no_charge');
    expect(mock.invoke).not.toHaveBeenCalled();
  });
});
vi.mock('react-native', async () => {
  const actual: any = await vi.importActual('react-native-web');
  const { createElement } = await import('react');
  const Modal = ({ visible, children }: any) => visible ? createElement('div', null, children) : null;
  return { ...actual, Modal, default: actual.default };
});
