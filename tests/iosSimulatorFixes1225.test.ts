import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const uploads: Array<{ bucket: string; path: string; body: any; opts: any }> = [];
vi.mock('../lib/supabase', () => ({
  isSupabaseConfigured: true,
  supabase: {
    storage: {
      from: (bucket: string) => ({
        upload: async (p: string, body: any, opts: any) => { uploads.push({ bucket, path: p, body, opts }); return { data: { path: p }, error: null }; },
        getPublicUrl: (p: string) => ({ data: { publicUrl: `https://cdn.example/${bucket}/${p}` } }),
      }),
    },
    from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: null, error: null }) }) }) }),
    rpc: async () => ({ data: null, error: null }),
  },
}));

vi.mock('../utils/errorLogger', () => ({ createErrorHandler: () => () => {}, logError: () => {} }));
import { uploadProfilePhoto } from '../services/profileService';
import { birthdayForLocalState } from '../utils/birthdayGateResult';
import { ownProfileDisplayName } from '../utils/displayName';
import { needsBirthday } from '../utils/onboardingGate';

const read = (p: string) => fs.readFileSync(path.resolve(__dirname, '..', p), 'utf8');

describe('1. Groups native crash: useCallback imported', () => {
  it('imports every React hook it calls without React.', () => {
    const src = read('screens/renter/GroupsScreen.tsx');
    const imp = /import React, \{([^}]*)\} from 'react'/.exec(src)?.[1] ?? '';
    expect(imp).toMatch(/\buseCallback\b/);
    for (const h of ['useState', 'useEffect', 'useCallback', 'useMemo', 'useRef']) {
      const bare = new RegExp(`(?<![\\w.])${h}\\s*\\(`).test(src);
      if (bare) expect(imp).toMatch(new RegExp(`\\b${h}\\b`));
    }
  });
});

describe('2. Birthday gate advances right after the server confirms', () => {
  it("'ok' mirrors the submitted birthday", () => {
    expect(birthdayForLocalState('ok', '1990-05-05')).toBe('1990-05-05');
  });
  it("'already_set' uses the stored birthday, or the submitted one if it cannot be read", () => {
    expect(birthdayForLocalState('already_set', '1991-01-01', '1990-05-05')).toBe('1990-05-05');
    expect(birthdayForLocalState('already_set', '1991-01-01', null)).toBe('1991-01-01');
  });
  it('under_18 / invalid never set a local birthday', () => {
    expect(birthdayForLocalState('under_18', '2015-01-01')).toBeNull();
    expect(birthdayForLocalState('invalid', '1990-05-05')).toBeNull();
  });
  it('a mirrored birthday lifts the gate', () => {
    const b = birthdayForLocalState('already_set', '1990-05-05');
    expect(needsBirthday({ role: 'renter', birthday: null } as any)).toBe(true);
    expect(needsBirthday({ role: 'renter', birthday: b } as any)).toBe(false);
  });
  it('gate handles ok and already_set through the local-only mirror, never updateUser({ birthday })', () => {
    const src = read('screens/auth/BirthdayGateScreen.tsx');
    expect(src).toMatch(/result === 'ok' \|\| result === 'already_set'/);
    expect(src).toMatch(/applyServerBirthday\(local\)/);
    expect(src).not.toMatch(/updateUser\(\{\s*birthday/);
  });
  it('birthday stays out of SAFE_UPDATE_FIELDS and the mirror never writes the DB', () => {
    const src = read('contexts/AuthContext.tsx');
    const safe = src.slice(src.indexOf('const SAFE_UPDATE_FIELDS'), src.indexOf(']);', src.indexOf('const SAFE_UPDATE_FIELDS')));
    expect(safe).not.toMatch(/'birthday'/);
    const fn = src.slice(src.indexOf('const applyServerBirthday'), src.indexOf('const updateUser = async'));
    expect(fn).not.toMatch(/supabase/);
    expect(fn).toMatch(/birthday: value/);
  });
});

describe('3a. Profile photo upload sends raw bytes, not a React Native Blob', () => {
  const realFetch = globalThis.fetch;
  beforeEach(() => { uploads.length = 0; });
  afterEach(() => { globalThis.fetch = realFetch; });

  it('uploads a non-empty ArrayBuffer with the right content type', async () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
    globalThis.fetch = vi.fn(async () => new Response(png, { headers: { 'content-type': 'image/png' } })) as any;
    const url = await uploadProfilePhoto('user-1', 'file:///tmp/IMG_0007.png', 'IMG_0007.png');
    expect(uploads).toHaveLength(1);
    const body = uploads[0].body;
    expect(body instanceof ArrayBuffer || ArrayBuffer.isView(body)).toBe(true);
    expect(typeof Blob !== 'undefined' && body instanceof Blob).toBe(false);
    expect(body.byteLength).toBe(png.byteLength);
    expect(uploads[0].opts.contentType).toBe('image/png');
    expect(uploads[0].path.startsWith('user-1/')).toBe(true);
    expect(url).toContain('profile-photos/user-1/');
  });

  it('works when the runtime Response has no arrayBuffer (falls back to the Blob bytes)', async () => {
    const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 9, 9]);
    globalThis.fetch = vi.fn(async () => ({
      headers: { get: () => 'image/jpeg' },
      blob: async () => new Blob([jpg], { type: 'image/jpeg' }),
    })) as any;
    await uploadProfilePhoto('user-2', 'file:///tmp/a.jpg', 'a.jpg');
    expect(uploads).toHaveLength(1);
    expect(uploads[0].body instanceof Blob).toBe(false);
    expect(uploads[0].body.byteLength).toBe(jpg.byteLength);
    expect(uploads[0].opts.contentType).toBe('image/jpeg');
  });

  it('refuses an empty photo instead of storing a 0-byte file', async () => {
    globalThis.fetch = vi.fn(async () => new Response(new Uint8Array([]), { headers: { 'content-type': 'image/png' } })) as any;
    await expect(uploadProfilePhoto('user-3', 'file:///tmp/e.png', 'e.png')).rejects.toThrow(/could not be read/);
    expect(uploads).toHaveLength(0);
  });
});

