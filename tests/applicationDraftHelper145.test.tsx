/** CTO-145 Application Draft Helper: prefill, Fair Housing stripping, optional fields, preview, no auto-send, visibility. */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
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
  DRAFT_FORBIDDEN_KEYS, OPTIONAL_LABEL,
} from '../utils/applicationDraft';
import { loadApplicationDraft, sendApplicationDraft } from '../services/applicationDraftService';
import ApplicationDraftSheet from '../components/ApplicationDraftSheet';
import { LIGHT } from '../components/wholeApartment/ui';

const root = path.resolve(__dirname, '..');
const read = (f: string) => fs.readFileSync(path.join(root, f), 'utf8');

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

const FORBIDDEN_VALUES = ['female', '31', '1995', 'Aries', 'aries', '350 5th Ave', 'secret office', 'jane@example.com', '555-0100', 'Doe'];

beforeEach(() => {
  spy.inquiry.mockClear(); spy.message.mockClear(); spy.interest.mockClear();
  spy.user = fullUser; spy.profile = fullProfile;
});

describe('auto-prefill from the renter profile', () => {
  it('pulls name, move-in, budget, lease term, household, occupation and bio', () => {
    const d = buildApplicationDraft(fullUser, fullProfile);
    expect(d.fields.name).toBe('Jane D.');
    expect(d.fields.moveIn).toBe('Mar 1, 2027');
    expect(d.fields.budget).toBe('$1,500-$2,000/mo');
    expect(d.fields.leaseTerm).toBe('12 Months');
    expect(d.fields.household).toBe('2 people');
    expect(d.fields.occupation).toBe('Teacher');
    expect(d.fields.bio).toContain('Quiet, tidy');
    expect(missingDraftFields(d)).toEqual([]);
    expect(Object.values(d.fromProfile).every(Boolean)).toBe(true);
  });

  it('handles a partial profile: filled fields prefill, missing ones are listed and stay blank', () => {
    const d = buildApplicationDraft({ display_name: 'Sam K.' }, { budget_max: 1800 });
    expect(d.fields.name).toBe('Sam K.');
    expect(d.fields.budget).toBe('Up to $1,800/mo');
    expect(missingDraftFields(d).sort()).toEqual(['bio', 'household', 'leaseTerm', 'moveIn', 'occupation'].sort());
    const text = buildDraftPreview(d, listing);
    expect(text).toContain('Name: Sam K.');
    expect(text).not.toMatch(/Occupation:|Move-in:|Lease term:/);
  });

  it('handles an empty / missing profile without throwing', () => {
    const d = buildApplicationDraft(null, undefined);
    expect(missingDraftFields(d)).toHaveLength(7);
    expect(buildDraftPreview(d, listing)).toBe("Hi! I'm interested in Sunny Williamsburg.");
    expect(canSubmitDraft(buildDraftPreview(d, null)).ok).toBe(true);
  });

  it('solo renter household and roommate count fallbacks', () => {
    expect(buildApplicationDraft({}, { household_size: 1 }).fields.household).toBe('Just me (1 person)');
    expect(buildApplicationDraft({}, { desired_roommate_count: 2 }).fields.household).toBe('Me + 2 roommates');
  });

  it('loads through the renter\'s own profile RPCs', async () => {
    const d = await loadApplicationDraft();
    expect(d.fields.occupation).toBe('Teacher');
  });
});

