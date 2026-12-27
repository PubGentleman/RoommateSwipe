import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  prefillGroupBasics, defaultGroupName, resolveGroupName, toggleSelection, initialSelection, withRouteRenter,
  filterCandidates, parseExternalInvite, effectiveMaxMembers, createButtonLabel, dispatchGroupInvites,
  inviteResultMessage, buildGroupDescription, budgetSummary, GROUP_VIBE_OPTIONS,
} from '../utils/streamlinedCreateGroup';

const read = (f: string) => fs.readFileSync(path.resolve(__dirname, '..', f), 'utf8');

describe('Streamlined Create Group helpers', () => {
  const user = {
    id: 'me',
    city: 'Brooklyn, NY',
    profileData: { budgetMin: 1200, budgetMax: 1800, preferred_neighborhoods: ['Williamsburg', 'Bushwick'], moveInDate: '2027-02-01' },
  };

  it('pre-fills city, budget, neighborhoods and move-in from the profile', () => {
    expect(prefillGroupBasics(user)).toEqual({ city: 'Brooklyn, NY', budgetMin: '1200', budgetMax: '1800', neighborhoods: ['Williamsburg', 'Bushwick'], moveIn: '2027-02-01' });
    expect(prefillGroupBasics({ profileData: { budget: 2000, neighborhood: 'Astoria', moveInDate: 'asap' } })).toMatchObject({ budgetMax: '2000', neighborhoods: ['Astoria'], moveIn: '' });
    expect(prefillGroupBasics(null)).toEqual({ city: '', budgetMin: '', budgetMax: '', neighborhoods: [], moveIn: '' });
    expect(budgetSummary({ budgetMin: '', budgetMax: '2000' })).toBe('Up to $2,000');
  });

  it('generates a smart default group name when left blank', () => {
    expect(defaultGroupName({ city: 'Brooklyn, NY', neighborhoods: ['Williamsburg'] }, 3)).toBe('Williamsburg Group');
    expect(defaultGroupName({ city: 'Brooklyn, NY', neighborhoods: [] }, 3)).toBe('NYC 3-Person Group');
    expect(defaultGroupName({ city: '', neighborhoods: [] }, 4)).toBe('4+-Person Group');
    expect(resolveGroupName('  My crew ', { city: 'NYC' }, 2)).toBe('My crew');
    expect(resolveGroupName('', { city: 'New York' }, 2)).toBe('NYC 2-Person Group');
  });

  it('selects multiple renters, pre-selects the route match, and filters by name or neighborhood', () => {
    let sel = initialSelection('u2');
    expect(sel).toEqual(['u2']);
    sel = toggleSelection(sel, 'u3');
    sel = toggleSelection(sel, 'u4');
    expect(sel).toEqual(['u2', 'u3', 'u4']);
    sel = toggleSelection(sel, 'u3');
    expect(sel).toEqual(['u2', 'u4']);
    expect(initialSelection(undefined)).toEqual([]);

    const list = [
      { id: 'a', name: 'Ana R.', neighborhoods: ['Astoria'], source: 'match' as const },
      { id: 'b', name: 'Ben K.', neighborhoods: ['Bushwick'], source: 'chat' as const },
    ];
    expect(filterCandidates(list, 'bush').map((c) => c.id)).toEqual(['b']);
    expect(filterCandidates(list, 'ana').map((c) => c.id)).toEqual(['a']);
    expect(withRouteRenter(list, 'z', 'Zoe')[0]).toMatchObject({ id: 'z', name: 'Zoe' });
    expect(withRouteRenter(list, 'a', 'Ana')).toHaveLength(2);
    expect(createButtonLabel(0)).toBe('Create group');
    expect(createButtonLabel(1)).toBe('Create & invite 1 renter');
    expect(createButtonLabel(3)).toBe('Create & invite 3 renters');
  });

  it('sizes the group to fit the creator plus selected renters and parses outside invites', () => {
    expect(effectiveMaxMembers(2, 0)).toBe(2);
    expect(effectiveMaxMembers(3, 3)).toBe(4);
    expect(effectiveMaxMembers(4, 6)).toBe(6);
    expect(parseExternalInvite('Friend@Example.com')).toEqual({ value: 'friend@example.com', type: 'email' });
    expect(parseExternalInvite('(917) 555-0123')).toEqual({ value: '(917) 555-0123', type: 'phone' });
    expect(parseExternalInvite('nope')).toBeNull();
  });

  it('dispatches an in-app invite to every selected renter and outside invites, surviving one failure', async () => {
    const inviteToGroup = vi.fn(async (_g: string, id: string) => { if (id === 'bad') throw new Error('nope'); return {}; });
    const sendGroupInvites = vi.fn(async () => {});
    const r = await dispatchGroupInvites('g1', ['u2', 'bad', 'u3', 'u2'], [{ id: 'x', value: 'f@example.com', type: 'email' }], { inviteToGroup, sendGroupInvites });
    expect(inviteToGroup.mock.calls.map((c) => c[1])).toEqual(['u2', 'bad', 'u3']);
    expect(r.invited).toEqual(['u2', 'u3']);
    expect(r.failed).toEqual([{ id: 'bad', message: 'nope' }]);
    expect(sendGroupInvites).toHaveBeenCalledWith('g1', [{ email: 'f@example.com' }]);
    const msg = inviteResultMessage('Williamsburg Group', r, (id) => ({ u2: 'Ana', u3: 'Ben', bad: 'Cy' } as any)[id]);
    expect(msg).toContain('Created “Williamsburg Group”');
    expect(msg).toContain('Ana, Ben');
    expect(msg).toContain("Couldn't invite Cy");
  });

  it('keeps LGBTQ+ out of vibes and stores neighborhoods in the description', () => {
    expect(GROUP_VIBE_OPTIONS.join(' ')).not.toMatch(/lgbtq/i);
    expect(buildGroupDescription('', ['Quiet', 'LGBTQ+'], ['Astoria'])).toBe('Vibe: Quiet\nNeighborhoods: Astoria');
  });
});

