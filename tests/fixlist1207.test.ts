// Fix list Dec 7 2026 (renter + host sides): unit tests for the client halves. The database halves have always-aborting live tests
// (supabase/drafts/fixes/80-88_*.test_always_aborts.sql).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const sb = vi.hoisted(() => ({
  rpcCalls: [] as { fn: string; args: any }[],
  rpcResult: {} as Record<string, { data?: any; error?: any }>,
  inserts: [] as { table: string; row: any }[],
}));
vi.mock('../lib/supabase', () => {
  const chain = (table: string): any => {
    const q: any = {
      insert: (row: any) => { sb.inserts.push({ table, row }); return q; },
      select: () => q, single: async () => ({ data: { id: 'card1', action: 'like' }, error: null }),
      maybeSingle: async () => ({ data: { id: 'g1' }, error: null }),
      eq: () => q, in: () => q, order: () => q, limit: () => q, update: () => q, upsert: async () => ({ error: null }),
      then: (res: any) => res({ data: [], error: null }),
    };
    return q;
  };
  return {
    isSupabaseConfigured: true,
    supabase: {
      rpc: async (fn: string, args: any) => { sb.rpcCalls.push({ fn, args }); return sb.rpcResult[fn] ?? { data: null, error: null }; },
      from: (t: string) => chain(t),
      auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) },
    },
  };
});

vi.mock('../utils/errorLogger', () => ({ createErrorHandler: () => () => {}, logError: () => {} }));
vi.mock('../services/matchLearningService', () => ({ logMatchSignal: async () => {}, getPreferenceModel: async () => null, refreshPreferenceModel: async () => {} }));
vi.mock('../services/matchWeightService', () => ({ getWeightProfile: async () => null, recordSwipeWithScores: async () => {}, recalculateLearnedWeights: async () => {} }));

import { checkMessageText, charactersLeft, friendlyMessageError, MESSAGE_MAX_LENGTH, MESSAGE_TOO_FAST_TEXT, MESSAGE_TOO_LONG_TEXT, MESSAGE_EMPTY_TEXT } from '../utils/messageLimits';
import { chatReportDetails, isAlreadyBlockedError } from '../utils/chatSafety';
import { PROFILE_HOST_VIEW_COLUMNS, PROFILE_PUBLIC_COLUMNS, RENTER_GENDER_PREFERENCE_COLUMNS, USER_WITH_PROFILE_HOST_VIEW_SELECT } from '../lib/publicColumns';
import { recordSwipeAction, undoLastAction } from '../services/discoverService';
import { sendGroupInvite, acceptInquiry, declineInquiry, sendGroupMessage } from '../services/groupService';