describe('Fair Housing & privacy stripping', () => {
  it('never includes gender, age, birthday, zodiac, work address, email, phone or last name', () => {
    const d = buildApplicationDraft(fullUser, fullProfile);
    const text = buildDraftPreview(d, listing);
    const json = JSON.stringify(d);
    for (const v of FORBIDDEN_VALUES) {
      expect(text, v).not.toContain(v);
      expect(json, v).not.toContain(v);
    }
    for (const k of DRAFT_FORBIDDEN_KEYS) expect(Object.keys(d.fields)).not.toContain(k);
  });

  it('still strips them when optional fields are filled in', () => {
    const d = buildApplicationDraft(fullUser, fullProfile);
    d.optional = { annualIncome: '$90,000', incomeProofReady: true, referencesReady: true, creditScore: '720', note: 'Thanks!' };
    const text = buildDraftPreview(d, listing);
    for (const v of FORBIDDEN_VALUES) expect(text, v).not.toContain(v);
  });

  it('the helper source only reads allow-listed profile keys', () => {
    const src = read('utils/applicationDraft.ts');
    const body = src.replace(/export const DRAFT_FORBIDDEN_KEYS[\s\S]*?\] as const;/, '').replace(/\/\*[\s\S]*?\*\//g, '');
    for (const k of ['gender', 'birthday', 'zodiac', 'work_location', 'renter_commute_prefs']) {
      expect(body, k).not.toMatch(new RegExp(`\\.${k}|\\['${k}`));
    }
  });
});

describe('optional fields: income, income proof, references, credit score', () => {
  it('profile stores no income, so annual income starts blank and optional', () => {
    const d = buildApplicationDraft({ ...fullUser, annual_income: 90000 }, { ...fullProfile, annual_income: 90000 });
    expect(d.optional.annualIncome).toBe('');
    expect(d.optional.creditScore).toBe('');
    expect(d.optional.incomeProofReady).toBe(false);
    expect(d.optional.referencesReady).toBe(false);
  });

  it('blank optional fields are omitted from the preview', () => {
    const text = buildDraftPreview(buildApplicationDraft(fullUser, fullProfile), listing);
    expect(text).not.toMatch(/Annual income|Credit score|Income proof|References/);
  });

  it('entered optional fields are included cleanly', () => {
    const d = buildApplicationDraft(fullUser, fullProfile);
    d.optional = { annualIncome: ' $80k-$90k ', incomeProofReady: true, referencesReady: true, creditScore: '700-749', note: 'Happy to tour this week.' };
    const text = buildDraftPreview(d, listing);
    expect(text).toContain('Annual income: $80k-$90k');
    expect(text).toContain('Income proof: Available on request');
    expect(text).toContain('References: Available on request');
    expect(text).toContain('Credit score (self-reported): 700-749');
    expect(text).toContain('Happy to tour this week.');
  });

  it('optional fields never block submission, blank or filled', () => {
    const d = buildApplicationDraft(null, null);
    expect(canSubmitDraft(buildDraftPreview(d, listing)).ok).toBe(true);
    d.optional.creditScore = '650';
    d.optional.annualIncome = '$50,000';
    expect(canSubmitDraft(buildDraftPreview(d, listing)).ok).toBe(true);
    expect(canSubmitDraft('   ').ok).toBe(false);
  });

  it('the sheet labels income, credit score, income proof and references as optional', () => {
    const html = renderToStaticMarkup(
      <ApplicationDraftSheet inline visible listing={listing} renterId="r1" p={LIGHT} onClose={() => {}} onSent={() => {}} />,
    );
    expect(html).toContain('Annual income (optional)');
    expect(html).toContain('Credit score (optional, self-reported)');
    expect(html).toContain('Income proof ready (optional)');
    expect(html).toContain('References ready (optional)');
    expect(html).toContain(OPTIONAL_LABEL);
    expect(html).toContain('Review preview');
    // No send button before the preview step.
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
    expect(text).toContain('Occupation: Teacher');
  });

  it('building, loading and previewing never sends anything', async () => {
    const d = await loadApplicationDraft();
    buildDraftPreview(d, listing);
    canSubmitDraft(buildDraftPreview(d, listing));
    expect(spy.inquiry).not.toHaveBeenCalled();
    expect(spy.message).not.toHaveBeenCalled();
    expect(spy.interest).not.toHaveBeenCalled();
  });

  it('the sheet only sends from the explicit Send application tap on the preview step', () => {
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
    const edited = 'Hi! My edited application text.';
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
      expect(src, f).toContain('Draft an application');
    }
  });

  it('needs no database migration or edge function change', () => {
    const src = read('services/applicationDraftService.ts');
    expect(src).not.toMatch(/supabase\.from|\.rpc\(/);
  });
});
