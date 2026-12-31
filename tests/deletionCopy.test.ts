import { readBatch8, batch8Target } from './helpers/batch8Source';
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { DELETION_COPY, DELETION_REQUEST_URL, PAUSED_SCREEN_DELETE_AVAILABLE, deletionPolicyParagraph } from '../constants/deletionCopy';

const read = readBatch8;
const FILES = ['screens/shared/PrivacyBlockingScreen.tsx', 'screens/web/WebSettingsScreen.tsx', 'screens/web/WebPrivacySecurityScreen.tsx', 'screens/shared/PrivacySecurityScreen.tsx', 'screens/shared/ProfileScreen.tsx', 'screens/web/WebPrivacyPolicyScreen.tsx'];
const BANNED = ['always free', 'free forever', 'never pay', 'FOR COUNSEL', '[DECISION]'];

describe('deletion wording (text only, Legal Dec 2 2026)', () => {
  it('no screen still says the data is permanently deleted or queued for removal after 30 days (no purge exists)', () => {
    for (const f of FILES) expect(read(f), f).not.toMatch(/permanently deleted|permanent removal|queued for/i);
  });

  it('every deletion string says: deactivated, hidden from other users, restored by signing in within 30 days, some information may be kept', () => {
    for (const s of [DELETION_COPY.confirmMessage, DELETION_COPY.modalBody]) {
      expect(s).toMatch(/deactivate/);
      expect(s).toMatch(/stop showing your profile and listings to other users/);
      expect(s).toContain('We keep your information for now.');
      expect(s).toMatch(/sign in within 30 days, your account is restored/);
      expect(s).toMatch(/We may keep information afterward for safety, fraud-prevention, legal and record-keeping reasons\./);
      expect(s).not.toMatch(/hide it from|hidden from/);
    }
    expect(DELETION_COPY.doneMessage).toMatch(/Sign in within 30 days to restore it/);
    expect(DELETION_COPY.doneMessage + DELETION_COPY.settingsDoneMessage).not.toMatch(/hidden from/);
    expect(deletionPolicyParagraph()).toContain('we keep your information for now');
    expect(deletionPolicyParagraph()).not.toMatch(/hide it from/);
    expect(deletionPolicyParagraph()).toMatch(/If you sign in within 30 days, we restore it/);
  });

  it('the five screens read their wording from the constants file, not inline', () => {
    expect(read('screens/web/WebSettingsScreen.tsx')).toContain('DELETION_COPY.confirmMessage');
    expect(read('screens/web/WebPrivacySecurityScreen.tsx')).toContain('DELETION_COPY.confirmMessage');
    expect(read('screens/shared/PrivacySecurityScreen.tsx')).toContain("deleteConfirmText(Platform.OS, 'modalBody')");
    expect(read('screens/shared/ProfileScreen.tsx')).toContain("deleteConfirmText(Platform.OS, 'confirmMessage')");
    expect(read('screens/web/WebPrivacyPolicyScreen.tsx')).toContain('deletionPolicyParagraph()');
  });

  it('the "ask us to delete" sentence and contact line are OFF while the URL placeholder is null', () => {
    expect(DELETION_REQUEST_URL).toBeNull();
    const p = deletionPolicyParagraph();
    expect(p).not.toMatch(/contact form|ask us|person on our team|hello@|@rhomeapp/);
    expect(p.startsWith('You can delete your account in the app under Settings.')).toBe(true);
  });

  it('with a URL set the contact sentence appears, still with no response-time promise', () => {
    const p = deletionPolicyParagraph('https://example.test/contact', false);
    expect(p).toContain("If your account is paused or restricted and you can't reach Settings, you can ask us to delete your account or send you a copy of your data using our contact form at https://example.test/contact. A person on our team handles these requests.");
    const after = deletionPolicyParagraph('https://example.test/contact', true);
    expect(after).toContain('from the paused screen');
    for (const t of [p, after]) expect(t).not.toMatch(/within \d+ (hours?|business|days) of|we will respond|respond within|reply within|guarantee/i);
  });

  it('the Thursday web build does not claim a paused-screen delete button (it has none)', () => {
    expect(PAUSED_SCREEN_DELETE_AVAILABLE).toBe(false);
    expect(deletionPolicyParagraph()).not.toMatch(/paused screen/);
  });

  it('keeps the honest retention line: no purge date or retention period is promised', () => {
    const p = deletionPolicyParagraph();
    expect(p).toContain('We have not yet set a date for permanent removal.');
    for (const t of [p, ...Object.values(DELETION_COPY)]) expect(t).not.toMatch(/\b(90|60|7) days|after 30 days|erased|permanently deleted/i);
  });

  it('no banned phrase in the constants or the changed screens', () => {
    for (const f of [...FILES, 'constants/deletionCopy.ts'].filter((x) => x !== 'constants/deletionCopy.ts')) for (const b of BANNED) expect(read(f).toLowerCase(), `${f}: ${b}`).not.toContain(b.toLowerCase());
    const strings = JSON.stringify([DELETION_COPY, deletionPolicyParagraph(), deletionPolicyParagraph('https://x.test', true)]).toLowerCase();
    for (const b of BANNED) expect(strings).not.toContain(b.toLowerCase());
  });
});

describe('native Privacy / Terms screens (separate commit)', () => {
  it('no "full deletion", no hello@ deletion line, no "contacting support" for deletion; the approved paragraph is used', () => {
    const priv = read('screens/shared/PrivacyPolicyScreen.tsx');
    const terms = read('screens/shared/TermsOfServiceScreen.tsx');
    expect(priv).not.toMatch(/full deletion|delete your data entirely|Request deletion of your account/i);
    expect(priv).toContain('deletionPolicyParagraph()');
    expect(terms).toContain('You may delete your account at any time through the app.</P>');
    expect(terms).not.toMatch(/delete your account[^<]*contacting support/i);
  });
});
