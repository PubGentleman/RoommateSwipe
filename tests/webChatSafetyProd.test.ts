/** Web chat safety UI ported onto prod (afcc834b behaviour): dismissible scam banner + Report button, no paid contact gate. */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { SAFE_CHAT_LINES, SAFE_CHAT_TITLE } from '../constants/safeChatCopy';
import { safeChatDismissKey } from '../hooks/useSafeChatBanner';
import { chatReportDetails } from '../utils/chatSafety';

const root = path.resolve(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');

describe('scam reminder wording', () => {
  const text = SAFE_CHAT_LINES.join(' ');
  it('covers money/deposits, meeting in public, verifying the person and listing, no financial info', () => {
    expect(SAFE_CHAT_TITLE).toBe('Stay safe');
    expect(text).toMatch(/Never send money or a deposit before you have seen the place in person/);
    expect(text).toMatch(/Meet in a public place first/);
    expect(text).toMatch(/Verify the person and the listing/);
    expect(text).toMatch(/share financial information/);
  });
});

describe('banner is dismissible per conversation and not a blocker', () => {
  it('distinct storage key per conversation', () => {
    expect(safeChatDismissKey('a')).not.toBe(safeChatDismissKey('b'));
  });
  it('renders an X and no modal', () => {
    const r = strip(read('components/SafeChatReminder.tsx'));
    expect(r).toMatch(/Dismiss safety reminder/);
    expect(r + strip(read('components/WebChatSafety.tsx'))).not.toMatch(/<Modal/);
  });
});

describe('report reuses the existing reports flow', () => {
  it('the sheet calls moderationService.reportUser / blockUser only (no new table, no direct client insert)', () => {
    const s = strip(read('components/WebChatSafety.tsx'));
    expect(s).toMatch(/from '\.\.\/services\/moderationService'/);
    expect(s).toMatch(/reportUser\(user\.id, participantId, reason, chatReportDetails\(/);
    expect(s).toMatch(/blockUser\(user\.id, participantId\)/);
    expect(s).not.toMatch(/supabase|\.from\(|\.insert\(/);
  });
  it('details carry the conversation id so moderators can open the thread', () => {
    expect(chatReportDetails('m-9', 'rude')).toBe('[Reported from chat m-9] rude');
  });
  it('reportUser inserts into reports with reported_type user', () => {
    const s = read('services/moderationService.ts');
    const i = s.indexOf('export async function reportUser');
    expect(s.slice(i, i + 600)).toMatch(/\.from\('reports'\)/);
    expect(s.slice(i, i + 600)).toMatch(/reported_type: 'user'/);
  });
});

describe('every web chat screen shows the banner; report access exists on each', () => {
  const screens = ['screens/web/agent/WebAgentChatScreen.tsx', 'screens/web/company/WebCompanyMessagesScreen.tsx'];
  for (const f of screens) {
    it(`${f} has the safe-chat banner`, () => {
      expect(strip(read(f))).toMatch(/<WebSafeChatBanner conversationId=/);
    });
  }
  for (const f of ['screens/web/WebChatScreen.tsx', 'screens/web/WebMessagesScreen.tsx']) {
    it(f + ' omits the safe-chat banner (Batch 4 thread spec)', () => {
      expect(strip(read(f))).not.toMatch(/<WebSafeChatBanner conversationId=/);
    });
  }
  it('renter web chats keep their existing Report or block button and sheet', () => {
    for (const f of ['screens/web/WebChatScreen.tsx', 'screens/web/WebMessagesScreen.tsx']) {
      const s = read(f);
      expect(s, f).toMatch(/MSG_REPORT|Report/);
      expect(s, f).toMatch(/<ReportBlockSheet/);
    }
  });
  it('agent and company chats get Report and Block in the More options menu', () => {
    for (const f of ['screens/web/agent/WebAgentChatScreen.tsx', 'screens/web/company/WebCompanyMessagesScreen.tsx']) {
      const s = read(f);
      expect(s, f).toMatch(/<ThreadMenu/);
      expect(s, f).toMatch(/MSG_REPORT/);
      expect(s, f).toMatch(/MSG_BLOCK/);
      expect(s, f).toMatch(/<ReportBlockSheet/);
      expect(s, f).not.toMatch(/<WebChatReportButton/);
    }
  });
});

describe('the paid contact-share gate (6cd49299) is not shipped', () => {
  it('no contact-share gate flag, service or upgrade prompt exists in this build', () => {
    for (const f of ['services/contactShareService.ts', 'utils/contactShare.ts', 'components/ContactShareUpgradePrompt.tsx', 'components/ContactGatedText.tsx', 'constants/contactShareCopy.ts'])
      expect(fs.existsSync(path.join(root, f)), f).toBe(false);
    const flags = fs.existsSync(path.join(root, 'constants/noLicenseFlags.ts')) ? read('constants/noLicenseFlags.ts') : '';
    expect(flags).not.toMatch(/CONTACT_SHARE_PAID_GATE_ENABLED/);
  });
});
