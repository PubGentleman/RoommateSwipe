import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { formatGroupInvitePreview } from '../utils/groupInvite';

const read = (p: string) => fs.readFileSync(path.resolve(__dirname, '..', p), 'utf8');

describe('Pass 8b QA Fixes (Dec 23, 2026)', () => {
  it('1. WebVerificationScreen omits instagram_verified from client upserts and resets it via DB trigger migration', () => {
    const src = read('screens/web/WebVerificationScreen.tsx');
    expect(src).toContain(".upsert({ user_id: user.id, instagram_handle: null }, { onConflict: 'user_id' })");
    expect(src).toContain(".upsert({ user_id: user.id, instagram_handle: handle }, { onConflict: 'user_id' })");
    expect(src).not.toMatch(/\.upsert\([^)]*instagram_verified/);

    const mig = read('supabase/migrations/20261223180514_reset_instagram_verified_on_handle_change.sql');
    expect(mig).toContain('CREATE OR REPLACE FUNCTION public.reset_instagram_verified_on_handle_change()');
    expect(mig).toContain('SECURITY DEFINER');
    expect(mig).toContain('SET search_path = public, pg_temp');
    expect(mig).toContain('NEW.instagram_verified := false;');
    expect(mig).toContain('REVOKE EXECUTE ON FUNCTION public.reset_instagram_verified_on_handle_change() FROM PUBLIC, anon, authenticated;');
    expect(mig).toContain('BEFORE UPDATE OF instagram_handle ON public.profiles');
  });

  it('2. formatGroupInvitePreview rewrites outgoing group invite previews for sender only', () => {
    expect(
      formatGroupInvitePreview('Invited you to join "Williamsburg Crew"', 'u1', 'u1', 'group_invite'),
    ).toBe('You sent an invite to join "Williamsburg Crew"');
    expect(
      formatGroupInvitePreview('Invited you to join "Williamsburg Crew"', 'u1', 'u2', 'group_invite'),
    ).toBe('Invited you to join "Williamsburg Crew"');
    expect(
      formatGroupInvitePreview('Custom invite text', 'u1', 'u1', 'group_invite'),
    ).toBe('You sent a group invite');
    expect(
      formatGroupInvitePreview('Hey, want to tour Saturday?', 'u1', 'u1', 'text'),
    ).toBe('Hey, want to tour Saturday?');
    expect(
      formatGroupInvitePreview('Invited you to join "Sunset Loft"', 'u1', 'u1', null),
    ).toBe('You sent an invite to join "Sunset Loft"');
    // Idempotent when called in both getConversations and WebMessagesScreen render
    expect(
      formatGroupInvitePreview('You sent an invite to join "Sunset Loft"', 'u1', 'u1', 'group_invite'),
    ).toBe('You sent an invite to join "Sunset Loft"');
    expect(formatGroupInvitePreview(null, 'u1', 'u1', 'group_invite')).toBeNull();

    const ms = read('services/messageService.ts');
    expect(ms).toContain("select('id, content, created_at, sender_id, match_id, message_type')");
    expect(ms).toContain('formatGroupInvitePreview(lastMsg?.content || null, lastMsg?.sender_id, userId, lastMsg?.message_type)');

    const wm = read('screens/web/WebMessagesScreen.tsx');
    expect(wm).toContain('formatGroupInvitePreview(c.lastMessage, c.lastMessageSenderId, user?.id, c.lastMessageType)');
  });

  it('3. AuthContext & RootNavigator wait for hydration before swapping navigators on cold deep links', () => {
    const ac = read('contexts/AuthContext.tsx');
    // Dec 24 2026: the cached-user load now also carries the sign-out epoch (race guard); the hydration wait is unchanged.
    expect(ac).toContain('const hasCachedUser = await loadUserFromStorage({ expectedUserId: session.user.id, deferLoading: true, epoch });');
    expect(ac).toContain('if (!hasCachedUser) {');
    expect(ac).toContain('await loadUserFromSupabase(session, epoch);');

    const rn = read('navigation/RootNavigator.tsx');
    expect(rn).toContain('const awaitingRenterIntentCheck = !!user');
    expect(rn).toContain('if (isLoading || !onboardingChecked || awaitingRenterIntentCheck) {');
  });

  it('4. WebOpenGroupsScreen (/groups/open) prompts on declined invites before joining', () => {
    const og = read('screens/web/WebOpenGroupsScreen.tsx');
    expect(og).toContain('listMyDeclinedInviteGroupIds(user.id)');
    expect(og).toContain('if (declinedGroupIds.has(g.id))');
    expect(og).toContain('confirmAction(');
  });
});
