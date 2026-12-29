import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { createAiClient } from '../supabase/functions/_shared/ai';
import { PI_PROFILE_EFFECTIVE_DATE, isPiProfileCollectionActive } from '../supabase/functions/_shared/piProfileConfig';
import {
  checkPiProfileSummaryOutput,
  deepStripPiProfileFields,
  extractSafeViewedUserTraits,
  sanitizeClientEventPayload,
  scrubFreeTextForPiProfile,
} from '../supabase/functions/_shared/piProfileFilter';
import {
  buildRulesBasedProfileData,
  buildRulesBasedSummary,
  renderPiProfileMarkdown,
} from '../supabase/functions/_shared/piProfileBuilder';
import { buildPiProfilesExportZip, buildPiProfilesIndexCsv, escapeCsvCell } from '../supabase/functions/_shared/piProfileZip';
import { PI_PROFILE_LEGAL_STRINGS } from '../constants/piProfileStrings';
import { consentFieldsFromRow } from '../utils/legalConsent';
import { canAccessTab } from '../utils/adminPermissions';
import {
  _getPiProfileQueueLengthForTests,
  _setPiProfileSenderForTests,
  flushPiProfileEvents,
  setPiProfileTrackingEnabled,
  shouldShowPiNoticeBanner,
  trackPiFilter,
  trackPiMapBrowse,
  trackPiMapPlace,
  trackPiSearch,
} from '../utils/piProfileTracking';

const read = (rel: string) => fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');

describe('Pi profiles — redaction & input filter', () => {
  it('strips protected traits, common_occupation_interest, partnerStays, badges, and contact details at any depth', () => {
    const dirty = {
      budget_max: 1800,
      gender: 'female',
      age: 29,
      zodiac: 'Virgo',
      race: 'Black',
      religion: 'Christian',
      occupation: 'Doctor',
      common_occupation_interest: 'Tech',
      partnerStays: 'often',
      partner_stays: 'yes',
      identity_verified: true,
      badges: ['verified'],
      nested: { gender_preference: 'women', partnerStays: 'never', preferred_neighborhoods: ['Astoria'] },
    };
    const clean = deepStripPiProfileFields(dirty) as any;
    expect(clean.budget_max).toBe(1800);
    expect(clean.nested.preferred_neighborhoods).toEqual(['Astoria']);
    expect(clean.gender).toBeUndefined();
    expect(clean.age).toBeUndefined();
    expect(clean.common_occupation_interest).toBeUndefined();
    expect(clean.partnerStays).toBeUndefined();
    expect(clean.partner_stays).toBeUndefined();
    expect(clean.identity_verified).toBeUndefined();
    expect(clean.badges).toBeUndefined();
    expect(clean.nested.gender_preference).toBeUndefined();
    expect(clean.nested.partnerStays).toBeUndefined();
  });

  it('extracts ONLY lifestyle and logistics traits from viewed/liked/passed user profiles', () => {
    const safe = extractSafeViewedUserTraits({
      cleanliness: 'tidy',
      sleep_schedule: 'early_bird',
      smoking: false,
      gender: 'female',
      age: 27,
      religion: 'Jewish',
      occupation: 'Lawyer',
    });
    expect(safe).toEqual({ cleanliness: 'tidy', sleep_schedule: 'early_bird', smoking: false });
  });

  it('scrubs contact info and drops sentences with protected traits or proxies while keeping safe housing sentences', () => {
    const input = 'I want a quiet 2BR in Astoria under $1600. Email me at a@b.com or call 212-555-1234. I am a 28-year-old female doctor looking for Christian roommates. Laundry in building is a must.';
    const out = scrubFreeTextForPiProfile(input);
    expect(out).toContain('quiet 2BR in Astoria under $1600');
    expect(out).toContain('Laundry in building is a must');
    expect(out).not.toMatch(/a@b\.com|212-555|female|doctor|Christian|28-year-old/i);
  });

  it('allows broad place categories and blocks religious/medical/workplace proxies', () => {
    expect(sanitizeClientEventPayload('map_place', { category: 'groceries', neighborhood: 'Williamsburg' })).toEqual({ category: 'groceries', neighborhood: 'Williamsburg' });
    expect(sanitizeClientEventPayload('map_place', { category: 'church', neighborhood: 'Williamsburg' })).toBeNull();
    expect(sanitizeClientEventPayload('map_place', { category: 'hospital', neighborhood: 'Williamsburg' })).toBeNull();
  });
});

describe('Pi profiles — Grok summary output filter', () => {
  it('accepts clean neutral housing summaries', () => {
    const ok = checkPiProfileSummaryOutput('Looking for a private room in Williamsburg or Greenpoint for up to $1,600/month. Prefers an early schedule and often saves listings with laundry and an elevator.');
    expect(ok.ok).toBe(true);
    expect(ok.reasons).toEqual([]);
  });

  it('rejects summaries mentioning protected traits, occupations, or neighborhood/people demographics', () => {
    const badCases = [
      'Looking for a female roommate in Brooklyn.',
      'Prefers a family-friendly neighborhood with young professionals.',
      'Seeks a diverse neighborhood near a church.',
      'A 26-year-old engineer looking for a 2BR in Astoria.',
      'Contact at test@example.com for a room.',
      'Line one\nLine two',
    ];
    for (const s of badCases) {
      const res = checkPiProfileSummaryOutput(s);
      expect(res.ok, 'should reject: ' + s).toBe(false);
    }
  });
});

