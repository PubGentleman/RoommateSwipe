import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'fs';
import { join } from 'path';
import { detectOffPlatformRisk, offPlatformReasons } from '../utils/offPlatformCheck';
import { chatRowTag, badgeText } from '../utils/chatRowTag';

const read = (f: string) => readFileSync(join(__dirname, '..', f), 'utf8');
const chat = () => read('screens/shared/ChatScreen.tsx');

describe('Chat Tier A (CTO-63, Wave 1)', () => {
  it('no ads or ad credits anywhere', () => {
    expect(existsSync(join(__dirname, '..', 'components/AdBanner.tsx'))).toBe(false);
    expect(chat()).not.toContain('AdBanner');
    expect(read('screens/renter/GroupsScreen.tsx')).not.toContain('AdBanner');
    const auth = read('contexts/AuthContext.tsx');
    expect(auth).not.toMatch(/watchAdForCredit|getAdCredits|useAdCredit|adCredits/);
    expect(read('types/models.ts')).not.toContain('adCredits');
  });

  it('no renter upgrade nags in the thread', () => {
    const s = chat();
    expect(s).not.toContain('SmartUpgradePrompt');
    expect(s).not.toContain('messages today');
    expect(s).not.toContain('Upgrade for read receipts');
    expect(s).not.toContain("setPaywallFeature('Voice Messages')");
    expect(s).not.toContain('Renters can buy optional upgrades');
    expect(s).not.toContain('Upgrade for More');
    expect(s).not.toContain("requiredTier: 'gold'");
    // Paid renter plans (renter-plans-1214): read receipts are Elite only while RENTER_PAYWALL_ENABLED is ON; eliteLocked() is false while OFF.
    expect(s).toContain("const showReadReceipt = isOwnMessage && !renterAccess.eliteLocked('read_receipts');");
  });

  it('one coral Pi entry in the header (bare cpu icon removed; coral since Dec 29 2026)', () => {
    const s = chat();
    expect(s).not.toContain('accessibilityLabel="Ask AI about this person"');
    expect((s.match(/<AIFloatingButton /g) || []).length).toBe(1);
    expect(read('components/AIFloatingButton.tsx')).toContain("'#FFE9E6'");
    expect(read('components/AIFloatingButton.tsx')).not.toContain("'#FFB000'");
  });

  it('safety reminder is in native threads, once per conversation, 14px', () => {
    const s = chat();
    expect(s).toContain('useSafeChatBanner(conversationId)');
    expect(s).not.toContain('<SafeChatReminder onDismiss={safeChat.dismiss} />'); // Batch 4: thread has zero safe/safety labels
    expect(read('components/SafeChatReminder.tsx')).toContain('fontSize: 14');
  });

  it('scam check is on-device: no Anthropic analyze-chat-intent call from the app', () => {
    expect(chat()).not.toContain("functions.invoke('analyze-chat-intent'");
    expect(detectOffPlatformRisk(['hey!', 'can you zelle me the deposit before you see it?']).risky).toBe(true);
    expect(offPlatformReasons('text me at 917-555-0101')).toContain('contact_info');
    expect(offPlatformReasons("I'm out of the country, I'll mail the keys")).toContain('out_of_town');
    expect(offPlatformReasons('Send the holding fee first')).toContain('deposit_pressure');
    expect(detectOffPlatformRisk(['Hi, is the room still open?', 'Could I see it Saturday?']).risky).toBe(false);
  });

  it('only cold outbound is locked; replies always go through', () => {
    expect(chat()).toContain('const messagingLocked = !hasMessagingAccess && !isConvUnlocked && !otherPartyHasWritten;');
  });

  it('one inbox with row tags; badge is real unread messages', () => {
    const m = read('screens/shared/MessagesScreen.tsx');
    expect(m).not.toContain('FILTER_TABS.map');
    expect(m).toContain('chatRowTag(item as any, isHostMode)');   // fixes-1215b: hosts see "Renter"
    expect(chatRowTag({ id: 'inquiry_1' })).toBe('Host');
    expect(chatRowTag({ id: 'group-9' })).toBe('Group');
    expect(chatRowTag({ id: 'm1', participant: { role: 'renter' } })).toBe('Roommate');
    expect(chatRowTag({ id: 'm2', participant: { role: 'host' } })).toBe('Host');
    expect(badgeText(0)).toBe('');
    expect(badgeText(120)).toBe('99+');
    expect(read('navigation/RenterTabNavigator.tsx')).toContain('unreadMessageCount');
    expect(read('services/messageService.ts')).toContain('export async function getUnreadMessageCount');
  });
});