const root = path.resolve(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');

beforeEach(() => { sb.rpcCalls.length = 0; sb.inserts.length = 0; sb.rpcResult = {}; });

describe('1. Messages composer keeps focus', () => {
  it('the page shell is a module-level component, not re-created on every keystroke', () => {
    const src = read('screens/web/WebMessagesScreen.tsx');
    expect(src).toMatch(/^function MessagesShell\(/m);
    expect(src).not.toMatch(/const Shell = /);
    expect(src).not.toMatch(/editable=\{!sending\}/);
    expect(src).toContain('maxLength={MESSAGE_MAX_LENGTH}');
  });
  it('the single chat screen does not lock the input while sending either', () => {
    expect(read('screens/web/WebChatScreen.tsx')).not.toMatch(/editable=\{!sending\}/);
  });
});

describe('4. message limits (client side of draft 81)', () => {
  it('trims and accepts normal text', () => {
    expect(checkMessageText('  hi  ')).toEqual({ ok: true, text: 'hi' });
  });
  it('refuses empty and over-long messages', () => {
    expect(checkMessageText('   ')).toEqual({ ok: false, error: MESSAGE_EMPTY_TEXT });
    expect(checkMessageText('x'.repeat(MESSAGE_MAX_LENGTH))).toMatchObject({ ok: true });
    expect(checkMessageText('x'.repeat(MESSAGE_MAX_LENGTH + 1))).toEqual({ ok: false, error: MESSAGE_TOO_LONG_TEXT });
  });
  it('counter appears near the limit', () => {
    expect(charactersLeft('hello')).toBeNull();
    expect(charactersLeft('x'.repeat(1900))).toBe(100);
  });
  it('maps the database errors to plain words', () => {
    expect(friendlyMessageError({ code: 'P0001', message: 'You are sending messages too fast. Please wait a minute and try again.' })).toBe(MESSAGE_TOO_FAST_TEXT);
    expect(friendlyMessageError({ code: '23514', message: 'new row violates check constraint "messages_content_length"' })).toBe(MESSAGE_TOO_LONG_TEXT);
    expect(friendlyMessageError({ code: '23514', message: 'violates check constraint "messages_text_not_blank"' })).toBe(MESSAGE_EMPTY_TEXT);
  });
  it('group chat uses the same limits', async () => {
    await expect(sendGroupMessage('u1', 'g1', '   ')).rejects.toThrow(MESSAGE_EMPTY_TEXT);
    await expect(sendGroupMessage('u1', 'g1', 'x'.repeat(2001))).rejects.toThrow(MESSAGE_TOO_LONG_TEXT);
    await sendGroupMessage('u1', 'g1', '  hello ');
    expect(sb.inserts.at(-1)).toMatchObject({ table: 'group_messages', row: { content: 'hello' } });
  });
  it('the numbers match draft 81', () => {
    const sql = read('supabase/drafts/fixes/81_message_limits.sql');
    expect(sql).toContain('char_length(content) <= 2000');
    expect(sql).toContain('v_minute >= 20');
    expect(sql).toContain('v_hour >= 200');
  });
});

describe('3. Report / Block from web chat', () => {
  it('report details carry the chat id and are capped', () => {
    const d = chatReportDetails('m-1', 'rude');
    expect(d.startsWith('[Reported from chat m-1]')).toBe(true);
    expect(chatReportDetails('m-1', 'x'.repeat(5000)).length).toBeLessThanOrEqual(2000);
  });
  it('blocking twice counts as done', () => {
    expect(isAlreadyBlockedError({ code: '23505' })).toBe(true);
    expect(isAlreadyBlockedError({ code: '42501' })).toBe(false);
  });
  it('both web chat screens have a working Report or block control', () => {
    for (const f of ['screens/web/WebMessagesScreen.tsx', 'screens/web/WebChatScreen.tsx']) {
      const src = read(f);
      expect(src).toContain('ReportBlockSheet');
      expect(src).toMatch(/reportUser\(/);
      expect(src).toMatch(/blockUser\(/);
    }
  });
});

describe('7 + 8. swipes, 14-day return and Undo', () => {
  it('likes and passes go through record_swipe', async () => {
    sb.rpcResult.record_swipe = { data: { id: 'c1', action: 'like' }, error: null };
    const r = await recordSwipeAction('u1', 'u2', 'like');
    expect(sb.rpcCalls[0]).toEqual({ fn: 'record_swipe', args: { p_recipient_id: 'u2', p_action: 'like' } });
    expect(r).toMatchObject({ action: 'like' });
    expect(sb.inserts).toHaveLength(0);
  });
  it('falls back to the old insert only when the RPC is not deployed', async () => {
    sb.rpcResult.record_swipe = { data: null, error: { code: 'PGRST202', message: 'not found' } };
    await recordSwipeAction('u1', 'u2', 'pass');
    expect(sb.inserts[0]).toMatchObject({ table: 'interest_cards', row: { sender_id: 'u1', recipient_id: 'u2', action: 'pass' } });
  });
  it('a real server refusal is not hidden by the fallback', async () => {
    sb.rpcResult.record_swipe = { data: null, error: { code: '42501', message: 'blocked' } };
    await expect(recordSwipeAction('u1', 'u2', 'like')).rejects.toMatchObject({ code: '42501' });
    expect(sb.inserts).toHaveLength(0);
  });
  it('undo returns the card and says when there is nothing to undo', async () => {
    sb.rpcResult.undo_last_swipe = { data: { recipient_id: 'u2', action: 'pass' }, error: null };
    await expect(undoLastAction('u1')).resolves.toMatchObject({ recipient_id: 'u2' });
    sb.rpcResult.undo_last_swipe = { data: null, error: null };
    await expect(undoLastAction('u1')).rejects.toThrow('Nothing to undo');
  });
  it('the web deck shows an Undo button', () => {
    const src = read('screens/web/WebRoommatesScreen.tsx');
    expect(src).toContain('const undone = await undoLastAction(user.id);');
    expect(src).toContain('canUndo={!!lastSwipe && !undoing}');
    expect(src).toContain('onUndo={() => { void onUndo(); }}');
    expect(read('components/deck/SharedDeckCard.tsx')).toContain("testIDPrefix + '-undo-btn'");
    expect(src).not.toContain('testID="undo-bar"');
  });
});

describe('10. renter gender preference does not reach hosts', () => {
  it('the host view drops the preference columns', () => {
    for (const c of RENTER_GENDER_PREFERENCE_COLUMNS) {
      expect(PROFILE_HOST_VIEW_COLUMNS).not.toContain(c);
      expect(USER_WITH_PROFILE_HOST_VIEW_SELECT).not.toContain(c);
    }
    expect(PROFILE_HOST_VIEW_COLUMNS.length).toBe(PROFILE_PUBLIC_COLUMNS.length - RENTER_GENDER_PREFERENCE_COLUMNS.filter((c) => (PROFILE_PUBLIC_COLUMNS as readonly string[]).includes(c)).length);
  });
  it('host screens use the host view', () => {
    // Dec 24 2026: host browse uses the stricter host-safe list (no gender, age, occupation, what_i_do, zodiac).
    expect(read('screens/web/host/WebHostBrowseRentersScreen.tsx')).toContain('<HostRoommatesDeckD3');
    const deck = read('components/host/HostRoommatesDeckD3.tsx');
    const select = deck.slice(deck.indexOf('const HOST_DECK_SELECT'), deck.indexOf('interface HostListingOption'));
    expect(select).toContain('profile:profiles(');
    expect(select).not.toMatch(/\b(age|birthday|occupation|what_i_do|zodiac_sign|gender)\b/);
    // Dec 25 2026 (Pass 14 polish): agent/company renter queries use the stricter host-safe profile list (also drops zodiac columns).
    expect(read('services/agentMatchmakerService.ts')).toContain('PROFILE_HOST_SAFE_SELECT');
  });
});

describe('11. groups', () => {
  it('in-app invites use invite_to_group', async () => {
    await sendGroupInvite('u1', 'g1', 'u2');
    expect(sb.rpcCalls[0]).toEqual({ fn: 'invite_to_group', args: { p_group_id: 'g1', p_invitee_id: 'u2' } });
    expect(sb.inserts).toHaveLength(0);
  });
  it('host answers inquiries through respond_to_inquiry', async () => {
    await acceptInquiry('g1', 'h1');
    await declineInquiry('g1', 'h1');
    expect(sb.rpcCalls.map((c) => c.args.p_accept)).toEqual([true, false]);
    expect(sb.rpcCalls.every((c) => c.fn === 'respond_to_inquiry')).toBe(true);
  });
  it('AI group screens no longer write a column that does not exist', () => {
    expect(read('components/AIGroupSuggestionCard.tsx')).not.toContain('invited_user_id');
    expect(read('screens/shared/AIGroupInviteScreen.tsx')).not.toContain('invited_user_id');
  });
});

describe('15. AI functions sort by live boosts, not the missing is_featured column', () => {
  for (const f of ['supabase/functions/ai-assistant/index.ts', 'supabase/functions/ai-match-assistant/index.ts']) {
    it(f, () => {
      const src = read(f);
      expect(src).not.toMatch(/\.order\('is_featured'/);
      expect(src).not.toMatch(/select\('[^']*\bis_featured\b/);
      expect(src).not.toMatch(/select\('[^']*\btype,/);
      expect(src).toContain('boostedFirst(data, 5)');
    });
  }
});

describe('migration drafts ship with rollbacks and always-aborting tests', () => {
  const names = ['80_swipe_record_and_undo', '81_message_limits', '82_report_block_guards', '83_storage_chat_scope', '84_account_purge',
    '85_listings_restore_on_recover', '86_host_type_default', '87_groups_guards', '88_host_free_boosts_and_cap'];
  for (const n of names) {
    it(n, () => {
      const dir = 'supabase/drafts/fixes/';
      expect(read(`${dir}${n}.sql`)).toMatch(/BEGIN;[\s\S]*COMMIT;/);
      expect(read(`${dir}${n}.rollback.sql`)).toMatch(/BEGIN;[\s\S]*COMMIT;/);
      const t = read(`${dir}${n}.test_always_aborts.sql`);
      expect(t).toContain(`\\i ${n}.sql`);
      expect(t).toContain(`\\i ${n}.rollback.sql`);
      expect(t).toMatch(/RAISE EXCEPTION/);
    });
  }
  it('the purge function is dry-run unless armed twice', () => {
    const src = read('supabase/functions/purge-deleted-accounts/index.ts');
    expect(src).toContain("body.dryRun === false && Deno.env.get('PURGE_ENABLED') === 'true'");
  });
});

// Live check Dec 7 2026: /profile/boost crashed ("isSuperInterestLive is not a function") because the screen imported it
// from the wrong module. Every named import in the screen must exist in the module it is imported from.
describe('WebProfileBoostScreen imports resolve', () => {
  it('each named service import is exported by that service', async () => {
    const fs = await import('fs');
    const path = await import('path');
    const root = path.resolve(__dirname, '..');
    const src = fs.readFileSync(path.join(root, 'screens/web/WebProfileBoostScreen.tsx'), 'utf8');
    const re = /import\s*\{([^}]+)\}\s*from\s*'\.\.\/\.\.\/services\/([^']+)'/g;
    let m: RegExpExecArray | null; let checked = 0;
    while ((m = re.exec(src))) {
      const mod = fs.readFileSync(path.join(root, 'services', `${m[2]}.ts`), 'utf8');
      for (const raw of m[1].split(',')) {
        const name = raw.trim().replace(/^type\s+/, '');
        if (!name) continue;
        expect(mod, `${name} from services/${m[2]}`).toMatch(new RegExp(`export\\s+(async\\s+)?(function|const|type|interface)\\s+${name}\\b`));
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(5);
  });
});
