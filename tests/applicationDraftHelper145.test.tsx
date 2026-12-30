/** CTO-145 Listing Intro Helper: intro framing, prefill, Fair Housing stripping (incl. occupation), readiness toggles, preview, no auto-send, visibility. */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { PI_DRAFT_COPY } from '../constants/piDraftCopy';
import { renderToStaticMarkup } from 'react-dom/server';
import fs from 'node:fs';
import path from 'node:path';

const spy = vi.hoisted(() => ({
  inquiry: vi.fn(async () => 'match-1'),
  message: vi.fn(async () => ({ id: 'msg-1' })),
  interest: vi.fn(async () => ({ ok: true, cardId: 'card-1' })),
  user: null as any,
  profile: null as any,
}));
vi.mock('../services/listingInquiryService', () => ({ startListingInquiry: (...a: any[]) => (spy.inquiry as any)(...a) }));
vi.mock('../services/messageService', () => ({ sendMessage: (...a: any[]) => (spy.message as any)(...a) }));
vi.mock('../services/listingInterestService', () => ({ sendListingInterest: (...a: any[]) => (spy.interest as any)(...a) }));
vi.mock('../lib/publicColumns', () => ({
  fetchMyUserRow: async () => ({ data: spy.user, error: null }),
  fetchMyProfileRow: async () => ({ data: spy.profile, error: null }),
}));

import {
  buildApplicationDraft, buildDraftPreview, missingDraftFields, canSubmitDraft, canShowApplicationDraft,
  DRAFT_FORBIDDEN_KEYS, DRAFT_SAFE_USER_KEYS, OPTIONAL_LABEL, READINESS_TOGGLES,
} from '../utils/applicationDraft';
import { loadApplicationDraft, sendApplicationDraft } from '../services/applicationDraftService';
import ApplicationDraftSheet from '../components/ApplicationDraftSheet';
import { LIGHT } from '../components/wholeApartment/ui';

const root = path.resolve(__dirname, '..');
const read = (f: string) => fs.readFileSync(path.join(root, f), 'utf8');
const stripComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

const fullUser = {
  id: 'r1', display_name: 'Jane D.', first_name: 'Jane', last_name: 'Doe', occupation: 'Teacher',
  bio: 'Quiet, tidy, works from home sometimes.',
  gender: 'female', age: 31, birthday: '1995-04-02', zodiac_sign: 'Aries', email: 'jane@example.com', phone: '555-0100',
};
const fullProfile = {
  user_id: 'r1', move_in_date: '2027-03-01', budget_min: 1500, budget_max: 2000, lease_duration: '12_months',
  household_size: 2, work_location: '350 5th Ave, secret office', zodiac_sign_selected: 'aries',
  renter_commute_prefs: { work_address: '350 5th Ave' },
};
const listing = { id: 'L1', hostId: 'H1', title: 'Sunny Williamsburg' };

const FORBIDDEN_VALUES = ['female', '31', '1995', 'Aries', 'aries', '350 5th Ave', 'secret office', 'jane@example.com', '555-0100', 'Doe', 'Teacher'];

const sheetHtml = () => renderToStaticMarkup(
  <ApplicationDraftSheet inline visible listing={listing} renterId="r1" p={LIGHT} onClose={() => {}} onSent={() => {}} />,
);

beforeEach(() => {
  spy.inquiry.mockClear(); spy.message.mockClear(); spy.interest.mockClear();
  spy.user = fullUser; spy.profile = fullProfile;
});

