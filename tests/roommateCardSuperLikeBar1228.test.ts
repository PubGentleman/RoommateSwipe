import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { cleanlinessWord, noiseWord, isRedundantLookingFor } from '../utils/roommateCardLabels';

const read = (p: string) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');

describe('CTO-209 roommate card polish: 4-button Super Like bar', () => {
  it('web swipe deck renders Undo, Pass, Super Like, Connect in that order', () => {
    const deck = read('components/RoommateSwipeDeck.tsx');
    const bar = deck.slice(deck.indexOf('testID="roommate-swipe-actions"'));
    const order = ['roommate-swipe-undo', 'roommate-swipe-pass', 'roommate-swipe-superlike', 'roommate-swipe-connect'].map((id) => bar.indexOf('testID="' + id + '"'));
    for (const i of order) expect(i).toBeGreaterThan(-1);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(bar).toContain("'star'");
    expect(bar).toContain('Super');
    expect(deck).toContain('onSuperLike?: (card: T) => void;');
  });

  it('web Roommates wires Super message to the composer without dismissing the card', () => {
    const web = read('screens/web/WebRoommatesScreen.tsx');
    expect(web).toContain("import { SuperMessageComposerModal } from '../../components/superMessage/SuperMessageComposerModal';");
    expect(web).toContain('<SuperMessageComposerModal');
    expect(web).toContain('visible={Boolean(superTarget)}');
    expect(web).toContain('recipientUserId={superTarget?.id ?? null}');
    expect(web).toContain("onSuperLike={(c) => { if (!guardProfileGate('super_interest')) return; void onSuperLike(c); }}");
  });

  it('web swipe cards drop the duplicate Pass / Interested footer, List view keeps it', () => {
    const web = read('screens/web/WebRoommatesScreen.tsx');
    expect(web).toContain("renderCard={(c) => renderRoommateCard(c, '100%', true)}");
    expect(web).toContain('{inSwipeDeck ? null : (');
    expect(web).toContain('>Pass<');
    expect(web).toContain('Interested ✓');
  });

  it('native iOS / Android Roommates has one 4-button bar (Undo, Pass, Super Like, Connect) and no Save button', () => {
    const native = read('screens/renter/RoommatesScreen.tsx');
    expect(native.split('testID="native-roommate-actions"').length - 1).toBe(1);
    const bar = native.slice(native.indexOf('testID="native-roommate-actions"'), native.indexOf('<MatchCelebrationModal'));
    const order = ['native-roommate-undo', 'native-roommate-pass', 'native-roommate-superlike', 'native-roommate-connect'].map((id) => bar.indexOf('testID="' + id + '"'));
    for (const i of order) expect(i).toBeGreaterThan(-1);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(bar).toContain('onPress={handleSuperInterest}');
    expect(native).not.toContain('native-roommate-save');
    expect(bar).not.toContain('handleMessageClick');
  });

  it('removes the inline Question of the Day card above the Roommates deck on web and native', () => {
    expect(read('screens/web/WebRoommatesScreen.tsx')).not.toContain('DailyQuestionCard');
    expect(read('screens/renter/RoommatesScreen.tsx')).not.toContain('DailyQuestionCard');
    // Progressive pop-ups still ask matching questions while swiping.
    expect(read('screens/web/WebRoommatesScreen.tsx')).toContain('<QuickMatchQuestionPrompt surface="roommates" />');
    expect(read('screens/renter/RoommatesScreen.tsx')).toContain('<QuickMatchQuestionPrompt surface="roommates" />');
  });
});

describe('CTO-209 roommate card polish: human-friendly labels', () => {
  it('maps cleanliness numbers to plain words', () => {
    expect(cleanlinessWord(5)).toBe('Very tidy');
    expect(cleanlinessWord(4)).toBe('Tidy');
    expect(cleanlinessWord(3)).toBe('Moderate');
    expect(cleanlinessWord(2)).toBe('Relaxed');
    expect(cleanlinessWord('4')).toBe('Tidy');
    expect(cleanlinessWord('very_tidy')).toBe('Very tidy');
    expect(cleanlinessWord(null)).toBeNull();
    expect(cleanlinessWord('')).toBeNull();
  });

  it('maps noise tolerance numbers to plain words', () => {
    expect(noiseWord(1)).toBe('Quiet');
    expect(noiseWord(2)).toBe('Quiet');
    expect(noiseWord(3)).toBe('Moderate');
    expect(noiseWord(5)).toBe('Lively');
    expect(noiseWord('quiet')).toBe('Quiet');
    expect(noiseWord(undefined)).toBeNull();
  });

  it('web and native cards use the word helpers instead of "Cleanliness: N" / "Noise: N"', () => {
    const web = read('screens/web/WebRoommatesScreen.tsx');
    expect(web).not.toContain("add('Cleanliness'");
    expect(web).not.toContain("add('Noise'");
    expect(web).toContain('cleanlinessWord(pr.cleanliness)');
    expect(web).toContain('noiseWord(pr.noise_tolerance)');
    const native = read('screens/renter/RoommatesScreen.tsx');
    expect(native).not.toContain("add('Cleanliness'");
    expect(native).toContain('cleanlinessWord(pd.cleanliness');
  });

  it('drops "Looking for: roommate" when the ROOMMATE badge is on the photo, and the repeated neighborhood line', () => {
    expect(isRedundantLookingFor('roommate')).toBe(true);
    expect(isRedundantLookingFor('Roommates')).toBe(true);
    expect(isRedundantLookingFor('a roommate')).toBe(true);
    expect(isRedundantLookingFor('Someone tidy who cooks')).toBe(false);
    const web = read('screens/web/WebRoommatesScreen.tsx');
    expect(web).toContain('!isRedundantLookingFor(c.lookingFor)');
    expect(web).toContain('<ListingTypeTag label="ROOMMATE" variant="photoDark" />');
    expect(web).not.toContain('s.cardHoodLine} numberOfLines');
  });

  it('keeps the match % pill inside the photo container, bottom-left', () => {
    const web = read('screens/web/WebRoommatesScreen.tsx');
    const pill = web.indexOf("testID={'roommate-match-' + c.id}");
    const close = web.indexOf('</CardPhotoCarousel>', pill);
    expect(pill).toBeGreaterThan(-1);
    expect(close).toBeGreaterThan(pill);
    expect(web).toMatch(/cardPhotoMatch: \{ position: 'absolute' as any, left: 12, bottom: 12/);
  });

  it('standing rules stay intact', () => {
    expect(read('constants/betaConfig.ts')).toMatch(/BETA_MODE = true/);
    expect(read('constants/renterPaywall.ts')).toContain("process.env.EXPO_PUBLIC_RENTER_PAYWALL_ENABLED === 'true'");
  });
});
