import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const read = (p: string) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');

describe('admin console wiring 1231: team roles', () => {
  const t = read('screens/web/admin/AdminTeamTab.tsx');
  it('shows the role picker before the email lookup and requires a role', () => {
    const picker = t.indexOf('team-add-role-picker');
    const email = t.indexOf('Exact staff email');
    expect(picker).toBeGreaterThan(-1);
    expect(picker).toBeLessThan(email);
    expect(t).toContain('useState<AdminRole | null>(null)');
    expect(t).toContain('if (!newRole)');
    expect(t).toContain('disabled={!newRole || !lookupEmail.trim()');
    expect(t).toContain("role: 'radiogroup'");
    expect(t).toContain("key === 'ArrowRight' || key === 'ArrowDown'");
  });
  it('keeps change role and revoke, and locks the last Master Admin in the UI', () => {
    expect(t).toContain('Change role');
    expect(t).toContain('Revoke access');
    expect(t).toContain("m.role === 'super_admin' && superCount <= 1");
  });
  it('service calls the super_admin role RPCs', () => {
    const s = read('services/adminConsoleService.ts');
    expect(s).toContain("'admin_upsert_team_role'");
    expect(s).toContain("'admin_revoke_team_role'");
    expect(s).toContain("'admin_list_team'");
  });
});

describe('admin console wiring 1231: user reports reach Moderation', () => {
  it('native context reportUser writes to public.reports through moderationService', () => {
    const a = read('contexts/AuthContext.tsx');
    expect(a).toContain("import { reportUser as moderationReportUser } from '../services/moderationService';");
    const body = a.slice(a.indexOf('const reportUserAction'), a.indexOf('const reportUserAction') + 900);
    expect(body).toContain('await moderationReportUser(user.id, reportedUserId, reason);');
  });
  it('ReportBlockModal waits for the save and does not claim success on failure', () => {
    const m = read('components/ReportBlockModal.tsx');
    expect(m).toContain('await onReport(selectedReason');
    expect(m).toContain("title: REPORT_FAILURE_TITLE");
    expect(m).toContain("confirmText: 'Try again'");
    expect(m).toContain("cancelText: 'Cancel'");
    expect(read('components/ReportFailure.tsx')).toContain("REPORT_FAILURE_TITLE = 'Report not sent'");
    expect(read('components/ReportBlockSheet.tsx')).toContain('<ReportFailure');
    expect(m.indexOf('await onReport(selectedReason')).toBeLessThan(m.indexOf("'Report Submitted'"));
  });
  it('report handlers no longer swallow failures', () => {
    const files = [
      'screens/shared/RoommateGroupDetailScreen.tsx', 'screens/shared/GroupInfoScreen.tsx',
      'screens/host/HostRenterGroupDetailScreen.tsx', 'screens/host/RenterProfileDetailScreen.tsx',
      'screens/renter/GroupsScreen.tsx', 'screens/renter/MyGroupScreen.tsx', 'screens/renter/OpenGroupsScreen.tsx',
      'screens/renter/PiGroupInviteScreen.tsx', 'screens/web/WebOpenGroupsScreen.tsx', 'screens/web/WebGroupsScreen.tsx',
      'screens/renter/ExploreScreen.tsx',
    ];
    for (const f of files) {
      const s = read(f);
      expect(s, f).not.toMatch(/try \{[^\n]*await (reportGroup|reportUser|submitDetailedReport)\([^\n]*catch/);
      expect(s, f).not.toMatch(/await (reportGroup|reportUser)\([^\n]*\n\s*\} catch \{\}/);
    }
  });
});
