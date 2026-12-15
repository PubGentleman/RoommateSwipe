import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  LEASE_TERM_OPTIONS, DEFAULT_LEASE_TERM, normalizeLeaseTerm, leaseTermForSave, leaseTermLabel, friendlyListingSaveError,
} from '../utils/leaseTerm';

const root = path.resolve(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');

describe('lease term (listings_lease_term_check)', () => {
  it('options and labels match the phone wizard chips', () => {
    expect(LEASE_TERM_OPTIONS.map((o) => o.value)).toEqual(['month_to_month', '6_months', '12_months', '24_months']);
    const phone = read('screens/host/CreateEditListingScreen.tsx');
    for (const o of LEASE_TERM_OPTIONS) {
      expect(phone).toContain(`{ label: '${o.label}', value: '${o.value}' }`);
    }
  });

  it('maps legacy free text to allowed values', () => {
    expect(normalizeLeaseTerm('12 months')).toBe('12_months');
    expect(normalizeLeaseTerm('12')).toBe('12_months');
    expect(normalizeLeaseTerm('12-month')).toBe('12_months');
    expect(normalizeLeaseTerm('1 year')).toBe('12_months');
    expect(normalizeLeaseTerm('6 Months')).toBe('6_months');
    expect(normalizeLeaseTerm('24')).toBe('24_months');
    expect(normalizeLeaseTerm('2 years')).toBe('24_months');
    expect(normalizeLeaseTerm('Month-to-Month')).toBe('month_to_month');
    expect(normalizeLeaseTerm('month to month')).toBe('month_to_month');
    expect(normalizeLeaseTerm('12_months')).toBe('12_months');
    expect(normalizeLeaseTerm('flexible')).toBeNull();
    expect(normalizeLeaseTerm('18 months')).toBeNull();
  });

  it('save value is always allowed (default 12_months)', () => {
    expect(DEFAULT_LEASE_TERM).toBe('12_months');
    for (const v of ['12 months', '', null, undefined, 'flexible', 'month_to_month']) {
      expect(LEASE_TERM_OPTIONS.some((o) => o.value === leaseTermForSave(v))).toBe(true);
    }
    expect(leaseTermForSave('month to month')).toBe('month_to_month');
    expect(leaseTermLabel('6_months')).toBe('6 Months');
  });

  it('turns raw check-constraint errors into friendly messages', () => {
    const e = { code: '23514', message: 'new row for relation "listings" violates check constraint "listings_lease_term_check"' };
    expect(friendlyListingSaveError(e)).toMatch(/choose a lease term/);
    expect(friendlyListingSaveError({ code: '23514', message: 'violates check constraint "listings_pet_policy_check"' })).toMatch(/pet policy/);
    expect(friendlyListingSaveError({ code: '42501', message: 'permission denied' })).toBeNull();
  });

  it('web form uses the picker, not a free-text lease input, and maps on save/restore', () => {
    const web = read('screens/web/WebCreateListingScreen.tsx');
    expect(web).not.toMatch(/placeholder="12 months"/);
    expect(web).not.toMatch(/leaseTerm: '12 months'/);
    expect(web).toMatch(/testID="web-lease-term-picker"/);
    expect(web).toMatch(/lease_term: leaseTermForSave\(form\.leaseTerm\)/);
    expect(web).toMatch(/restored\.leaseTerm = normalizeLeaseTerm\(restored\.leaseTerm\)/);
    expect(web).toMatch(/friendlyListingSaveError\(e\)/);
  });

  it('phone wizard maps lease term on load and save', () => {
    const phone = read('screens/host/CreateEditListingScreen.tsx');
    expect(phone).toMatch(/setLeaseTerm\(leaseTermForSave\(prop\.lease_term\)/);
    expect(phone).toMatch(/supaData\.lease_term = leaseTermForSave\(leaseTerm\)/);
    expect(phone).toMatch(/friendlyListingSaveError\(saveErr\)/);
  });
});

describe('web wizard after publish, narrow layout, photo upload', () => {
  it('clears and resets the draft after publishing and does not re-save it', () => {
    const web = read('screens/web/WebCreateListingScreen.tsx');
    expect(web).toMatch(/if \(!isEdit\) \{\s*clearLocalDraft\(\);[\s\S]{0,300}setForm\(INITIAL\);\s*setStep\(0\);/);
    expect(web).toMatch(/if \(publishedRef\.current\) return;\n\s*try \{\s*\(window as any\)\.localStorage\?\.setItem/);
  });

  it('desktop web replaces the wizard history entry after publish', () => {
    const helper = read('utils/leaveListingWizard.ts');
    expect(helper).toMatch(/navigation\.replace\(name, params\)/);
    expect(helper).toMatch(/StackActions\.replace\(name, params\)/);
  });

  it('hides the sidebar and stacks the layout on narrow web windows', () => {
    const shell = read('screens/web/host/_shell.tsx');
    expect(shell).toMatch(/hideSidebarBelow\?: number/);
    expect(shell).toMatch(/winW < hideSidebarBelow/);
    const web = read('screens/web/WebCreateListingScreen.tsx');
    expect(web).toMatch(/hideSidebarBelow=\{NARROW_SIDEBAR_BREAKPOINT\}/);
    expect(web).toMatch(/narrow && \{ flexDirection: 'column'/);
    expect(web).toMatch(/narrow \? \{ width: '100%', gap: 16 \}/);
  });

  it('photo upload retries with a shorter per-attempt timeout', () => {
    const svc = read('services/listingService.ts');
    expect(svc).not.toMatch(/new Error[(]'Upload timed out after 45s/);
    expect(svc).toMatch(/const ATTEMPT_TIMEOUT_MS = 20000/);
    expect(svc).toMatch(/const MAX_ATTEMPTS = 3/);
    expect(svc).toMatch(/upsert: true/);
  });
});
