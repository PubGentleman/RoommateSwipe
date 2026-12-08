import { describe, it, expect } from 'vitest';
import { usableRevenueCatKey } from '../lib/revenueCatKeys';

describe('usableRevenueCatKey (iOS 646 launch crash guard)', () => {
  it('drops test_ keys in release so the SDK never closes the app', () => {
    expect(usableRevenueCatKey('test_abcdef', false)).toBe('');
  });
  it('allows test_ keys in dev', () => {
    expect(usableRevenueCatKey('test_abcdef', true)).toBe('test_abcdef');
  });
  it('never uses secret keys', () => {
    expect(usableRevenueCatKey('sk_abc', false)).toBe('');
    expect(usableRevenueCatKey('sk_abc', true)).toBe('');
  });
  it('keeps real public keys and trims', () => {
    expect(usableRevenueCatKey(' appl_xyz ', false)).toBe('appl_xyz');
    expect(usableRevenueCatKey('goog_xyz', false)).toBe('goog_xyz');
    expect(usableRevenueCatKey('', false)).toBe('');
  });
});
