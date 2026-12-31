import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { chatMenuActions } from '../services/chatHeaderActions';
import { friendlyMessageError } from '../utils/messageLimits';

const read = (f: string) => readFileSync(join(__dirname, '..', f), 'utf8');

describe('CTO-63 chat cleanup logic', () => {
  it('draft migration allows super_message threads and is not marked applied', () => {
    const sql = read('supabase/migrations/20261229230000_chat_cleanup_super_message_rules.sql');
    expect(sql).toContain("m.match_type in ('mutual', 'super_interest', 'support', 'super_message')");
    expect(sql).toContain('DRAFT, NOT APPLIED');
    expect(sql).toContain('create or replace function public.leave_inquiry');
    expect(sql).toContain('create or replace function public.my_unread_message_count');
    expect(sql).toContain('trg_agent_cold_outbound');
    expect(read('supabase/migrations/rollbacks/20261229230000_chat_cleanup_super_message_rules.rollback.sql')).toContain('drop function if exists public.leave_inquiry');
  });

  it('free agent client lock allows a reply once the other side wrote', () => {
    const s = read('services/messageService.ts');
    expect(s).toContain('otherSideHasWritten');
    expect(s).toContain('await otherSideHasWritten(userId, conversationId)');
  });

  it('maps the agent cold-outbound server error', () => {
    expect(friendlyMessageError({ hint: 'agent_cold_outbound', message: 'x' })).toContain('reply once they message you');
  });

  it('read receipts are free on web 1:1 chats', () => {
    const src = read('components/renterPaywall/WebReadReceipt.tsx');
    expect(src).toContain('return !isGroup && !loading;');
    expect(read('screens/web/WebMessagesScreen.tsx')).toContain('<SharedThreadReceiptText');
    expect(read('screens/web/agent/WebAgentChatScreen.tsx')).toContain('<SharedThreadReceiptText');
    expect(read('screens/web/company/WebCompanyMessagesScreen.tsx')).toContain('<SharedThreadReceiptText');
  });

  it('web threads track typing with the native presence channel', () => {
    for (const f of ['screens/web/WebMessagesScreen.tsx', 'screens/web/WebChatScreen.tsx', 'screens/web/agent/WebAgentChatScreen.tsx', 'screens/web/company/WebCompanyMessagesScreen.tsx']) {
      expect(read(f)).toContain('useConversationTyping');
    }
    expect(read('hooks/useConversationTyping.ts')).toContain('joinConversationTyping');
  });

  it('mobile web Messages tab exposes the unread count', () => {
    const s = read('components/web/SidebarPanel.tsx');
    expect(s).toContain('useUnreadMessageBadge');
    expect(s).toContain('marketplace-messages-badge');
    expect(s).toContain('host-messages-badge');
    expect(read('services/messageService.ts')).toContain("supabase.rpc('my_unread_message_count')");
  });

  it('Leave Inquiry calls leave_inquiry instead of only going back', () => {
    const s = read('screens/shared/ChatScreen.tsx');
    expect(s).toContain('await leaveInquiry(inquiryId)');
    expect(read('services/groupService.ts')).toContain("supabase.rpc('leave_inquiry'");
  });

  it('header menu data includes media, report, block and leave', () => {
    expect(chatMenuActions('direct', true)).toEqual(['media', 'report', 'block']);
    expect(chatMenuActions('inquiry', true)).toEqual(['media', 'report', 'block', 'leave_inquiry']);
    expect(chatMenuActions('group', false)).toEqual(['media', 'report', 'leave_group']);
    const s = read('services/chatHeaderActions.ts');
    expect(s).toContain('reportUser');
    expect(s).toContain('reportGroup');
    expect(s).toContain('identity_verified');
  });
  it('keeps unfinished header and typing UI hidden', () => {
    const screens = ['screens/web/WebMessagesScreen.tsx', 'screens/web/WebChatScreen.tsx', 'screens/web/agent/WebAgentChatScreen.tsx', 'screens/web/company/WebCompanyMessagesScreen.tsx', 'screens/shared/ChatScreen.tsx'];
    for (const f of screens) {
      expect(read(f)).not.toContain('useChatHeader');
      expect(read(f)).not.toContain('chatHeaderActions');
    }
    // Phase B shows the spec typing row.
    expect(read('screens/web/WebMessagesScreen.tsx')).toContain('<SharedThreadTyping');
  });
  it('calls the mobile badge hook before the sidebar can return early', () => {
    const s = read('components/web/SidebarPanel.tsx');
    const frame = s.slice(s.indexOf('export function SidebarFrame'));
    expect(frame.indexOf('useUnreadMessageBadge(user?.id)')).toBeGreaterThan(-1);
    expect(frame.indexOf('useUnreadMessageBadge(user?.id)')).toBeLessThan(frame.indexOf("if (mode === 'hidden'"));
  });
});
