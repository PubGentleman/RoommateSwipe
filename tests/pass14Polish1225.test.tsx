import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import fs from 'node:fs';
import path from 'node:path';

vi.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: () => {} }) }));
vi.mock('@expo/vector-icons', () => import('./mocks/vectorIcons'));

const rpcMock = vi.hoisted(() => ({ impl: async (_fn: string): Promise<any> => ({ data: null, error: { message: 'missing' } }) }));
const fromMock = vi.hoisted(() => ({ impl: async (): Promise<any> => ({ data: null, error: { message: 'denied' } }) }));
vi.mock('../lib/supabase', () => ({
  supabase: {
    rpc: (fn: string) => rpcMock.impl(fn),
    from: () => ({ select: () => ({ in: () => fromMock.impl() }) }),
    auth: { getSession: async () => ({ data: { session: null } }) },
  },
}));

import { fetchServerMonetizationFlags, resolveMonetizationGate } from '../hooks/useMonetizationFlags';
import {
  USER_WITH_PROFILE_HOST_SAFE_SELECT, PROFILE_HOST_SAFE_SELECT, USER_HOST_SAFE_SELECT, PROFILE_PUBLIC_SELECT,
} from '../lib/publicColumns';
import { StateTermsModalBody } from '../components/StateTermsModal';
import { STATE_LISTING_TERMS } from '../constants/stateTerms';
import { GENDER_PRIVACY_LINE } from '../constants/genderFieldCopy';

