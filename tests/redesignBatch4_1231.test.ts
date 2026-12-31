import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  shouldShowPiSummaryModal,
  PI_SUMMARY_RESHOW_MS,
} from '../components/pi/PiSummaryConsentModal';
import { extractSharedProfileCard } from '../components/messages/SharedProfileChatCard';
import { formatTourRequestTimeEST } from '../components/messages/ChatTourRequestCard';
import { getPiColors } from '../theme/piTokens';
import { M3 } from '../components/messages/MessagesD3';

const root = process.cwd();
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');

describe('Redesign Batch 4 (Pi, Messages Inbox, Thread, Shared Media)', () => {
  it('Pi uses coral #FF5A4A with #111111 ink and no #FFB000 amber', () => {
    const light = getPiColors('light');
    expect(light.amber).toBe('#FF5A4A');
    expect(light.onAmber).toBe('#111111');
    const modalSrc = read('components/pi/PiSummaryConsentModal.tsx');
    expect(modalSrc).not.toContain('#FFB000');
    expect(modalSrc).toContain('accessibilityLabel="Close"');
    expect(modalSrc).toContain('width: 44');
    expect(modalSrc).toContain('height: 44');
    expect(modalSrc).not.toMatch(/\.from\(['"]user_ai_memory['"]\)/);
    expect(modalSrc).not.toContain('.rpc(');
  });

  it('Pi summary modal 7-day Not now dismissal rule works accurately', () => {
    const now = Date.UTC(2026, 11, 31, 12, 0, 0);
    expect(shouldShowPiSummaryModal(null, null, now)).toBe(true);
    expect(shouldShowPiSummaryModal('allow', null, now)).toBe(false);
    expect(shouldShowPiSummaryModal('deny', null, now)).toBe(false);
    // Dismissed 1 day ago -> hidden
    expect(shouldShowPiSummaryModal(null, now - 86400000, now)).toBe(false);
    // Dismissed 6 days 23 hours ago -> hidden
    expect(shouldShowPiSummaryModal(null, now - PI_SUMMARY_RESHOW_MS + 3600000, now)).toBe(false);
    // Dismissed exactly 7 days ago -> re-shows
    expect(shouldShowPiSummaryModal(null, now - PI_SUMMARY_RESHOW_MS, now)).toBe(true);
  });

  it('UnreadBadge uses coral #FF5A4A with #111111 ink and outgoing bubbles use #FFF1EF + ink', () => {
    const d3 = read('components/messages/MessagesD3.tsx');
    expect(M3.tint).toBe('#FFF1EF');
    expect(d3).toContain('backgroundColor: M3.coral');
    expect(d3).toContain('color: M3.ink');

    const wm = read('screens/web/WebMessagesScreen.tsx');
    expect(wm).toContain("SharedThreadBubble");
    expect(wm).toContain('color: M3.ink');

    const wc = read('screens/web/WebChatScreen.tsx');
    expect(wc).toContain('backgroundColor: M3.tint');
    expect(wc).toContain('m.read_at || m.created_at');

    const cs = read('screens/shared/ChatScreen.tsx');
    expect(cs).toContain('<SharedThreadBubble mine={isOwnMessage}');
    expect(read('components/messages/SharedThread.tsx')).toContain("bubbleOut: { backgroundColor: '#FFF1EF'");
    expect(read('components/messages/SharedThread.tsx')).toContain("bubbleIn: { backgroundColor: '#FFFFFF'");
    expect(cs).toContain('isRead && msg.readAt ? msg.readAt : msg.timestamp');
  });

  it('SharedProfileChatCard extracts profile and group shares cleanly', () => {
    const prof = extractSharedProfileCard({
      message_type: 'profile_share',
      metadata: {
        userId: 'u-1',
        name: 'Jordan Taylor',
        budget: '$1,400–$1,800',
        neighborhoods: ['Williamsburg', 'Astoria'],
      },
    });
    expect(prof).toEqual({
      kind: 'profile',
      id: 'u-1',
      name: 'Jordan Taylor',
      avatarUrl: null,
      budget: '$1,400–$1,800',
      neighborhoods: 'Williamsburg, Astoria',
      subtitle: null,
    });

    const grp = extractSharedProfileCard({
      metadata: {
        sharedGroup: {
          groupId: 'g-1',
          name: 'Brooklyn 2BR Group',
          budget: '$1,600/mo each',
        },
      },
    });
    expect(grp?.kind).toBe('group');
    expect(grp?.name).toBe('Brooklyn 2BR Group');
    expect(extractSharedProfileCard({ message_type: 'text', metadata: {} })).toBeNull();
  });

  it('ChatTourRequestCard formats EST time cleanly', () => {
    const out = formatTourRequestTimeEST({
      proposed_date: '2027-01-03T19:00:00Z',
    });
    expect(out).toContain('EST');
    expect(out).toContain('2:00 PM');
  });

  it('Shared Media supports Photos, Files, and Links tabs on web and native', () => {
    const sm = read('screens/web/WebSharedMediaScreen.tsx');
    expect(sm).toContain('shared-media-tab-');
    expect(sm).toContain("key: 'photos'");
    expect(sm).toContain("key: 'files'");
    expect(sm).toContain("key: 'links'");
    expect(sm).toContain('No photos shared yet');
    expect(sm).toContain('No files shared yet');
    expect(sm).toContain('No links shared yet');

    const nativeSm = read('screens/shared/ConversationMediaScreen.tsx');
    expect(nativeSm).toContain('WebSharedMediaScreen');
  });

  it('Reuses ReportFailure ("Report not sent") from fix/admin-console-wiring-1231', () => {
    const rf = read('components/ReportFailure.tsx');
    expect(rf).toContain('Report not sent');
    const rbm = read('components/ReportBlockModal.tsx');
    expect(rbm).toContain('ReportFailure');
    const rbs = read('components/ReportBlockSheet.tsx');
    expect(rbs).toContain('ReportFailure');
  });
});
