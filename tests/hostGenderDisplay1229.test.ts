
import { describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

vi.mock('../lib/supabase', () => ({ supabase: {} }));
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ user: null }) }));
vi.mock('react-native', () => ({ Text: 'Text', View: 'View', Platform: { OS: 'web' } }));
vi.mock('@expo/vector-icons', () => ({ Feather: 'Feather' }));

import { hostRenterGenderText } from '../components/HostRenterGender';
import { selectSingleGenderPrefChip, decodeGenderPrefToChips } from '../constants/sharedLivingGenderPref';
import { GENDER_FIELD, GENDER_PRIVACY_LINE } from '../constants/genderFieldCopy';

const read = (p: string) => fs.readFileSync(path.resolve(p), 'utf8');

describe('single-select shared-living preference', () => {
  it('each choice replaces the previous one and Open to anyone resets it', () => {
    expect(selectSingleGenderPrefChip('woman')).toBe('female_only');
    expect(selectSingleGenderPrefChip('man')).toBe('male_only');
    expect(selectSingleGenderPrefChip('nonbinary')).toBe('nonbinary_only');
    expect(selectSingleGenderPrefChip('any')).toBe('any');
    expect(decodeGenderPrefToChips(selectSingleGenderPrefChip('man'), true)).toHaveLength(1);
    const control = read('components/SharedLivingGenderPrefControl.tsx');
    expect(control.match(/selectSingleGenderPrefChip\(key, nonbinaryEnabled\)/g)).toHaveLength(2);
    expect(control.match(/accessibilityRole="radio"/g)).toHaveLength(2);
    expect(control).toContain('accessibilityRole="checkbox"');
  });
});

describe('host gender display', () => {
  it('shows only an explicit renter value and shows nothing when blank', () => {
    expect(hostRenterGenderText('woman')).toBe('Gender: Woman · self-reported');
    expect(hostRenterGenderText('male')).toBe('Gender: Man · self-reported');
    expect(hostRenterGenderText('nonbinary')).toBe('Gender: Nonbinary · self-reported');
    for (const v of [null, undefined, '', '   ', 'prefer_not_to_say']) expect(hostRenterGenderText(v)).toBeNull();
  });

  it('is present on the host deck, profile, interest lists and chats', () => {
    for (const f of [
      'components/host/HostRoommatesDeckD3.tsx',
      'screens/host/BrowseRentersScreen.tsx',
      'screens/host/RenterProfileDetailScreen.tsx',
      'screens/web/WebRenterProfileDetailScreen.tsx',
      'screens/host/HostInquiriesScreen.tsx',
      'screens/web/WebHostInquiriesScreen.tsx',
      'screens/web/WebInterestedUsersScreen.tsx',
    ]) expect(read(f), f).toMatch(/<HostRenterGender\s/);
    for (const f of ['components/messages/NativeThreadHeader.tsx', 'components/messages/NativeInquiryHeader.tsx', 'screens/web/WebChatScreen.tsx', 'screens/web/WebMessagesScreen.tsx']) {
      expect(read(f), f).toMatch(/<ThreadContextLines/);
    }
    expect(read('screens/shared/ChatScreen.tsx')).toMatch(/<NativeThreadHeader/);
    expect(read('screens/shared/ChatScreen.tsx')).toMatch(/<NativeInquiryHeader/);
    // Spec 09 addendum: gender never appears in inbox rows.
    expect(read('screens/shared/MessagesScreen.tsx')).not.toMatch(/<HostRenterGender\s/);
    expect(read('components/messages/ThreadContextLines.tsx')).toMatch(/<HostRenterGender\s/);
  });

  it('stays out of host ranking and AI components', () => {
    for (const f of [
      'utils/listingMatchScore.ts',
      'utils/recommendationEngine.ts',
      'supabase/functions/pi-host-matchmaker/index.ts',
      'supabase/functions/company-pair-group/index.ts',
      'supabase/functions/agent-pair-group/index.ts',
    ]) expect(read(f), f).not.toMatch(/HostRenterGender|get_visible_user_genders|attachVisibleUserGenders/);
    const deck = read('components/host/HostRoommatesDeckD3.tsx');
    const select = deck.slice(deck.indexOf('const HOST_DECK_SELECT'), deck.indexOf("].join", deck.indexOf('const HOST_DECK_SELECT')));
    expect(select).not.toMatch(/gender/);
  });

  it('keeps the approved helper and privacy wording', () => {
    expect(GENDER_FIELD.help).toBe("Optional. You can skip it, change it or clear it any time. If you add it, other renters and hosts renting a room in a home they live in can see it. If you skip it, people who chose a roommate gender preference won't see you.");
    expect(GENDER_PRIVACY_LINE).toContain('Gender is optional and self-reported, and we do not verify it.');
  });
});
