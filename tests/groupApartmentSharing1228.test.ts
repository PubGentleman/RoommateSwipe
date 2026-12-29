vi.mock('@expo/vector-icons', () => import('./mocks/vectorIcons'));
vi.mock('expo-image', () => ({ Image: () => null }));
import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const state = vi.hoisted(() => ({
  groups: [] as { id: string; name: string; memberCount: number }[],
  prefs: {} as Record<string, any>,
  votes: [] as any[],
  lastWrites: [] as string[],
}));

vi.mock('../services/groupListingShareService', async (orig) => {
  const real: any = await orig();
  return {
    ...real,
    getMyShareGroups: vi.fn(async () => state.groups),
    getLastSaveTarget: vi.fn(async () => real.lastSaveTargetFrom(state.prefs)),
    setLastSaveTarget: vi.fn(async (_u: string, t: string) => { state.lastWrites.push(t); state.prefs = { ...state.prefs, [real.LAST_SAVE_TARGET_KEY]: t }; }),
    loadGroupSharePrefs: vi.fn(async () => state.prefs),
  };
});
vi.mock('../services/groupFeaturesService', () => ({
  setGroupVote: vi.fn(async (g: string, l: string, u: string, v: string) => { state.votes.push([g, l, u, v]); }),
  getGroupVotes: vi.fn(async () => []),
}));

import {
  MY_SAVES, LAST_SAVE_TARGET_KEY, lastSaveTargetFrom, shareAllLikesFrom, autoShareGroupIdsFrom,
} from '../services/groupListingShareService';
import { requestSaveWithGroups, autoShareSaveToGroups, saveWithGroupChoice } from '../components/groupShare/SaveDestinationSheet';
import { sharedListingIdOf, listingIdsInText, listingShareMetadata, listingShareFallbackText, splitListingLinks } from '../utils/groupListingShare';

const read = (p: string) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
const G1 = { id: 'g1', name: 'Group One', memberCount: 2 };
const G2 = { id: 'g2', name: 'Group Two', memberCount: 3 };

beforeEach(() => {
  state.groups = [];
  state.prefs = {};
  state.votes = [];
  state.lastWrites = [];
});

describe('heart / save picker', () => {
  it('shows no sheet when the renter is in zero groups, so the heart saves as before', async () => {
    state.groups = [];
    const r = await requestSaveWithGroups({ userId: 'u1', listingId: 'l1', wasSaved: false, performSave: async () => {} });
    expect(r.handled).toBe(false);
  });

  it('shows no sheet when unsaving, or when signed out', async () => {
    state.groups = [G1];
    expect((await requestSaveWithGroups({ userId: 'u1', listingId: 'l1', wasSaved: true, performSave: async () => {} })).handled).toBe(false);
    expect((await requestSaveWithGroups({ userId: null, listingId: 'l1', wasSaved: false, performSave: async () => {} })).handled).toBe(false);
  });

  it('with no groups, saving still runs and auto-share does nothing', async () => {
    let saved = 0;
    await saveWithGroupChoice({ userId: 'u1', listingId: 'l1', isSaved: false, toggle: async () => { saved++; } });
    expect(saved).toBe(1);
    expect(state.votes).toEqual([]);
  });

  it('preselects My saves by default and the last choice when it is still one of the groups', () => {
    expect(lastSaveTargetFrom({})).toBe(MY_SAVES);
    expect(lastSaveTargetFrom({ [LAST_SAVE_TARGET_KEY]: 'g2' })).toBe('g2');
    expect(lastSaveTargetFrom({ [LAST_SAVE_TARGET_KEY]: 42 })).toBe(MY_SAVES);
    // The sheet falls back to My saves when the remembered group is no longer active.
    const sheet = read('components/groupShare/SaveDestinationSheet.tsx');
    expect(sheet).toContain("if (last === MY_SAVES || groups.some((g) => g.id === last)) initial = last;");
    expect(sheet).toContain('setChoice(p.initial)');
  });

  it('remembers the chosen destination per user after saving (one tap on an option saves)', () => {
    const sheet = read('components/groupShare/SaveDestinationSheet.tsx');
    expect(sheet).toContain('await setLastSaveTarget(pending.userId, chosen);');
    expect(sheet).toContain('void confirm(o.id)');
    const svc = read('services/groupListingShareService.ts');
    expect(svc).toContain("[LAST_SAVE_TARGET_KEY]: target || MY_SAVES");
    expect(svc).toContain("privacy_settings");
  });
});

