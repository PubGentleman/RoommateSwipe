import AsyncStorage from '@react-native-async-storage/async-storage';
import type { GenderPreferenceConfirmStore } from './genderPreferenceConfirm';

const keyFor = (userId: string) => `rhome.genderPreferenceConfirmed.${userId}`;

/** Remembers, per person and per device/browser, that they already confirmed the roommate gender preference explainer. Stores only the word "1". */
export const genderPreferenceConfirmStore: GenderPreferenceConfirmStore = {
  async isConfirmed(userId) {
    try {
      return (await AsyncStorage.getItem(keyFor(userId))) === '1';
    } catch {
      return false;
    }
  },
  async markConfirmed(userId) {
    try {
      await AsyncStorage.setItem(keyFor(userId), '1');
    } catch {
      // not remembered: we simply ask again next time
    }
  },
};