describe('3b. Onboarding saves first/last name and Profile shows a clean own name', () => {
  it('native questionnaire sends firstName / lastName with the name', () => {
    const src = read('screens/shared/ProfileQuestionnaireScreen.tsx');
    expect(src).toMatch(/splitFullName\(/);
    expect(src).toMatch(/firstName: parts\.first, lastName: parts\.last/);
  });
  it('AuthContext persists firstName / lastName to users.first_name / last_name', () => {
    const src = read('contexts/AuthContext.tsx');
    expect(src).toMatch(/updates\.firstName !== undefined\) supabaseFields\.first_name = updates\.firstName/);
    expect(src).toMatch(/updates\.lastName !== undefined\) supabaseFields\.last_name = updates\.lastName/);
  });
  it('prefers first + last name', () => {
    expect(ownProfileDisplayName({ firstName: 'Test', lastName: 'Sim', name: 'x', email: 'x@example.com' })).toBe('Test Sim');
  });
  it('blank first_name falls back to full_name', () => {
    expect(ownProfileDisplayName({ firstName: '', lastName: '', name: 'TestSim', email: 'cto110-sim-5d47b20c@example.com' })).toBe('TestSim');
  });
  it('never shows the raw email prefix or underscore filler', () => {
    expect(ownProfileDisplayName({ firstName: '', name: 'cto110-sim-5d47b20c', email: 'cto110-sim-5d47b20c@example.com' })).toBe('Your Name');
    expect(ownProfileDisplayName({ name: 'cto110-sim-5d47b20c ________ ______', email: 'cto110-sim-5d47b20c@example.com' })).toBe('Your Name');
    expect(ownProfileDisplayName({ name: 'TestSim ______', email: 'cto110-sim-5d47b20c@example.com' })).toBe('TestSim');
    expect(ownProfileDisplayName({ firstName: 'cto110-sim-5d47b20c', name: 'TestSim', email: 'cto110-sim-5d47b20c@example.com' })).toBe('TestSim');
  });
  it('Profile screen uses the clean own name', () => {
    const src = read('screens/shared/ProfileScreen.tsx');
    expect(src).toMatch(/ownProfileDisplayName/);
    expect(src).not.toMatch(/user\?\.name \|\| user\?\.full_name/);
  });
});

describe('4. accept_agent_offers defaults OFF', () => {
  it('client fallbacks are false', () => {
    expect(read('contexts/AuthContext.tsx')).toMatch(/acceptAgentOffers: supabaseUser\.accept_agent_offers \?\? false/);
    const p = read('screens/shared/PrivacySecurityScreen.tsx');
    expect(p).toMatch(/useState\(false\)/);
    expect(p).toMatch(/user\?\.acceptAgentOffers \?\? false/);
    expect(p).not.toMatch(/acceptAgentOffers[^\n]*\?\? true/);
  });
  it('draft migration changes only the default on public.users, no backfill, marked not applied', () => {
    const f = 'supabase/migrations/20261225110000_accept_agent_offers_default_false.sql';
    const sql = read(f);
    expect(sql).toMatch(/ALTER TABLE public\.users ALTER COLUMN accept_agent_offers SET DEFAULT false;/);
    expect(sql).not.toMatch(/^\s*UPDATE\b/im);
    expect(sql).toMatch(/SET DEFAULT true;/);
    expect(read('supabase/migrations/archive/legacy-baseline/059_renter_agent_company_opt_out.sql')).toMatch(/ALTER TABLE public\.users/);
  });
});

describe('5. Native legal dates', () => {
  it('Privacy Policy says December 31, 2026 and keeps the xAI wording', () => {
    const src = read('screens/shared/PrivacyPolicyScreen.tsx');
    expect(src).toContain('Last Updated: December 31, 2026');
    expect(src).not.toContain('November 23, 2025');
    expect(src).toMatch(/Zero Data Retention/);
  });
  it('Terms shows Last Updated: December 31, 2026', () => {
    expect(read('screens/shared/TermsOfServiceScreen.tsx')).toContain('Last Updated: December 31, 2026');
    expect(read('utils/legalConsent.ts')).toContain("TERMS_VERSION = '2026-12-24'");
  });
});

describe('6. Messages empty state is not duplicated', () => {
  it('default subtitle is helpful and different from the title', () => {
    const src = read('screens/shared/MessagesScreen.tsx');
    const block = src.slice(src.indexOf('const renderEmptyState'), src.indexOf('const handleSearchToggle'));
    expect(block.match(/No conversations yet/g)?.length).toBe(1);
    expect(block).toContain('Message a host for free or match with a roommate to start chatting.');
  });
});

describe('7. Pricing renter subtitle', () => {
  it('says paid upgrades are off during beta', () => {
    const src = read('screens/web/marketing/WebPricingScreen.tsx');
    // Dec 27 2026: the single renter card became three renter cards; the beta note now sits under the grid.
    // Redesign Batch 3 lead: "Paid upgrades are off during beta".
    expect(src).toContain('Paid upgrades are off during beta');
    expect(src).toContain('<B3Pill label="Free during beta · Coming soon" tone="tint" wrap testID="pricing-beta-plan-pill" />');
    expect(src).not.toContain('sub="Optional paid upgrades are available"');
  });
});
