import AsyncStorage from '@react-native-async-storage/async-storage';
import { PI_PROFILE_NOTICE_DISMISS_DAYS } from '../constants/piProfileStrings';

export const PI_AI_PROMPT_SNOOZE_MS = PI_PROFILE_NOTICE_DISMISS_DAYS * 24 * 60 * 60 * 1000;
export const piAiPromptSnoozeKey = (userId: string) => 'rhome_pi_ai_prompt_snoozed_at.' + userId;

// Keep a dismissal for this session even if device storage cannot be written.
const sessionSnoozes = new Map<string, number>();

/** True when the prompt may be shown. Unreadable storage fails closed. */
export async function canShowPiAiPrompt(userId: string, now: number = Date.now()): Promise<boolean> {
  try {
    const stored = await AsyncStorage.getItem(piAiPromptSnoozeKey(userId));
    const values = [sessionSnoozes.get(userId), stored == null ? undefined : Number(stored)];
    for (const at of values) {
      if (at === undefined) continue;
      if (!Number.isFinite(at)) return false;
      if (now - at < PI_AI_PROMPT_SNOOZE_MS) return false;
    }
    return true;
  } catch {
    return false;
  }
}

/** "Not now" is stored only on this device. It never records or grants AI consent. */
export async function snoozePiAiPrompt(userId: string, now: number = Date.now()): Promise<void> {
  sessionSnoozes.set(userId, now);
  try {
    await AsyncStorage.setItem(piAiPromptSnoozeKey(userId), String(now));
  } catch { /* session fallback remains */ }
}

export function _resetPiAiPromptSnoozeSessionForTests(): void {
  sessionSnoozes.clear();
}
