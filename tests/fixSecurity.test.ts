import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');
const drafts = 'supabase/drafts/fixes/';

describe('fix 02: chat RLS draft', () => {
  const sql = read(drafts + '02_chat_rls_membership.sql');
  it('messages INSERT requires sender = auth.uid() AND match membership via the helper', () => {
    expect(sql).toMatch(/create policy "Match participants can send messages" on public\.messages\s+for insert to authenticated\s+with check \(sender_id = \(select auth\.uid\(\)\) and public\.can_send_in_match\(match_id\)\)/);
    expect(sql).toContain('blocked_users');
  });
  it('guards are service-role safe and block identity columns', () => {
    expect(sql).toContain('if uid is null then return new;');
    expect(sql).toContain('match_id, sender_id and created_at cannot be changed');
    expect(sql).toContain("trg_group_messages_guard_update");
  });
  it('has a rollback that restores the old policy', () => {
    const rb = read(drafts + '02_chat_rls_membership.rollback.sql');
    expect(rb).toContain('drop trigger if exists trg_messages_guard_update');
    expect(rb).toContain('with check (auth.uid() = sender_id)');
  });
  it('only uses columns/tables that exist live (spot check)', () => {
    for (const w of ['matches m', 'blocker_id', 'blocked_id', 'is_group_member', 'is_group_admin', 'read_by', 'reply_to_id', 'edited_at', 'deleted_at']) expect(sql).toContain(w);
  });
});

describe('fix 02: listings SELECT draft', () => {
  const sql = read(drafts + '03_listings_select_policy.sql');
  it('no longer has a USING (true) policy and keeps public active browse', () => {
    expect(sql).not.toMatch(/create policy[^;]*using \(\s*true\s*\)/i);
    expect(sql).toContain('to anon, authenticated');
    expect(sql).toContain('coalesce(is_active, false)');
    expect(sql).toContain('not coalesce(is_rented, false)');
    expect(sql).toContain('not coalesce(is_paused, false)');
  });
  it('lets hosts, agents, inquirers, savers and group members see non-public rows', () => {
    for (const w of ['host_id = auth.uid()', 'assigned_agent_id = auth.uid()', 'm.listing_id = p_listing', 'saved_listings', 'target_listing_id']) expect(sql).toContain(w);
    expect(sql).toContain('s.listing_id = p_listing::text');
  });
  it('rollback restores the previous policies', () => {
    const rb = read(drafts + '03_listings_select_policy.rollback.sql');
    expect(rb).toContain('"Anyone can view active listings"');
    expect(rb).toContain('using (true)');
  });
});

describe('fix 02: verify-selfie and send-push-notification', () => {
  const selfie = read('supabase/functions/verify-selfie/index.ts');
  it('verify-selfie requires auth and never returns match:true', () => {
    expect(selfie).toContain('Missing authorization');
    expect(selfie.replace(/^\s*\/\/.*$/gm, '')).not.toMatch(/match:\s*true/);
    expect(selfie).toContain('410');
    expect(read(drafts + 'functions/verify-selfie/index.ts')).toBe(selfie);
  });
  const push = read('supabase/functions/send-push-notification/index.ts');
  it('push webhook branch requires service key or secret', () => {
    expect(push).toContain('PUSH_WEBHOOK_SECRET');
    // CTO-248: the webhook branch also accepts the DB hook secret (message_push_hook_secret_matches); anything else is 401.
    expect(push).toContain('if (!hookOk) return json({ error: \'Unauthorized\' }, 401);');
    expect(read(drafts + 'functions/send-push-notification/index.ts')).toBe(push);
  });
  it('client push uses server templates and needs a relationship', () => {
    expect(push).toContain('CLIENT_TEMPLATES');
    expect(push).toContain('Notification type not allowed');
    expect(push).toContain("from('interest_cards')");
    expect(push).toContain("from('matches')");
    // client-supplied title/body are never used on the client branch
    const clientBranch = push.slice(push.indexOf('const tpl = CLIENT_TEMPLATES'), push.indexOf('// ---------- webhook branch'));
    expect(clientBranch).not.toContain('payload.title');
    expect(clientBranch).not.toContain('payload.body');
  });
  it('shared push helper no longer filters on the non-existent is_active column', () => {
    const h = read('supabase/functions/_shared/pushNotifications.ts');
    expect(h).not.toContain(".eq('is_active'");
    expect(h).not.toContain('update({ is_active');
  });
});
