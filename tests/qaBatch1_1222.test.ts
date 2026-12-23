import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { renterProfileMissingFields, renterProfileFieldsComplete } from '../utils/sidebarSetup';

const read = (f: string) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

describe('QA batch 1', () => {
  it('own-row RPCs are not called with maybeSingle (POST + maybeSingle returns 406 on 0 rows)', () => {
    const src = read('lib/publicColumns.ts');
    expect(src).not.toMatch(/rpc\('get_my_(profile|user)'\)\.maybeSingle/);
  });
  it('detects the missing host_group_outreach table', () => {
    expect(read('services/hostOutreachService.ts')).toContain("error.code === 'PGRST205'");
  });
  it('renter checklist does not require occupation or interests that web onboarding never asks', () => {
    const u = { profileData: { bio: 'I am a tidy and friendly roommate looking.', city: 'New York', budget: 2200, preferred_neighborhoods: ['Williamsburg'] } };
    expect(renterProfileFieldsComplete(u)).toBe(true);
    expect(renterProfileMissingFields({ profileData: { bio: 'short' } })).toContain('a bio of 20+ characters');
  });
  it('applications treat a pending card with responded_at as accepted', () => {
    const src = read('screens/web/WebApplicationsScreen.tsx');
    expect(src).toContain("status && status !== 'pending' ? status : action");
    expect(src).toContain("if (replied) return 'accepted';");
  });
  it('group move-in date-only strings are parsed in local time', () => {
    expect(read('screens/web/WebMyGroupScreen.tsx')).toContain('Number(m[2]) - 1');
  });
  it('changing a room choice looks up the existing interest card before inserting', () => {
    const src = read('services/listingInterestService.ts');
    expect(src.indexOf('const { data: prior }')).toBeLessThan(src.indexOf('.insert(buildListingInterestRow(i))'));
  });
});