describe('auto-prefill from the renter profile', () => {
  it('pulls name, move-in, budget, lease term, household and bio (never occupation)', () => {
    const d = buildApplicationDraft(fullUser, fullProfile);
    expect(d.fields.name).toBe('Jane D.');
    expect(d.fields.moveIn).toBe('Mar 1, 2027');
    expect(d.fields.budget).toBe('$1,500-$2,000/mo');
    expect(d.fields.leaseTerm).toBe('12 Months');
    expect(d.fields.household).toBe('2 people');
    expect(d.fields).not.toHaveProperty('occupation');
    expect(d.fields.bio).toContain('Quiet, tidy');
    expect(missingDraftFields(d)).toEqual([]);
    expect(Object.values(d.fromProfile).every(Boolean)).toBe(true);
  });

  it('handles a partial profile: filled fields prefill, missing ones are listed and stay blank', () => {
    const d = buildApplicationDraft({ display_name: 'Sam K.' }, { budget_max: 1800 });
    expect(d.fields.name).toBe('Sam K.');
    expect(d.fields.budget).toBe('Up to $1,800/mo');
    expect(missingDraftFields(d).sort()).toEqual(['bio', 'household', 'leaseTerm', 'moveIn'].sort());
    const text = buildDraftPreview(d, listing);
    expect(text).toContain('Name: Sam K.');
    expect(text).not.toMatch(/Occupation|Move-in:|Lease term:/);
  });

  it('handles an empty / missing profile without throwing', () => {
    const d = buildApplicationDraft(null, undefined);
    expect(missingDraftFields(d)).toHaveLength(6);
    expect(buildDraftPreview(d, listing)).toBe("Hi! I'm interested in Sunny Williamsburg.");
    expect(canSubmitDraft(buildDraftPreview(d, null)).ok).toBe(true);
  });

  it('solo renter household and roommate count fallbacks', () => {
    expect(buildApplicationDraft({}, { household_size: 1 }).fields.household).toBe('Just me (1 person)');
    expect(buildApplicationDraft({}, { desired_roommate_count: 2 }).fields.household).toBe('Me + 2 roommates');
  });

  it("loads through the renter's own profile RPCs", async () => {
    const d = await loadApplicationDraft();
    expect(d.fields.name).toBe('Jane D.');
    expect(d.fields).not.toHaveProperty('occupation');
    expect(JSON.stringify(d)).not.toContain('Teacher');
  });
});

describe('Fair Housing & privacy stripping', () => {
  it('never includes gender, age, birthday, zodiac, occupation, work address, email, phone or last name', () => {
    const d = buildApplicationDraft(fullUser, fullProfile);
    const text = buildDraftPreview(d, listing);
    const json = JSON.stringify(d);
    for (const v of FORBIDDEN_VALUES) {
      expect(text, v).not.toContain(v);
      expect(json, v).not.toContain(v);
    }
    for (const k of DRAFT_FORBIDDEN_KEYS) expect(Object.keys(d.fields)).not.toContain(k);
  });

  it('still strips them when optional toggles are on', () => {
    const d = buildApplicationDraft(fullUser, fullProfile);
    d.optional = { incomeDocsReady: true, referencesReady: true, readyToTour: true, note: 'Thanks!' };
    const text = buildDraftPreview(d, listing);
    for (const v of FORBIDDEN_VALUES) expect(text, v).not.toContain(v);
  });

  it('the helper source only reads allow-listed profile keys', () => {
    const src = read('utils/applicationDraft.ts');
    const body = src.replace(/export const DRAFT_FORBIDDEN_KEYS[\s\S]*?\] as const;/, '').replace(/\/\*[\s\S]*?\*\//g, '');
    for (const k of ['gender', 'birthday', 'zodiac', 'occupation', 'what_i_do', 'income', 'credit', 'work_location', 'renter_commute_prefs']) {
      expect(body, k).not.toMatch(new RegExp(`\\.${k}|\\['${k}`));
    }
  });
});