describe('Pi profiles — xAI ZDR HARD fail-closed abort', () => {
  it('aborts and discards response with failure zdr_missing when x-zero-data-retention header is absent, and never falls back', async () => {
    let calledUrls: string[] = [];
    const mockFetch: typeof fetch = async (url) => {
      calledUrls.push(String(url));
      return new Response(JSON.stringify({
        status: 'completed',
        output: [{ type: 'message', content: [{ type: 'output_text', text: '{"summary":"Should be discarded."}' }] }],
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    };
    const env = (k: string) => ({
      AI_PROVIDER: 'xai',
      XAI_API_KEY: 'test-xai-key',
      AI_FALLBACK_PROVIDER: 'anthropic',
      ANTHROPIC_API_KEY: 'test-anthropic-key',
      AI_LOG: 'off',
    }[k]);
    const ai = createAiClient({ env, fetch: mockFetch });
    const res = await ai.complete({
      feature: 'pi-profile-rollup',
      tier: 'fast',
      reasoningEffort: 'none',
      requireZdrHeader: true,
      json: true,
      maxTokens: 200,
      messages: [{ role: 'user', content: '{"profile":{"budget":{"max":1600}}}' }],
    });
    expect(res.ok).toBe(false);
    expect(res.failure).toBe('zdr_missing');
    expect(res.text).toBe('');
    expect(calledUrls).toHaveLength(1);
    expect(calledUrls[0]).toContain('api.x.ai');
  });

  it('succeeds when x-zero-data-retention header is present and sends reasoning effort none', async () => {
    let sentBody = '';
    const mockFetch: typeof fetch = async (_url, init) => {
      sentBody = String(init?.body ?? '');
      return new Response(JSON.stringify({
        status: 'completed',
        output: [{ type: 'message', content: [{ type: 'output_text', text: '{"summary":"Looking for a 2BR in Astoria."}' }] }],
      }), { status: 200, headers: { 'Content-Type': 'application/json', 'x-zero-data-retention': 'true' } });
    };
    const env = (k: string) => ({ AI_PROVIDER: 'xai', XAI_API_KEY: 'test-xai-key', AI_LOG: 'off' }[k]);
    const ai = createAiClient({ env, fetch: mockFetch });
    const res = await ai.complete({
      feature: 'pi-profile-rollup',
      tier: 'fast',
      reasoningEffort: 'none',
      requireZdrHeader: true,
      json: true,
      maxTokens: 200,
      messages: [{ role: 'user', content: '{"profile":{"budget":{"max":1600}}}' }],
    });
    expect(res.ok).toBe(true);
    expect(JSON.parse(sentBody).reasoning).toEqual({ effort: 'none' });
  });
});

describe('Pi profiles — rules builder, Markdown, ZIP, and CSV safety', () => {
  it('builds rules-based profile, excludes pi_chat when not allowed, drops partnerStays, and puts summary at top of Markdown', () => {
    const { data, piChatExcerpts } = buildRulesBasedProfileData({
      explicitProfile: {
        budget_max: 1700,
        preferred_neighborhoods: ['Williamsburg'],
        cleanliness: 'tidy',
        dealbreakers: ['indoor_smoking', 'qm:partnerStays:often', 'qm:sleepSchedule:early_bird'],
        common_occupation_interest: 'Finance',
      },
      events: [
        { id: 1, type: 'pi_chat', payload: { text: 'I work from home 3 days a week.' }, created_at: '2027-01-14T00:00:00Z' },
        { id: 2, type: 'map_place', payload: { category: 'groceries', neighborhood: 'Williamsburg' }, created_at: '2027-01-14T00:00:00Z' },
      ],
      aiSummaryAllowed: false,
    });
    expect(piChatExcerpts).toEqual([]);
    expect(data.matchmaker?.answers).toEqual({ sleepSchedule: 'early_bird' });
    const summary = buildRulesBasedSummary(data);
    const md = renderPiProfileMarkdown(summary, data, { updatedAtIso: '2027-01-14T07:00:00Z', modelUsed: 'rules-v1', aiSummaryUsed: false });
    expect(md.startsWith('# Pi profile\n\n' + summary)).toBe(true);
  });

  it('builds a valid ZIP archive with index.csv (formula-escaped) and per-user .md files', () => {
    expect(escapeCsvCell('=cmd|calc')).toBe("'=cmd|calc");
    const rows = [{
      user_id: '11111111-1111-1111-1111-111111111111',
      signed_up_at: '2027-01-01T00:00:00Z',
      updated_at: '2027-01-15T00:00:00Z',
      summary: 'Looking for a room in Astoria.',
      document_md: '# Pi profile\n\nLooking for a room in Astoria.',
      profile_version: 1,
      ai_summary_used: false,
    }];
    const csv = buildPiProfilesIndexCsv(rows);
    expect(csv).toContain('profiles/11111111-1111-1111-1111-111111111111.md');
    const zip = buildPiProfilesExportZip(rows);
    expect(zip[0]).toBe(0x50); // P
    expect(zip[1]).toBe(0x4b); // K
    expect(zip[2]).toBe(0x03);
    expect(zip[3]).toBe(0x04);
  });
});

describe('Pi profiles — client tracking gate, notice banner timing, and Legal/Designer invariants', () => {
  beforeEach(() => {
    setPiProfileTrackingEnabled(false);
    _setPiProfileSenderForTests(null);
  });

  it('never collects before PI_PROFILE_EFFECTIVE_DATE or when learning is off; flushes after effective date when on', async () => {
    const beforeEff = Date.parse(PI_PROFILE_EFFECTIVE_DATE) - 1000;
    const afterEff = Date.parse(PI_PROFILE_EFFECTIVE_DATE) + 1000;
    expect(isPiProfileCollectionActive(beforeEff)).toBe(false);
    expect(isPiProfileCollectionActive(afterEff)).toBe(true);

    setPiProfileTrackingEnabled(true);
    expect(trackPiSearch({ neighborhood: 'Astoria' }, beforeEff)).toBe(false);
    expect(_getPiProfileQueueLengthForTests()).toBe(0);

    setPiProfileTrackingEnabled(false);
    expect(trackPiSearch({ neighborhood: 'Astoria' }, afterEff)).toBe(false);

    const sent: any[] = [];
    _setPiProfileSenderForTests(async (evs) => { sent.push(...evs); });
    setPiProfileTrackingEnabled(true);
    expect(trackPiSearch({ neighborhood: 'Astoria' }, afterEff)).toBe(true);
    expect(trackPiFilter({ priceMax: 1600, bedrooms: 2 }, afterEff)).toBe(true);
    expect(trackPiMapBrowse({ borough: 'Brooklyn' }, afterEff, 0)).toBe(true);
    expect(trackPiMapPlace({ category: 'groceries', borough: 'Brooklyn' }, afterEff)).toBe(true);
    expect(trackPiMapPlace({ category: 'church', borough: 'Brooklyn' }, afterEff)).toBe(false);
    const flushed = await flushPiProfileEvents(afterEff);
    expect(flushed).toBe(4);
    expect(sent).toHaveLength(4);
  });

  it('notice banner hides for 7 days or until next app version and stops on/after 2027-01-13', () => {
    const dec30 = Date.parse('2026-12-30T15:00:00Z');
    const jan03 = Date.parse('2027-01-03T15:00:00Z');
    const jan08 = Date.parse('2027-01-08T15:00:00Z');
    const jan13 = Date.parse(PI_PROFILE_EFFECTIVE_DATE);
    expect(shouldShowPiNoticeBanner({ signedIn: true, currentAppVersion: '1.0.0', now: dec30 })).toBe(true);
    expect(shouldShowPiNoticeBanner({ signedIn: true, dismissedAt: '2026-12-30T15:00:00Z', dismissedAppVersion: '1.0.0', currentAppVersion: '1.0.0', now: jan03 })).toBe(false);
    expect(shouldShowPiNoticeBanner({ signedIn: true, dismissedAt: '2026-12-30T15:00:00Z', dismissedAppVersion: '1.0.0', currentAppVersion: '1.0.1', now: jan03 })).toBe(true);
    expect(shouldShowPiNoticeBanner({ signedIn: true, dismissedAt: '2026-12-30T15:00:00Z', dismissedAppVersion: '1.0.0', currentAppVersion: '1.0.0', now: jan08 })).toBe(true);
    expect(shouldShowPiNoticeBanner({ signedIn: true, currentAppVersion: '1.0.0', now: jan13 })).toBe(false);
  });

  it('enforces Legal rules: no "Pi does not read chats today", plain Review changes link, old opt-in does not count as Allow, super_admin-only tab', () => {
    expect(PI_PROFILE_LEGAL_STRINGS.notice_link).toBe('Review changes');
    for (const f of ['utils/legalConsent.ts', 'screens/auth/ConsentGateScreen.tsx', 'components/PiLearningSettingsToggle.tsx']) {
      expect(read(f)).not.toContain('Pi does not read chats today');
    }
    const mapped = consentFieldsFromRow({ terms_accepted_at: '2026-12-24T00:00:00Z', terms_version: '2026-12-24', pi_chat_learning_opt_in: true });
    expect(mapped.piAiSummaryAllowed).toBeNull();
    expect(canAccessTab('super_admin', 'pi_profiles')).toBe(true);
    expect(canAccessTab('moderator', 'pi_profiles')).toBe(false);
    expect(canAccessTab('support', 'pi_profiles')).toBe(false);
    expect(canAccessTab('read_only', 'pi_profiles')).toBe(false);
  });
});
