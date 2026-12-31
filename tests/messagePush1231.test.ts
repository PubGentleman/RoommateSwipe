import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  collapseKey, groupConversationId, messagePreview, messagePushBody, messagesPrefEnabled, PREVIEW_MAX,
} from '../supabase/functions/_shared/messagePushLogic';

const read = (p: string) => readFileSync(p, 'utf8');

describe('CTO-248 message push text', () => {
  it('body is "{First name}: {preview}"', () => {
    expect(messagePushBody('Maya', 'Hey, is the room still open?', 'text')).toBe('Maya: Hey, is the room still open?');
  });
  it('preview is cut to about 80 characters', () => {
    const long = 'a'.repeat(200);
    const p = messagePreview(long, 'text');
    expect(Array.from(p).length).toBeLessThanOrEqual(PREVIEW_MAX);
    expect(p.endsWith('\u2026')).toBe(true);
  });
  it('collapses whitespace and labels non-text messages', () => {
    expect(messagePreview('hi\n\n  there', 'text')).toBe('hi there');
    expect(messagePreview('', 'image')).toBe('Sent a photo');
    expect(messagePreview('x', 'voice')).toBe('Sent a voice message');
    expect(messagePreview('', 'text')).toBe('Sent a message');
  });
  it('messages preference: off only when explicitly false', () => {
    expect(messagesPrefEnabled({})).toBe(true);
    expect(messagesPrefEnabled(null)).toBe(true);
    expect(messagesPrefEnabled({ messages: true })).toBe(true);
    expect(messagesPrefEnabled({ messages: false })).toBe(false);
  });
  it('collapse keys differ per conversation and kind', () => {
    expect(collapseKey('match', 'abc')).toBe('msg-abc');
    expect(collapseKey('group', 'abc')).toBe('grp-abc');
  });
  it('group tap target: roommate group vs listing inquiry group', () => {
    expect(groupConversationId({ type: 'roommate' }, 'g1')).toBe('group-g1');
    expect(groupConversationId({ listing_id: 'l1' }, 'g1')).toBe('inquiry_g1');
    expect(groupConversationId({ host_id: 'h1' }, 'g1')).toBe('inquiry_g1');
  });
});

describe('CTO-248 wiring', () => {
  const fn = read('supabase/functions/send-push-notification/index.ts');
  const mig = read('supabase/migrations/20261231270000_message_push_triggers.sql');
  it('webhook branch accepts the DB hook secret and still rejects others', () => {
    expect(fn).toContain("admin.rpc('message_push_hook_secret_matches'");
    expect(fn).toContain("if (!hookOk) return json({ error: 'Unauthorized' }, 401);");
  });
  it('message pushes go through the claim RPC (sender, blocks, prefs, mute, throttle)', () => {
    expect(fn).toContain("admin.rpc('message_push_claim_recipients'");
    expect(fn).toContain("type: 'new_message', matchId, senderId");
    expect(fn).toContain("type: 'new_group_message'");
  });
  it('migration never blocks the insert and stores no secret in plain text', () => {
    expect(mig).toContain('exception when others then');
    expect(mig).toContain('after insert on public.messages');
    expect(mig).toContain('after insert on public.group_messages');
    expect(mig).toContain('net.http_post');
    expect(mig).not.toMatch(/eyJ[A-Za-z0-9_-]{20,}/);
    expect(mig).toContain("vault.decrypted_secrets");
  });
  it('claim RPC excludes the sender, blocks, muted members and throttles to 60 s', () => {
    expect(mig).toContain('x <> p_sender');
    expect(mig).toContain('public.blocked_users');
    expect(mig).toContain("coalesce(gm.muted, false) = false");
    expect(mig).toContain("interval '60 seconds'");
    expect(mig).toContain("notification_preferences ->> 'messages' = 'false'");
  });
  it('App.tsx opens the right group chat from a push tap', () => {
    const app = read('App.tsx');
    expect(app).toContain("data?.type === 'new_message' && data?.matchId");
    expect(app).toContain("data?.type === 'new_group_message' && data?.groupId");
    expect(app).toContain('data.conversationId');
  });
});
