import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  createGroupDraftKey, saveCreateGroupDraft, loadCreateGroupDraft, clearCreateGroupDraft,
  serializeCreateGroupDraft, parseCreateGroupDraft, isCreateGroupDraftMeaningful, type CreateGroupDraft,
} from '../utils/createGroupDraft';
import {
  splitSelectedByConnection, mergePickerRenters, inviteResultMessage, createButtonLabel, filterCandidates, type RenterCandidate,
} from '../utils/streamlinedCreateGroup';

const read = (f: string) => fs.readFileSync(path.resolve(__dirname, '..', f), 'utf8');

const draft = (over: Partial<CreateGroupDraft> = {}): CreateGroupDraft => ({
  name: 'Bushwick crew', description: '', vibes: [], city: 'Brooklyn', budgetMin: '1200', budgetMax: '1800',
  neighborhoods: ['Bushwick'], neighborhoodText: 'Bushwick', moveIn: '2027-02-01', basicsTouched: true,
  size: 3, sizeTouched: false, selected: ['u2'], selectedRenters: [{ id: 'u2', name: 'Ana R.', source: 'discover' }],
  external: [], showExtras: false, ...over,
});

describe('Create Group draft persistence', () => {
  beforeEach(async () => { await AsyncStorage.removeItem(createGroupDraftKey('user-a')); await AsyncStorage.removeItem(createGroupDraftKey('user-b')); });

  it('saves and restores the in-progress form', async () => {
    await saveCreateGroupDraft('user-a', draft());
    const d = await loadCreateGroupDraft('user-a');
    expect(d).toMatchObject({ name: 'Bushwick crew', budgetMin: '1200', budgetMax: '1800', selected: ['u2'], moveIn: '2027-02-01' });
    expect(d!.selectedRenters[0]).toEqual({ id: 'u2', name: 'Ana R.', source: 'discover' });
  });

  it('is scoped per user', async () => {
    await saveCreateGroupDraft('user-a', draft());
    expect(await loadCreateGroupDraft('user-b')).toBeNull();
    expect(createGroupDraftKey('user-a')).not.toBe(createGroupDraftKey('user-b'));
    await saveCreateGroupDraft('user-b', draft({ name: 'Other' }));
    expect((await loadCreateGroupDraft('user-a'))!.name).toBe('Bushwick crew');
  });

  it('clears the draft once the group is created', async () => {
    await saveCreateGroupDraft('user-a', draft());
    await clearCreateGroupDraft('user-a');
    expect(await loadCreateGroupDraft('user-a')).toBeNull();
  });

  it('ignores malformed, wrong-version and expired drafts', () => {
    expect(parseCreateGroupDraft('not json')).toBeNull();
    expect(parseCreateGroupDraft(JSON.stringify({ v: 99, savedAt: Date.now(), data: draft() }))).toBeNull();
    const old = serializeCreateGroupDraft(draft(), Date.now() - 30 * 24 * 60 * 60 * 1000);
    expect(parseCreateGroupDraft(old)).toBeNull();
  });

  it('only treats a draft as meaningful when something was typed or picked', () => {
    expect(isCreateGroupDraftMeaningful(draft({ name: '', basicsTouched: false, selected: [] }))).toBe(false);
    expect(isCreateGroupDraftMeaningful(draft({ name: '', basicsTouched: false, selected: ['route'] }), ['route'])).toBe(false);
    expect(isCreateGroupDraftMeaningful(draft({ name: 'x', basicsTouched: false, selected: [] }))).toBe(true);
    expect(isCreateGroupDraftMeaningful(draft({ name: '', basicsTouched: false, selected: ['u9'] }))).toBe(true);
    expect(isCreateGroupDraftMeaningful(draft({ name: '', basicsTouched: true, selected: [] }))).toBe(true);
  });
});