describe('Streamlined Create Group wiring', () => {
  it('both web create routes render the single streamlined screen', () => {
    for (const f of ['screens/web/WebNewGroupScreen.tsx', 'screens/web/WebGroupSetupScreen.tsx']) {
      expect(read(f)).toContain('<WebStreamlinedCreateGroupScreen />');
    }
    const s = read('screens/web/WebStreamlinedCreateGroupScreen.tsx');
    expect(s).toContain('matchedUserId');
    expect(s).toContain('inviteToGroup');
    expect(s).toContain('newlyCreated: true');
    expect(s).not.toContain('Step {step} of 4');
    expect(s).not.toMatch(/lgbtq/i);
    expect(s).not.toMatch(/Fair Housing/);
  });

  it('candidate loader only reads public columns', () => {
    const s = read('services/groupRenterCandidatesService.ts');
    expect(s).not.toMatch(/select\('\*'\)/);
    const selects = (s.match(/\.select\([^)]*\)/g) || []).join(' ');
    expect(selects).toContain('display_name');
    expect(selects).not.toMatch(/work_location|income|email|phone|gender|\*/);
  });

  it('web theme is pinned to D3 light and leave buttons are danger styled', () => {
    expect(read('contexts/ThemeContext.tsx')).toContain("Platform.OS === 'web' ? 'light'");
    expect(read('constants/webThemeVars.ts')).toContain("setAttribute('data-rh-theme', 'light')");
    expect(read('screens/web/WebMyGroupScreen.tsx')).toContain('variant="danger"');
    expect(read('screens/web/WebGroupInfoScreen.tsx')).toContain("backgroundColor: '#B91C1C'");
  });
});