const root = path.resolve(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');
const FORBIDDEN = ['age', 'birthday', 'birthdate', 'occupation', 'what_i_do', 'zodiac_sign', 'zodiac_sign_selected', 'zodiac_show_opt_in', 'zodiac_count_opt_in', 'gender'];
const cols = (s: string) => s.replace(/profile:profiles\(|\)/g, ',').split(',').map((c) => c.trim()).filter(Boolean);
const OFF = { paywallEnabled: false, paidBoostsEnabled: false, paidAddonsEnabled: false };

beforeEach(() => {
  rpcMock.impl = async () => ({ data: null, error: { message: 'missing', code: 'PGRST202' } });
  fromMock.impl = async () => ({ data: null, error: { message: 'denied' } });
});

describe('#1 get_public_feature_flags hook handling (fail-closed)', () => {
  it('maps the RPC row array shape [{key, value}]', async () => {
    rpcMock.impl = async (fn) => {
      expect(fn).toBe('get_public_feature_flags');
      return { data: [
        { key: 'paid_addons_enabled', value: false },
        { key: 'paid_boosts_enabled', value: true },
        { key: 'paywall_enabled', value: true },
      ], error: null };
    };
    expect(await fetchServerMonetizationFlags()).toEqual({ paywallEnabled: true, paidBoostsEnabled: true, paidAddonsEnabled: false });
  });

  it('maps an object shape too', async () => {
    rpcMock.impl = async () => ({ data: { paywall_enabled: false, paid_boosts_enabled: false, paid_addons_enabled: true }, error: null });
    expect(await fetchServerMonetizationFlags()).toEqual({ paywallEnabled: false, paidBoostsEnabled: false, paidAddonsEnabled: true });
  });

  it('live beta rows (all false) stay OFF', async () => {
    rpcMock.impl = async () => ({ data: [
      { key: 'paid_addons_enabled', value: false }, { key: 'paid_boosts_enabled', value: false }, { key: 'paywall_enabled', value: false },
    ], error: null });
    expect(await fetchServerMonetizationFlags()).toEqual(OFF);
  });

  it('missing RPC (404) with unreadable app_config stays OFF', async () => {
    expect(await fetchServerMonetizationFlags()).toEqual(OFF);
  });

  it('empty array stays OFF; thrown RPC stays OFF', async () => {
    rpcMock.impl = async () => ({ data: [], error: null });
    expect(await fetchServerMonetizationFlags()).toEqual(OFF);
    rpcMock.impl = async () => { throw new Error('network'); };
    expect(await fetchServerMonetizationFlags()).toEqual(OFF);
  });

  it('non-boolean junk values stay OFF; env AND server must both be true', async () => {
    rpcMock.impl = async () => ({ data: [{ key: 'paywall_enabled', value: 'yes' }, { key: 'paid_boosts_enabled', value: 1 }], error: null });
    expect(await fetchServerMonetizationFlags()).toEqual(OFF);
    expect(resolveMonetizationGate({ envEnabled: false, serverEnabled: true })).toBe(false);
    expect(resolveMonetizationGate({ envEnabled: true, serverEnabled: null })).toBe(false);
    expect(resolveMonetizationGate({ envEnabled: true, serverEnabled: true })).toBe(true);
  });

  it('draft 199 is SECURITY DEFINER, empty search_path, three keys only, explicit grants, with rollback', () => {
    const sql = read('supabase/drafts/pass14-polish-1225/199_get_public_feature_flags_APPLIED_IN_PROD.sql');
    expect(sql).toMatch(/security definer/i);
    expect(sql).toMatch(/set search_path = ''/);
    expect(sql).toContain("('paywall_enabled'), ('paid_boosts_enabled'), ('paid_addons_enabled')");
    expect(sql).toContain('revoke all on function public.get_public_feature_flags() from public;');
    expect(sql).toContain('grant execute on function public.get_public_feature_flags() to anon, authenticated;');
    const body = sql.slice(sql.indexOf('as $$'), sql.indexOf('$$;'));
    for (const k of ['updated_by', 'description', 'high_risk', 'announcement_banner', 'maintenance_mode']) expect(body).not.toContain(k);
    expect(read('supabase/drafts/pass14-polish-1225/199_get_public_feature_flags.rollback.sql')).toContain('drop function if exists public.get_public_feature_flags();');
  });
});

describe('#2 host-facing renter payloads exclude age/birthday/occupation/what_i_do/zodiac/gender', () => {
  it('host-safe selects drop every forbidden column', () => {
    for (const s of [USER_WITH_PROFILE_HOST_SAFE_SELECT, PROFILE_HOST_SAFE_SELECT, USER_HOST_SAFE_SELECT]) {
      for (const c of FORBIDDEN) expect(cols(s), c + ' in ' + s).not.toContain(c);
    }
    expect(cols(PROFILE_PUBLIC_SELECT)).toContain('zodiac_sign_selected');
  });

  it('host, agent and company renter queries use the host-safe profile columns', () => {
    expect(read('screens/web/host/WebHostBrowseRentersScreen.tsx')).toContain('<HostRoommatesDeckD3');
    const hostDeck = read('components/host/HostRoommatesDeckD3.tsx');
    const hostSelect = hostDeck.slice(hostDeck.indexOf('const HOST_DECK_SELECT'), hostDeck.indexOf('interface HostListingOption'));
    expect(hostSelect).toContain('profile:profiles(');
    expect(hostSelect).not.toMatch(/\b(age|birthday|occupation|what_i_do|zodiac_sign|gender)\b/);
    const agent = read('services/agentMatchmakerService.ts');
    expect(agent).not.toContain('PROFILE_HOST_VIEW_SELECT');
    expect((agent.match(/PROFILE_HOST_SAFE_SELECT/g) || []).length).toBeGreaterThanOrEqual(4);
    const company = read('services/companyMatchmakerService.ts');
    const i = company.indexOf('company_shortlisted_renters_renter_id_fkey');
    const sel = company.slice(i, i + 400);
    expect(sel).not.toMatch(/\bage\b/);
    expect(sel).not.toMatch(/occupation/);
  });

  it('host-side renter detail loads host-safe columns', () => {
    const src = read('screens/web/WebRenterProfileDetailScreen.tsx');
    expect(src).toContain('fetchHostSafeUserAndProfileRows(userId)');
    expect(src).toContain("'zodiac_show_opt_in', 'zodiac_count_opt_in'");
  });
});

describe('#3 renter-to-renter gender label follows the shared-gender rule, not the viewer opt-in', () => {
  it('Privacy Policy says other people may see a gender the person added; the preference opt-in is separate', () => {
    expect(GENDER_PRIVACY_LINE).toContain('If you add it, other people using the app may be able to see it.');
    expect(GENDER_PRIVACY_LINE).toContain('We use it for roommate matching, including roommate gender preferences');
  });

  it("roommate deck and detail show the label from the other person's gender only", () => {
    for (const f of ['screens/web/WebRoommatesScreen.tsx', 'screens/renter/RoommatesScreen.tsx']) {
      const src = read(f);
      expect(src).toMatch(/genderLabel: genderDisplayLabel\(p\.gender\)/);
      expect(src).not.toMatch(/genderLabel:[^\n]*gender_filter_opt_in/);
    }
    expect(read('screens/web/WebRoommateDetailScreen.tsx')).toMatch(/genderDisplayLabel\(user\?\.gender\)/);
  });
});

describe('#4 Terms and Privacy render during unfinished onboarding', () => {
  it('every onboarding gate navigator registers the legal screens', () => {
    const src = read('navigation/RootNavigator.tsx');
    const gates = ['name="OnboardingIntent"', '<Stack.Screen name="OnboardingProfile" component={ProfileQuestionnaireScreen} />', 'name="HostAgentSetup"', '<Stack.Screen name="OnboardingPlan" component={PlanSelectionScreen} />'];
    for (const g of gates) {
      const i = src.indexOf(g);
      expect(i, g).toBeGreaterThan(-1);
      const block = src.slice(i, src.indexOf('</Stack.Navigator>', i));
      expect(block, g).toContain('name="WebTermsOfService"');
      expect(block, g).toContain('name="WebPrivacyPolicy"');
      expect(block, g).toContain('name="TermsOfService"');
      expect(block, g).toContain('name="PrivacyPolicy"');
    }
  });
});

describe('#5 NY state-terms modal shows the config version', () => {
  it('renders "Terms version: <version>" from the terms config', () => {
    const out = renderToStaticMarkup(<StateTermsModalBody terms={STATE_LISTING_TERMS.NY} onCancel={() => {}} onAccepted={() => {}} />);
    expect(out).toContain('Terms version: ' + STATE_LISTING_TERMS.NY.version);
    expect(STATE_LISTING_TERMS.NY.version).toBe('2026-12-24');
    const other = renderToStaticMarkup(<StateTermsModalBody terms={{ ...STATE_LISTING_TERMS.NY, version: '2027-03-01' }} onCancel={() => {}} onAccepted={() => {}} />);
    expect(other).toContain('Terms version: 2027-03-01');
    expect(other).not.toContain('2026-12-24');
  });
});

describe('#6 beta-off hides Upgrade card and listing-limit warnings; flags ON keeps them', () => {
  it('sidebar Upgrade card and "N of limit" require paywallLive', () => {
    const src = read('components/web/SidebarPanel.tsx');
    expect(src).toContain('const showUpgrade = isHost && monetization.paywallLive && showHostUpgrade(hostPlan);');
    expect(src).toContain('listingLimit: monetization.paywallLive ? (week?.listingLimit ?? null) : null');
  });

  it('My Listings banner/subtitle/add block and Create Listing cap respect planLimitsApply', () => {
    const ml = read('screens/web/WebMyListingsScreen.tsx');
    expect(ml).toContain('const planLimitsApply = !(monetization.loaded && !monetization.paywallLive);');
    expect(ml).toContain('const hasFiniteLimit = planLimitsApply && !!limitInfo && limitInfo.limit > 0;');
    expect(ml).toContain('if (planLimitsApply && limitInfo && !limitInfo.allowed) {');
    expect(read('screens/web/WebCreateListingScreen.tsx')).toContain('if (!planLimitsApplyRef.current) return null;');
  });

  it('planLimitsApply logic: beta-off hides, flags-on and still-loading keep existing behaviour', () => {
    const applies = (loaded: boolean, paywallLive: boolean) => !(loaded && !paywallLive);
    expect(applies(true, false)).toBe(false);
    expect(applies(true, true)).toBe(true);
    expect(applies(false, false)).toBe(true);
  });
});

describe('#7 no stray lowercase "nonbinary" user-facing labels', () => {
  it('labels use "Non-binary"', () => {
    expect(read('screens/web/WebPiAutoMatchSettingsScreen.tsx')).toContain("women_and_nonbinary: 'Women & Non-binary'");
    const bad: string[] = [];
    const walk = (d: string) => {
      for (const e of fs.readdirSync(path.join(root, d), { withFileTypes: true })) {
        const rel = d + '/' + e.name;
        if (e.isDirectory()) walk(rel);
        else if (/\.(tsx|ts)$/.test(e.name)) {
          const src = fs.readFileSync(path.join(root, rel), 'utf8');
          for (const line of src.split('\n')) {
            const m = line.match(/(label|desc|title)\s*[:=]\s*['"]([^'"]*\bnonbinary\b[^'"]*)['"]/);
            if (m) bad.push(rel + ': ' + m[2]);
            const m2 = line.match(/:\s*'([^']*\bnonbinary\b[^']*)'/);
            if (m2 && /\s/.test(m2[1])) bad.push(rel + ': ' + m2[1]);
          }
        }
      }
    };
    for (const d of ['screens', 'components', 'constants']) walk(d);
    expect(bad).toEqual([]);
  });
});

describe('#8 "Do you live here?" radios expose checked state on web', () => {
  it('web buttons emit aria-checked and sit in a radiogroup', () => {
    const src = read('screens/web/WebCreateListingScreen.tsx');
    expect(src).toContain('accessibilityRole="radiogroup" accessibilityLabel={HOST_LIVES_IN_QUESTION}');
    expect(src).toContain('accessibilityRole="radio" {...a11yState({ checked })}');
    expect(src).toContain("const checked = form.hostLivesInAnswered === true && form.hostLivesIn === k;");
  });

  it('a11yState produces aria-checked true/false and RNW passes role=radio through', async () => {
    const { a11yState } = await import('../utils/a11y');
    expect((a11yState({ checked: true }) as any)['aria-checked']).toBe(true);
    expect((a11yState({ checked: false }) as any)['aria-checked']).toBe(false);
    const { View } = await import('react-native');
    const html = renderToStaticMarkup(
      <View accessibilityRole={'radiogroup' as any}>
        <View accessibilityRole="radio" {...(a11yState({ checked: true }) as any)} />
        <View accessibilityRole="radio" {...(a11yState({ checked: false }) as any)} />
      </View>,
    );
    expect(html).toContain('role="radiogroup"');
    expect(html).toContain('role="radio"');
    expect(html).toContain('aria-checked="true"');
    expect(html).toContain('aria-checked="false"');
  });

  it('mobile living step wraps the Yes/No cards in a radiogroup', () => {
    expect(read('screens/host/CreateEditListingScreen.tsx')).toContain('<View accessibilityRole="radiogroup" accessibilityLabel="Do you live here?">');
  });
});
