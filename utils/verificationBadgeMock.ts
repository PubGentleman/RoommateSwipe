/**
 * LOCAL SCREENSHOT MOCK ONLY (Dec 15 2026). Marks fixture accounts as verified in the browser, never in any database.
 * Active only when ALL hold: web, __DEV__ build, page host is localhost / 127.0.0.1, and the URL has ?badgeMock=1.
 * Production builds (__DEV__ false) and any non-localhost host ignore it completely.
 */
import { Platform } from 'react-native';
import { __setVerificationBadgeMock } from '../services/verificationBadgeService';
import type { VerificationStatus } from './verificationBadges';

let installed = false;

export function badgeMockActive(): boolean {
  if (Platform.OS !== 'web' || typeof __DEV__ === 'undefined' || !__DEV__) return false;
  try {
    const loc = (globalThis as any).location;
    if (!loc) return false;
    const host = String(loc.hostname || '');
    if (host !== 'localhost' && host !== '127.0.0.1') return false;
    return new URLSearchParams(String(loc.search || '')).get('badgeMock') === '1';
  } catch {
    return false;
  }
}

/** Deterministic fixture: ids ending in an even hex digit are phone+ID verified, odd ones not; ids ending 'f' are ID only. */
export function mockStatuses(ids: string[]): Record<string, VerificationStatus> {
  const out: Record<string, VerificationStatus> = {};
  for (const id of ids) {
    const last = id.slice(-1).toLowerCase();
    if (last === 'f') out[id] = { phone: false, id: true, selfie: false };
    else if (/[02468ace]/.test(last)) out[id] = { phone: true, id: true, selfie: last === 'e' };
    else out[id] = { phone: false, id: false, selfie: false };
  }
  return out;
}

export function installVerificationBadgeMock() {
  if (installed) return;
  installed = true;
  if (badgeMockActive()) __setVerificationBadgeMock(mockStatuses);
}