describe('occupation is explicitly stripped (NYCHRL lawful occupation)', () => {
  it('occupation is not on the safe allow-list and is on the forbidden list', () => {
    expect(DRAFT_SAFE_USER_KEYS as readonly string[]).not.toContain('occupation');
    expect(DRAFT_FORBIDDEN_KEYS as readonly string[]).toContain('occupation');
    expect(DRAFT_FORBIDDEN_KEYS as readonly string[]).toContain('what_i_do');
  });

  it('a profile occupation never reaches the draft, the preview, or the loaded draft', async () => {
    const d = buildApplicationDraft({ ...fullUser, occupation: 'Teacher', what_i_do: 'Teacher' }, { ...fullProfile, occupation: 'Teacher' });
    expect(JSON.stringify(d)).not.toMatch(/occupation|Teacher/i);
    expect(buildDraftPreview(d, listing)).not.toMatch(/occupation|Teacher/i);
    const loaded = await loadApplicationDraft();
    expect(JSON.stringify(loaded)).not.toMatch(/occupation|Teacher/i);
    expect(buildDraftPreview(loaded, listing)).not.toMatch(/occupation|Teacher/i);
  });

  it('the sheet and service never read or render occupation', () => {
    for (const f of ['utils/applicationDraft.ts', 'services/applicationDraftService.ts', 'components/ApplicationDraftSheet.tsx']) {
      const code = stripComments(read(f));
      // Only the forbidden-key list may name occupation.
      const withoutList = code.replace(/export const DRAFT_FORBIDDEN_KEYS[\s\S]*?\] as const;/, '');
      expect(withoutList, f).not.toMatch(/occupation/i);
    }
    const html = sheetHtml();
    expect(html).not.toMatch(/Occupation/);
    expect(html).not.toContain('appdraft-field-occupation');
  });
});

describe('optional readiness toggles replace raw income and credit score', () => {
  it('defines exactly the three safe toggles', () => {
    expect(READINESS_TOGGLES.map((t) => t.label)).toEqual(['Income/guarantor docs ready', 'References ready', 'Ready to tour']);
  });

  it('optional state holds only the toggles and the note (no income or credit fields)', () => {
    const d = buildApplicationDraft({ ...fullUser, annual_income: 90000, credit_score: 720 }, { ...fullProfile, annual_income: 90000 });
    expect(Object.keys(d.optional).sort()).toEqual(['incomeDocsReady', 'note', 'readyToTour', 'referencesReady']);
    expect(d.optional).toEqual({ incomeDocsReady: false, referencesReady: false, readyToTour: false, note: '' });
  });

  it('toggles that are off are omitted from the preview', () => {
    const text = buildDraftPreview(buildApplicationDraft(fullUser, fullProfile), listing);
    expect(text).not.toMatch(/Income\/guarantor docs ready|References ready|Ready to tour|Annual income|Credit score|Income proof/);
  });

  it('each toggle that is on is included cleanly, and only that one', () => {
    for (const t of READINESS_TOGGLES) {
      const d = buildApplicationDraft(fullUser, fullProfile);
      d.optional[t.key] = true;
      const text = buildDraftPreview(d, listing);
      expect(text.split('\n'), t.label).toContain(t.label);
      for (const other of READINESS_TOGGLES) if (other.key !== t.key) expect(text, other.label).not.toContain(other.label);
    }
  });

  it('all three toggles on plus a note are included cleanly', () => {
    const d = buildApplicationDraft(fullUser, fullProfile);
    d.optional = { incomeDocsReady: true, referencesReady: true, readyToTour: true, note: 'Happy to tour this week.' };
    const text = buildDraftPreview(d, listing);
    expect(text).toContain('Income/guarantor docs ready\nReferences ready\nReady to tour');
    expect(text).toContain('Happy to tour this week.');
    expect(text).not.toMatch(/Annual income|Credit score|Available on request/);
  });

  it('optional toggles never block submission, off or on', () => {
    const d = buildApplicationDraft(null, null);
    expect(canSubmitDraft(buildDraftPreview(d, listing)).ok).toBe(true);
    d.optional = { incomeDocsReady: true, referencesReady: true, readyToTour: true, note: '' };
    expect(canSubmitDraft(buildDraftPreview(d, listing)).ok).toBe(true);
    expect(canSubmitDraft('   ').ok).toBe(false);
  });

  it('the sheet shows the three optional toggles and no raw income, credit score or occupation inputs', () => {
    const html = sheetHtml();
    expect(html).toContain('Income/guarantor docs ready (optional)');
    expect(html).toContain('References ready (optional)');
    expect(html).toContain('Ready to tour (optional)');
    expect(html).toContain('Note to the host (optional)');
    expect(html).toContain(OPTIONAL_LABEL);
    expect(html).toContain('Review preview');
    expect(html).not.toContain('appdraft-income"');
    expect(html).not.toContain('appdraft-credit');
    expect(html).not.toMatch(/Annual income|Credit score|Occupation/);
    const src = read('components/ApplicationDraftSheet.tsx');
    expect(src).not.toMatch(/annualIncome|creditScore|incomeProofReady/);
    // No send button before the preview step.
    expect(html).not.toContain('Send intro');
    expect(html).not.toContain('Send application');
  });

  it('renders nothing and sends nothing when closed', () => {
    const html = renderToStaticMarkup(
      <ApplicationDraftSheet visible={false} listing={listing} renterId="r1" p={LIGHT} onClose={() => {}} onSent={() => {}} />,
    );
    expect(html).toBe('');
    expect(spy.inquiry).not.toHaveBeenCalled();
    expect(spy.message).not.toHaveBeenCalled();
  });
});

