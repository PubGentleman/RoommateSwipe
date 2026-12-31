/**
 * CTO-246: placeholder for /unsubscribe?t=<token>. Unstyled on purpose: Designer owns the page.
 * Calls unsubscribe_by_token, which returns the same response whatever the token.
 */
import React, { useEffect, useState } from 'react';
import { View, Text } from 'react-native';
import { Platform } from 'react-native';
import { unsubscribeByToken, unsubscribeTokenFromSearch } from '../../services/marketingPrefsService';

export default function WebUnsubscribeScreen() {
  const [state, setState] = useState<'working' | 'done' | 'error'>('working');
  useEffect(() => {
    let cancelled = false;
    const search = Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.search : '';
    unsubscribeByToken(unsubscribeTokenFromSearch(search)).then((r) => {
      if (!cancelled) setState(r.ok ? 'done' : 'error');
    });
    return () => { cancelled = true; };
  }, []);
  return (
    <View testID="unsubscribe">
      <Text testID="unsubscribe-state">{state}</Text>
    </View>
  );
}
