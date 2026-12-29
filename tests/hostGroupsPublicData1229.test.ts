import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

const src = fs.readFileSync(path.join(__dirname, '..', 'components/host/HostGroupsDeckD3.tsx'), 'utf8');

describe('D3 host Groups data', () => {
  it('loads discoverable roommate groups and members through the public group RPCs', () => {
    expect(src).toContain('getOpenGroupsPublic()');
    expect(src).toContain('getGroupCard(gid)');
    expect(src).not.toMatch(/\.from\('(groups|group_members)'\)/);
    expect(src).toContain("=== 'roommate'");
  });
  it('uses the actual member count and never invents a match score', () => {
    expect(src).toContain('card?.member_count ?? g.member_count ?? members.length');
    expect(src).not.toContain('94 - (idx % 12)');
    expect(src).toContain('card?.budget_max ?? g.budget_max');
    expect(src).toContain('Could not load groups');
    expect(src).toContain('Try again');
  });
});