describe('In-place renter picker: matched vs other renters', () => {
  const list: RenterCandidate[] = [
    { id: 'm1', name: 'Ana R.', neighborhoods: ['Astoria'], source: 'match' },
    { id: 'c1', name: 'Ben K.', neighborhoods: ['Bushwick'], source: 'chat' },
    { id: 'd1', name: 'Cy L.', neighborhoods: ['Harlem'], source: 'discover', occupation: 'Nurse' },
  ];

  it('splits instant-invite renters from renters who need the share link', () => {
    expect(splitSelectedByConnection(['m1', 'd1', 'c1', 'route'], list)).toEqual({ connected: ['m1', 'c1', 'route'], others: ['d1'] });
    expect(splitSelectedByConnection([], list)).toEqual({ connected: [], others: [] });
  });

  it('lists matches & chats first and never duplicates a connected renter as discoverable', () => {
    const merged = mergePickerRenters(list.slice(0, 2), [{ ...list[0], source: 'discover' }, list[2]]);
    expect(merged.map((c) => c.id)).toEqual(['m1', 'c1', 'd1']);
    expect(merged[0].source).toBe('match');
  });

  it('searches by name or neighborhood only (occupation is display-only)', () => {
    expect(filterCandidates(list, 'harlem').map((c) => c.id)).toEqual(['d1']);
    expect(filterCandidates(list, 'nurse')).toEqual([]);
  });

  it('tells the creator to share the invite link with unconnected renters instead of failing silently', () => {
    const msg = inviteResultMessage('Crew', { invited: ['m1'], failed: [], externalSent: 0, externalFailed: false }, (id) => ({ m1: 'Ana R.', d1: 'Cy L.' } as any)[id], ['d1']);
    expect(msg).toContain('invite sent to Ana R.');
    expect(msg).toContain("Cy L. isn't a match or chat yet, so share your invite link");
  });

  it('still allows creating a group with 0 renters selected', () => {
    expect(createButtonLabel(0)).toBe('Create group');
    const web = read('screens/web/WebStreamlinedCreateGroupScreen.tsx');
    expect(web).toContain('disabled={saving}');
    expect(web).not.toMatch(/disabled=\{[^}]*selected\.length/);
  });
});

describe('Create Group picker wiring on every surface', () => {
  const web = 'screens/web/WebStreamlinedCreateGroupScreen.tsx';

  it('web: Browse opens the in-place modal and never navigates to the Roommates tab', () => {
    const s = read(web);
    expect(s).not.toContain("navigate('WebRoommates'");
    expect(s).not.toContain('browseRoommates');
    expect(s).toContain('<GroupRenterPickerModal');
    expect(s).toContain('onPress={openPicker}');
    expect(s).toContain('const openPicker = () => setPickerOpen(true);');
    expect(s).toContain('Add renters from Rhome <Text style={s.optional}>(optional)</Text>');
    expect(s).toContain('share your invite link right after');
    expect(s).toContain('Draft restored');
    expect(s).toContain('Clear draft');
    // Only connected renters are sent to invite_to_group.
    expect(s).toContain('dispatchGroupInvites(created.id, split.connected, external');
  });

  it('web routes still render the streamlined screen', () => {
    for (const f of ['screens/web/WebNewGroupScreen.tsx', 'screens/web/WebGroupSetupScreen.tsx']) {
      expect(read(f)).toContain('<WebStreamlinedCreateGroupScreen />');
    }
  });

  it('native iOS/Android create screens have the same in-place picker, optional label and draft', () => {
    for (const f of ['screens/shared/CreateGroupScreen.tsx', 'screens/renter/GroupSetupScreen.tsx']) {
      const s = read(f);
      expect(s).toContain('<GroupRenterPickerModal');
      expect(s).toContain('setPickerOpen(true)');
      expect(s).toContain('Add renters from Rhome');
      expect(s).toContain('Optional');
      expect(s).toContain('loadCreateGroupDraft');
      expect(s).toContain('clearCreateGroupDraft');
      expect(s).not.toContain("navigate('Roommates'");
    }
    expect(read('screens/shared/CreateGroupScreen.tsx')).toContain('renterSplit.connected');
  });

  it('picker modal has search, both sections, and Add/Selected toggles', () => {
    const s = read('components/GroupRenterPickerModal.tsx');
    expect(s).toContain('Search by name or neighborhood');
    expect(s).toContain('Matches & chats · instant invite');
    expect(s).toContain('Other Rhome renters · share your invite link');
    expect(s).toContain("'Selected ✓' : 'Add'");
    expect(s).not.toMatch(/navigation\.navigate/);
  });

  it('discoverable renter loader reads public columns only and does no protected-class filtering', () => {
    const s = read('services/groupRenterCandidatesService.ts');
    const fn = s.slice(s.indexOf('export async function getDiscoverableGroupRenters'));
    expect(fn).not.toMatch(/select\('\*'\)/);
    const sel = (fn.match(/\.select\([^)]*\)/g) || []).join(' ');
    expect(sel).not.toMatch(/gender|\bage\b|zodiac|income|email|phone|work_location/);
    expect(fn).toContain('display_name');
  });

  it('standing flags unchanged', () => {
    expect(read('constants/betaConfig.ts')).toContain('export const BETA_MODE = true;');
  });
});