describe('preview, editability and no auto-send', () => {
  it('preview shows the listing and the prefilled details', () => {
    const text = buildDraftPreview(buildApplicationDraft(fullUser, fullProfile), listing);
    expect(text.split('\n')[0]).toBe("Hi! I'm interested in Sunny Williamsburg.");
    expect(text).toContain('Name: Jane D.');
    expect(text).not.toContain('Occupation');
  });

  it('building, loading and previewing never sends anything', async () => {
    const d = await loadApplicationDraft();
    buildDraftPreview(d, listing);
    canSubmitDraft(buildDraftPreview(d, listing));
    expect(spy.inquiry).not.toHaveBeenCalled();
    expect(spy.message).not.toHaveBeenCalled();
    expect(spy.interest).not.toHaveBeenCalled();
  });

  it('the sheet only sends from the explicit Send intro tap on the preview step', () => {
    const src = read('components/ApplicationDraftSheet.tsx');
    const calls = src.match(/sendApplicationDraft\(/g) || [];
    expect(calls).toHaveLength(1);
    const submitBody = src.slice(src.indexOf('const submit = async'), src.indexOf('if (!visible) return null'));
    expect(submitBody).toContain('sendApplicationDraft(');
    expect(submitBody).toContain("step !== 'preview'");
    expect(src).toContain('onPress={submit} busy={busy}');
    expect(src).toContain('testID="appdraft-send"');
    // Preview is an editable TextInput.
    expect(src).toMatch(/testID="appdraft-preview"/);
    expect(src).toMatch(/value=\{preview\}\s*\n\s*onChangeText/);
    // No effects that send.
    const effects = src.match(/useEffect\(\(\) => \{[\s\S]*?\}, \[/g) || [];
    for (const e of effects) expect(e).not.toContain('sendApplicationDraft');
  });

  it('explicit submit sends the exact preview text through the existing inquiry chat path', async () => {
    const edited = 'Hi! My edited intro text.';
    const r = await sendApplicationDraft({ renterId: 'r1', listing, text: edited });
    expect(r).toEqual({ ok: true, matchId: 'match-1', interestRecorded: true });
    expect(spy.inquiry).toHaveBeenCalledWith('r1', 'H1', 'L1');
    expect(spy.message).toHaveBeenCalledWith('r1', 'match-1', edited);
    expect(spy.interest).toHaveBeenCalledTimes(1);
  });

  it('reports a real error when the message fails, and refuses own listing or empty text', async () => {
    spy.message.mockRejectedValueOnce(new Error('Please verify your email before sending messages.'));
    const r = await sendApplicationDraft({ renterId: 'r1', listing, text: 'Hello' });
    expect(r).toEqual({ ok: false, message: 'Please verify your email before sending messages.' });
    expect((await sendApplicationDraft({ renterId: 'H1', listing, text: 'Hello' })).ok).toBe(false);
    expect((await sendApplicationDraft({ renterId: 'r1', listing, text: '  ' })).ok).toBe(false);
  });
});

describe('listing types and visibility', () => {
  const renter = { id: 'r1', role: 'renter' };
  it('works the same for individual host and agent/company listings', async () => {
    for (const hostId of ['individual-host', 'agent-user', 'company-user']) {
      const r = await sendApplicationDraft({ renterId: 'r1', listing: { id: 'L9', hostId, title: 'Any' }, text: 'Hi' });
      expect(r.ok).toBe(true);
      expect(spy.inquiry).toHaveBeenLastCalledWith('r1', hostId, 'L9');
      expect(canShowApplicationDraft({ viewer: renter, listing: { hostId } })).toBe(true);
    }
  });

  it('is hidden when signed out, for host/agent/company side, and on your own listing', () => {
    expect(canShowApplicationDraft({ viewer: null, listing })).toBe(false);
    expect(canShowApplicationDraft({ viewer: { id: 'h', role: 'host', activeMode: 'host' }, listing })).toBe(false);
    expect(canShowApplicationDraft({ viewer: { id: 'a', role: 'agent' }, listing })).toBe(false);
    expect(canShowApplicationDraft({ viewer: { id: 'c', role: 'host', hostType: 'company' }, listing })).toBe(false);
    expect(canShowApplicationDraft({ viewer: { id: 'H1', role: 'renter' }, listing })).toBe(false);
    expect(canShowApplicationDraft({ viewer: { id: 'A1', role: 'renter' }, listing: { hostId: 'H1', assignedAgentId: 'A1' } })).toBe(false);
    expect(canShowApplicationDraft({ viewer: { id: 'h', role: 'host', activeMode: 'renter' }, listing })).toBe(true);
    expect(canShowApplicationDraft({ viewer: renter, listing })).toBe(true);
  });

  it('entry points are wired on web and native listing detail behind the visibility check', () => {
    for (const f of ['screens/web/WebListingDetailScreen.tsx', 'screens/renter/ExploreScreen.tsx']) {
      const src = read(f);
      expect(src, f).toContain('<ApplicationDraftSheet');
      expect(src, f).toContain('canShowApplicationDraft(');
      expect(src, f).toContain('PI_DRAFT_COPY.listingIntro');
      expect(src, f).not.toContain('Draft an application');
      expect(src, f).not.toMatch(/Application sent/);
    }
  });

  it('needs no database migration or edge function change', () => {
    const src = read('services/applicationDraftService.ts');
    expect(src).not.toMatch(/supabase\.from|\.rpc\(/);
  });
});

describe('intro framing (not a formal rental application)', () => {
  it('entry buttons on web and native say "Write an intro"', () => {
    expect(read('screens/web/WebListingDetailScreen.tsx')).toContain('<Button label={PI_DRAFT_COPY.listingIntro}');
    const native = read('screens/renter/ExploreScreen.tsx');
    expect(native).toContain('accessibilityLabel={PI_DRAFT_COPY.listingIntro}');
    expect(native).toContain('>{PI_DRAFT_COPY.listingIntro}</Text>');
    expect(PI_DRAFT_COPY.listingIntro).toBe('Write an intro');
  });

  it('the sheet header is "Write an intro" and frames it as a friendly intro, not an application', () => {
    const html = sheetHtml();
    expect(html).toContain('Write an intro');
    expect(html).not.toContain('Draft an intro');
    // The details hint renders after the profile loads; assert the copy in source.
    expect(read('components/ApplicationDraftSheet.tsx')).toContain('A friendly intro to the host, not a formal application.');
    expect(html).not.toMatch(/Application draft|Draft an application/);
    const src = read('components/ApplicationDraftSheet.tsx');
    expect(src).toContain("'Preview your intro'");
    expect(src).toContain("label={busy ? 'Sending…' : 'Send intro'}");
    expect(src).toContain('accessibilityLabel="Intro preview, editable"');
    expect(src).not.toMatch(/Send application|Application preview/);
  });
});
