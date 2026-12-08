import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
const s = fs.readFileSync(path.join(__dirname, '..', 'screens/renter/GroupsScreen.tsx'), 'utf8');
describe('native group deck fixes (Dec 7 2026, OTA)', () => {
  it('no false "Request Sent"; mutual like joins via joinGroup', () => {
    expect(s).not.toContain("title: 'Request Sent'");
    expect(s).not.toContain('requestToJoinGroup');
    expect(s).toMatch(/const \{ joinGroup \} = await import\('..\/..\/services\/groupService'\)/);
  });
  it('deck drops archived and full groups', () => {
    expect(s).toContain(".filter((g: any) => !g.is_archived)");
    expect(s).toContain("(g.memberCount ?? 0) < (g.maxMembers || 4)");
  });
  it('liked / mutual state comes from the server', () => {
    expect(s).toContain('getLikedGroups(user.id)');
  });
  it('a refused like is not saved locally', () => {
    const i = s.indexOf('const handleLikeGroup');
    expect(s.slice(i, i + 900)).not.toContain('StorageService.addGroupLike');
  });
});
