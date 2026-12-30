import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { scheduleOutsideAuthLock, isDeletedAuthUserInsertError, withLoadTimeout } from '../utils/authBootstrap';
import { resolveMonetizationGate, DEFAULT_MONETIZATION_FLAGS, BETA_PAID_OFF_COPY } from '../hooks/useMonetizationFlags';
import { isWithinNycBounds, isNycGeocodeQuery, geocodeAddress } from '../utils/transitService';
import { RENTER_PROFILE_BOOST_PRODUCTION_DEFAULT, SUPER_INTEREST_PRODUCTION_DEFAULT } from '../supabase/functions/_shared/renterMonetization.ts';
import { SETTINGS_TOGGLE_COLORS } from '../constants/settingsToggleColors';
import { GENDER_TERMS_HARASSMENT_LINE } from '../constants/genderFieldCopy';

const src = (p: string) => readFileSync(p, 'utf8');

describe('QA Pass 14 fixes', () => {
  describe('Bug #1: AuthContext onAuthStateChange does not deadlock Navigator Lock', () => {
    it('scheduleOutsideAuthLock defers work to a macrotask and returns immediately', async () => {
      let ran = false;
      scheduleOutsideAuthLock(() => { ran = true; });
      expect(ran).toBe(false);
      await new Promise((r) => setTimeout(r, 15));
      expect(ran).toBe(true);
    });

    it('AuthContext callback is synchronous and dispatches loadUserFromSupabase outside lock', () => {
      const auth = src('contexts/AuthContext.tsx');
      expect(auth).toContain('scheduleOutsideAuthLock(');
      expect(auth).not.toMatch(/onAuthStateChange\(\s*async\s*\(event,\s*session\)/);
    });

    it('withLoadTimeout resolves fast promises and rejects stalled promises cleanly', async () => {
      await expect(withLoadTimeout(Promise.resolve('ok'), 100, 'timeout')).resolves.toBe('ok');
      await expect(withLoadTimeout(new Promise(() => {}), 20, 'Stalled')).rejects.toThrow('Stalled');
    });

    it('WebRoommates, WebProfileQuestionnaire, WebPiAutoMatchSettings and SidebarPanel bound loads', () => {
      expect(src('screens/web/WebRoommatesScreen.tsx')).toContain('withLoadTimeout(');
      expect(src('screens/web/WebRoommatesScreen.tsx')).toContain('loadSeqRef');
      expect(src('screens/web/WebProfileQuestionnaireScreen.tsx')).toContain('withLoadTimeout(');
      expect(src('screens/web/WebProfileQuestionnaireScreen.tsx')).toContain('Try again');
      expect(src('screens/web/WebPiAutoMatchSettingsScreen.tsx')).toContain('withLoadTimeout(');
      expect(src('screens/web/WebPiAutoMatchSettingsScreen.tsx')).toContain('Try again');
      expect(src('components/web/SidebarPanel.tsx')).toContain('hostTimer');
      expect(src('components/web/SidebarPanel.tsx')).toContain('renterTimer');
    });
  });

  describe('Bug #2: Boost & Super Interest purchase UI fails closed during beta', () => {
    it('defaults OFF for beta and requires BOTH env and server flags ON', () => {
      expect(RENTER_PROFILE_BOOST_PRODUCTION_DEFAULT).toBe(false);
      expect(SUPER_INTEREST_PRODUCTION_DEFAULT).toBe(false);
      expect(DEFAULT_MONETIZATION_FLAGS.paywallEnabled).toBe(false);
      expect(DEFAULT_MONETIZATION_FLAGS.paidBoostsEnabled).toBe(false);
      expect(DEFAULT_MONETIZATION_FLAGS.paidAddonsEnabled).toBe(false);
      expect(resolveMonetizationGate({ envEnabled: true, serverEnabled: false })).toBe(false);
      expect(resolveMonetizationGate({ envEnabled: false, serverEnabled: true })).toBe(false);
      expect(resolveMonetizationGate({ envEnabled: true, serverEnabled: undefined })).toBe(false);
      expect(resolveMonetizationGate({ envEnabled: true, serverEnabled: true })).toBe(true);
      expect(BETA_PAID_OFF_COPY).toContain('free invite-only beta');
    });

    it('web boost & settings screens gate on useMonetizationFlags', () => {
      for (const f of [
        'screens/web/WebSettingsScreen.tsx',
        'screens/web/WebProfileScreen.tsx',
        'screens/web/WebProfileBoostScreen.tsx',
        'screens/web/WebListingBoostScreen.tsx',
        'screens/web/WebBoostPacksScreen.tsx',
      ]) {
        expect(src(f), f).toContain('useMonetizationFlags');
      }
      expect(src('screens/web/WebProfileBoostScreen.tsx')).toContain('profile-boost-beta-off');
      expect(src('screens/web/WebProfileBoostScreen.tsx')).toContain('super-interest-beta-off');
    });
  });

  describe('Bug #3: Pi learning toggles wired in Settings', () => {
    it('uses setPiLearningEnabled & setPiAiSummaryAllowed RPCs with optimistic rollback and mounts in WebSettingsScreen', () => {
      const t = src('components/PiLearningSettingsToggle.tsx');
      expect(t).toContain('setPiLearningEnabled');
      expect(t).toContain('setPiAiSummaryAllowed');
      expect(t).toContain('setAiAllowed(next)');
      expect(src('screens/web/WebSettingsScreen.tsx')).toContain('<PiLearningSettingsToggle');
    });
  });

  describe('Bug #4: NYC geocoding bounds reject eastern Long Island matches', () => {
    it('recognizes NYC queries and rejects eastern Long Island coords', () => {
      expect(isNycGeocodeQuery('123 Test Street', 'Astoria, Queens', 'NY 11102')).toBe(true);
      expect(isWithinNycBounds({ lat: 40.7644, lng: -73.9235 })).toBe(true); // Astoria
      expect(isWithinNycBounds({ lat: 40.9809, lng: -72.1708 })).toBe(false); // eastern LI
    });

    it('geocodeAddress returns null when Nominatim returns out-of-bounds Long Island coords for Astoria', async () => {
      const orig = globalThis.fetch;
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => [{ lat: '40.9809', lon: '-72.1708' }],
      }) as any;
      try {
        const pt = await geocodeAddress('123 Test Street', 'Astoria', 'NY 11102');
        expect(pt).toBeNull();
      } finally {
        globalThis.fetch = orig;
      }
    });
  });

  describe('Bug #5, #6, #7: Edit hydration, Draft publish double-confirm, deleted-user 23503', () => {
    it('Edit Listing hydrates host_lives_in === true and keeps false/null unanswered', () => {
      const wcl = src('screens/web/WebCreateListingScreen.tsx');
      expect(wcl).toContain("hostLivesIn: l.host_lives_in === true ? 'yes' : ''");
      expect(wcl).toContain('hostLivesInAnswered: l.host_lives_in === true');
      expect(wcl).toContain('attested: !!(l.live_in_attested || l.not_publicly_assisted_attested_at || l.notPubliclyAssistedAttested)');
    });

    it('Draft publish skips redundant second confirm after state terms acceptance', () => {
      const wml = src('screens/web/WebMyListingsScreen.tsx');
      expect(wml).toContain('const publishDraft = async (p: Property, skipConfirm = false)');
      expect(wml).toContain('() => publishDraft(p, true)');
    });

    it('isDeletedAuthUserInsertError detects 23503 users_id_fkey only', () => {
      expect(isDeletedAuthUserInsertError({ code: '23503', message: 'violates foreign key constraint "users_id_fkey"' })).toBe(true);
      expect(isDeletedAuthUserInsertError({ code: '23505', message: 'duplicate key value' })).toBe(false);
      expect(isDeletedAuthUserInsertError({ code: '23503', message: 'other_fk' })).toBe(false);
      expect(src('contexts/AuthContext.tsx')).toContain('isDeletedAuthUserInsertError(createErr)');
      expect(src('contexts/AuthContext.tsx')).toContain('staleUserSignOutRef');
    });
  });

  describe('Bug #9, #10, #11: Copy, switch colors, SQL draft 198, build-web guard', () => {
    it('matches /privacy copy, standardizes Settings toggle colors, wraps signup in <form>', () => {
      expect(GENDER_TERMS_HARASSMENT_LINE).toContain('Non-binary');
      expect(src('screens/web/WebPrivacyPolicyScreen.tsx')).toContain(".replace(/^You can delete your account in the app under Settings\\.\\s*/, '')");
      expect(src('components/LiveInHostGenderSettingsToggle.tsx')).toContain('not publicly assisted housing');
      expect(SETTINGS_TOGGLE_COLORS.trackOn).toBe('#0D9488');
      expect(SETTINGS_TOGGLE_COLORS.trackOff).toBe('#CBD5E1');
      expect(src('screens/web/WebSignUpScreen.tsx')).toContain('<WebSignupForm onSubmit={onContinue}>');
      expect(src('screens/web/WebSignUpScreen.tsx')).toContain("React.createElement('form'");
    });

    it('SQL draft 198 uses private.has_admin_role and rollback restores legacy check', () => {
      const sql = src('supabase/drafts/state-terms-1225/198_enforce_state_terms_admin_rbac_APPLIED_IN_PROD.sql');
      const rb = src('supabase/drafts/state-terms-1225/198_enforce_state_terms_admin_rbac.rollback.sql');
      expect(sql).toContain("private.has_admin_role(v_uid, array['super_admin', 'support'])");
      expect(sql).not.toContain('select u.role into v_role');
      expect(rb).toContain('select u.role into v_role');
    });

    it('build-web.sh fails fast on symlinked node_modules or missing Supabase env', () => {
      const sh = src('scripts/build-web.sh');
      expect(sh).toContain('[ -L node_modules ]');
      expect(sh).toContain('EXPO_PUBLIC_SUPABASE_URL');
      expect(sh).toContain('EXPO_PUBLIC_SUPABASE_ANON_KEY');
    });
  });
});