describe('Share all my likes with this group', () => {
  it('defaults to off', () => {
    expect(shareAllLikesFrom({}, 'g1')).toBe(false);
    expect(shareAllLikesFrom({ group_share_all_likes: {} }, 'g1')).toBe(false);
    expect(shareAllLikesFrom({ group_share_all_likes: { g1: false } }, 'g1')).toBe(false);
    expect(shareAllLikesFrom({ group_share_all_likes: { g1: 'yes' } }, 'g1')).toBe(false);
    expect(shareAllLikesFrom({ group_share_all_likes: { g2: true } }, 'g1')).toBe(false);
    expect(shareAllLikesFrom({ group_share_all_likes: { g1: true } }, 'g1')).toBe(true);
    const sw = read('components/groupShare/ShareAllLikesSwitch.tsx');
    expect(sw).toContain('Share all my likes with this group');
    expect(sw).toContain('useState(false)');
  });

  it('is shown in group Settings on web and native', () => {
    expect(read('screens/web/WebGroupInfoScreen.tsx')).toContain('<ShareAllLikesSwitch');
    expect(read('screens/shared/GroupInfoScreen.tsx')).toContain('<ShareAllLikesSwitch');
  });

  it('auto-shares a save to the Shortlist of each group where it is on', async () => {
    state.groups = [G1, G2];
    state.prefs = { group_share_all_likes: { g2: true } };
    expect(autoShareGroupIdsFrom(state.prefs, ['g1', 'g2'])).toEqual(['g2']);
    await autoShareSaveToGroups('u1', 'l9');
    expect(state.votes).toEqual([['g2', 'l9', 'u1', 'yes']]);
  });

  it('does not auto-share when the switch is off everywhere', async () => {
    state.groups = [G1, G2];
    state.prefs = {};
    await autoShareSaveToGroups('u1', 'l9');
    expect(state.votes).toEqual([]);
  });

  it('does not add the same group twice when it was already picked in the sheet', async () => {
    state.groups = [G1];
    state.prefs = { group_share_all_likes: { g1: true } };
    await autoShareSaveToGroups('u1', 'l9', 'g1');
    expect(state.votes).toEqual([]);
  });
});

describe('listing share messages', () => {
  const id = 'c74758cc-712a-4edf-b396-260dff26727a';
  it('reads the listing id from share metadata first', () => {
    expect(sharedListingIdOf({ content: 'hi', metadata: listingShareMetadata(id) })).toBe(id);
  });
  it('detects pasted rhomeapp.io listing links', () => {
    expect(listingIdsInText('look https://rhomeapp.io/listing/' + id)).toEqual([id]);
    expect(listingIdsInText('https://www.rhomeapp.io/l/' + id + ' nice')).toEqual([id]);
    expect(listingIdsInText('https://example.com/l/' + id)).toEqual([]);
    const segs = splitListingLinks('see https://rhomeapp.io/l/' + id + '!');
    expect(segs.some((s: any) => s.type === 'link')).toBe(true);
  });
  it('fallback text is readable and includes the link', () => {
    const t = listingShareFallbackText({ id, title: 'Sunny room', rent: 1650, neighborhood: 'Williamsburg' } as any);
    expect(t).toContain('Sunny room');
    expect(t).toContain('rhomeapp.io/l/' + id);
  });
  it('renders cards in all three chat screens and keeps Link a property separate', () => {
    for (const f of ['screens/web/WebMessagesScreen.tsx', 'screens/web/WebChatScreen.tsx', 'screens/shared/ChatScreen.tsx']) {
      expect(read(f)).toContain('GroupListingMessageBlock');
      if (f.startsWith('screens/web/')) {
        expect(read(f)).toContain('<GroupChatShareBar ');
        expect(read('components/groupShare/GroupChatShareBar.tsx')).toContain('group-chat-share-apartment');
      } else {
        expect(read(f)).toContain('group-chat-share-apartment');
      }
    }
    expect(read('screens/shared/ChatScreen.tsx')).toContain("'Link a property'");
    expect(read('screens/web/WebMessagesScreen.tsx')).toContain('metadata: m.metadata || undefined');
    expect(read('screens/web/WebChatScreen.tsx')).toContain('metadata: m.metadata || undefined');
  });
  it('does not add a Share to group pill to the locked A1 card body', () => {
    expect(read('screens/web/WebExploreScreen.tsx')).not.toContain('<ShareToGroupButton');
    expect(read('screens/renter/ExploreScreen.tsx')).not.toContain('variant="pill"');
  });
});
