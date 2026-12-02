import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { computeDisplayName, displayNameOf, displayInitials } from '../utils/displayName';

const root = path.resolve(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');

// The 16 vectors were also run through the SQL compute_display_name() (as a pg_temp function, always-aborting) and matched.
const VECTORS: Array<[string | null, string | null, string | null, string]> = [
  ['Jane', 'Doe', null, 'Jane D.'],
  ['jane', 'doe', 'Jane Doe', 'jane D.'],
  [null, null, 'Jane Doe', 'Jane D.'],
  ['Jane', null, 'Jane Marie Doe', 'Jane D.'],
  ['Jane', '', 'Jane', 'Jane'],
  [null, null, 'Madonna', 'Madonna'],
  [null, null, null, ''],
  ['  Ana  ', '  de la Cruz ', null, 'Ana D.'],
  ['Zoë', 'östberg', null, 'Zoë Ö.'],
  ['李', '小龍', null, '李 小.'],
  ['Jane', null, null, 'Jane'],
  ['', '', '  ', ''],
  [null, 'Doe', null, ''],
  [null, null, 'Mary Ann Smith-Jones', 'Mary S.'],
  ['Jo', "d'Arc", null, 'Jo D.'],
  ['Al', '3rd', null, 'Al 3.'],
];

describe('computeDisplayName (same rule as draft 16 compute_display_name)', () => {
  it.each(VECTORS)('(%j, %j, %j) -> %j', (f, l, full, want) => {
    expect(computeDisplayName(f, l, full)).toBe(want);
  });
  it('never contains a full last name', () => {
    expect(computeDisplayName('Jane', 'Doe', 'Jane Doe')).not.toMatch(/Doe/);
  });
});

describe('displayNameOf', () => {
  it('prefers the stored display_name', () => expect(displayNameOf({ display_name: 'Jane D.', full_name: 'Jane Doe' })).toBe('Jane D.'));
  it('computes from older rows that have no display_name yet', () => expect(displayNameOf({ full_name: 'Jane Doe' })).toBe('Jane D.'));
  it('is idempotent on an already-shortened name', () => expect(displayNameOf({ full_name: 'Jane D.' })).toBe('Jane D.'));
  it('falls back for empty rows', () => {
    expect(displayNameOf(null)).toBe('Member');
    expect(displayNameOf({}, 'Host')).toBe('Host');
    expect(displayNameOf(undefined, '')).toBe('');
  });
  it('initials', () => {
    expect(displayInitials('Jane D.')).toBe('JD');
    expect(displayInitials('Madonna')).toBe('M');
    expect(displayInitials('')).toBe('?');
  });
});

describe('display_name client switch', () => {
  // Screens/services where one person sees another person's name: they must read display_name, never full_name.
  const OTHER_PEOPLE = [
    'services/groupService.ts', 'services/messageService.ts', 'services/discoverService.ts', 'services/groupJoinService.ts',
    'services/listingInquiryService.ts', 'services/socialProfileService.ts', 'services/superInterestService.ts',
    'services/groupVotingService.ts', 'services/eventService.ts', 'utils/groupSuggestions.ts', 'utils/groupHealthScore.ts',
    'screens/web/_matchMappers.ts', 'screens/renter/ExploreScreen.tsx', 'screens/renter/RoommatesScreen.tsx',
    'screens/renter/GroupApartmentSuggestionsScreen.tsx', 'screens/shared/MessagesScreen.tsx', 'screens/shared/ChatScreen.tsx',
    'screens/shared/GroupInfoScreen.tsx', 'screens/web/WebRoommates.tsx', 'screens/web/WebGroups.tsx', 'screens/web/WebMessages.tsx',
    'screens/web/WebChat.tsx', 'screens/host/BrowseRentersScreen.tsx', 'screens/host/HostInquiriesScreen.tsx',
    'services/moderationService.ts',
  ];
  it.each(OTHER_PEOPLE.filter((f) => fs.existsSync(path.join(root, f))))('%s does not select full_name/last_name of others', (f) => {
    const src = read(f);
    if (f === 'services/moderationService.ts') {
      // admin report list keeps the reporter's full name on purpose (admin only); the blocked-user list uses display_name.
      expect(src).toMatch(/blocked:users!blocked_id\(id, display_name, avatar_url\)/);
      return;
    }
    expect(src).not.toMatch(/select\([^)]*\b(full_name|last_name)\b/);
    expect(src).not.toMatch(/\bUSER_PUBLIC_SELECT\b.*\blast_name\b/);
  });

  it('public column list carries display_name and the app list still matches the grants (see privacyColumns.test)', () => {
    expect(read('lib/publicColumns.ts')).toMatch(/'display_name'/);
  });

  it('draft 16 is a DRAFT, additive, ordered, and spells out the deploy-before-revoke rule', () => {
    const sql = read('supabase/drafts/fixes/16_display_name.sql');
    expect(sql).toMatch(/DRAFT/);
    expect(sql).toMatch(/NOT APPLIED/i);
    expect(sql).toMatch(/add column if not exists display_name text/i);
    expect(sql).toMatch(/compute_display_name/);
    expect(sql).toMatch(/create trigger[\s\S]*display_name/i);
    expect(sql).toMatch(/update public\.users/i);
    expect(sql).toMatch(/grant select \([^)]*display_name[^)]*\) on public\.users to authenticated/);
    expect(sql).toMatch(/web deploy/i);
    expect(sql).toMatch(/revoke/i);
    expect(sql).toMatch(/BEFORE/);
    // never revokes any column of users in this file (function EXECUTE revokes are fine)
    expect(sql.replace(/--.*$/gm, '')).not.toMatch(/revoke[^;]*\bon (table )?public\.users/i);
    const rb = read('supabase/drafts/fixes/16_display_name.rollback.sql');
    expect(rb).toMatch(/drop column if exists display_name/i);
    expect(rb).toMatch(/drop trigger/i);
  });

  it('tracks the remaining full_name/last_name readers so none are added unnoticed', () => {
    const ALLOWED = new Set(read('tests/fixtures/full_name_readers.txt').split('\n').map((s) => s.trim()).filter(Boolean));
    const walk = (d: string): string[] => fs.readdirSync(path.join(root, d), { withFileTypes: true }).flatMap((e) => {
      const rel = path.join(d, e.name);
      if (e.isDirectory()) return ['node_modules', 'tests', 'supabase', 'scripts', 'dist', '.git', 'web-build'].includes(e.name) ? [] : walk(rel);
      return /\.(ts|tsx)$/.test(e.name) ? [rel] : [];
    });
    const dirs = ['components', 'contexts', 'lib', 'screens', 'services', 'utils', 'hooks', 'types', 'navigation'].filter((d) => fs.existsSync(path.join(root, d)));
    const found = dirs.flatMap(walk).filter((f) => /full_name|last_name/.test(read(f))).sort();
    expect(found.filter((f) => !ALLOWED.has(f)), 'new file reads full_name/last_name: use displayNameOf for other people').toEqual([]);
  });
});
