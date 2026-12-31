import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { cleanlinessWord, noiseWord, isRedundantLookingFor } from '../utils/roommateCardLabels';

const read = (p: string) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');

describe('CTO-209 roommate card polish: 4-button Super Like bar', () => {
  it('web swipe deck renders Undo, Pass, Super Like, Connect in that order', () => {
    const deck = read('components/RoommateSwipeDeck.tsx');
    const bar = deck.slice(deck.indexOf('<DeckActionRow'));
    expect(bar).toContain('rowTestID="roommate-swipe-actions"');
    const shared = read('components/deck/SharedDeckCard.tsx');
    const order = ['pass', 'undo', 'super', 'like'].map((id) => shared.indexOf("testIDPrefix + '-" + id + "-btn'"));
    for (const i of order) expect(i).toBeGreaterThan(-1);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(shared).toContain('name="star"');
    expect(shared).toContain('Super');
    expect(deck).toContain('onSuperLike?: (card: T) => void;');
  });

  it('web Roommates wires Super message to the composer without dismissing the card', () => {
    const web = read('screens/web/WebRoommatesScreen.tsx');
    expect(web).toContain("import { SuperMessageComposerModal } from '../../components/superMessage/SuperMessageComposerModal';");
    expect(web).toContain('<SuperMessageComposerModal');
    expect(web).toContain('visible={Boolean(superTarget)}');
    expect(web).toContain('recipientUserId={superTarget?.id ?? null}');
    expect(web).toContain("onSuperLike={monFlags.superMessageEnabled ? (c) => { if (!guardProfileGate('super_interest')) return; void onSuperLike(c); } : undefined}");
  });

  it('web Roommates renders only shared deck cards without a duplicate Pass / Interested footer', () => {
    const web = read('screens/web/WebRoommatesScreen.tsx');
    expect(web).toContain('renderCard={(c) => renderRoommateCard(c)}');
    expect(web).toContain('<SharedRoommateCard');
    expect(web).not.toContain('Interested ✓');
  });

  it('native iOS / Android Roommates has one 4-button bar (Undo, Pass, Super Like, Connect) and no Save button', () => {
    const native = read('screens/renter/RoommatesScreen.tsx');
    expect(native.split('rowTestID="native-roommate-actions"').length - 1).toBe(1);
    const bar = native.slice(native.indexOf('rowTestID="native-roommate-actions"'), native.indexOf('<MatchCelebrationModal'));
    expect(bar).toContain('onPass=');
    expect(bar).toContain('onUndo=');
    expect(bar).toContain('onSuper=');
    expect(bar).toContain('onLike=');
    expect(bar).toContain('handleSuperInterest()');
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

  it('drops redundant looking-for text, and the shared card does not repeat the neighborhood line', () => {
    expect(isRedundantLookingFor('roommate')).toBe(true);
    expect(isRedundantLookingFor('Roommates')).toBe(true);
    expect(isRedundantLookingFor('a roommate')).toBe(true);
    expect(isRedundantLookingFor('Someone tidy who cooks')).toBe(false);
    const web = read('screens/web/WebRoommatesScreen.tsx');
    expect(web).toContain('<SharedRoommateCard');
    expect(web).toContain('location={c.neighborhood}');
    expect(web).not.toContain('s.cardHoodLine} numberOfLines');
    expect(web).not.toContain('c.lookingFor');
  });

  it('keeps the match % pill inside the shared card photo container', () => {
    const web = read('screens/web/WebRoommatesScreen.tsx');
    expect(web).toContain('match={c.match > 0 && c.matchKnown ? c.match : null}');
    const shared = read('components/deck/UnifiedCards.tsx');
    const card = shared.slice(shared.indexOf('export function RoommateCard('), shared.indexOf('export function GroupCard('));
    const photo = card.indexOf("testID={p.testID + '-photo'}");
    const pill = card.indexOf('<Top match={p.match} matchLabel={p.matchLabel} idChecked={p.idChecked} />');
    expect(photo).toBeGreaterThan(-1);
    expect(pill).toBeGreaterThan(photo);
    const details = card.indexOf('<CardDetails', photo);
    expect(card.slice(photo, details)).toContain('<Top match={p.match} matchLabel={p.matchLabel} idChecked={p.idChecked} />');
    expect(shared).toContain("Math.round(Number(match)) + '% match'");
  });

  it('standing rules stay intact', () => {
    expect(read('constants/betaConfig.ts')).toMatch(/BETA_MODE = true/);
    expect(read('constants/renterPaywall.ts')).toContain("process.env.EXPO_PUBLIC_RENTER_PAYWALL_ENABLED === 'true'");
  });
});
