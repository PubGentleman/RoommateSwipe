// Compatibility score check, Dec 7 2026: native roommate deck uses the deck's own score.
import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
vi.mock('../utils/errorLogger', () => ({ createErrorHandler: () => () => {}, logError: () => {} }));
vi.mock('../lib/sentry', () => ({}));
import { bestMatchFromDeck } from '../utils/bestMatchToday';

const src = fs.readFileSync(path.resolve(__dirname, '../screens/renter/RoommatesScreen.tsx'), 'utf8');

describe('native RoommatesScreen score source', () => {
  it('reads the deck item score, not a field that never exists', () => {
    expect(src).toContain('compatibility: p.compatibility ?? p._match?.score');
    expect(src).not.toContain('compatibility: p.profile?.compatibility');
  });
  it('does not turn a real 0 into 50 and keeps the server order', () => {
    expect(src).not.toMatch(/currentProfile\.compatibility \|\| 50/);
    expect(src).toContain('usedSupabase ? filteredProfiles');
  });
});

describe('best match today from the deck', () => {
  const mk = (id: string, score: number, confidence = 0.9) => ({ id, compatibility: Math.round(score), _match: { score, confidence, why: { reasons: ['Budgets within 10%', 'Both non-smokers', 'x'] } } });
  it('picks the highest score of 70+ with enough answers behind it', () => {
    const r = bestMatchFromDeck([mk('a', 72), mk('b', 96), mk('c', 99, 0.2), mk('d', 40)]);
    expect(r?.profile.id).toBe('b');
    expect(r?.score).toBe(96);
    expect(r?.reason).toBe('Budgets within 10% · Both non-smokers');
  });
  it('returns null (no card) when nobody reaches 70', () => {
    expect(bestMatchFromDeck([mk('a', 69), mk('b', 55)])).toBeNull();
    expect(bestMatchFromDeck([])).toBeNull();
  });
});
