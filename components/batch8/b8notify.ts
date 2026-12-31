import { Alert, Platform } from 'react-native';
import { notify as webNotify } from '../../screens/web/_actions';

/** Web toast, native alert. */
export function notify(message: string) {
  if (Platform.OS === 'web') webNotify(message);
  else Alert.alert('Rhome', message);
}
