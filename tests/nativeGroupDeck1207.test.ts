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

const rd = (p: string) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
describe('native group queries fixed from the phone check (Dec 7 2026)', () => {
  it('uses real columns and named FKs', () => {
    expect(rd('screens/shared/GroupInviteScreen.tsx')).toContain("select('is_discoverable')");
    expect(rd('utils/groupSuggestions.ts')).not.toContain('invited_user_id');
    expect(rd('screens/shared/PromoteAdminScreen.tsx')).toContain('users!group_members_user_id_fkey');
    expect(rd('screens/shared/AIGroupInviteScreen.tsx')).toContain('users!group_members_user_id_fkey');
    expect(rd('components/GroupPropertySearchModal.tsx')).not.toContain(".eq('status', 'available')");
    const gs = rd('services/groupService.ts');
    expect(gs).not.toContain("select('participant_ids')");
    expect(gs).not.toContain('users!renter_id');
    expect(gs).not.toContain('creator:users!created_by(display_name, avatar_url)');
    expect(gs).not.toContain("user:users(id, display_name, avatar_url)");
    const gj = rd('services/groupJoinService.ts');
    expect(gj).not.toMatch(/select\('id, name, photos/);
    expect(gj).not.toContain("select('city, budget,");
    expect(rd('screens/renter/GroupInviteAcceptScreen.tsx')).not.toContain('preformed_groups(id, name');
  });
  it('no calls to the missing StorageService.saveGroups', () => {
    expect(rd('components/AIGroupSuggestionCard.tsx')).not.toContain('saveGroups');
    expect(rd('screens/shared/AIGroupInviteScreen.tsx')).not.toContain('saveGroups');
  });
});
