import { Alert, Platform } from 'react-native';
import { notify } from '../screens/web/_actions';

/**
 * Tell the person something went wrong instead of failing silently.
 * Web: the in-app toast (WebToastHost, falls back to window.alert). Native: a system alert.
 */
export function showUserNotice(message: string, title = 'Something went wrong') {
  try {
    if (Platform.OS === 'web') { notify(message); return; }
    Alert.alert(title, message);
  } catch {
    /* never throw from an error path */
  }
}

export const PROFILE_SAVE_FAILED_TEXT = "We couldn't save your changes. You're still signed in. Please try again.";
export const ACCOUNT_LOAD_FAILED_TEXT = "We couldn't refresh your account just now. You're still signed in. Please try again in a moment.";
